'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function reply(payload, status = 200) {
  return { ok: status === 200, status, json: async () => payload, text: async () => JSON.stringify(payload) };
}
const expired = () => reply({ ok: false, error: { code: 'AUTH', msg: '登录已失效' } }, 401);

function client(intercept) {
  const storage = new Map(), listeners = new Map();
  let save;
  const ctx = {
    URL, AbortController, console, setTimeout, clearTimeout,
    __SSDZ_ONLINE__: true,
    __SSDZ_ONLINE_API__: 'http://primary.invalid',
    __TAURI_INTERNALS__: { invoke: async () => ({ id: 'x'.repeat(64), platform: 'windows', provider: 'machine-guid' }) },
    localStorage: {
      getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k),
    },
    addEventListener: (name, fn) => listeners.set(name, fn),
    dispatchEvent: e => listeners.get(e.type)?.(e),
    CustomEvent,
    State: {
      state: () => save,
      restorePayload(value) { if (!value.name) return false; save = value; return true; },
      setSettings: patch => Object.assign(save.settings, patch),
    },
    Main: { startBattle: (_foe, opts) => opts.onCancel() },
    async fetch(url, options) {
      const { pathname: route, hostname } = new URL(url);
      const name = String(options.headers.authorization || '').replace(/^Bearer /, '');
      const body = options.body && JSON.parse(options.body);
      const response = await intercept(route, { hostname, name, body, headers: options.headers });
      if (response) return response;
      if (route === '/api/meta') return reply({ ok: true, actions: {} });
      if (route === '/api/login') return reply({ ok: true, token: body.name, profile: { account: { name: body.name } } });
      if (route === '/api/profile') return reply({ ok: true, profile: { account: { name } } });
      if (route === '/api/state') return reply({ ok: true, rev: 1, save: { name, settings: {} } });
      return reply({ ok: true });
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const file of ['net.js', 'online.js', 'online-battle.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), ctx, { filename: file });
  }
  return ctx;
}

test('首选地址先失败时仍等待已启动的备用探测', async () => {
  const ctx = client(async (_route, { hostname }) => {
    if (hostname === 'primary.invalid') throw new Error('不可用');
    await new Promise(resolve => setImmediate(resolve));
  });
  ctx.__SSDZ_ONLINE_API_FALLBACKS__ = ['http://backup.invalid'];
  assert.equal((await ctx.Net.discover()).base, 'http://backup.invalid');
});

test('旧请求迟到的 401 和登录页的错误密码都不能清空当前账号', async () => {
  const pending = Promise.withResolvers(), started = Promise.withResolvers();
  const { Online, Net } = client((route, { body }) => {
    if (route === '/api/profile') { started.resolve(); return pending.promise; }
    if (route === '/api/login' && body.name === 'wrong') return expired();
  });
  await Online.login('A', 'test');
  const profile = Online.get('/api/profile');
  await started.promise;
  await Online.logout();
  await Online.login('B', 'test');
  pending.resolve(expired());
  await assert.rejects(profile, { code: 'SESSION_CHANGED' });
  await assert.rejects(Online.login('wrong', 'test'), { code: 'AUTH' });
  assert.equal(Net.token(), 'B');
  assert.equal(Online.ready, true);
});

test('会话失效后，等待重试和仍在排队的动作都不会由新账号执行', async () => {
  const retry = Promise.withResolvers(), posted = [];
  const ctx = client((route, { name }) => {
    if (route === '/api/profile') return expired();
    if (route === '/api/action') {
      posted.push(name);
      if (posted.length === 1) throw new Error('断网');
    }
  });
  ctx.setTimeout = (fn, ms) => ms === 250 ? retry.resolve(fn) : setTimeout(fn, ms);
  const { Online } = ctx;
  await Online.login('A', 'test');
  const first = Online.call('buyProp', 1, 1);
  const second = Online.call('buyProp', 2, 1);
  const wake = await retry.promise;
  await assert.rejects(Online.get('/api/profile'), { code: 'AUTH' });
  await Online.login('B', 'test');
  wake();
  await assert.rejects(first, { code: 'SESSION_CHANGED' });
  await assert.rejects(second, { code: 'SESSION_CHANGED' });
  await Online.call('buyProp', 3, 1);
  assert.deepEqual(posted, ['A', 'B']);
});

test('自动登录的整档迟到时不能覆盖新账号', async () => {
  const pending = Promise.withResolvers(), started = Promise.withResolvers();
  const { Online, Net, State } = client((route, { name }) => {
    if (route === '/api/state' && name === 'A') { started.resolve(); return pending.promise; }
  });
  Net.setToken('A');
  const resumed = Online.resume();
  await started.promise;
  await Online.login('B', 'test');
  pending.resolve(reply({ ok: true, rev: 10, save: { name: 'A', settings: {} } }));
  await assert.rejects(resumed, { code: 'SESSION_CHANGED' });
  assert.equal(State.state().name, 'B');
  assert.equal(Online.rev, 1);
});

test('服务端存档被拒绝时不标记就绪，也不接受其版本号', async () => {
  const { Online } = client(route => route === '/api/state' && reply({ ok: true, rev: 5, save: {} }));
  await assert.rejects(Online.login('A', 'test'), /存档无法载入/);
  assert.equal(Online.ready, false);
  assert.equal(Online.rev, 0);
});

test('战斗连点和丢包重试共用同一个对局键，重试成功前不重载存档', async () => {
  const keys = [];
  let stateReads = 0;
  const { Online } = client((route, { name, headers }) => {
    if (route === '/api/state') stateReads++;
    if (route !== '/api/battle') return;
    keys.push(headers['idempotency-key']);
    if (keys.length === 1) throw new Error('丢包');
    return reply({ ok: true, duplicate: true, rev: 2, save: { name, settings: {} },
      me: {}, foe: {}, result: { winner: 0, rounds: [{}] } });
  });
  await Online.login('A', 'test');
  await Promise.all([Online.battle.stage(1), Online.battle.stage(1)]);
  assert.ok(keys[0]);
  assert.deepEqual(keys, [keys[0], keys[0]]);
  assert.equal(stateReads, 1);
  assert.equal(Online.rev, 2);
});

test('上一场战斗遗留的拾取动画不能用新账号提交奖励', async () => {
  const claims = [];
  const ctx = client((route, { name }) => { if (route === '/api/battle/pickup') claims.push(name); });
  let claim;
  ctx.Main.startBattle = (_foe, opts) => { claim = opts.claimPickup; opts.onCancel(); };
  await ctx.Online.login('A', 'test');
  await ctx.Online.battle.play({ me: {}, foe: {}, result: { rounds: [{}] }, pickups: [{}], combatId: 'battleA' });
  await ctx.Online.logout();
  await ctx.Online.login('B', 'test');
  await assert.rejects(claim(0), /登录状态已切换/);
  assert.deepEqual(claims, []);
});

test('系统时钟回拨不会延长相同按键的 250 毫秒保护期', async () => {
  let wall = 10000, elapsed = 0, posts = 0;
  const ctx = client(route => { if (route === '/api/action') posts++; });
  ctx.performance = { now: () => elapsed };
  ctx.Date = { now: () => wall };
  await ctx.Online.login('A', 'test');
  const buy = () => ctx.StateCall('buyProp', 1, 1);
  await buy();
  wall -= 5000;
  elapsed += 249;
  await buy();
  assert.equal(posts, 1);
  elapsed++;
  await buy();
  assert.equal(posts, 2);
});

test('恢复征战只需一次查询，停止后的旧回复不能重启轮询', async () => {
  const ctx = client(() => {});
  await ctx.Online.login('A', 'test');
  const timers = new Set(), pending = Promise.withResolvers();
  const waiting = { room: { status: 'waiting' } };
  let reads = 0;
  ctx.document = { querySelector: () => null };
  ctx.setInterval = fn => { timers.add(fn); return fn; };
  ctx.clearInterval = fn => timers.delete(fn);
  ctx.OnlineUI = { _: { O: ctx.Online } };
  ctx.Online.get = async () => ++reads === 1 ? waiting : pending.promise;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/online-campaign.js'), 'utf8'), ctx);
  await ctx.OnlineUI.resumeCampaignWatch();
  assert.equal(reads, 1);
  assert.equal(timers.size, 1);
  const late = ctx.OnlineUI.resumeCampaignWatch();
  assert.equal(reads, 2);
  ctx.OnlineUI.stopCampaignWatch();
  pending.resolve(waiting);
  await late;
  assert.equal(timers.size, 0);
});

test('停止检查后旧版本响应不能覆盖新会话的检查状态', async () => {
  const requests = [];
  const ctx = {
    __SSDZ_VERSION: '1.0.0',
    document: { hidden: true, addEventListener() {}, querySelector: () => null },
    setInterval: () => 1, clearInterval() {},
    Online: { on() {}, get: () => new Promise(resolve => requests.push(resolve)) },
  };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/online-update.js'), 'utf8'), ctx);
  const api = ctx.OnlineUpdate;
  ctx.document.hidden = false;
  const first = api.checkNow();
  api.stop();
  const second = api.checkNow();
  assert.equal(requests.length, 2);
  requests[0]({ ok: true, version: '2.0.0' });
  assert.ok((await first).cancelled);
  assert.ok((await api.checkNow()).busy, '旧请求完成时不能解除新请求的忙碌状态');
  requests[1]({ ok: true, version: '1.0.0' });
  assert.ok((await second).latest);
  api.stop();
});

test('连续版本冲突均在下个动作前恢复整档，失败的购买不自动重放', async () => {
  let rev = 1;
  const sent = [];
  const ctx = client((route, { body }) => {
    if (route === '/api/state') return reply({ ok: true, rev, save: { name: 'A', settings: {}, props: { 13: rev * 7 } } });
    if (route === '/api/action') {
      sent.push(body.rev);
      if (sent.length <= 2) {
        rev++;
        return reply({ ok: false, error: { code: 'CONFLICT', extra: { rev } } }, 409);
      }
      return reply({ ok: true, rev, result: true });
    }
  });
  await ctx.Online.login('A', 'test');
  const queued = [1, 2, 3].map(id => ctx.Online.call('buyProp', id, 1));
  const out = await Promise.allSettled(queued);
  assert.deepEqual(out.map(x => x.status === 'rejected' ? x.reason.code : x.value), ['CONFLICT', 'CONFLICT', true]);
  assert.deepEqual(sent, [1, 2, 3]);
  assert.equal(ctx.State.state().props[13], 21);
});
