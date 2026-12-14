'use strict';
/* ============================================================
 * tools/test-online-tower.cjs — 联机版无尽塔（零局外奖励）回归
 * ------------------------------------------------------------
 * 覆盖用户 2026-11 的五条口径：
 *   ① 联机版村庄右上角的小径 → 原版 4421 确认框 → 无尽塔页面；
 *   ② 无尽塔不要求「通关前 18 关」，但**新开局要 20 级**；
 *   ③ 对局进度只存本机（TowerLocal），不写账号存档 / 不发任何局外奖励；
 *   ④ 每日抽奖的十连抽在联机版恢复，服务端按 10 次逐次扣费开奖；
 *   ⑤ 村庄无尽塔 20 级解锁：19 级拒绝、20 级放行。
 *
 * 跑法：`node tools/test-online-tower.cjs`（无参数）
 * ============================================================ */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
let pass = 0;
const failures = [];
const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
}

/** 最小联机环境：只把塔真正用到的脚本装进来。 */
function boot(existingStore) {
  const store = existingStore || new Map();
  const c = {
    console,
    Date,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  c.window = c;
  c.self = c;
  c.__SSDZ_ONLINE__ = true;
  c.Net = { account: () => ({ accountId: 'tower-test-account' }) };
  c.Online = { ready: false, on: () => {}, emit: () => {} };
  c.UI = { classic: { btn: () => '', modal: () => {}, home: () => {}, toast: () => {} }, toast: () => {} };
  c.document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    visibilityState: 'visible',
  };
  c.navigator = {};
  vm.createContext(c);
  for (const file of [
    'js/gamedict.js', 'js/engine.js', 'js/gamedata.js', 'js/tower-data.js', 'js/tower-rewards.js',
    'js/state.js', 'js/sim.js', 'js/tower-hero.js', 'js/tower.js', 'js/tower-online.js',
  ]) {
    vm.runInContext(read(file), c, { filename: file });
  }
  return c;
}

/** 开一局干净的无尽塔：不填任何关卡，验证联机版没有 18 关门槛。 */
function start(c) {
  c.State.newGame('联机塔回归' + Math.random());
  const s = c.State.state();
  s.level = 70;
  s.props[23] = 30;
  c.Tower.setStoryEnabled(false);
  c.Tower._debugSetNoFlowBuffs(true);
  c.Tower._debugSetNoMintShop(true);
  const out = c.Tower.startEndlessRun();
  assert.equal(out.ok, true, '联机版应当不要求前 18 关就能开局：' + (out.msg || ''));
  return s;
}

test('离线结算队列保留各局积分和剧本', () => {
  const c = boot();
  for (let i = 0; i < 25; i++) c.TowerOnline.queueClaim({ id: 'report-' + i, layer: i, mint: 0,
    score: i * 100, coinsSpent: i * 10, ruleset: i % 2 ? 'hero' : 'default' });
  c.TowerLocal.flush();
  const saved = JSON.parse(c.localStorage.getItem(c.TowerLocal.key));
  assert.equal(saved.claims.length, 25);
  assert.deepEqual([saved.claims[1].score, saved.claims[1].coinsSpent, saved.claims[1].ruleset], [100, 10, 'hero']);
});

test('离线结算队列最多保留 200 局，超出丢弃最旧', () => {
  const c = boot();
  for (let i = 0; i < 250; i++) c.TowerOnline.queueClaim({ id: 'cap-' + i, layer: i, mint: 0 });
  c.TowerLocal.flush();
  const saved = JSON.parse(c.localStorage.getItem(c.TowerLocal.key));
  assert.equal(saved.claims.length, 200);
  assert.equal(saved.claims[0].id, 'cap-50');
  assert.equal(saved.claims[199].id, 'cap-249');
});

test('村庄小径：矢量入口 + 原版 4421 确认框（不自绘确定 / 取消）', () => {
  const ui = read('js/ssfight/ui-tower-path.js');
  assert.match(ui, /SfChallenge\.openOriginalConfirm/, '确认框要复用原版 4421 的 openOriginalConfirm');
  assert.match(ui, /swapButtons:\s*true/, '联机版要把原版按钮调成取消在左、确定在右');
  assert.match(ui, /el\('polygon'/, '小径用错落的石块铺路');
  assert.ok(ui.indexOf('tp-glow') < 0 && ui.indexOf('tp-trail') < 0, '小径不要再带塔 / 光晕 / 旧土路元素');
  assert.match(ui, /accept:\s*run/, '确认回调要真正进入无尽塔');
  assert.match(ui, /endlessUnlocked\(\)/, '点击小径前要检查 20 级解锁');
  assert.match(ui, /showLocked\(lock\.msg\)/, '未到 20 级只提示、不打开确认框');
  assert.match(ui, /UI\.toast\(message\)/, '等级不够要走临时飘字，不要弹窗');
  assert.ok(ui.indexOf("el('title')") < 0, '小径不要再挂原生 <title>，否则悬停会冒出「远方的无尽之塔」');
  const css = read('css/online.css');
  assert.match(css, /\.sf-tower-path\s*\{[^}]*outline:\s*none/s, '小径要清掉浏览器默认的黑色焦点框');
  assert.match(css, /\.sf-tower-path\s*\{[^}]*tap-highlight-color:\s*transparent/s, '小径要清掉移动端点击高亮');
  assert.match(ui, /TowerUI\.openEndless\(\{ from: 'village' \}\)/, '确认后从村庄进入无尽塔页面');
  assert.ok(ui.indexOf('data-tower-path') >= 0, '小径要带可测试的标记');
  const index = read('scripts/index-online.html');
  assert.match(index, /js\/ssfight\/ui-tower-path\.js/, '入口脚本要进联机版加载链');
  assert.match(index, /js\/tower-loader\.js/, '塔按需加载器要进联机版加载链');
  const loader = read('js/tower-loader.js');
  assert.match(loader, /css\/tower\.css/, '塔的样式要由加载器按需拉取');
  assert.match(loader, /js\/tower-online\.js/, '本机塔存档与塔状态机要加载');
  assert.match(loader, /js\/tower-ui\.js/, '无尽塔页面要加载');
  const main = read('js/ssfight/ui-main.js');
  assert.match(main, /SfTowerPath\.mount\(view, container\)/, '村庄挂载时要画出小径');
});

test('村庄无尽塔 20 级解锁：19 级拒绝、20 级放行', () => {
  const c = boot();
  c.State.newGame('等级门槛' + Math.random());
  const s = c.State.state();
  s.level = 19;
  assert.equal(c.Tower.endlessUnlocked().ok, false, '19 级不应解锁');
  const low = c.Tower.startEndlessRun();
  assert.equal(low.ok, false, '19 级不应能开局');
  assert.match(String(low.msg || ''), /20 级解锁/, '提示要写明 20 级解锁');
  s.level = 20;
  assert.equal(c.Tower.endlessUnlocked().ok, true, '20 级应解锁');
  const started = c.Tower.startEndlessRun();
  assert.equal(started.ok, true, '20 级应能开局：' + (started.msg || ''));
  c.Tower.abandon('endless');
});

test('移到小径会清除建筑悬停，点击仍打开确认框', () => {
  class Node {
    constructor() { this.handlers = {}; this.children = []; this.attrs = {}; this.parentNode = null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    appendChild(n) { this.children.push(n); n.parentNode = this; return n; }
    removeChild(n) { this.children.splice(this.children.indexOf(n), 1); n.parentNode = null; }
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); }
    fire(type) { for (const fn of this.handlers[type] || []) fn({ stopPropagation() {} }); }
  }
  let hovered = true, confirms = 0;
  const svg = new Node();
  svg.__sfRouter = { clear() { hovered = false; } };
  const c = { document: { createElementNS: () => new Node(), activeElement: null },
    SfChallenge: { openOriginalConfirm() { confirms++; } }, Promise };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(read('js/ssfight/ui-tower-path.js'), c);
  const road = c.SfTowerPath.mount({ g: svg }, {});
  const outline = road.children.find(n => n.attrs.d && n.attrs.fill === '#626c50');
  const points = [...outline.attrs.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
  const nearLeft = points[0], nearRight = points[points.length - 1];
  const farLeft = points[points.length / 2 - 1], farRight = points[points.length / 2];
  assert.ok(Math.hypot(nearLeft[0] - nearRight[0], nearLeft[1] - nearRight[1]) > 15, '入口应保留宽阔的近景');
  const turn = Math.round((points.length / 2 - 1) * 0.25);
  const turnLeft = points[turn], turnRight = points[points.length - 1 - turn];
  assert.ok(Math.hypot(turnLeft[0] - turnRight[0], turnLeft[1] - turnRight[1]) < 8, '入弯后应快速收窄');
  assert.ok(Math.hypot(farLeft[0] - farRight[0], farLeft[1] - farRight[1]) < 3, '路尽头应收窄');
  road.fire('pointerenter');
  assert.equal(hovered, false);
  hovered = true;
  road.fire('pointermove');
  assert.equal(hovered, false);
  road.fire('click');
  assert.equal(confirms, 1);
});

test('塔战斗收尾不挂主界面：Main.startBattle 必须带 keepScreen', () => {
  const ui = read('js/tower-ui.js');
  const start = ui.indexOf('  function fight(mode) {');
  const end = ui.indexOf('  function continueAfterWin(', start);
  assert.ok(start > 0 && end > start, '应当能切出 fight()');
  assert.match(ui.slice(start, end), /keepScreen:\s*true/,
    '塔战斗结束由 reopen() 自己回塔页；不传 keepScreen 会先 showHome() 再被覆盖');
});

test('联机无尽塔：进度只存本机、不发任何局外奖励', () => {
  const c = boot();
  const s = start(c);
  const before = {
    props: JSON.stringify(s.props || {}),
    gold: Number(s.goldPoint) || 0,
    cup: Number(s.goldCup) || 0,
    free: Number(s.lotteryFree) || 0,
  };
  c.Tower._debugSetEndlessLayer(3);
  const nx = c.Tower.nextBattle('endless');
  assert.equal(nx.ok, true, '应当能取到下一场');
  const win = c.Tower.reportBattle('endless', nx.token, true, 800, 1000, { rounds: [] });
  assert.equal(win.ok, true, '这一场应当算赢');
  assert.ok(Number(win.coins) > 0, '局内试炼币照常产出');
  assert.equal(win.tickets, undefined, '单场胜利不发抽奖卷');
  assert.equal(win.milestone, undefined, '单场胜利不发里程碑道具');
  c.TowerLocal.flush();
  const saved = JSON.parse(c.localStorage.getItem('ssdz-online-tower:tower-test-account'));
  assert.equal(saved.v, 2, '本机塔存档要有版本号');
  assert.ok(saved.endless && saved.endless.run, '对局进度要落进本机存档');
  assert.equal(JSON.stringify(s.props || {}), before.props, '不能往账号道具里塞任何东西');
  assert.equal(Number(s.goldPoint) || 0, before.gold, '不能发金松果');
  assert.equal(Number(s.goldCup) || 0, before.cup, '不能发金杯');
  assert.equal(Number(s.lotteryFree) || 0, before.free, '不能送免费抽奖');
  const out = c.Tower.abandon('endless');
  assert.equal(out.ok, true);
  assert.equal(out.tickets, 0, '离场不产抽奖卷');
  assert.equal(out.online, true, '离场结算标记联机预览');
  assert.equal(JSON.stringify(s.props || {}), before.props, '离场也不能补发道具');
});

test('联机无尽塔：塔内临时技能只进本局战斗体，不写账号武技', () => {
  const c = boot();
  const s = start(c);
  const before = JSON.stringify(s.skills || []);
  c.Tower._debugSetEndlessLayer(3);
  const run = c.Tower._debugRun('endless');
  run.pendingPick = { kind: 'skill', id: 14, pct: 0.6, buffId: 'C33' };
  const picked = c.Tower.applyPickBuff('skill', 14);
  assert.equal(picked.ok, true, '小宇宙爆发应当能选：' + (picked.msg || ''));
  assert.equal(JSON.stringify(c.State.state().skills || []), before, '不能把技能永久写进账号');
  assert.ok(run.grantedSkills.includes(14), '临时技能要记在本局 run 上');
  const nx = c.Tower.nextBattle('endless');
  assert.equal(nx.ok, true, '应当能开下一场');
  const me = {
    name: 'p', level: 70, power: 100, agility: 100, speed: 100, maxHp: 5000, hp: 5000,
    baseStats: { power: 100, agility: 100, speed: 100 }, weapons: [], skills: [], wears: [],
    effects: {}, masterLevel: 0,
  };
  nx.adjustMe(me);
  assert.ok(me.skills.some((it) => Number(it && it.id) === 14), '本局战斗体里要带上这个技能');
});

test('联机无尽塔：勇者剧本同样可用，进度也只存本机', () => {
  const c = boot();
  c.State.newGame('勇者塔回归' + Math.random());
  c.State.state().level = 20;
  c.Tower.setStoryEnabled(false);
  c.Tower._debugSetNoFlowBuffs(true);
  const started = c.Tower.startEndlessRun({
    ruleset: 'hero',
    hero: { picks: [{ kind: 'weapon', id: 1 }, { kind: 'weapon', id: 2 }, { kind: 'skill', id: 7 }] },
  });
  assert.equal(started.ok, true, '联机版勇者剧本应当能开局：' + (started.msg || ''));
  const info = c.Tower.endlessInfo();
  assert.equal(info.run.ruleset, 'hero', '对局要标记为勇者剧本');
  assert.ok(info.run.hero && Array.isArray(info.run.hero.weapons), '勇者档案要随本局保存');
  c.TowerLocal.flush();
  const saved = JSON.parse(c.localStorage.getItem('ssdz-online-tower:tower-test-account'));
  assert.equal(saved.endless.run.ruleset, 'hero', '勇者对局也要落进本机存档');
  const before = JSON.stringify({ weapons: c.State.state().weapons, skills: c.State.state().skills });
  c.Tower.abandon('endless');
  assert.equal(JSON.stringify({ weapons: c.State.state().weapons, skills: c.State.state().skills }), before,
    '勇者对局不能改账号武技');
});

test('联机无尽塔：10 / 50 层里程碑、黑卡、失败保底都不发', () => {
  const c = boot();
  const s = start(c);
  const before = JSON.stringify(s.props || {});
  for (const layer of [10, 50]) {
    c.Tower._debugSetEndlessLayer(layer);
    const run = c.Tower._debugRun('endless');
    assert.ok(run && run.plan && run.plan.length > 0, '第 ' + layer + ' 层应当有对手计划');
    run.attempt = 'gate-' + layer;
    run.idx = run.plan.length - 1;
    const rw = c.Tower.reportBattle('endless', run.attempt, true, 900, 1000, { rounds: [] });
    assert.equal(rw.ok, true, '第 ' + layer + ' 层最后一战应当能结算');
    assert.equal(rw.layerComplete, true, '第 ' + layer + ' 层应当真正完成（走到层结算）');
    assert.equal(rw.milestone, undefined, '第 ' + layer + ' 层不发里程碑道具');
    assert.equal(rw.black, undefined, '第 ' + layer + ' 层不发黑色卡片');
    assert.equal(JSON.stringify(c.State.state().props || {}), before, '里程碑 / 黑卡不能写进账号背包');
    c.Tower.abandon('endless');
  }
  const preview = c.Tower.previewSettleTickets();
  assert.equal(preview.total, 0, '结算预览不承诺抽奖卷');
  assert.equal(preview.online, true, '结算预览走联机口径');
});

test('联机无尽塔奖励：累计积分跨局兑换，额度从 12 月 14 日起每周增加 20', () => {
  const c = boot();
  const R = c.TowerRewards;
  assert.equal(R.POINTS_PER_TICKET, 1000);
  assert.equal(R.START_WEEK, '2026-11-23', '累计起点固定为 2026-11-23 当周');
  assert.equal(R.capForWeek('2026-11-16'), 10, '起始周之前按一周额度兜底');
  assert.equal(R.capForWeek('2026-11-23'), 10, '起始周 10 张');
  assert.equal(R.capForWeek('2026-11-30'), 20, '第二周累计 20 张');
  assert.equal(R.capForWeek('2026-12-07'), 30, '第三周累计 30 张');
  assert.equal(R.capForWeek('2026-12-14'), 50);
  assert.equal(R.capForWeek('2026-12-21'), 70);
  const first = R.settle({ week: '2026-11-23', box: R.emptyWeek('2026-11-23'), layer: 90, mint: 0, score: 999, runId: 'cum-1' });
  assert.equal(first.result.granted, 0);
  const next = R.settle({ week: '2026-11-23', box: first.box, layer: 1, mint: 0, score: 2, runId: 'cum-2' });
  assert.equal(next.result.granted, 1);
  assert.equal(next.result.scoreBefore, 999);
  assert.equal(next.result.scoreTotal, 1001);
  const retry = R.settle({ week: '2026-11-23', box: next.box, layer: 1, mint: 0, score: 2, runId: 'cum-2' });
  assert.equal(retry.result.duplicate, true);
  assert.equal(retry.result.scoreBefore, 999);
  assert.equal(retry.box.score, 1001);
  const full = R.settle({ week: '2026-11-23', box: next.box, layer: 99, mint: 0, score: 15000, runId: 'cum-3' });
  assert.equal(full.result.granted, 9);
  assert.equal(full.result.capped, true);
  const catchUp = R.settle({ week: '2026-11-30', box: full.box, layer: 0, mint: 0, score: 0, runId: 'cum-4' });
  assert.equal(catchUp.result.granted, 6);
  assert.equal(catchUp.result.scoreTickets, 0);
  // 旧档迁移：起始周之前的 tickets 属于旧「每周清零」规则，不计入累计。
  assert.equal(R.normalizeWeek({ week: '2026-11-16', tickets: 10, runs: [] }).tickets, 0,
    '起始周之前的旧周账必须丢弃');
  assert.equal(R.normalizeWeek({ week: '2026-11-23', tickets: 3, runs: [] }).tickets, 3,
    '起始周内的已领数保留');
});

test('联机无尽塔：100 层以上不再额外发抽奖卷', () => {
  const c = boot();
  const R = c.TowerRewards;
  assert.equal(R.BONUS_MIN_LAYER, undefined, '百层奖励门槛常量已删除');
  assert.equal(R.TRUE_END_BONUS_TICKETS, undefined, '百层奖励张数常量已删除');
  const at100 = R.settle({ week: '2026-11-23', box: R.emptyWeek('2026-11-23'), layer: 100, mint: 0, runId: 'no-bonus-1' });
  assert.equal(at100.result.layerTickets, 10);
  assert.equal(at100.result.granted, 10, '第 100 层只发每 10 层 1 张');
  assert.equal(at100.result.victoryBonus, undefined, '不再有百层额外奖励');
  assert.equal(at100.result.trueEnd, undefined, '不再返回真结局标记');
  const at200 = R.settle({ week: '2026-11-23', box: at100.box, layer: 200, mint: 0, runId: 'no-bonus-2' });
  assert.equal(at200.result.granted, 0, '起始周额度已满，200 层也不额外补');
  assert.equal(at200.result.victoryBonus, undefined);
  const towerUi = read('js/tower-ui.js');
  assert.ok(!/通过 100 层奖励/.test(towerUi), '结算页不再显示百层奖励');
  assert.ok(!/victoryBonus/.test(towerUi), '结算页不再引用百层奖励字段');
  assert.ok(!/trueEnd/.test(read('js/tower-online.js')), '领取队列不再带旧结局标记');
});

test('联机无尽塔结算徽标：按剧本显示「联机版·经典模式 / 联机版·勇者模式」', () => {
  const ui = read('js/tower-ui.js');
  assert.match(ui, /ONLINE\s*\n\s*\?\s*\(summary\.ruleset === 'hero' \? '联机版·勇者模式' : '联机版·经典模式'\)/,
    '联机版结算徽标按 summary.ruleset 选择标签');
  assert.ok(!/勇者剧本 · ' : ''\) \+ mode/.test(ui), '联机版徽标不再追加「勇者剧本 · 」前缀');
});

test('联机每日抽奖：十连抽恢复，服务端按 10 次开奖并逐次扣费', () => {
  const c = boot();
  c.State.newGame('抽奖十连');
  const s = c.State.state();
  s.lotteryDate = c.State.lotteryDay();
  s.lotteryFree = 10;
  s.goldPoint = 1000;
  s.props[50] = 10;
  const out = c.State.lotteryDraw(10);
  assert.equal(out.ok, true, '抽奖应当能开');
  assert.equal(out.count, 10, '联机版十连请求要开 10 次');
  assert.equal(out.draws.length, 10, '返回 10 个结果');
  assert.equal(Number(s.lotteryFree), 0, '先扣 10 次免费机会');
  assert.equal(Number(s.props[50]), 10, '免费次数够时不应扣抽奖卷');
  assert.ok(Number(s.goldPoint) >= 1000, '免费次数够时不应扣金松果（中奖金松果可增加）');
  const extras = read('js/classic-extras.js');
  assert.match(extras, /button\('\\u8fde\\u62bd 10 \\u6b21', 'lottery-spin10'/, '联机版要生成十连抽按钮');
  assert.ok(!/ONLINE \? '' : button/.test(extras), '十连抽按钮不能只给单机');
});

test('结算回大厅展示积分弹窗，延迟回包、重载和重复领取不丢失或重复展示', async () => {
  const store = new Map(), c = boot(store);
  start(c);
  let resolveClaim, runId, currentPage = null;
  const dialogs = [], frames = [];
  c.requestAnimationFrame = fn => { frames.push(fn); };
  c.Online.ready = true;
  c.Online.actions = { claimEndlessTower: { args: ['int', 'int', 'str', 'bool', 'object'] } };
  c.Online.call = (_name, _layer, _mint, id) => {
    runId = id;
    return new Promise(resolve => { resolveClaim = resolve; });
  };
  c.TowerPlot = { showing: () => false, pending: () => null, takeFadeIn: () => false,
    modeButtonHtml: () => '', afterRender() {}, setMainOpener() {} };
  const button = (label, action) => '<button data-action="' + action + '">' + label + '</button>';
  c.UI.classic = {
    btn: button, icon: () => '', home() {}, toast() {},
    page(_group, _active, html) {
      if (currentPage) currentPage.isConnected = false;
      const nodes = new Map();
      for (const match of html.matchAll(/data-action="([^"]+)"/g)) nodes.set(match[1], { onclick: null, style: {} });
      currentPage = { isConnected: true, html, style: { setProperty() {} },
        querySelector: sel => { const m = /^\[data-action="([^"]+)"\]$/.exec(sel); return m ? nodes.get(m[1]) || null : null; },
        querySelectorAll: () => [] };
      return currentPage;
    },
    modal(title, html, buttons) {
      const fields = {};
      for (const key of ['value', 'levels', 'fill', 'remainder', 'track']) fields[key] = { textContent: '', style: {}, setAttribute(k, v) { this[k] = v; } };
      const panel = { isConnected: true, querySelector: sel => fields[(/data-progress-([a-z]+)/.exec(sel) || [])[1]] || null };
      const element = { isConnected: true, querySelector: sel => sel === '.summary-progress' ? panel : null, querySelectorAll: () => [] };
      const dialog = { title, html, buttons, element, panel, fields }; dialogs.push(dialog);
      return { element, close: () => { element.isConnected = false; panel.isConnected = false; } };
    },
  };
  c.document.querySelector = sel => sel === '.endless-summary' && currentPage && currentPage.isConnected && currentPage.html.includes('endless-summary') ? {} : null;
  vm.runInContext(read('js/tower-ui.js'), c, { filename: 'js/tower-ui.js' });
  c.TowerUI.openEndless();
  currentPage.querySelector('[data-action="abandon"]').onclick();
  dialogs.at(-1).buttons.find(x => x.label === '放弃').run();
  assert.ok(runId, '结算时提交服务端');
  currentPage.querySelector('[data-action="summary-lobby"]').onclick();
  assert.equal(dialogs.filter(x => x.title === '积分兑换抽奖卷').length, 0, '等待服务端时不凭预估数发奖励');
  const result = { ok: true, runId, scoreBefore: 999, scoreTotal: 1001, scoreTickets: 1, granted: 1, weekUsed: 1, weekCap: 30 };
  resolveClaim(result);
  await new Promise(resolve => setImmediate(resolve));
  const popup = dialogs.at(-1);
  assert.equal(popup.title, '积分兑换抽奖卷', '迟到结果在大厅弹出');
  assert.equal(frames.length, 1, '显示后开始进度动画');
  frames.shift()(0);
  assert.equal(popup.fields.value.textContent, '999');
  assert.equal(popup.fields.fill.style.width, '99.9%');
  frames.shift()(1800);
  assert.equal(popup.fields.value.textContent, '1,001');
  assert.equal(popup.fields.levels.textContent, '+1');
  assert.equal(popup.fields.remainder.textContent, '1 / 1,000');
  assert.equal(popup.fields.fill.style.width, '0.1%');
  const restored = boot(store);
  assert.equal(restored.TowerOnline.pendingScoreNotices().length, 1, '确认前重载仍可展示');
  popup.element.isConnected = false;
  popup.buttons[0].run();
  assert.equal(c.TowerOnline.pendingScoreNotices().length, 0, '确认后不重复展示');
  c.Online.call = async () => Object.assign({}, result, { duplicate: true });
  await c.TowerOnline.claimRun({ id: runId, layer: 1, mint: 0, score: 2, ruleset: 'default' });
  assert.equal(c.TowerOnline.pendingScoreNotices().length, 0, '幂等重试不会重新弹窗');
  let account = 'tower-test-account', late;
  c.Net.account = () => ({ accountId: account });
  c.Online.call = () => new Promise(resolve => { late = resolve; });
  const pending = c.TowerOnline.claimRun({ id: 'late-run', layer: 1, mint: 0, score: 2, ruleset: 'default' });
  account = 'different-account';
  late(Object.assign({}, result, { runId: 'late-run' }));
  await pending;
  assert.equal(c.TowerOnline.pendingScoreNotices().length, 0, '切换账号后不能出现旧账号的弹窗');
  account = 'tower-test-account';
  assert.ok(c.TowerOnline.pendingClaims().some(x => x.id === 'late-run'), '旧账号保留补领队列');
});

(async () => {
  for (const { name, fn } of tests) {
    try { await fn(); pass++; console.log('PASS ' + name); }
    catch (e) { failures.push({ name, error: e }); console.error('FAIL ' + name + ' — ' + (e && e.stack || e)); }
  }
  if (failures.length) { console.error('\n' + failures.length + ' 项失败'); process.exitCode = 1; }
  console.log('\n联机无尽塔回归：' + pass + ' 通过 / ' + failures.length + ' 失败');
})();
