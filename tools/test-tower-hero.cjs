#!/usr/bin/env node
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
// Same dependency order as scripts/index.html; no rendering or browser bootstrap.
const LOAD = ['js/gamedict.js', 'js/engine.js', 'js/gamedata.js', 'js/tower-data.js',
  'js/state.js', 'js/sim.js', 'js/tower-hero.js', 'js/tower.js', 'js/tower-plot.js', 'js/battle-drops.js'];
const PICKS = [{ kind: 'weapon', id: 1 }, { kind: 'skill', id: 7 }, { kind: 'skill', id: 9 }];
const plain = value => JSON.parse(JSON.stringify(value));
const count = hero => hero.weapons.length + hero.skills.length;

function setup(store = new Map(), reload = false) {
  const c = { console, location: { search: '?qa=1' }, localStorage: {
    getItem: k => store.has(k) ? store.get(k) : null,
    setItem: (k, value) => store.set(k, String(value)), removeItem: k => store.delete(k),
  } };
  c.window = c; c.self = c;
  vm.createContext(c);
  for (const file of LOAD) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), c, { filename: file });
  // Explicit fixed stream: avoid unrelated rare shops and random events in lifecycle cases.
  vm.runInContext('Math.random = () => 0.99;', c);
  if (reload) assert.equal(c.State.load(), true, '应当读回测试存档');
  else {
    c.State.newGame('勇者回归');
    const s = c.State.state(); s.level = 90;
    for (let id = 1; id <= 36; id++) s.stages[id] = { npcIndex: 3, passed: true };
  }
  return { c, store };
}
function start(c, hero = true) {
  const options = hero ? { ruleset: 'hero', hero: { picks: PICKS, appearance: [{ id: 203, ext: [] }] } } : undefined;
  const result = c.Tower.startEndlessRun(options);
  assert.equal(result.ok, true, result.msg);
  c.Tower.setStoryEnabled(false);
  c.Tower._debugSetNoFlowBuffs(true);
  if (hero) {
    for (let n = 0; n < 20; n++) {
      const event = c.Tower.heroEventInfo();
      if (!event) break;
      assert.equal(c.Tower.resolveHeroEvent(event.choices[0].id).ok, true);
    }
    assert.equal(c.Tower.heroEventInfo(), null);
  }
  return c.Tower._debugRun('endless');
}
function profile(c) {
  const result = c.TowerHero.create({ picks: PICKS });
  assert.equal(result.ok, true, result.msg);
  return result.hero;
}

// DOM primitives only: real classic-ui creates, queries and wires every page and catalog.
function modernUi(c) {
  const dataKey = key => key.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
  class Node {
    constructor(tag) {
      this.tagName = tag; this.nodeType = tag === '#text' ? 3 : 1; this.children = []; this.attrs = {};
      this.dataset = {}; this.style = { setProperty() {} }; this.className = ''; this._text = ''; this.listeners = {}; this.disabled = false;
      this.classList = { contains: x => this.className.split(/\s+/).includes(x),
        add: (...xs) => { this.className = [...new Set(this.className.split(/\s+/).concat(xs))].join(' ').trim(); },
        remove: (...xs) => { this.className = this.className.split(/\s+/).filter(x => !xs.includes(x)).join(' '); },
        toggle: (x, on) => this.classList[on == null ? (this.classList.contains(x) ? 'remove' : 'add') : on ? 'add' : 'remove'](x) };
    }
    get isConnected() { return this.tagName === 'html' || !!this.parentNode?.isConnected; }
    appendChild(n) { n.remove(); this.children.push(n); n.parentNode = this; return n; }
    remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(n => n !== this); this.parentNode = null; }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); if (k.startsWith('data-')) this.dataset[dataKey(k)] = String(v); if (k === 'disabled') this.disabled = true; }
    getAttribute(k) { return k === 'class' ? this.className : k.startsWith('data-') ? this.dataset[dataKey(k)] : this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; if (k === 'disabled') this.disabled = false; }
    set textContent(v) { this.children = []; this._text = String(v); }
    get textContent() { return this._text + this.children.map(n => n.textContent).join(''); }
    set innerHTML(html) {
      this.children = []; this._text = ''; this.markup = String(html); const stack = [this];
      for (const token of String(html).match(/<[^>]+>|[^<]+/g) || []) {
        if (token.startsWith('</')) { stack.pop(); continue; }
        if (token.startsWith('<')) {
          const hit = /^<([\w-]+)([^>]*)>/.exec(token); if (!hit) continue;
          const n = new Node(hit[1]);
          for (const a of hit[2].matchAll(/([^\s=/>]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) n.setAttribute(a[1], a[2] ?? a[3] ?? a[4] ?? '');
          stack[stack.length - 1].appendChild(n);
          if (!/^(img|input|br|hr|link|meta)$/.test(n.tagName) && !token.endsWith('/>')) stack.push(n);
        } else { const n = new Node('#text'); n._text = token; stack[stack.length - 1].appendChild(n); }
      }
    }
    get innerHTML() { return this.markup || ''; }
    matches(selector) {
      const parts = selector.trim().split(/\s+/).filter(x => x !== '>');
      const one = (n, s) => n?.nodeType === 1 && (!/^[\w-]+/.test(s) || n.tagName === s.match(/^[\w-]+/)[0]) &&
        [...s.matchAll(/\.([\w-]+)/g)].every(m => n.classList.contains(m[1])) &&
        [...s.matchAll(/#([\w-]+)/g)].every(m => n.getAttribute('id') === m[1]) &&
        [...s.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)].every(m => m[2] == null ? n.getAttribute(m[1]) != null : n.getAttribute(m[1]) === m[2]);
      if (!one(this, parts.pop())) return false;
      let at = this.parentNode;
      while (parts.length) { const part = parts.pop(); while (at && !one(at, part)) at = at.parentNode; if (!at) return false; at = at.parentNode; }
      return true;
    }
    querySelectorAll(s) { const out = []; const visit = n => { for (const ch of n.children) { if (s.split(',').some(x => ch.matches(x))) out.push(ch); visit(ch); } }; visit(this); return out; }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    closest(s) { for (let n = this; n; n = n.parentNode) if (n.matches(s)) return n; return null; }
    contains(n) { return n === this || this.children.some(ch => ch.contains(n)); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    focus() {}
    insertAdjacentHTML(where, html) { const box = new Node('div'); box.innerHTML = html; for (const n of [...box.children]) this.appendChild(n); }
    getContext() { return null; }
    click() { if (this.disabled) return; const e = { target: this, preventDefault() {}, stopPropagation() {} }; if (this.onclick) this.onclick(e); for (const fn of this.listeners.click || []) fn(e); }
  }
  const root = new Node('html'), body = root.appendChild(new Node('body')), ui = body.appendChild(new Node('div')); ui.setAttribute('id', 'ui');
  c.document = { documentElement: root, body, head: new Node('head'), createElement: tag => new Node(tag), querySelector: s => root.querySelector(s), querySelectorAll: s => root.querySelectorAll(s), addEventListener() {}, readyState: 'complete' };
  c.Image = class { constructor() { this.complete = false; } addEventListener() {} }; c.setTimeout = () => 0; c.clearTimeout = () => {};
  c.State.setSettings({ uiMode: 'modern' });
  for (const file of ['js/ui-base.js', 'js/classic-ui.js', 'js/tower-ui.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), c, { filename: file });
  return { ui, find: s => ui.querySelector(s), click: s => { const n = ui.querySelector(s); assert.ok(n, s); n.click(); } };
}

test('勇者只带所选的三个5级武技和外观，账号成长与消耗品不进入战斗', () => {
  const { c } = setup(), s = c.State.state();
  Object.assign(s, { power: 5000, agility: 4000, speed: 3000, maxHp: 8000,
    weapons: ['2:15'], skills: ['1:15'], gears: [{ key: 'account', id: 207, used: true, ext: [] }] });
  s.propsStates = { 3: 5, 4: 5, 5: 5 };
  s.hatchPoint = 200;
  const pet = c.State.hatchPet(); assert.equal(pet.ok, true);
  s.petsTeam = [pet.pet.key];
  const account = () => JSON.stringify([s.weapons, s.skills, s.gears, s.propsStates, s.pets, s.petsTeam]);
  const before = account(), run = start(c), next = c.Tower.nextBattle('endless');
  assert.equal(next.ok, true, next.msg);
  assert.ok(next.fighter, '勇者模式应提供独立的玩家战斗体');
  const fighter = next.fighter;
  assert.deepEqual([fighter.power, fighter.agility, fighter.speed, fighter.maxHp], [65, 65, 65, 800]);
  assert.deepEqual([...fighter.weapons, ...fighter.skills].map(it => it.level), [5, 5, 5]);
  assert.equal(count(run.hero), 3);
  assert.deepEqual(plain(fighter.gears.map(it => it.id)), [203]);
  assert.equal(fighter.pets.length, 0);
  assert.deepEqual(plain(fighter.effects), {});
  assert.equal(account(), before, '独立勇者战斗不能修改账号武技、装备、药剂或幻兽');
});

test('勇者目录不受角色学习等级限制，保留幸运一击和致命反击', () => {
  const { c } = setup(), H = c.TowerHero;
  const skills = H.catalog().filter((it) => it.kind === 'skill');
  assert.deepEqual(plain(skills.slice(-2).map((it) => it.id)), [23, 24], '技能目录末尾必须保留幸运一击和致命反击');
  const created = H.create({ picks: [{ kind: 'skill', id: 23 }, { kind: 'skill', id: 24 }, { kind: 'weapon', id: 1 }] });
  assert.equal(created.ok, true, created.msg);
  assert.deepEqual(plain(H.normalize(created.hero).skills), ['23:5', '24:5'], '读档规范化不能移除已掌握技能');
});

test('勇者普通升级失败每次增加3个百分点，成功清保底，真级维持固定概率', () => {
  const { c } = setup(), h = profile(c), H = c.TowerHero;
  // Exact boundary draws: 60% fails at .60, then the accumulated 63% succeeds at .629.
  const failed = H.upgrade(h, 'w:1', { rng: () => 0.60 });
  assert.equal(failed.success, false);
  assert.equal(failed.level, 5);
  const info = H.upgradeInfoOf(h, 'w:1');
  assert.equal(info.fails, 1, '详情要读到这次失败');
  assert.equal(info.rate, 63, '失败一次后下一级成功率是 63%');
  const passed = H.upgrade(h, 'w:1', { rng: () => 0.629 });
  assert.equal(passed.rate, 63);
  assert.equal(passed.level, 6);
  assert.equal(h.upgradeFails.w1, undefined);
  h.weapons = ['1:11']; h.upgradeFails.w1 = 20;
  const trueFailed = H.upgrade(h, 'w:1', { rng: () => 0.08 });
  assert.equal(trueFailed.rate, 8);
  assert.equal(trueFailed.success, false);
  assert.equal(h.upgradeFails.w1, undefined);
  assert.equal(H.upgrade(h, 'w:1', { rng: () => 0.079 }).level, 12);
});

test('普通学习在24个武技停止，特殊学习仍可突破上限', () => {
  const { c } = setup(), h = profile(c), H = c.TowerHero;
  for (let n = count(h); n < 24; n++) assert.equal(H.learn(h, { rng: () => 0 }).ok, true);
  const blocked = H.learn(h, { rng: () => 0 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.atCap, true);
  assert.equal(count(h), 24);
  const special = H.learn(h, { special: true, rng: () => 0 });
  assert.equal(special.ok, true);
  assert.equal(count(h), 25);
});

test('战后成长只结算一次，读档保留勇者，铸币重试退回战前成长', () => {
  const { c, store } = setup();
  const run = start(c); run.retryToken = 2; run.hpAbs = 90; run.carry = 0.1;
  assert.equal(c.Tower.debugGrantBuff('C16').ok, true);
  const next = c.Tower.nextBattle('endless');
  assert.equal(next.ok, true, next.msg);
  assert.equal(next.fighter.hp, 130, '800上限的5%开战治疗应只回复40点');
  assert.equal(run.retrySnap.hpAbs, 90, '重试快照必须保留开战治疗前的残血');
  assert.equal(c.Tower.reportBattle('endless', next.token, true, 800, 800).ok, true);
  const hero = plain(c.Tower._debugRun('endless').hero);
  assert.equal(hero.wins, 1);
  assert.equal(c.Tower.reportBattle('endless', next.token, true, 800, 800).ok, false);
  assert.deepEqual(plain(c.Tower._debugRun('endless').hero), hero);
  c.State.save();
  const loaded = setup(store, true).c;
  assert.deepEqual(plain(loaded.Tower._debugRun('endless').hero), hero);
  assert.equal(loaded.Tower.retryBattle().ok, true);
  assert.equal(loaded.Tower._debugRun('endless').hero.wins, 0);
  assert.equal(loaded.Tower._debugRun('endless').hpAbs, 90);
  const retry = loaded.Tower.nextBattle('endless');
  assert.equal(retry.ok, true, retry.msg);
  assert.equal(retry.fighter.hp, 130, '读档重试仍从90治疗到130，不能叠成170');
  assert.equal(loaded.Tower.reportBattle('endless', retry.token, false, 0, 800).retryable, true);
  assert.equal(loaded.Tower.retryBattle().ok, true);
  assert.equal(loaded.Tower._debugRun('endless').hpAbs, 90);
  const again = loaded.Tower.nextBattle('endless');
  assert.equal(again.ok, true, again.msg);
  assert.equal(again.fighter.hp, 130, '战败重试也只结算一次开战治疗');
  assert.equal(loaded.Tower.reportBattle('endless', again.token, true, 800, 800).ok, true);
  assert.equal(loaded.Tower._debugRun('endless').hero.wins, 1);
});

test('塔内武技强化和特殊领悟只作用于本局勇者，不写回账号', () => {
  const { c } = setup(), s = c.State.state();
  s.weapons = ['1:5']; s.skills = ['1:10'];
  const before = JSON.stringify([s.weapons, s.skills]), run = start(c);
  run.hero.weapons = ['2:5'];
  assert.equal(c.Tower.debugGrantBuff('C32').ok, true);
  assert.deepEqual(plain(c.Tower.pickCandidates('weapon').map(it => it.id)), [2]);
  assert.equal(c.Tower.applyPickBuff('weapon', 2).ok, true);
  assert.equal(c.Tower.debugGrantBuff('C33').ok, true);
  assert.equal(c.Tower.applyPickBuff('skill', 14).ok, true);
  assert.equal(c.Tower._debugRun('endless').hero.skills.some(it => /^14:/.test(it)), true);
  assert.equal(JSON.stringify([s.weapons, s.skills]), before);
});

test('勇者专属货品真实扣费生效，剧情之剑唯一且在镜复制完成后克制敌人', () => {
  const { c: normal } = setup(), ordinary = start(normal, false);
  for (const id of ['HS01', 'HS02', 'HS03', 'HS04', 'HB01']) {
    assert.equal(normal.Tower.poolFilterOf(ordinary, normal.TowerData.BUFF_BY_ID[id]), false);
  }
  const { c } = setup(), run = start(c), T = c.Tower, H = c.TowerHero;
  run.coins = 500; run.phase = 'shop';
  run.shop = { layer: 1, rest: true, slots: [{ id: 'HS03', sold: false, price: 60 }] };
  const beforeW1 = Number(run.hero.weapons.find(it => it.startsWith('1:')).split(':')[1]);
  const expectedW1 = Math.min(15, beforeW1 + 5);
  const training = T.buyShopSlot(0, undefined, { heroChoice: { ref: 'w:1' } });
  assert.equal(training.ok, true, training.msg);
  assert.ok(training.price > 0);
  assert.equal(run.coins, 500 - training.price);
  assert.equal(Number(run.hero.weapons.find(it => it.startsWith('1:')).split(':')[1]), expectedW1,
    'HS03 应把选定武技提高5级（封顶真5）');
  assert.ok(beforeW1 < 15);
  /* HS02：自选遗忘 + 自选学习，新武技继承旧等级；不改变总数。 */
  const beforeCount = count(run.hero);
  // 第一件 HS03 已经买掉；重新放一件 HS02 到货架
  run.phase = 'shop';
  run.shop = { layer: 1, rest: true, slots: [{ id: 'HS02', sold: false, price: 60 }] };
  const swap = T.buyShopSlot(0, undefined, { heroChoice: { forgetRef: 'w:1', learnRef: 'w:2' } });
  assert.equal(swap.ok, true, swap.msg);
  assert.equal(count(run.hero), beforeCount, 'HS02 不改变武技总数');
  assert.equal(run.hero.weapons.some(it => it.startsWith('1:')), false, '被遗忘的武器应移除');
  assert.equal(run.hero.weapons.find(it => it.startsWith('2:')), '2:' + expectedW1, '新武器继承被遗忘武器的等级');
  for (let n = H.cappedCount(run.hero); n < 24; n++) assert.equal(H.learn(run.hero, { rng: () => 0 }).ok, true);
  const refs = () => [...run.hero.weapons.map(it => 'w:' + it), ...run.hero.skills.map(it => 's:' + it)];
  const known = new Set(refs());
  run.retryToken = 3;
  run.shop = { mint: true, layer: 1, slots: [{ id: 'HS04', sold: false }] };
  const secret = T.buyMintSlot(0);
  assert.equal(secret.ok, true, secret.msg);
  assert.equal(run.retryToken, 0);
  assert.equal(count(run.hero), 25);
  assert.equal(H.cappedCount(run.hero), 24, 'HS04 学会的武技不占普通 24 项上限');
  assert.equal(H.uncappedCount(run.hero), 1);
  assert.deepEqual(refs().filter(it => !known.has(it)).map(it => Number(it.split(':')[2])), [5]);
  assert.equal(T.buffWeightOf(run, 'HS04'), 0.5, 'HS04 每获得一次，动态权重按 0.5^n 减半');
  /* 【渴血之剑】默认 / 勇者模式都可获得；只有最终形态（王者之剑）才克制镜之魔王。 */
  const granted = T.debugGrantBuff('HB01');
  assert.equal(granted.ok, true, '渴血之剑应当能放进限次区');
  const bladeRow = run.limited.find(it => it.id === 'HB01');
  assert.ok(bladeRow && !run.permanent.some(it => it.id === 'HB01'), '剑在限次区，不在永久区');
  bladeRow.id = 'HB04'; bladeRow.stacks = 2; bladeRow.uses = -1; bladeRow.on = true;
  const mirror = (bladeOn) => {
    const probe = plain(run);
    /* 用普通巡逻层（x00=false）：不经过「上交增益」那一段，复制面板 = 削减前定格，
     * 这样可以直接验破镜比例；x00 的额外加成不混进这条断言。 */
    Object.assign(probe, { layer: 45, idx: 0, phase: null, choices: null, shop: null,
      plan: [{ kind: 'patrol', id: 'patrol', x00: false }] });
    const row = (probe.limited || []).find(it => it.id === 'HB04');
    if (row) row.on = !!bladeOn;
    const next = T.nextBattle('endless', probe);
    assert.equal(next.ok, true, next.msg);
    const me = H.fighter(probe.hero);
    next.adjustMe(me);
    return { foe: next.foe, me: me };
  };
  const without = mirror(false), withKing = mirror(true);
  /* 2026-11-05 口径：破镜削减按成长层数在 ×1 与 ×5 之间线性插值
   * 力量 15%→20%、生命上限 20%→30%；2 层是 16.25% / 22.5%。
   * 魔王会连玩家面板一起复制，`copiedFromPlayer` 是复制后、削减前的定格值 ——
   * 用它算削减，避免把「王者之剑自身的力量加成被一起复制」混进断镜比例。 */
  const B = c.TowerData.BLADE;
  const cutT = (2 - 1) / (B.maxStacks - 1);
  const powerCut = B.mirrorPowerCut + (B.mirrorPowerCutMax - B.mirrorPowerCut) * cutT;
  const hpCut = B.mirrorHpCut + (B.mirrorHpCutMax - B.mirrorHpCut) * cutT;
  assert.equal(T.bladeInfoOf().powerCut, powerCut, '王者之剑 2 层破镜力量削减：' + JSON.stringify(T.bladeInfoOf()));
  assert.equal(without.foe.heroCounter, undefined, '关掉王者之剑就没有断镜标记');
  assert.ok(withKing.foe.heroCounter, '王者之剑应给魔王打上断镜标记：' + withKing.foe.heroCounter);
  assert.equal(withKing.foe.power, Math.round(withKing.foe.copiedFromPlayer.power * (1 - powerCut)),
    '2 层王者之剑：复制面板力量再 −16.25%');
  assert.equal(withKing.foe.maxHp, Math.round(withKing.foe.copiedFromPlayer.maxHp * (1 - hpCut)),
    '2 层王者之剑：复制面板生命上限再 −22.5%');
});

test('勇者铸币修炼：必定 +1~3 级，升 1/2/3 级权重 3/2/1', () => {
  const { c } = setup(), T = c.Tower, H = c.TowerHero;
  const run = start(c);
  assert.equal(run.coins, 0, '开局不再送 60 试炼币');
  assert.equal(T.heroEventInfo(), null, '开局不再有 departure 际遇');
  const learned = H.learn(run.hero, { rng: () => 0.99 });
  assert.equal(learned.ok, true, learned.msg);
  assert.equal(learned.level, 5, '所有新习得武技都是 5 级');
  const weaponOf = () => Number(run.hero.weapons.find(it => it.startsWith('1:')).split(':')[1]);
  const table = [1, 1, 1, 2, 2, 3];
  // 固定流覆盖概率范围：0.99/0.5→+3、0.4/0.334→+2、0.01/0.0→+1
  for (const r of [0.99, 0.5, 0.4, 0.334, 0.01, 0.0]) {
    run.retryToken = 3;
    const before = weaponOf();
    vm.runInContext('Math.random = () => ' + r + ';', c);
    const trained = T.coinTrainHero('w:1');
    assert.equal(trained.ok, true, trained.msg);
    const gain = weaponOf() - before;
    const expected = table[Math.floor(r * 6)];
    assert.equal(gain, expected, 'r=' + r + ' 应 +' + expected + ' 级，实际 +' + gain);
    assert.equal(run.retryToken, 2, '铸币修炼消耗 1 枚铸币');
  }

  /* 渴血之剑：拿到后每赢一场扣 1 次并要求献祭；献祭让它成长一层。 */
  assert.equal(T.debugGrantBuff('HB01').ok, true);
  assert.equal(T.debugGrantBuff('C57').ok, true, '准备一件史诗限次祭品');
  const blade = run.limited.find(it => it.id === 'HB01');
  assert.ok(blade, '剑在限次区');
  assert.equal(blade.uses, 8, '初始限次 8 场');
  run.plan = [{ kind: 'hero', anim: 'tl' }]; run.idx = 0; run.choices = null; run.phase = null;
  delete run.attempt; run.finished = null;
  const next = T.nextBattle('endless');
  assert.equal(next.ok, true, next.msg);
  const won = T.reportBattle('endless', next.token, true, 800, 800);
  assert.equal(won.ok, true, won.msg);
  const bladeLive = run.limited.find(it => it.id === 'HB01');
  assert.ok(bladeLive, '战斗后剑仍在限次区');
  assert.equal(bladeLive.uses, 7, '赢一场扣 1 次');
  assert.equal(run.bladeSacrificePending, true, '战斗后必须献祭');
  const cands = T.bladeSacrificeCandidates().list;
  const offering = cands.find((it) => it.id === 'C57');
  assert.ok(offering, '史诗限次 C57 应当进献祭候选：' + JSON.stringify(cands.map((x) => x.id)));
  const sac = T.sacrificeBlade(offering.ref);
  assert.equal(sac.ok, true, sac.msg);
  const bladeAfterSac = run.limited.find(it => it.id === 'HB01');
  assert.equal(bladeAfterSac.stacks, 2, '献祭后成长 ×2');
  assert.equal(run.limited.some((it) => it.id === 'C57'), false, 'C57 被吃掉');
  assert.equal(T.heroBladeOf(run).stacks, 2);

  /* 照影之境只清旧构筑：剑（限次区）与成长层数必须保留。 */
  run.layer = 100; run.phase = 'mirror'; run.mirrorTaken = 100;
  run.plan = [{ kind: 'patrol', id: 'patrol', _layer: 100, _salt: run.salt, x00: true, audience: 'king' }];
  run.idx = 0; run.choices = null; run.finished = null;
  run.permanent.unshift({ id: c.TowerData.MIRROR.id, stacks: 1, uid: 9002, at: 9002 });
  const mirror = T.enterMirrorWorld();
  assert.equal(mirror.ok, true, mirror.msg);
  const kept = run.limited.find(it => it.id === 'HB01');
  assert.ok(kept, '照影之境不能吞掉渴血之剑');
  assert.equal(kept.stacks, 2, '照影之境保留献祭成长层数');
  assert.equal(T.heroBladeOf(run).stacks, 2);
  assert.equal(run.layer, 101);
});

test('渴血之剑可以献祭 10 级以上武技：本局移除并永久拉黑', () => {
  const { c } = setup();
  const T = c.Tower, H = c.TowerHero;
  const run = start(c);
  assert.equal(T.debugGrantBuff('HB01').ok, true, '先拿到渴血之剑');
  assert.equal(T.debugGrantBuff('C57').ok, true, '再准备一件普通祭品，保证献祭窗会打开');
  /* 7 号练到真2（12 级），9 号仍是 5 级 —— 只有 10 级以上的才进候选。 */
  run.hero.skills = run.hero.skills.map((s) => (s.startsWith('7:') ? '7:12' : s));
  run.bladeSacrificePending = true;
  const got = T.bladeSacrificeCandidates();
  assert.ok(got.list.some((it) => it.id === 'C57'), '增益候选照旧');
  const skill = (got.skills || []).find((it) => it.id === 7);
  assert.ok(skill, '10 级以上武技要进献祭候选：' + JSON.stringify(got.skills));
  assert.ok(!(got.skills || []).some((it) => it.id === 9), '5 级武技不能献祭');
  const sac = T.sacrificeBlade(skill.ref);
  assert.equal(sac.ok, true, sac.msg);
  assert.ok(!run.hero.skills.some((s) => s.startsWith('7:')), '武技要从勇者身上移除');
  assert.equal(H.isBannedSkill(run.hero, 7), true, '本局永久拉黑');
  assert.equal(run.limited.find((it) => it.id === 'HB01').stacks, 2, '剑照常成长一层');
  assert.ok(!H.learnPool(run.hero).some((it) => it.kind === 'skill' && it.id === 7), '可学习池不再包含它');
  assert.equal(H.learn(run.hero, { learnRef: 's:7' }).ok, false, '不能再点名领悟');
  assert.equal(H.replace(run.hero, 's:9', { learnRef: 's:7' }).ok, false, '换招也不能把它换回来');
  assert.ok(H.normalize(plain(run.hero)).bannedSkills.includes(7), '存读档后拉黑名单还在');
  run.hero.weapons = ['1:12'];
  run.bladeSacrificePending = true;
  const weapon = T.bladeSacrificeCandidates().skills.find((it) => it.kind === 'weapon' && it.id === 1);
  assert.ok(weapon, '10 级以上武器应出现在献祭候选');
  assert.equal(T.sacrificeBlade(weapon.ref).ok, true);
  assert.ok(!run.hero.weapons.some((s) => s.startsWith('1:')));
  assert.ok(H.normalize(plain(run.hero)).bannedWeapons.includes(1));
  assert.equal(H.learn(run.hero, { learnRef: 'w:1' }).ok, false);
  assert.equal(H.replace(run.hero, 's:9', { learnRef: 'w:1' }).ok, false);
  /* 只剩武技可献祭时，剑也会讨食（以前直接自动挨饿）；玩家可以选「让它挨饿」走老路。 */
  run.limited = run.limited.filter((it) => it.id === 'HB01');
  run.hero.weapons = ['1:5'];
  run.hero.skills = ['9:12'];
  run.plan = [{ kind: 'hero', anim: 'tl' }]; run.idx = 0; run.choices = null; run.phase = null;
  delete run.attempt; run.finished = null;
  const nx = T.nextBattle('endless');
  assert.equal(nx.ok, true, nx.msg);
  const won = T.reportBattle('endless', nx.token, true, 800, 800);
  assert.equal(won.ok, true, won.msg);
  assert.equal(run.bladeSacrificePending, true, '只有武技可喂时也要挂献祭标记');
  const onlySkill = T.bladeSacrificeCandidates();
  assert.equal(onlySkill.list.length, 0, '没有增益祭品');
  assert.ok(onlySkill.skills.some((it) => it.id === 9), '9 号武技可献祭');
  const starved = T.sacrificeBlade(null);
  assert.equal(starved.ok, true, starved.msg);
  assert.equal(starved.starved, true, '选择不给 → 走挨饿');
  /* 最后一招不能献祭：normalize 会把 0 件武技的勇者判成无效档。 */
  run.hero.weapons = [];
  run.hero.skills = ['9:12'];
  assert.equal(H.forgetSkill(run.hero, 9).ok, false, '至少要留下一件武器或武技');
});

test('血牙·狂噬带装死技能（濒死保留 1 点生命）', () => {
  const { c } = setup();
  const def = c.TowerData.TRIAL_BY_ID.bloodfang;
  assert.ok(def, '血牙·狂噬应当仍在试炼/精英池');
  assert.ok(def.skills.some((s) => Number(s.id) === 6), '血牙·狂噬要带技能 6 装死');
  assert.match(def.mechDesc, /装死/, '题面要提示装死');
});

test('勇者每通过 5 层：生命上限 +50、回复 50、力敏速 +5', () => {
  const { c, store } = setup();
  const run = start(c);
  c.Tower._debugSetEndlessLayer(5);
  const r0 = c.Tower._debugRun('endless');
  const before = c.TowerHero.fighter(r0.hero);
  let rw = null;
  for (let n = 0; n < 8 && !(rw && rw.heroLayerBonus); n++) {
    const live = c.Tower._debugRun('endless');
    live.choices = null; live.phase = null; live.finished = null;
    const nx = c.Tower.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能开第 5 层下一场：' + ((nx && nx.msg) || ''));
    rw = c.Tower.reportBattle('endless', nx.token, true, 1, null);
    assert.ok(rw && rw.ok !== false, '第 5 层战斗应当结算：' + ((rw && rw.msg) || ''));
  }
  assert.deepEqual(plain(rw.heroLayerBonus), { layer: 5, maxHp: 50, heal: 50, power: 5, agility: 5, speed: 5 });
  const live = c.Tower._debugRun('endless');
  const after = c.TowerHero.fighter(live.hero);
  assert.deepEqual(plain(live.hero.towerBonus), { power: 5, agility: 5, speed: 5, maxHp: 50 });
  assert.equal(after.power, before.power + 5, '力量 +5');
  assert.equal(after.agility, before.agility + 5, '敏捷 +5');
  assert.equal(after.speed, before.speed + 5, '速度 +5');
  assert.equal(after.maxHp, before.maxHp + 50, '生命上限 +50');
  assert.ok(live.hpAbs >= 51, '过层时回复 50 点（此前血量 1）');
  c.State.save();
  const loaded = setup(store, true).c;
  assert.deepEqual(plain(loaded.Tower._debugRun('endless').hero.towerBonus), { power: 5, agility: 5, speed: 5, maxHp: 50 },
    '每 5 层成长要读档保留');
});

test('勇者每场胜利后按休息期血量上限的 5% 回血', () => {
  const { c } = setup();
  start(c);
  const nx = c.Tower.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应当能开第一场：' + ((nx && nx.msg) || ''));
  const rw = c.Tower.reportBattle('endless', nx.token, true, 1, null);
  assert.ok(rw && rw.ok !== false, '第一场应当结算：' + ((rw && rw.msg) || ''));
  const info = c.Tower.endlessInfo();
  const restMax = Math.max(1, Number(info.run.curMaxHp) || 1);
  const expected = Math.max(1, Math.round(restMax * 0.05));
  assert.equal(rw.heroRestHeal, expected, '休息回血 = 休息期上限的 5%');
  assert.ok(info.run.hpAbs >= 1 + expected, '战后血量至少 = 本场剩余 1 + 休息回血');
});

test('勇者剧本第 1~5 层在通用 5% 之外再降 10%，第 6 层恢复原曲线', () => {
  const { c } = setup();
  start(c);
  const check = (layer) => {
    c.Tower._debugSetEndlessLayer(layer);
    const run = c.Tower._debugRun('endless');
    run.choices = null; run.phase = null; run.finished = null;
    const nx = c.Tower.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, layer + ' 层应当能开战：' + ((nx && nx.msg) || ''));
    const isLast = run.idx === run.plan.length - 1;
    const raw = c.Tower.buildFoeOf('endless', run.layer, run.plan[run.idx], run.salt, isLast).foe;
    /* 先落勇者 10%，再乘通用 5%；两段各自取整（与 nextBattle 同序）。 */
    const scaled = (value) => {
      let out = Math.max(1, Math.round(Number(value) || 1));
      if (layer <= 5) out = Math.max(1, Math.round(out * 0.9));
      if (layer <= 5) out = Math.max(1, Math.round(out * 0.95));
      return out;
    };
    for (const key of ['power', 'agility', 'speed', 'hp']) {
      assert.equal(nx.foe[key], scaled(raw[key]),
        layer + ' 层 ' + key + ' 应当先 ×0.9 再 ×0.95');
    }
    /* 只是看预告，不能把这一场留成“进行中”，否则下一层开不了战。 */
    c.Tower.interruptBattle('endless', nx.token);
  };
  check(1); check(5); check(6);
});

test('经典无尽塔第 1~5 层敌方属性降 5%，第 6 层恢复原曲线', () => {
  const { c } = setup();
  start(c, false);
  const check = (layer) => {
    c.Tower._debugSetEndlessLayer(layer);
    const run = c.Tower._debugRun('endless');
    run.choices = null; run.phase = null; run.finished = null;
    const nx = c.Tower.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, layer + ' 层应当能开战：' + ((nx && nx.msg) || ''));
    const isLast = run.idx === run.plan.length - 1;
    const raw = c.Tower.buildFoeOf('endless', run.layer, run.plan[run.idx], run.salt, isLast).foe;
    const scaled = (value) => {
      const out = Math.max(1, Math.round(Number(value) || 1));
      return layer <= 5 ? Math.max(1, Math.round(out * 0.95)) : out;
    };
    for (const key of ['power', 'agility', 'speed', 'hp']) {
      assert.equal(nx.foe[key], scaled(raw[key]),
        layer + ' 层 ' + key + ' 应当按 0.95 缩放');
    }
    /* 只是看预告，不能把这一场留成“进行中”，否则下一层开不了战。 */
    c.Tower.interruptBattle('endless', nx.token);
  };
  check(1); check(5); check(6);
});

test('巡视魔王每个 10 层区块只刷新一次：击败后时间回廊重开本层不再出现', () => {
  const { c, store } = setup();
  c.Tower._debugSetNoMintShop(true);
  start(c, false);
  const findPatrol = (ctx, positive) => {
    for (let L = 41; L <= 99; L++) {
      ctx.Tower._debugSetEndlessLayer(L);
      const r = ctx.Tower._debugRun('endless');
      const at = r.plan.findIndex((e) => e && e.kind === 'patrol' && !e.x00);
      if (at >= 0 && (!positive || at > 0)) return { layer: L, idx: at };
    }
    return null;
  };
  const winNext = (ctx) => {
    const r = ctx.Tower._debugRun('endless');
    r.choices = null; r.phase = null; r.finished = null;
    const nx = ctx.Tower.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能开下一场：' + ((nx && nx.msg) || ''));
    return ctx.Tower.reportBattle('endless', nx.token, true, 1, null);
  };

  /* A. 还没打赢巡视魔王就用时间回廊：它必须还在（不能说这个区块已经刷过了）。 */
  let hit = findPatrol(c, true);
  assert.ok(hit, '应当能找到一个非第一场的巡视层');
  assert.equal(c.Tower.debugGrantBuff('E15').ok, true);
  let rw = winNext(c);
  let run = c.Tower._debugRun('endless');
  assert.equal(rw.layerRestart.layer, hit.layer);
  assert.equal(rw.layerRestart.patrolSkipped, false);
  assert.equal(run.patrolDoneWins, 0);
  assert.ok(run.plan.some((e) => e && e.kind === 'patrol' && !e.x00),
    '没打魔王就重开，这一层的巡视魔王不能被吞掉');

  /* B. 打赢巡视魔王后再用时间回廊：同一个 10 层区块不再刷新魔王。 */
  c.Tower.abandon('endless');
  assert.equal(c.Tower.startEndlessRun().ok, true);
  hit = findPatrol(c, false);
  assert.ok(hit, '应当能找到巡视层');
  for (let i = 0; i < hit.idx; i++) winNext(c);
  let nx = c.Tower.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应当能开巡视那场：' + ((nx && nx.msg) || ''));
  assert.equal(nx.foe.patrol, true);
  assert.equal(c.Tower.debugGrantBuff('E15').ok, true);
  rw = c.Tower.reportBattle('endless', nx.token, true, 1, null);
  run = c.Tower._debugRun('endless');
  assert.ok(rw.layerRestart, '这一场应当触发时间回廊');
  assert.equal(rw.layerRestart.patrolSkipped, true, '回归层应当跳过巡视刷新');
  assert.equal(run.idx, 0, '回到本层第 1 场');
  assert.equal(run.patrolDoneWins, 1, '宏观计数记下这个区块已经用过一次');
  assert.ok(run.patrolDoneBlock > 0);
  assert.ok(!run.plan.some((e) => e && e.kind === 'patrol' && !e.x00),
    '同一个 10 层区块的巡视魔王不能再刷新');
  assert.ok(run.plan.length >= 4, '被替换的三侠 / 首领位要回到 plan 里，场数不变');

  /* 存档往返：计数与「不再刷新」的 plan 都要保留。 */
  c.State.save();
  const loaded = setup(store, true).c;
  loaded.Tower._debugSetNoMintShop(true);
  const lr = loaded.Tower._debugRun('endless');
  assert.equal(lr.patrolDoneWins, 1);
  assert.ok(!lr.plan.some((e) => e && e.kind === 'patrol' && !e.x00));

  /* C. 换到下一个 10 层区块：计数只属于旧区块，新区块的巡视魔王照常刷新。 */
  const later = findPatrol(loaded, true);
  assert.ok(later, '新区块应当也有巡视层');
  assert.equal(loaded.Tower.debugGrantBuff('E15').ok, true);
  const rwC = winNext(loaded);
  const runC = loaded.Tower._debugRun('endless');
  assert.equal(rwC.layerRestart.patrolSkipped, false, '新区块还没打赢巡视魔王');
  assert.ok(runC.plan.some((e) => e && e.kind === 'patrol' && !e.x00),
    '旧区块的计数不能吞掉新区块的巡视魔王');
});

/* 联机版只有经典界面（UIMODES=['classic']），下面 4 条现代外观池 / 贴图用例不适用；
 * 它们仍保留给单机版的现代界面回归，这里跳过而不是删掉。 */
test.skip('现代勇者状态与武技页使用局内等级，训练、外观和返回保留勇者回调', () => {
  const { c } = setup(), run = start(c), s = c.State.state();
  run.hero.weapons = ['1:12']; run.hero.skills = ['1:5']; run.hero.upgradeFails = { s1: 1 }; run.retryToken = 1;
  s.weapons = ['2:15']; s.skills = ['7:15']; s.goldPoint = 789;
  const account = () => JSON.stringify([s.goldPoint, s.weapons, s.skills, s.gears]);
  const before = account(), dom = modernUi(c), real = c.UI.classic.openHeroPage;
  let context, back = 0;
  c.UI.classic.openHeroPage = (hero, opts) => { context = hero; return real(hero, opts); };
  c.TowerUI.openHeroStatus();
  assert.deepEqual(plain(context.upgradeFails), { s1: 1 }, '勇者详情要带上本局失败计数');
  assert.ok(dom.find('.status-right')); assert.match(dom.find('.stat-strip').textContent, /800/);
  assert.equal(dom.find('[data-action="hero-train"]').textContent, '铸币修炼');
  /* 现代外观页直接走 onEquip（纸娃娃 + 6 格列表在 classic-ui 里），
   * 不走旧的 onGears 自绘层；全装备池是 GEAR_BASE 的原始 288 件去掉
   * 46/67、47/68 两组重复黑装后的 280 件；现代界面已不再有 outfit 图层，
   * 只保留能用原版矢量卡面画出来的装备，避免「选了却画不出来」。 */
  assert.equal(typeof context.onEquip, 'function');
  assert.equal(context.gearList.length, 184, '现代外观池只保留有现代外观贴图的 184 件');
  const blackRaccoon = context.gearList.find((g) => Number(g.id) === 237);
  assert.equal(blackRaccoon, undefined, 'q5 黑装浣熊头饰没有现代外观贴图，不进池子');
  assert.ok(context.gearList.every((g) => Number(g.id) < 213),
    'q5 黑装上位（213~264）没有现代外观贴图，现代池里不该出现');
  assert.ok(!context.gearList.some((g) => Number(g.id) === 189),
    '深海 / 机器猫这类没有任何现代贴图的套装当作不存在（不进外观池）');
  const equipped = context.onEquip([203, 0, 0, 0]);
  assert.equal(equipped.ok, true);
  assert.deepEqual(plain(run.hero.appearance.map(g => g.id)), [203]);
  /* 没有现代贴图的 q5 外观在现代模式会被 normalize 丢掉（详情 / 战斗都不画）；
   * 经典模式仍接受它（那边用自己的一套画稿）。 */
  const blackSaved = c.Tower.setHeroAppearance([{ id: 237, type: 0, ext: [] }]);
  assert.equal(blackSaved.ok, true, blackSaved.msg);
  assert.deepEqual(plain(blackSaved.appearance), [], '现代模式不接受没有现代贴图的外观件');
  context.onBack = () => { back++; c.UI.runAction('status'); };
  dom.click('[data-action="weapons"]');
  assert.match(dom.find('[data-item="1"]').textContent, /真2/);
  assert.equal(dom.find('[data-item="2"]').classList.contains('locked'), true);
  dom.click('[data-item="1"]');
  const detail = dom.find('.classic-modal-overlay');
  assert.ok(detail, '点击已掌握武技应当打开详情');
  assert.match(detail.textContent, /下一级成功率/, '详情要显示下一级成功率');
  assert.match(detail.textContent, /5%/, '真2（12级）的下一级固定成功率是 5%');
  assert.match(detail.textContent, /无法直接升级/, '勇者详情只读，不提供主动升级');
  assert.ok(!detail.querySelectorAll('button').some(n => /铸币修炼/.test(n.textContent)),
    '详情里不再放铸币修炼入口（修炼仍可从状态页按钮进入）');
  assert.deepEqual(plain(run.hero.weapons), ['1:12'], '查看详情不能改变本局武技等级');
  assert.equal(run.retryToken, 1, '查看详情不能扣铸币');
  const close = detail.querySelectorAll('button').find(n => /返回/.test(n.textContent));
  assert.ok(close, '详情要有返回键'); close.click();
  dom.click('[data-action="skills"]');
  assert.equal(dom.find('[data-item="7"]').classList.contains('locked'), true, '空技能表不能借用账号已学龟甲术');
  dom.click('[data-item="1"]');
  const skillDetail = dom.find('.classic-modal-overlay');
  assert.match(skillDetail.textContent, /63%/, '力王附体 5 级失败 1 次后，下一级成功率应为 63%（不是默认 60%）');
  assert.match(skillDetail.textContent, /失败 1 次/, '详情要标出失败保底次数');
  const closeSkill = skillDetail.querySelectorAll('button').find(n => /返回/.test(n.textContent));
  assert.ok(closeSkill, '技能详情要有返回键'); closeSkill.click();
  dom.click('[data-action="home"]'); assert.equal(back, 1);
  assert.ok(dom.find('[data-action="gears"]'), '退出勇者上下文后恢复普通状态页动作');
  assert.equal(account(), before, '勇者详情只读，不能扣账号金松果或修改账号武技装备');
});

test('现代勇者左下角立绘走现代图集，不再复用经典 7232', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/tower-ui.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /function paintHeroArtModern\(/, '现代立绘渲染器要存在');
  assert.match(src, /if \(isModernUi\(\) && window\.Engine[\s\S]{0,160}paintHeroArtModern\(/,
    '现代模式优先走现代战斗图集 + 装备图层的 canvas');
  assert.match(src, /Engine\.drawFrame\(ctx, frame, \{ sheets: sheets \}\)/,
    '现代立绘用 Engine 的待机帧与装备图层绘制');
  assert.match(src, /host\.appendChild\(canvas\)/, '现代立绘画进 canvas 后挂到勇者头像容器');
});

test.skip('勇者外观池把重复的黑狂战 / 黑怒战套合并，并排除没有现代贴图的套装', () => {
  const { c } = setup(); start(c);
  const dom = modernUi(c);
  const real = c.UI.classic.openHeroPage;
  let context;
  c.UI.classic.openHeroPage = (hero, opts) => { context = hero; return real(hero, opts); };
  c.TowerUI.openHeroStatus();
  assert.ok(context && Array.isArray(context.gearList), '外观页应当拿到 gearList');
  const countOf = (setId) => context.gearList.filter((g) => Number(g.setId) === setId).length;
  assert.equal(context.gearList.length, 184, '现代外观池只保留有现代外观贴图的 184 件');
  /* 黑狂战 / 黑怒战（46/47、67/68）在现代图集里没有对应套装序号（33~40），
   * 所以现代模式整套不出现；重复 id 的合并在经典模式那条池子里仍然生效。 */
  assert.equal(countOf(46), 0, '黑狂战没有现代贴图 → 现代外观池不出现');
  assert.equal(countOf(47), 0, '怒战没有现代贴图 → 现代外观池不出现');
  assert.equal(countOf(67) + countOf(68), 0, '67/68 这两套重复 id 不该再出现');
});

test.skip('现代勇者外观一套装备只有一张卡；经典仍按原版画稿差分', () => {
  const { c } = setup(); start(c);
  const dom = modernUi(c);
  const real = c.UI.classic.openHeroPage;
  let context;
  c.UI.classic.openHeroPage = (hero, opts) => { context = hero; return real(hero, opts); };
  c.TowerUI.openHeroStatus();
  const gearOf = (id) => context.gearList.find((g) => Number(g.id) === id);
  /* 现代模式没有外观差分：头 / 拳套 / 衣服 / 鞋子都只有一张卡。 */
  assert.deepEqual(plain(gearOf(21).tiers), [1], '现代蓝装头巾只有一张卡');
  assert.deepEqual(plain(gearOf(49).tiers), [1], '现代紫装头巾只有一张卡');
  assert.deepEqual(plain(gearOf(51).tiers), [1], '现代衣服只有一张卡');
  assert.deepEqual(plain(gearOf(201).tiers), [1], '现代狂战头只有一张卡');
  /* 即使外部传入第 3 档，现代模式也收成唯一的造型（不会多出同名卡）。 */
  const out = context.onEquip([{ id: 49, tier: 3 }, null, null, null]);
  assert.equal(out.ok, true, out && out.msg);
  const saved = plain(c.Tower._debugRun('endless').hero.appearance);
  assert.deepEqual(saved.map((g) => [g.id, g.tier]), [[49, 1]], '现代外观不保留差分档');

  /* 经典模式仍是原来的差分档：蓝 2 张、紫 3 张、单张画稿的套只有 1 张。 */
  c.State.setSettings({ uiMode: 'classic' });
  context = null;
  c.TowerUI.openHeroStatus();
  const classicGearOf = (id) => context.gearList.find((g) => Number(g.id) === id);
  assert.deepEqual(plain(classicGearOf(21).tiers), [1, 2], '经典蓝装格斗头巾（q2）有 2 张画稿');
  assert.deepEqual(plain(classicGearOf(49).tiers), [1, 2, 3], '经典紫装格斗头巾（q3）有 3 张画稿');
  assert.deepEqual(plain(classicGearOf(51).tiers), [1], '经典格斗服是衣服，不分档');
  assert.deepEqual(plain(classicGearOf(201).tiers), [1], '经典黑狂战头只有基础稿（硬加档会贴到空帧）');
  const classicOut = context.onEquip([{ id: 49, tier: 3 }, null, null, null]);
  assert.equal(classicOut.ok, true, classicOut && classicOut.msg);
  const classicSaved = plain(c.Tower._debugRun('endless').hero.appearance);
  assert.deepEqual(classicSaved.map((g) => [g.id, g.tier]), [[49, 3]], '经典差分档要随外观一起存进本局勇者');
  /* 用户 2026-10-28 口径：外观页**不再标档位数字** —— 同名差分卡直接同名显示（挑哪张看画稿/立绘）。
   * 断言先剥掉注释：上面这些说明里就写着 ②③，不剥会被自己的注释骗过。 */
  const bare = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  for (const file of ['js/tower-ui.js', 'js/classic-ui.js', 'js/ssfight/ui-status.js']) {
    assert.ok(!/②③/.test(bare(file)), file + ' 不应再输出档位角标');
  }
  assert.ok(!/\.hero-gear-tier\s*\{/.test(bare('css/tower.css')), '档位角标的样式应已删除');
});

test('爬塔中换外观只改本局勇者四部位，不碰账号装备并能读档保留', () => {
  const { c, store } = setup(), s = c.State.state();
  s.gears = [{ key: 'account', id: 207, used: true, ext: [] }];
  const run = start(c);
  const account = JSON.stringify(s.gears);
  const res = c.Tower.setHeroAppearance([{ id: 203, ext: [] }]);
  assert.equal(res.ok, true, res.msg);
  const appearance = plain(c.Tower._debugRun('endless').hero.appearance);
  assert.deepEqual(appearance.map(it => it.id), [203]);
  assert.deepEqual(appearance.map(it => it.type), [2]);
  assert.equal(JSON.stringify(s.gears), account, '外观装备不能写回账号装备栏');
  c.State.save();
  const loaded = setup(store, true).c;
  assert.deepEqual(plain(loaded.Tower._debugRun('endless').hero.appearance.map(it => it.id)), [203]);
  assert.equal(loaded.Tower.setHeroAppearance([{ id: 203, ext: [] }]).ok, true);
  assert.equal(run.hero.wins, 0);
});

test('勇者外观格走原版容器帧：深海/机器猫 q3 与普通黑装上位都有画稿，不再拼 PNG', () => {
  const { c } = setup();
  assert.equal(c.State.gearInst(189).quality, 3, '深海头饰 q3 应进字典');
  assert.equal(c.State.gearInst(213).quality, 5, '普通黑装上位 q5 应进字典');
  const src = fs.readFileSync(path.join(ROOT, 'js/tower-ui.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(/data-hero-gear-art/.test(src), '外观格要留矢量画稿挂点');
  assert.ok(/classicGearFrame\(\{ id: id, type: type, tier: tier/.test(src),
    '外观格帧号要走 classicGearFrame（和纸娃娃同一套）');
  assert.ok(!/images\/ui\/icons\/gear\/gear-' \+ iconId/.test(src), '外观格不能再用 PNG 缩略图');
  modernUi(c);
  c.State.setSettings({ uiMode: 'classic' });
  const picker = c.TowerUI._openHeroGearPicker({ slots: [] });
  assert.ok(picker, '外观装备层应能打开');
  const cards = picker.querySelectorAll('[data-hero-gear]');
  const arts = picker.querySelectorAll('[data-hero-gear-art]');
  assert.ok(cards.length >= 280, '外观池至少 280 件（288 件去掉重复黑狂战/怒战）');
  assert.equal(arts.length, cards.length, '每张外观卡都要有矢量画稿挂点');
  assert.ok(!/gear-\d+\.png/.test(picker.innerHTML), '外观层不能出现 PNG 缩略图');
  picker.parentNode.removeChild = () => {};
  c.document.removeEventListener = () => {};
  picker.__close();
});

test('勇者准备页换装按部位归位：同部位多选只保留一件，不会四格都穿同一部位', () => {
  const { c } = setup();
  modernUi(c);
  /* 模拟 ui-status 交回的**扁平外观列表**（空部位跳过、元素带 type）：
   * 四件全是手套（type=1），必须只落在手部一格；以前按下标映射会依次塞满头/手/身/脚。 */
  const allHands = c.TowerUI._heroAppearanceSlots([
    { id: 14, type: 1 }, { id: 26, type: 1 }, { id: 38, type: 1 }, { id: 50, type: 1 },
  ]);
  assert.deepEqual(plain(allHands.map((slot) => slot && slot.id)), [null, 14, null, null],
    '同部位多选只能保留第一件');
  /* 四部位各一件时仍按 type 归位（不是按传入顺序）。 */
  const mixed = c.TowerUI._heroAppearanceSlots([
    { id: 16, type: 3 }, { id: 13, type: 0 }, { id: 15, type: 2 }, { id: 14, type: 1 },
  ]);
  assert.deepEqual(plain(mixed.map((slot) => slot && slot.id)), [13, 14, 15, 16], '四部位按 type 归位');
  /* q5 黑装上位不在 gearMap 里（State.gearPart 返回 -1），手式按 GEAR_BASE 补真实部位。 */
  const q5 = c.TowerUI._heroAppearanceSlots([{ id: 237, type: -1 }]);
  assert.deepEqual(plain(q5.map((slot) => slot && slot.id)), [237, null, null, null], 'q5 黑装按 GEAR_BASE 归位');
});

test.skip('现代界面无贴图的装备当作不存在：橙装沿用紫装图、外观池与融合都把它排除', () => {
  const { c } = setup(); start(c);
  modernUi(c);   // 装上 UI.classic（现代界面）与 State
  const C = c.UI.classic;
  /* 橙装 / 黑装自己没有 PNG：沿用同名同部位、有图的那一件（正常梯度里就是它的紫装）。 */
  assert.equal(C.gearIconId({ id: 125, name: '格斗头巾', type: 0, quality: 4 }), 49, '橙装格斗头巾沿用紫装 49 的图');
  assert.equal(C.gearIconId({ id: 213, name: '格斗头巾', type: 0, quality: 5 }), 49, '黑装同理');
  assert.equal(C.gearIconId({ id: 205, name: '狂战头盔', type: 0, quality: 4 }), 201, '橙狂战沿用紫狂战 201');
  assert.equal(C.gearIconId({ id: 49, name: '格斗头巾', type: 0, quality: 3 }), 49, '自己有图就照旧用自己');
  assert.equal(C.gearIconId({ id: 177, name: '怒战头盔', type: 0, quality: 4 }), 0, '怒战没有任何紫装图');
  assert.equal(C.gearIconId({ id: 197, name: '深海头饰', type: 0, quality: 4 }), 0, '深海没有任何紫装图');
  assert.equal(C.gearHasArt({ id: 125 }), true, '只传 id 也能认出橙装有图');
  assert.equal(C.gearHasArt({ id: 177 }), false, '只传 id 也能认出怒战无图');
  assert.match(C.gearImg({ id: 125, name: '格斗头巾', type: 0, quality: 4 }), /gear-49\.png/, '橙装出图走紫装 PNG');
  assert.equal(C.gearImg({ id: 177, name: '怒战头盔', type: 0, quality: 4 }), '', '没有图的装备不出图');
  /* 现代外观池里不再出现这些装备（当作不存在）；有图的橙装仍在。 */
  const pick = (id) => C.gearIconId({ id: id }) > 0;
  for (const id of [177, 197, 209, 281]) assert.equal(pick(id), false, id + ' 不该有现代贴图');
  assert.equal(pick(125), true, '橙装有紫装图，仍算存在');
  /* 贴图覆盖范围写死在 GEAR_ICON_RANGES 里：必须和 images/ui/icons/gear/ 的实际文件一一对应
   *（换素材时同步改这里，别让「有图却判成没图 / 没图却去请求 404」）。 */
  const files = fs.readdirSync(path.join(ROOT, 'images/ui/icons/gear'))
    .map((f) => Number((/gear-(\d+)\.png/.exec(f) || [])[1])).filter(Boolean).sort((a, b) => a - b);
  const ids = [];
  for (const [a, b] of C.gearIconRanges) for (let i = a; i <= b; i++) ids.push(i);
  assert.deepEqual(ids, files, 'GEAR_ICON_RANGES 必须与 images/ui/icons/gear/ 完全一致');
  /* 不再借经典素材、也不做任何占位。 */
  for (const file of ['js/classic-ui.js', 'js/ssfight/ui-status.js']) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!/mountGearCard|gearArtFallback|gear-glyph/.test(src), file + ' 不应再借经典贴图 / 不做占位');
  }
  /* 「当作不存在」要覆盖所有现代界面入口：背包列表 / 出售页 / 融合材料与产物 / 外观池。 */
  const uiSrc = fs.readFileSync(path.join(ROOT, 'js/classic-ui.js'), 'utf8');
  assert.match(uiSrc, /gearsInDisplayOrder\(\)\.filter\(gearHasArt\)/, '我的装备列表要滤掉无贴图装备');
  assert.match(uiSrc, /State\.myGears\(\)\.slice\(\)\.reverse\(\)\.filter\(hasArt\)/, '出售页也要滤掉');
  const fusionSrc = fs.readFileSync(path.join(ROOT, 'js/classic-fusion.js'), 'utf8');
  assert.match(fusionSrc, /State\.myGears\(\)\.filter\(hasArt\)/, '融合材料只列有贴图的装备');
  assert.match(fusionSrc, /targetAllowed/, '融合产物也只落在有贴图的装备上');
  assert.match(fs.readFileSync(path.join(ROOT, 'js/state.js'), 'utf8'), /opts\.targetAllowed/, 'mergeGears 支持产物过滤');
  assert.match(fs.readFileSync(path.join(ROOT, 'js/tower-ui.js'), 'utf8'), /heroGearVisible/, '外观池同样按有图过滤');
});

test('勇者四维：生命800、力敏速65，按20%下限在55~85之间重分配并读档保留', () => {
  const { c, store } = setup(), H = c.TowerHero, R = H.statRules();
  assert.deepEqual(plain(R.initial), { power: 65, agility: 65, speed: 65 });
  assert.equal(R.floor, 55, '20% 下限 = ceil(275 × 20%)');
  assert.equal(R.cap, 85, '单项上限 = 275 − 80 − 55×2');
  let out = H.adjustStat({ power: 65, agility: 65, speed: 65 }, 0, 'power', 'down');
  assert.equal(out.ok, true);
  assert.deepEqual(plain(out.values), { power: 64, agility: 65, speed: 65 });
  assert.equal(out.pool, 1);
  out = H.adjustStat({ power: 55, agility: 65, speed: 65 }, 10, 'power', 'down');
  assert.equal(out.ok, false, '不能低于 20% 下限');
  out = H.adjustStat({ power: 85, agility: 55, speed: 55 }, 0, 'power', 'up');
  assert.equal(out.ok, false, '满额 / 没有可分配点都不能再加');
  const started = c.Tower.startEndlessRun({ ruleset: 'hero', hero: {
    picks: PICKS, stats: { power: 85, agility: 55, speed: 55 } } });
  assert.equal(started.ok, true, started.msg);
  const base = () => {
    const run = c.Tower._debugRun('endless');
    return [run.hero.base.power, run.hero.base.agility, run.hero.base.speed, run.hero.base.maxHp];
  };
  assert.deepEqual(base(), [85, 55, 55, 800]);
  c.State.save();
  const loaded = setup(store, true).c;
  const run = loaded.Tower._debugRun('endless');
  assert.deepEqual([run.hero.base.power, run.hero.base.agility, run.hero.base.speed, run.hero.base.maxHp],
    [85, 55, 55, 800]);
});

test('勇者每层最后一战按武技数领悟，第一层最后一战必定领悟', () => {
  const { c } = setup(), H = c.TowerHero;
  assert.equal(H.learnChanceForCount(4), 0.8, '4 个武技 → 80%');
  assert.equal(H.learnChanceForCount(10), 0.5, '10 个武技 → 50%');
  assert.equal(H.learnChanceForCount(20), 0.3, '20 个武技 → 30%');
  const first = H.create({ picks: PICKS }).hero;
  const g1 = H.grow(first, { layer: 1, lastBattle: true, rng: () => 0.99 });
  assert.equal(g1.learn && g1.learn.ok, true, '第一层最后一战应当 100% 领悟');
  assert.equal(count(first), 4, '初始 3 + 第一层领悟 1 = 4');
  const noLast = H.grow(first, { layer: 2, lastBattle: false, rng: () => 0 });
  assert.equal(noLast.learn, null, '非最后一战不再领悟');
  const hero4 = H.create({ picks: PICKS }).hero;
  assert.equal(H.learn(hero4, { rng: () => 0 }).ok, true, '补到 4 个武技');
  const hit = H.grow(hero4, { layer: 2, lastBattle: true, rng: () => 0.79 });
  assert.equal(hit.learn && hit.learn.ok, true, '4 个武技时 0.79 应落在 80% 内');
  const hero4b = H.create({ picks: PICKS }).hero;
  H.learn(hero4b, { rng: () => 0 });
  const miss = H.grow(hero4b, { layer: 2, lastBattle: true, rng: () => 0.81 });
  assert.equal(miss.learn, null, '4 个武技时 0.81 应落在 80% 外');
  /* 真实战斗路径：第一层最后一场（plan 只有一场）也要把 lastBattle 传进去。 */
  const { c: towerC } = setup(), tower = towerC.Tower;
  const realRun = start(towerC);
  realRun.plan = [realRun.plan[realRun.plan.length - 1]];
  realRun.idx = 0; realRun.choices = null; realRun.phase = null;
  const realNext = tower.nextBattle('endless');
  assert.equal(realNext.ok, true, realNext.msg);
  const realWon = tower.reportBattle('endless', realNext.token, true, 800, 800);
  assert.equal(realWon.ok, true, realWon.msg);
  assert.equal(count(realRun.hero), 4, '第一层最后一战实际报告胜利后应领悟一个');
});

test('授业事件替换第一次自然铸币商店，并把复盘旧招改为随机升级 4 次', () => {
  const { c } = setup(), T = c.Tower;
  const run = start(c);
  T._debugSetEndlessLayer(7);
  const r = T._debugRun('endless');
  r.plan = [r.plan[r.plan.length - 1]];
  r.idx = 0; r.choices = null; r.phase = null; r.attempt = null;
  r.hero.events = {}; r.heroMentorMintDone = false; r.heroMentorPending = false; r.mintGroup = -1;
  vm.runInContext('Math.random = () => 0;', c);
  const nx = T.nextBattle('endless');
  assert.equal(nx.ok, true, nx.msg);
  const won = T.reportBattle('endless', nx.token, true, 800, 800);
  assert.equal(won.ok, true, won.msg);
  assert.equal(r.heroMentorPending, true, '第一次自然铸币商店应改为挂起授业事件');
  assert.equal(r.shop, null, '这一次不再开铸币商店');
  const event = T.heroEventInfo();
  assert.equal(event && event.id, 'mentor', '授业事件应替换第一次自然铸币商店');
  const before = run.hero.weapons.concat(run.hero.skills).reduce((n, raw) => n + Number(raw.split(':')[1]), 0);
  const training = event.choices.find((it) => it.effect === 'training');
  const out = T.resolveHeroEvent(training.id);
  assert.equal(out.ok, true, out.msg);
  const after = run.hero.weapons.concat(run.hero.skills).reduce((n, raw) => n + Number(raw.split(':')[1]), 0);
  assert.equal(after - before, 4, '复盘旧招应随机升级 4 次');
  assert.equal(r.heroMentorPending, false);
  assert.equal(r.hero.events.mentor, true);
});

test('钟声之前：自选武技升满 / 300 试炼币，且破晓铸痕已移除', () => {
  const make = (events) => {
    const { c } = setup();
    const run = start(c);
    run.layer = 80;
    run.hero.events = Object.assign({
      forge: true, mentor: true, campfire: true, reflection: true, 'returning-sword': true,
    }, events || {});
    run.heroMentorPending = false;
    run.phase = null; run.choices = null; run.attempt = null;
    return { c, run };
  };
  const first = make();
  const event = first.c.Tower.heroEventInfo();
  assert.equal(event && event.id, 'last-lesson');
  const maximize = event.choices.find((it) => it.effect === 'maximize');
  assert.equal(maximize && maximize.desc.includes('真5'), true, '选项一应说明直接升满');
  const ref = 'w:' + String(first.run.hero.weapons[0]).split(':')[0];
  const out = first.c.Tower.resolveHeroEvent(maximize.id, { heroChoice: { ref } });
  assert.equal(out.ok, true, out.msg);
  assert.equal(Number(String(first.run.hero.weapons.find((it) => it.startsWith(String(ref.slice(2)) + ':')).split(':')[1])), 15,
    '选中的武技应直接升到真5');
  assert.equal(first.c.Tower.heroEventInfo(), null);

  const second = make();
  const coinsEvent = second.c.Tower.heroEventInfo();
  const coins = coinsEvent.choices.find((it) => it.effect === 'coins');
  const coinsOut = second.c.Tower.resolveHeroEvent(coins.id);
  assert.equal(coinsOut.ok, true, coinsOut.msg);
  assert.equal(second.run.coins, 300, '钟声之前选钱应给 300 试炼币');

  const mirror = make({ 'last-lesson': true });
  mirror.run.layer = 100;
  mirror.run.phase = 'mirror';
  assert.equal(mirror.c.Tower.heroEventInfo(), null, '破晓铸痕事件应已移除');
});

test('营火与镜外的新雪改为接下来 10 场每回合回血', () => {
  const { c } = setup(), T = c.Tower;
  const run = start(c);
  run.hero.wins = 25;
  run.hero.events = { forge: true, mentor: true };
  run.heroMentorPending = false;
  const camp = T.heroEventInfo();
  assert.equal(camp && camp.id, 'campfire');
  const regen5 = camp.choices.find((it) => it.effect === 'regen5');
  assert.equal(T.resolveHeroEvent(regen5.id).ok, true);
  assert.equal(run.eventRegen.length, 1);
  assert.equal(run.eventRegen[0].pct, 0.05);
  assert.equal(run.eventRegen[0].left, 10);
  const battle = T.nextBattle('endless');
  assert.equal(battle.ok, true, battle.msg);
  assert.ok(Math.abs(Number(battle.fighter.mods.regenPct) - 0.05) < 1e-9, '本场应吃到 5% 每回合回血');
  run.eventRegen[0].left = 1;
  const won = T.reportBattle('endless', battle.token, true, 800, 800);
  assert.equal(won.ok, true, won.msg);
  assert.equal(run.eventRegen.length, 0, '第 10 场结束后计时应消失');

  const secondCtx = setup();
  const second = start(secondCtx.c);
  const T2 = secondCtx.c.Tower;
  second.layer = 101;
  second.hero.events = { forge: true, mentor: true, campfire: true, reflection: true, 'returning-sword': true, 'last-lesson': true };
  second.heroMentorPending = false;
  second.phase = null; second.choices = null; second.attempt = null;
  const cycle = T2.heroEventInfo();
  assert.equal(cycle && cycle.id.startsWith('cycle-'), true);
  const regen10 = cycle.choices.find((it) => it.effect === 'regen10');
  assert.equal(T2.resolveHeroEvent(regen10.id).ok, true);
  assert.equal(second.eventRegen[0].pct, 0.10);
  assert.equal(second.eventRegen[0].left, 10);
});

test('勇者真化武技白值 ×1.2 / 真5 ×1.5，普通模式不受影响（野球拳除外）', () => {
  const { c } = setup(), H = c.TowerHero, S = c.State;
  assert.equal(H.trueBaseMul(10), 1);
  assert.equal(H.trueBaseMul(11), 1.2);
  assert.equal(H.trueBaseMul(14), 1.2);
  assert.equal(H.trueBaseMul(15), 1.5);

  const hero = H.create({ picks: PICKS }).hero;
  hero.weapons = ['1:10']; hero.skills = [];
  const normal10 = S.weaponInst('1:10');
  const f10 = H.fighter(hero);
  assert.equal(f10.weapons[0].harmLo, normal10.harmLo, '10级白值不变');
  assert.equal(f10.weapons[0].trueBaseMul, 1);

  hero.weapons = ['1:11'];
  const normal11 = S.weaponInst('1:11');
  const f11 = H.fighter(hero);
  assert.equal(f11.weapons[0].harmLo, Math.round(normal11.harmLo * 1.2), '真1白值 ×1.2');
  assert.equal(f11.weapons[0].trueBaseMul, 1.2);

  hero.weapons = ['1:15'];
  const normal15 = S.weaponInst('1:15');
  const f15 = H.fighter(hero);
  assert.equal(f15.weapons[0].harmLo, Math.round(normal15.harmLo * 1.5), '真5白值 ×1.5');
  assert.equal(f15.weapons[0].trueBaseMul, 1.5);
  assert.equal(S.weaponInst('1:15').harmLo, normal15.harmLo, '普通模式仍是原始白值');

  hero.weapons = []; hero.skills = ['1:11'];
  const passive = H.fighter(hero);
  const passive11 = Math.round(c.GData.passiveBonus(1, 11) * 1.2);
  assert.equal(passive.power, 65 + passive11, '真化被动也吃白值乘数');

  hero.skills = ['8:15'];
  const skill = H.fighter(hero);
  assert.equal(skill.skills[0].trueBaseMul, 1.5, '伤害技能真5标记 ×1.5');

  /* 野球拳（12）不吃真化白值乘数。 */
  hero.weapons = [];
  for (const lv of [11, 15]) {
    hero.skills = ['12:' + lv];
    const heroF = H.fighter(hero);
    assert.equal(heroF.skills[0].trueBaseMul, 1, '真' + (lv - 10) + ' 野球拳不吃白值乘数');
    const plainF = plain(heroF); plainF.heroTrueBase = false;
    const dummy = { name: 'dummy', level: 90, power: 1, agility: 1, speed: 1,
      hp: 1e9, maxHp: 1e9, weapons: [], skills: [], gears: [] };
    const oldRandom = vm.runInContext('Math.random', c);
    c.__oldRandom = oldRandom;
    vm.runInContext('Math.random = () => 0.1;', c);   // 必出技能、不闪避、不暴击
    try {
      const heroRound = c.Sim.simulate(heroF, dummy).rounds.find((r) => r.attacker === 0 && r.action === 'skill' && r.id === 12);
      const plainRound = c.Sim.simulate(plainF, dummy).rounds.find((r) => r.attacker === 0 && r.action === 'skill' && r.id === 12);
      assert.ok(heroRound && plainRound);
      assert.equal(heroRound.dmg, plainRound.dmg, '真' + (lv - 10) + ' 野球拳伤害与普通模式一致');
      assert.equal(heroRound.dmg, Math.round((heroF.power + heroF.speed * 0.5) * 2.55), '真' + (lv - 10) + ' 按 255% 原白值结算');
    } finally {
      vm.runInContext('Math.random = __oldRandom;', c);
      delete c.__oldRandom;
    }
  }
});

test('默认无尽模式仍以账号面板开局，不创建勇者资料', () => {
  const { c } = setup(), s = c.State.state();
  s.maxHp = 3500;
  const expected = c.State.totalStats({ useProps: false }).hp;
  const run = start(c, false), next = c.Tower.nextBattle('endless');
  assert.equal(next.ok, true, next.msg);
  assert.equal(run.baseMaxHp, expected);
  assert.equal(run.hero == null, true);
  assert.equal(next.fighter == null, true);
  assert.equal(typeof next.adjustMe, 'function');
});

test('现代勇者准备跨武器、技能和分页点亮三个武技，再从真实状态页提交', () => {
  const { c } = setup(), dom = modernUi(c);
  let submitted = null;
  c.Tower.startEndlessRun = options => { submitted = plain(options); return { ok: false, msg: '停止在开局契约边界' }; };
  c.TowerUI.openHeroSetup();
  assert.equal(dom.find('[data-action="hero-start"]').textContent, '开始冒险');
  assert.equal(dom.find('[data-action="hero-gear"]').textContent, '外观装备');
  assert.equal(dom.find('[data-action="hero-start"]').disabled, true);
  dom.click('[data-action="weapons"]'); dom.click('[data-item="1"]'); dom.click('[data-action="next"]');
  const second = Number(dom.find('.catalog-cell[data-item]').getAttribute('data-item'));
  assert.notEqual(second, 1); dom.click('[data-item="' + second + '"]');
  dom.click('[data-action="status"]');
  assert.equal(dom.find('[data-action="hero-start"]').disabled, true);
  dom.click('[data-action="hero-start"]'); assert.equal(submitted, null);
  dom.click('[data-action="skills"]'); dom.click('[data-item="7"]'); dom.click('[data-action="status"]');
  assert.equal(dom.find('[data-action="hero-start"]').disabled, false);
  dom.click('[data-action="hero-start"]');
  assert.deepEqual(submitted, { ruleset: 'hero', hero: {
    picks: [{ kind: 'weapon', id: 1 }, { kind: 'weapon', id: second }, { kind: 'skill', id: 7 }],
    appearance: [], stats: { power: 65, agility: 65, speed: 65 } } });
});

test('勇者剧本每段剧情都有独立文本，并全部走剧情模式模板', () => {
  const { c } = setup();
  start(c);
  const P = c.TowerPlot;
  assert.ok(P && P.HERO_SCRIPTS, 'tower-plot 要导出勇者剧情表');
  const ids = Object.keys(P.SCRIPTS);
  assert.equal(ids.length, 46, '默认剧情段数变化时要同步补勇者文本');
  for (const id of ids) {
    const lines = P.HERO_SCRIPTS[id];
    assert.ok(Array.isArray(lines) && lines.length > 0, id + ' 缺勇者专属文本');
    assert.ok(lines.join('').length >= 8, id + ' 的勇者文本不能是空壳');
    assert.notDeepEqual(plain(lines), plain(P.SCRIPTS[id].lines), id + ' 必须重写，不能照抄默认剧本');
  }
  const intro = P.script('intro');
  assert.deepEqual(plain(intro.lines), plain(P.HERO_SCRIPTS.intro), '勇者开局要取勇者文本');
  assert.notDeepEqual(plain(intro.lines), plain(P.SCRIPTS.intro.lines), '勇者开局不能复用默认剧本');
  assert.notDeepEqual(plain(P.script('merchant').lines), plain(P.SCRIPTS.merchant.lines), '进商店要换勇者商人');
  assert.notDeepEqual(plain(P.script('patrolGate').lines), plain(P.SCRIPTS.patrolGate.lines), '巡视首次相遇要换勇者镜巡');
  /* 勇者局的「只播一次」用 hero: 前缀：先玩过默认模式也不能吞掉勇者主线。 */
  c.State.state().endless.storySeen = { gate20: true };
  assert.equal(c.Tower.storySeen('gate20'), false, '勇者局不能沿用默认局的 seen');
  c.Tower.markStorySeen('gate20');
  assert.equal(c.State.state().endless.storySeen['hero:gate20'], true, '勇者局记在 hero: 前缀');
  assert.equal(c.State.state().endless.storySeen.gate20, true, '默认局原有记账不能被覆盖');
  /* 勇者际遇也只能走剧情模式整屏（不得再有事件卡兜底）。 */
  const ui = fs.readFileSync(path.join(ROOT, 'js/tower-ui.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(!/hero-event-card/.test(ui), '勇者际遇不能再保留非剧情模板的事件卡');
  assert.match(P.eventHtml({ title: '测试', lines: ['一行'], choices: [{ id: 'x', label: '走', desc: '' }] }),
    /class="tower-story hero-story"/, '勇者际遇要用剧情模式模板');
});

test('无尽塔仙鹤后期技能按绝对层数收敛，101/201 不回到前期', () => {
  const { c } = setup();
  const T = c.TowerData;
  const t30 = plain(T.endlessXhTune(30));
  const t40 = plain(T.endlessXhTune(40));
  const t50 = plain(T.endlessXhTune(50));
  const t100 = plain(T.endlessXhTune(100));
  const t101 = plain(T.endlessXhTune(101));
  const t201 = plain(T.endlessXhTune(201));
  assert.deepEqual(t30, { skill: 1, early: 1.3 }, '30 层及以前保持原强度');
  assert.ok(Math.abs(t40.skill - (1 + t50.skill) / 2) < 1e-9,
    '40 层应正好是 30→50 线性下降的中点');
  assert.ok(Math.abs(t40.early - 1.15) < 1e-9, '40 层前期凶猛应为 1.3→1.0 的中点');
  assert.ok(t50.skill < 0.8 && t50.skill > 0.75 && t50.early === 1,
    '50 层线性降到目标，并收回前期凶猛');
  assert.deepEqual(plain(T.endlessXhTune(51)), t50, '50 层之后保持目标，不再出现二次跳变');
  assert.deepEqual(t100, t50, '50~100 层保持 50 层的目标值，不产生二次下降');
  assert.equal(t101.early, 1, '101 层不能回到前期');
  assert.equal(t201.early, 1, '201 层不能回到前期');
  assert.ok(t101.skill < 1 && t101.skill > t100.skill,
    '101 层技能等级回落到 5，只按期望解出略高的倍率，仍小于 1（不是回到前期）');
  assert.deepEqual(t201, t101, '201 与 101 同为新循环开头，倍率一致');

  const build = (mode, layer) => c.Tower.buildFoeOf(mode, layer,
    { kind: 'hero', anim: 'xh' }, 'qa', false).foe;
  const xh30 = build('endless', 30), xh50 = build('endless', 50);
  const xh100 = build('endless', 100), xh101 = build('endless', 101);
  assert.equal(xh30.xhSkillMul, 1, '30 层技能倍率不动');
  assert.equal(xh30.xhEarlyMul, 1.3, '30 层前期凶猛不动');
  assert.equal(xh50.xhSkillMul, t50.skill, '50 层落到线性终点');
  assert.equal(xh50.xhEarlyMul, 1, '50 层收回前期凶猛');
  assert.equal(xh100.xhSkillMul, t100.skill, '100 层保持目标值');
  assert.equal(xh100.xhEarlyMul, 1, '100 层不再有前期凶猛');
  assert.equal(xh101.xhSkillMul, t101.skill, '101 层按绝对层写入 foe');
  assert.equal(xh101.xhEarlyMul, 1, '101 层不回到前期');
  const xm50 = c.Tower.buildFoeOf('endless', 50,
    { kind: 'hero', anim: 'xm' }, 'qa', false).foe;
  const xhSkill50 = Math.round((xh50.power + xh50.speed * 0.35) * 2.4) * t50.skill;
  const xmSkill50 = Math.round(xm50.power * 2.8);
  const xhExpected50 = 0.7 * xh50.power + 0.3 * xhSkill50;
  const xmExpected50 = 0.7 * xm50.power + 0.3 * xmSkill50;
  assert.ok(Math.abs(xhExpected50 - xmExpected50) / xmExpected50 < 0.01,
    '50 层线性终点就应与熊猫持平');
  const xm100 = c.Tower.buildFoeOf('endless', 100,
    { kind: 'hero', anim: 'xm' }, 'qa', false).foe;
  const xhExpected = 0.7 * xh100.power +
    0.3 * Math.round((xh100.power + xh100.speed * 0.35) * 2.4) * t100.skill;
  const xmExpected = 0.7 * xm100.power + 0.3 * Math.round(xm100.power * 2.8);
  assert.ok(Math.abs(xhExpected - xmExpected) / xmExpected < 0.01,
    '100 层仙鹤期望 DPA 应与熊猫持平');
  const xm101 = c.Tower.buildFoeOf('endless', 101,
    { kind: 'hero', anim: 'xm' }, 'qa', false).foe;
  const lv101 = xh101.skills.find(s => s.id === 20).level;
  const xhSkill101 = Math.round((xh101.power + xh101.speed * 0.35) * (0.9 + lv101 * 0.1)) * t101.skill;
  const xhSkill101Rounded = Math.round((xh101.power + xh101.speed * 0.35) * (0.9 + lv101 * 0.1) * t101.skill);
  const xmSkill101 = Math.round(xm101.power * (1.3 + lv101 * 0.1));
  const xhExpected101 = 0.7 * xh101.power + 0.3 * xhSkill101;
  const xmExpected101 = 0.7 * xm101.power + 0.3 * xmSkill101;
  assert.ok(Math.abs(xhExpected101 - xmExpected101) / xmExpected101 < 0.01,
    '101 层（新循环）仙鹤期望 DPA 仍与熊猫持平，不回到前期');
  const oldRandom = vm.runInContext('Math.random', c);
  c.__oldRandom = oldRandom;
  vm.runInContext('Math.random = () => 0.1;', c);   // 10% → 必进技能分支；5% 暴击线以下 → 不暴击
  try {
    const dummy = { name: 'dummy', level: 90, power: 1, agility: 1, speed: 1,
      hp: 1e9, maxHp: 1e9, weapons: [], skills: [] };
    const target = Object.assign({}, xh101, { hp: 1e9, maxHp: 1e9, mods: { mustHitAll: true }, mech: [] });
    const res = c.Sim.simulate(dummy, target);
    const hit = res.rounds.find(r => r.attacker === 1 && r.action === 'skill' && !r.ult);
    assert.ok(hit, '101 层应能打出一次技能');
    assert.equal(hit.dmg, xhSkill101Rounded, '101 层实际结算不能再乘 1.3 前期凶猛');
  } finally {
    vm.runInContext('Math.random = __oldRandom;', c);
    delete c.__oldRandom;
  }
  const towerFoe = build('tower', 50);
  assert.equal(towerFoe.xhSkillMul, undefined, '挑战塔仙鹤不受影响');
  assert.equal(towerFoe.xhEarlyMul, undefined, '挑战塔前期凶猛不受影响');
});

test('无尽塔最高纪录同时统计经典与勇者：勇者纪录随存档保留，汇总取两者最大', () => {
  const { c, store } = setup();
  const s = c.State.state();
  c.Tower.endlessInfo();            // 先让 endless() 把 weekKey 对齐到本周（否则周重置会清掉周纪录）
  s.endless.best = 120; s.endless.bestLayer = 9;
  s.endless.heroBest = 340; s.endless.heroWeekBest = 260; s.endless.heroBestLayer = 14;
  c.State.save();
  const info = c.Tower.endlessInfo();
  assert.equal(info.best, 120, '经典纪录仍单独保留');
  assert.equal(info.heroBest, 340, '勇者纪录单独保留');
  assert.equal(info.allBest, 340, '所有模式最高分取两者最大');
  assert.equal(info.allWeekBest, 260, '本周最高也取两者最大');
  assert.equal(info.allBestLayer, 14, '所有模式最深层取两者最大');
  /* 读档：以前 state.js 的白名单漏了 heroBest/heroBestLayer，重进游戏勇者纪录就清零。 */
  const g2 = setup(store, true);
  const e2 = g2.c.State.state().endless;
  assert.equal(e2.heroBest, 340, '勇者最高分要随存档保留');
  assert.equal(e2.heroWeekBest, 260, '勇者本周最高要随存档保留');
  assert.equal(e2.heroBestLayer, 14, '勇者最深层要随存档保留');
  assert.equal(g2.c.Tower.endlessInfo().allBest, 340, '读档后汇总仍是所有模式最高');
});

test('勇者无尽塔点击头像默认进入状态页（不是技能页）', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'js/tower-ui.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(ui, /on\(p, 'hero-status', \(\) => openHeroStatus\('status'\)\)/,
    '头像的 hero-status 动作要显式传 status，否则会落到技能页');
});

