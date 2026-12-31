'use strict';

const { test, assert, setup } = require('./helpers.cjs');

test('需求49：神兵淬炼 / 秘技通神 视为「立即生效类」，永久栏满时仍可购买', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const mk = () => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [{ id: 1, level: 5 }], skills: ['13:5'],
    wears: [], effects: {}, masterLevel: 0 });
  /* 槽位占用/上限通过 debugBuffReport 暴露（permUsed/permSlots 没有单独导出）。 */
  const slotsOf = () => T.debugBuffReport('endless').slots;
  /* 起一局并把永久栏塞满（5/5），商店已开；可选地预置 choices。 */
  const fullRun = (choiceIds) => {
    S.newGame('instant' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    /* 【U20b】账号得有一把武器：C32「神兵淬炼」的候选是**玩家自己的武器**，
     * 一把都没有时会走「先替你留着」（deferredPicks）而不是挂 pendingPick（见 ② 的第二段）。 */
    st.weapons = ['1:5'];
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = ['C21', 'C22', 'C23', 'C26', 'C27'].map((id) => ({ id: id, stacks: 1 }));
    r.coins = 99999;
    r.phase = 'shop';
    r.shop = { layer: r.layer, retrySold: false, rerollFree: true, rerollCount: 0, rerollPaid: 0, slots: [] };
    if (choiceIds) r.choices = choiceIds.map((id) => ({ id: id, rarity: 2 }));
    return r;
  };
  const buy = (id) => {
    const rr = T._debugRun('endless');
    rr.shop.slots = [{ id: id, sold: false, price: 1 }];
    const out = T.buyShopSlot(0);
    return { out: out, run: T._debugRun('endless') };
  };

  /* ① 定义核对：这两条是 permanent 但**不占槽**的选取类 */
  for (const [id, key] of [['C32', 'pickWeaponPct'], ['C33', 'pickSkillPct']]) {
    const b = TD.BUFF_BY_ID[id];
    assert.ok(b, id + ' 应当存在');
    assert.ok(b.mods && b.mods[key], id + '（' + b.name + '）应当挂 ' + key);
    assert.equal(TD.hasTag(b, 'hidden'), true, id + ' 应当是隐藏型（不在增益面板里单独出现）');
    assert.equal(TD.hasTag(b, 'unique'), true, id + ' 应当一局一次');
  }

  /* ② 满槽时买神兵淬炼：应当成功、不占新的槽、立刻登记「待选武器」 */
  let r = fullRun();
  assert.equal(slotsOf().used, slotsOf().cap, '前置条件：永久栏应当已满');
  let res = buy('C32');
  assert.ok(res.out.ok, '满槽时应当能买神兵淬炼：' + JSON.stringify(res.out));
  assert.ok(!res.out.needsReplace, '不该要求替换');
  assert.equal(slotsOf().used, slotsOf().cap, '永久栏占用不该增加');
  assert.ok(res.run.pendingPick && res.run.pendingPick.kind === 'weapon',
    '应当立刻登记「待选武器」：' + JSON.stringify(res.run.pendingPick));
  assert.ok((res.run.pickBuffIds || []).indexOf('C32') >= 0, '应当登记「一局一次」以免重复刷到');

  /* ②b 一把武器都没有时：**不挂 pendingPick**（挂了就变成一个 0 候选的弹窗、永远关不掉），
   *    改成记进 `deferredPicks` 先替你留着 —— 软锁修复 2026-10。 */
  r = fullRun();
  S.state().weapons = [];
  res = buy('C32');
  assert.ok(res.out.ok, '没有武器时也该买得下（先留着）');
  assert.ok(!res.run.pendingPick, '没有武器可强化时不该挂 pendingPick：' + JSON.stringify(res.run.pendingPick));
  assert.ok((res.run.deferredPicks || []).some((x) => x && x.buffId === 'C32'),
    '应当记进 deferredPicks 等有武器时再接上：' + JSON.stringify(res.run.deferredPicks));
  S.state().weapons = ['1:5'];                        // 还原，后面的小段继续按「有武器」跑

  /* ③ 满槽时买秘技通神：同理，登记「待选技能」 */
  r = fullRun();
  res = buy('C33');
  assert.ok(res.out.ok, '满槽时应当能买秘技通神：' + JSON.stringify(res.out));
  assert.equal(slotsOf().used, slotsOf().cap, '永久栏占用不该增加');
  assert.ok(res.run.pendingPick && res.run.pendingPick.kind === 'skill',
    '应当立刻登记「待选技能」：' + JSON.stringify(res.run.pendingPick));

  /* ④ 满槽时买**真的占槽**的增益：仍然要求替换（不能被这条需求放宽） */
  r = fullRun();
  res = buy('C29');                                   // 体质：永久 +10% 生命上限
  assert.ok(!res.out.ok && res.out.needsReplace,
    '占槽的永久增益满槽时应当要求替换：' + JSON.stringify(res.out));

  /* ⑤ 场间选择（战斗奖励）路径同样放行 */
  r = fullRun(['C32']);
  const picked = T.pickChoice('endless', 0, null);
  assert.ok(picked.ok, '满槽时场间选择也该能拿神兵淬炼：' + JSON.stringify(picked));
  assert.ok(T._debugRun('endless').pendingPick, '应当登记待选目标');

  /* ⑥ 扩容类（+槽位）也不该被满槽挡住 */
  r = fullRun();
  const beforeSlots = slotsOf().cap;
  res = buy('C30');                                   // 扩容背包：永久槽位 +1
  assert.ok(res.out.ok, '满槽时应当能买扩容背包：' + JSON.stringify(res.out));
  assert.equal(slotsOf().cap, beforeSlots + 1, '槽位上限应当 +1');

  T.abandon('endless');
});

test('需求50：N13/N14 的界面口径（无尽塔 10 次限次）+ 寒霜锁链双向降速 + 不死鸟商店权重', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;

  /* ① N13 血之契约 / N14 铁血护盾：无尽专属 + **下一场战斗生命周期** + 10 次限次。
   *    「是否显示成『下一场』」必须看 towerOnly，而不是 nextBattle ——
   *    否则无尽塔里这两条会显示成「下一场」，玩家看不出还剩 10 场。 */
  for (const id of ['N13', 'N14']) {
    const b = TD.BUFF_BY_ID[id];
    assert.equal(b.kind, 'limited', id + ' 应当是限次类');
    assert.equal(b.uses, 10, id + ' 应当是 10 次限次');
    assert.equal(TD.hasTag(b, 'endless') && !TD.hasTag(b, 'tower'), true, id + ' 应当只属于无尽塔');
    assert.ok(!TD.hasTag(b, 'tower'), id + ' 不该带挑战塔标签');
    assert.equal(TD.hasTag(b, 'nextBattle'), true, id + ' 仍是「下一场战斗」生命周期');
    /* 界面判据：towerOnly && nextBattle 才显示「下一场」 */
    assert.ok(!(TD.hasTag(b, 'tower') && TD.hasTag(b, 'nextBattle')), id + ' 不该被判成「只服务下一场」');
    assert.ok(!TD.towerPool.some((x) => x.id === id), id + ' 不该出现在挑战塔池');
    assert.ok(TD.endlessPool.some((x) => x.id === id), id + ' 应当出现在无尽塔池');
    assert.ok(!/^下一场战斗/.test(b.desc), id + ' 描述应按「每场」写：' + b.desc);
    assert.match(b.desc, /10 场/, id + ' 描述应写明 10 场：' + b.desc);
  }
  assert.equal(TD.BUFF_BY_ID.N13.mods.emptyMaxHpMul, 1.00, 'N13 仍是 +100% 空上限');
  /* N15 反噬豁免：限次 10 场 + nextBattle 生命周期 + 无尽专属。 */
  const n15 = TD.BUFF_BY_ID.N15;
  assert.equal(n15.kind, 'limited', 'N15 应当是限次类');
  assert.equal(n15.uses, 10, 'N15 应当是 10 次限次');
  assert.equal(TD.hasTag(n15, 'nextBattle'), true, 'N15 是「下一场战斗」生命周期');
  assert.equal(TD.hasTag(n15, 'endless') && !TD.hasTag(n15, 'tower'), true, 'N15 只属于无尽塔');
  assert.ok(!(TD.hasTag(n15, 'tower') && TD.hasTag(n15, 'nextBattle')), 'N15 不该被判成「只服务下一场」');
  assert.ok(TD.endlessPool.some((x) => x.id === 'N15'), 'N15 应当出现在无尽塔池');
  assert.ok(!TD.towerPool.some((x) => x.id === 'N15'), 'N15 不该出现在挑战塔池');
  assert.equal(TD.BUFF_BY_ID.N14.mods.lowHpTakenMul, -0.60, 'N14 现在是 60% 减伤');

  /* ② 寒霜锁链：敌方 −5%~−9%，我方 −11%~−19% */
  const frost = TD.ENDLESS_ENV_BY_ID.frost;
  assert.ok(frost.mods.enemySpeedMul, '寒霜应当也降敌方速度');
  assert.equal(frost.mods.enemySpeedMul[0], -0.09, '敌方下沿 -9%');
  assert.equal(frost.mods.enemySpeedMul[1], -0.05, '敌方向上沿 -5%');
  assert.equal(frost.mods.selfSpeedMul[0], -0.19, '我方下沿 -19%');
  assert.equal(frost.mods.selfSpeedMul[1], -0.11, '我方向上沿 -11%');
  /* 我方降幅必须严格大于敌方（强度关系） */
  for (let i = 0; i < 30; i++) {
    const v = TD.rollEnvMods(frost);
    assert.ok(Math.abs(v.selfSpeedMul) > Math.abs(v.enemySpeedMul),
      '我方降幅应当大于敌方：' + JSON.stringify(v));
  }
  const frostTxt = TD.envText(frost, { enemySpeedMul: -0.07, selfSpeedMul: -0.15 }).text;
  assert.match(frostTxt, /敌方/, '文案要写敌方：' + frostTxt);
  assert.match(frostTxt, /我方/, '文案要写我方：' + frostTxt);
  /* 实战：两条速度修正都要落到面板上 */
  const applyFrost = (ids) => {
    S.newGame('frost' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = []; r.limited = []; r.slotFreeIds = [];
    for (const id of ids) T.addBuff(T._debugRun('endless'), id);
    const rr = T._debugRun('endless');
    rr.env = [{ id: 'frost', left: 5, values: { enemySpeedMul: -0.07, selfSpeedMul: -0.15 } }];
    rr.choices = null; rr.phase = null;
    const nx = T.nextBattle('endless');
    const me = { name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
      baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    return { me: me, foe: nx.foe };
  };
  const fr = applyFrost([]);
  assert.equal(fr.me.mods.speedMul, -0.15, '我方速度修正应当生效：' + JSON.stringify(fr.me.mods));
  assert.equal(fr.foe.mods.speedMul, -0.07, '敌方速度修正应当生效：' + JSON.stringify(fr.foe.mods));

  /* ③ 不死鸟：商店权重显著低于其它传奇 */
  const c14 = TD.BUFF_BY_ID.C14;
  /* 2026-10 用户口径：0.12 → 0.5（仍然是「低于同档」的设计意图，只是没那么极端）。 */
  assert.equal(Number(c14.shopWeight), 0.5, '不死鸟的商店权重应当是 0.5：' + c14.shopWeight);
  assert.equal(TD.BUFF_BY_ID.C36.shopWeight, undefined, '其它传奇不该被顺手改权重（默认 1）');
  /* 统计：不死鸟的上架概率应当远低于同档其它传奇 */
  S.newGame('shopprob' + Math.random());
  const st2 = S.state(); st2.level = 70; st2.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st2.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const RUNS = 4000;
  let c14n = 0, other = 0, others = 0;
  for (let i = 0; i < RUNS; i++) {
    const list = T.rollShopSlotsOf(T._debugRun('endless'), 0) || [];
    for (const sl of list) {
      const b = TD.BUFF_BY_ID[sl.id];
      if (!b || b.rarity !== 3) continue;
      if (b.id === 'C14') c14n++; else { other++; others++; }
    }
  }
  assert.ok(c14n < other, '不死鸟出现次数应当明显少于其它传奇：' + c14n + ' vs ' + other);
  assert.ok(other > 0, '对照组应当有传奇出现（否则样本不足）');
  T.abandon('endless');
});

test('需求113：绝对防御（16）的等级不再被秘技通神冲回 1 级（修 Bug）', () => {
  const c = setup();
  const T = c.Tower, S = c.State;
  const sk = () => (S.state().skills || []).slice();
  const lvOf = (id) => {
    const row = sk().find((s) => Number(String(s).split(':')[0]) === Number(id));
    return row ? Number(String(row).split(':')[1]) : 0;
  };
  /* ① 已学会且已经是 7 级 → 秘技通神抽中它，只该加触发概率、**不该动等级** */
  S.setWS('skill', 16, 7);
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.skillBoost = {};
  assert.equal(lvOf(16), 7, '前置：绝对防御应当是 7 级');
  assert.ok(T.addBuff(run, 'C33').ok, '应当能拿到秘技通神');
  const res = T.applyPickBuff('skill', 16);
  assert.ok(res.ok, '抽取绝对防御应当成功：' + JSON.stringify(res));
  assert.equal(lvOf(16), 7, '抽中后等级必须还是 7（旧 Bug：S().skills 是字符串数组，sk.id 恒 undefined → 冲成 1）');
  assert.ok(Number(run.skillBoost['16']) > 0, '触发概率加成仍然要写进 skillBoost：' + JSON.stringify(run.skillBoost));
  /* ② 没学会的技能：抽中后按 1 级领悟（这条老行为不能被改坏） */
  S.forgetWS('skill', 7);
  assert.equal(lvOf(7), 0, '前置：不该会龟甲术');
  run.pendingPick = { kind: 'skill', buffId: 'C33', pct: 2.0 };
  assert.ok(T.applyPickBuff('skill', 7).ok, '抽取龟甲术应当成功');
  assert.equal(lvOf(7), 1, '没学过的防御技应当按 1 级领悟');
  /* ③ 小宇宙爆发（14）同理：已学高等级时不该被冲回 1 级 */
  S.setWS('skill', 14, 6);
  run.pendingPick = { kind: 'skill', buffId: 'C33', pct: 1 };
  assert.ok(T.applyPickBuff('skill', 14).ok, '抽取小宇宙爆发应当成功');
  assert.equal(lvOf(14), 6, '小宇宙爆发抽中后等级也应当保持 6');
});
