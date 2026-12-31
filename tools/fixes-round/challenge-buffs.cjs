'use strict';

const { test, assert, vm, readSrc, setup } = require('./helpers.cjs');

test('需求23：挑战塔限次类只表达「下一场战斗」，不显示限次', () => {
  const c = setup();
  const TD = c.TowerData;
  const S = c.State.state(); S.props[23] = 99;
  c.Tower._debugSetLayer(0);
  assert.ok(c.Tower.startTowerRun().ok, '应当能开挑战塔');

  // 所有限次类都标了 nextBattle（含新加的挑战塔专属）
  for (const b of TD.towerPool) {
    if (b.kind !== 'limited') continue;
    assert.equal(TD.hasTag(b, 'nextBattle'), true, b.id + ' 应当带 nextBattle 标签');
    assert.match(b.desc, /下一场战斗/, b.id + ' 的文案要写「下一场战斗」：' + b.desc);
    assert.ok(!/接下来\s*\d+\s*场|本层/.test(b.desc), b.id + ' 的文案不该再出现「N 场 / 本层」：' + b.desc);
  }
  // 塔内限次一律 1 次，打完一场即消失
  const run = c.Tower._debugRun('tower');
  run.limited = []; run.permanent = [];
  c.Tower.addBuff(run, 'N01');
  let b = (c.Tower._debugRun('tower').limited || []).find((x) => x.id === 'N01');
  assert.ok(b, '塔内应当能拿到 N01');
  assert.equal(b.uses, 1, '塔内限次应当压到 1 次，实测 ' + b.uses);
  const nx = c.Tower.nextBattle('tower');
  assert.ok(nx && nx.ok !== false, '应当能开战');
  c.Tower.reportBattle('tower', nx.token, true, 1, null);
  assert.ok(!(c.Tower._debugRun('tower').limited || []).some((x) => x.id === 'N01'),
    '打完一场就应当消失');
  // 无尽塔不受影响：仍按各自的 uses
  const c2 = setup();
  c2.Tower.debugGrantBuff('N01');
  assert.equal((c2.Tower._debugRun('endless').limited || []).find((x) => x.id === 'N01').uses, 2,
    '无尽塔的 N01 仍应是 2 场');
  // UI：塔里的限次胶囊显示「下一场」而不是「剩 N 场」
  const ui = readSrc('js', 'tower-ui.js');
  assert.match(ui, /nextBattle/, 'UI 要按 nextBattle 区分展示');
  assert.match(ui, /'下一场'/, '面板胶囊要能显示「下一场」');
  assert.match(ui, /下一场/, '选牌卡面要标「下一场」');
});

test('需求24：挑战塔专属 buff 只进挑战塔，且效果生效', () => {
  const c = setup();
  const TD = c.TowerData;
  const tower = TD.BUFFS.filter((b) => TD.hasTag(b, 'tower') && !TD.hasTag(b, 'endless'));
  assert.ok(tower.length >= 12, '至少 12 条挑战塔专属，实测 ' + tower.length);
  // 池子隔离
  assert.equal(TD.towerPool.filter((b) => TD.hasTag(b, 'tower') && !TD.hasTag(b, 'endless')).length, tower.length, '专属全在挑战塔池');
  assert.equal(TD.endlessPool.filter((b) => TD.hasTag(b, 'tower') && !TD.hasTag(b, 'endless')).length, 0, '专属不该进无尽池');
  for (const b of tower) {
    assert.equal(b.kind, 'limited', b.id + ' 应当是限次类（塔里=下一场）');
    assert.equal(TD.hasTag(b, 'nextBattle'), true, b.id + ' 应当带 nextBattle 标签');
    assert.match(b.desc, /下一场战斗/, b.id + ' 文案要写「下一场战斗」');
  }
  // 关键几条的数值（本轮 T 组重排过：删掉 T03/T06/T08/T09 之后其余前移）
  assert.equal(TD.BUFF_BY_ID.T01.mods.weaponBoostUses, 3, '闪亮登场：前 3 次使用武器');
  assert.equal(TD.BUFF_BY_ID.T01.mods.weaponBoostPowerMul, 0.50, '闪亮登场：前 3 次武器攻击 +50%');
  assert.equal(TD.BUFF_BY_ID.T01.mods.weaponBoostMustHit, 1, '闪亮登场：前 3 次武器必中');
  assert.equal(TD.BUFF_BY_ID.T01.mods.weaponBoostReflectImmune, 1, '闪亮登场：前 3 次武器免疫反伤');
  assert.equal(TD.BUFF_BY_ID.T01.mods.weaponBoostFatigueMul, 0.20, '闪亮登场：之后我方攻击 −20%');
  assert.equal(TD.BUFF_BY_ID.T01.mods.openerPowerMul, undefined, '闪亮登场不该再按「出手次数」分档');
  assert.equal(TD.BUFF_BY_ID.T02.mods.dodgeMul, 0.50, '烟幕：闪避率 ×1.5');
  assert.equal(TD.BUFF_BY_ID.T03.mods.mustHitAll, 1, '锁定打击：所有攻击必中');
  assert.equal(TD.BUFF_BY_ID.T04.mods.critBonus, 30, '见血封喉：暴击率 +30%');
  assert.equal(TD.BUFF_BY_ID.T04.mods.critDmgBonus, 0.50, '见血封喉：暴击伤害 +50%');
  assert.equal(TD.BUFF_BY_ID.T05.mods.thornsPct, 0.50, '以血换血：反弹 50%');
  assert.equal(TD.BUFF_BY_ID.T07.mods.startHealPct, 1.00, '不动如山：开战回满生命');
  assert.equal(TD.BUFF_BY_ID.T08.mods.weaponFreeUses, 1, '先发制人：首次使用武器不消耗回合');
  assert.equal(TD.BUFF_BY_ID.T08.mods.firstHitZero, 1, '先发制人：第一次受伤为 0');

  // 实战：每条专属都要真的把 mods 写到玩家面板上（mods 是逐字段挑的，漏一个就静默失效）
  function freshTower() {
    const cc = setup();
    const s = cc.State.state(); s.props[23] = 99;
    cc.Tower._debugSetLayer(0);
    assert.ok(cc.Tower.startTowerRun().ok);
    const r = cc.Tower._debugRun('tower');
    r.plan = [{ kind: 'hero', anim: 'tl' }]; r.idx = 0; r.choices = null; r.phase = null;
    r.limited = []; r.permanent = [];
    return { c: cc, run: r };
  }
  const EXPECT = {
    T01: ['weaponBoostUses', 'weaponBoostPowerMul', 'weaponBoostMustHit', 'weaponBoostReflectImmune',
      'weaponBoostFatigueMul'],
    T02: ['dodgeMul'], T03: ['mustHitAll'], T04: ['critBonus', 'critDmgBonus'],
    T05: ['thornsPct'], T06: ['takenMul'],
    /* T07 的 maxHpMul / startHealPct 是**面板与开战回血**口径（不进 me.mods），只有 regenPct 进 mods。 */
    T07: ['regenPct'], T08: ['weaponFreeUses', 'firstHitZero'],
  };
  for (const [id, keys] of Object.entries(EXPECT)) {
    const t = freshTower();
    const res = t.c.Tower.addBuff(t.run, id);
    assert.ok(res.ok, id + ' 应当能加入：' + (res.msg || ''));
    const nx = t.c.Tower.nextBattle('tower');
    const me = { name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 60000, hp: 60000,
      baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    for (const k of keys) assert.ok(me.mods && me.mods[k] != null, id + ' 的 ' + k + ' 没写进玩家 mods：' + JSON.stringify(me.mods));
  }
  // T06（背水一战）走 speedMul → 直接改面板速度
  for (const id of ['T06']) {
    const t = freshTower();
    t.c.Tower.addBuff(t.run, id);
    const nx = t.c.Tower.nextBattle('tower');
    const me = { name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 60000, hp: 60000,
      baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    assert.ok(me.speed > 120, id + ' 应当提升面板速度，实测 ' + me.speed);
  }

  /* ---- 本轮重做的三条机制的**战斗实测** ----
   * ① 疾风先手/先发制人（M02/T08）：前 N 次使用武器不消耗回合
   * ② 闪亮登场（T01）：前 3 次使用武器 +50%，之后我方攻击 −20%
   * 实测都走 Sim，因为 mods 写上面板 ≠ 战斗里真的生效。 */
  const foe2 = { name: '木人', level: 70, power: 50, agility: 1, speed: 50, hp: 3000000, maxHp: 3000000,
    baseStats: { power: 50, agility: 1, speed: 50 }, weapons: [], skills: [], wears: [], effects: {} };
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const WEAP = [{ id: 3, level: 1, lo: 200, hi: 200, type: '近战' }];
  const mk2 = (extra) => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 60000, hp: 60000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: JSON.parse(JSON.stringify(WEAP)),
    skills: [], wears: [], effects: {}, masterLevel: 0,
    mods: Object.assign({ mustHitAll: 1 }, extra || {}) });
  const simOf = (mods) => c.Sim.simulate(mk2(mods), JSON.parse(JSON.stringify(foe2)));

  // ① 前 N 次使用武器必须拿到「再行动一次」的标记，而且只能有 N 次
  /* 新权重表下「徒手 100 / 普通武器首次 100、之后 8」；这里要验证的是**武器次数**，
   * 用固定低随机数强制每次都抽到武器（否则普通武器用过后只有 8 权重，样本里可能凑不满 N 次）。 */
  const oldRandom = vm.runInContext('Math.random', c);
  c.__rand(0.01);
  for (const [n, id] of [[3, 'M02'], [1, 'T08']]) {
    const free = simOf({ weaponFreeUses: n }).rounds
      .filter((r) => r.attacker === 0 && r.action === 'weapon' && r.actAgain).length;
    assert.equal(free, n, id + '：应当恰好有 ' + n + ' 次使用武器不消耗回合，实测 ' + free);
  }
  assert.equal(simOf({}).rounds.filter((r) => r.attacker === 0 && r.action === 'weapon' && r.actAgain).length, 0,
    '没有该 buff 时不该出现「不消耗回合」的武器');

  // ② 闪亮登场：强化必须**只落在前 3 次使用武器**上（用 round 上的显式标记判定，不受暴击随机影响）
  for (const n of [3, 1]) {
    const rounds = simOf({ weaponBoostUses: n, weaponBoostPowerMul: 0.50, weaponBoostMustHit: 1,
      weaponBoostFatigueMul: 0.20 }).rounds.filter((r) => r.attacker === 0 && r.action === 'weapon');
    const marked = rounds.filter((r) => r.weaponBoost != null);
    assert.equal(marked.length, n, '闪亮登场：应当恰好有 ' + n + ' 次武器吃到强化，实测 ' + marked.length);
    assert.equal(marked.map((r) => r.weaponBoost).join(','),
      Array.from({ length: n }, (_, i) => i + 1).join(','),
      '闪亮登场：吃强化的应当是第 1…' + n + ' 次使用武器，实测 ' + JSON.stringify(marked.map((r) => r.weaponBoost)) +
      '（共 ' + rounds.length + ' 次武器、标记 ' + marked.length + ' 次）');
    /* 强化期的武器必须必中：带 mustHit 时不该出现 dodge。 */
    assert.ok(!marked.some((r) => r.dodge), '闪亮登场：强化期的武器应当必中');
    /* 之后我方攻击 −20%：单场里只有 n（1 或 3）次强化样本，暴击噪声能把比值压到 1 以下，
     * 所以这里**跨 40 场取平均**再比（期望 ×1.5 / ×0.8 ≈ 1.875，阈值 1.3 很稳）。 */
    const dmgOf = (rs) => rs.map((r) => Number(r.dmg) || 0);
    let front = 0, frontN = 0, back = 0, backN = 0;
    for (let k = 0; k < 40; k++) {
      const rw = simOf({ weaponBoostUses: n, weaponBoostPowerMul: 0.50, weaponBoostMustHit: 1,
        weaponBoostFatigueMul: 0.20 }).rounds.filter((r) => r.attacker === 0 && r.action === 'weapon');
      for (const v of dmgOf(rw.slice(0, n))) { front += v; frontN++; }
      for (const v of dmgOf(rw.slice(n, n + 4))) { back += v; backN++; }
    }
    if (frontN > 0 && backN > 0 && back > 0) {
      const ratio = (front / frontN) / (back / backN);
      assert.ok(ratio > 1.3, '闪亮登场：强化期伤害应当明显高于衰减期，实测 ×' + ratio.toFixed(2) +
        '（跨 40 场：强化 ' + Math.round(front / frontN) + ' vs 衰减 ' + Math.round(back / backN) + '）');
    }
  }
  assert.equal(simOf({}).rounds.filter((r) => r.attacker === 0 && r.action === 'weapon' && r.weaponBoost != null).length,
    0, '没有该 buff 时不该出现强化标记');
  c.__oldRandom = oldRandom;
  vm.runInContext('Math.random = __oldRandom;', c);

  // ③ 金蝉脱壳（N04）：首次致死改成「按 30% 上限复活」，而且提示要用自己的名字
  {
    const t = freshTower();
    assert.ok(t.c.Tower.addBuff(t.run, 'N04').ok, 'N04 应当能加入');
    const nxb = t.c.Tower.nextBattle('tower');
    const meb = { name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 60000, hp: 60000,
      baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {},
      masterLevel: 0 };
    nxb.adjustMe(meb);
    const sv = (meb.mods.deathSaves || [])[0];
    assert.ok(sv, 'N04 应当写进 me.mods.deathSaves');
    assert.ok(Math.abs(sv.healPct - 0.30) < 1e-6, 'N04：复活回复 30% 上限，实测 ' + sv.healPct);
    assert.equal(sv.name, '金蝉脱壳', 'N04：复活提示要用自己的名字，实测 ' + sv.name);
  }
});
