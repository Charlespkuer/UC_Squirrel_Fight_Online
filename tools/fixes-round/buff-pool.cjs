'use strict';

const { test, assert, setup } = require('./helpers.cjs');

test('需求53：unique 口径 / 塔顶 boss 变体池 / 幸运一击重复率 / 反噬豁免与减伤成长', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State, Sim = c.Sim;

  /* ① 仓库钥匙 / 扩容背包一局只出现一次；虚空铭文可重复出现 */
  assert.equal(TD.hasTag(TD.BUFF_BY_ID.C30, 'unique'), true, '扩容背包仍是一局一次');
  assert.equal(TD.hasTag(TD.BUFF_BY_ID.C31, 'unique'), true, '仓库钥匙仍是一局一次');
  assert.ok(!TD.hasTag(TD.BUFF_BY_ID.C37, 'unique'), '虚空铭文不再受 unique 限制');
  assert.equal(TD.hasTag(TD.BUFF_BY_ID.C37, 'repeatable'), true, '虚空铭文应当标 repeatable');
  /* poolFilter 行为：拥有之后，前两者应当被排除、虚空铭文仍可再出现 */
  S.newGame('uniq' + Math.random());
  const st0 = S.state(); st0.level = 70; st0.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st0.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const r0 = T._debugRun('endless');
  r0.permanent = []; r0.limited = []; r0.slotFreeIds = [];
  for (const id of ['C30', 'C31', 'C37']) {
    const def = TD.BUFF_BY_ID[id];
    const before = T.poolFilterOf(r0, def);
    assert.ok(before, id + ' 未拥有时应当允许出现');
  }
  r0.permanent = [{ id: 'C30', stacks: 1 }, { id: 'C31', stacks: 1 }, { id: 'C37', stacks: 1 }];
  assert.ok(!T.poolFilterOf(r0, TD.BUFF_BY_ID.C30), '已拥有扩容背包后应当被排除');
  assert.ok(!T.poolFilterOf(r0, TD.BUFF_BY_ID.C31), '已拥有仓库钥匙后应当被排除');
  assert.ok(T.poolFilterOf(r0, TD.BUFF_BY_ID.C37), '虚空铭文即使已拥有也应当还能再出现');

  /* ② 塔顶 boss：独立变体池，装备固定狂战套，机制/武器/技能等级各有不同，且都带绝对防御 */
  const pool = TD.WARLORD_POOL;
  assert.ok(Array.isArray(pool) && pool.length >= 4, '塔顶 boss 池应当有多只：' + (pool && pool.length));
  const names = pool.map((w) => w.name);
  assert.equal(new Set(names).size, names.length, '变体名不该重复：' + names.join('/'));
  for (const w of pool) {
    assert.equal(w.gear, 'berserk', w.name + ' 应当穿狂战套');
    assert.ok(Array.isArray(w.mech) && w.mech.length, w.name + ' 应当有机制');
    assert.ok(Array.isArray(w.weapons) && w.weapons.length, w.name + ' 应当有武器');
    /* 绝对防御在引擎里是技能 16（受击自动触发），不是 22 */
    assert.ok(w.skills.some((k) => k.id === 16), w.name + ' 必须固定带绝对防御（技能 16）：' +
      JSON.stringify(w.skills));
    assert.ok(Array.isArray(w.castable) && w.castable.length, w.name + ' 应当声明倾向的主动技');
  }
  /* 武器/技能/等级确有差异（不是同一套换个名字） */
  const sig = (w) => JSON.stringify([w.weapons, w.skills, w.castable]);
  assert.equal(new Set(pool.map(sig)).size, pool.length, '每只的武技搭配应当各不相同');
  const lv = new Set(pool.flatMap((w) => w.skills.map((k) => k.level)));
  assert.ok(lv.size >= 3, '技能等级应当有多种变化，实测 ' + [...lv].join(','));
  /* 抽取：同层固定、换层变化 */
  const salt = 'test-salt';
  assert.equal(TD.warlordFor(30, salt).name, TD.warlordFor(30, salt).name, '同一层应当固定同一只');
  const byLayer = [];
  for (let L = 10; L <= 100; L += 10) byLayer.push(TD.warlordFor(L, salt).name);
  assert.ok(new Set(byLayer).size >= 3, '不同层应当抽到不同的 boss，实测 ' + byLayer.join('/'));
  /* 实战：预告名 = 实战名、狂战套、castable 真的被用 */
  S.newGame('warlord' + Math.random());
  const st1 = S.state(); st1.level = 70; st1.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st1.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const r1 = T._debugRun('endless');
  r1.layer = 10;
  r1.plan = [{ kind: 'warlord', id: 'warlord', _layer: 10, _salt: r1.salt }];
  r1.idx = 0;
  const nx = T.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应当能取到塔顶 boss');
  assert.equal(nx.info.name, nx.foe.name, '预告名必须等于实战名');
  assert.equal(nx.elite, true, '塔顶 boss 应当是精英');
  assert.ok((nx.foe.wears || []).length >= 4, '应当穿满狂战套：' + JSON.stringify(nx.foe.wears));
  assert.ok(nx.foe.skills.some((k) => k.id === 16), '实战 boss 必须带绝对防御');
  assert.ok(Array.isArray(nx.foe.castable) && nx.foe.castable.length, '实战 boss 应当带 castable');
  /* 绝对防御真的会触发（用弱一点的我方，让战斗打得久） */
  const mkHero = () => ({ name: 'p', level: 70, power: 120, agility: 60, speed: 60, maxHp: 99999, hp: 99999,
    baseStats: { power: 120, agility: 60, speed: 60 }, weapons: [{ id: 1, level: 1 }], skills: [],
    wears: [], effects: {}, masterLevel: 0 });
  let jueDui = 0, usedCastable = 0;
  for (let t = 0; t < 30; t++) {
    const sim = Sim.simulate(mkHero(), nx.foe);
    if ((sim.rounds || []).some((x) => x.jueDui)) jueDui++;
    const ids = (sim.rounds || []).filter((x) => x.attacker === 1 && x.action === 'skill').map((x) => x.id);
    if (ids.length && ids.every((id) => nx.foe.castable.indexOf(id) >= 0)) usedCastable++;
  }
  assert.ok(jueDui > 0, '绝对防御应当真的触发，实测 ' + jueDui + '/30');
  assert.ok(usedCastable > 0, 'boss 放出的技能应当都来自 castable，实测 ' + usedCastable + '/30');

  /* ③ 2026-10 新表：其余技能（含幸运一击 23）第二次及以后一律 5 */
  const rate = (id) => Sim.repeatRateOf(id, 1);
  const rules = Sim.rules;
  assert.equal(rate(23), rules.repeatSkill, '幸运一击用过之后 = 5：' + rate(23));
  assert.equal(rate(15), rules.repeatSkill, '通灵召唤用过之后 = 5：' + rate(15));
  assert.equal(rate(17), 1, '来点松果二次及以后权重 1：' + rate(17));
  assert.equal(rate(12), 5, '野球拳第二次起也统一为 5：' + rate(12));

  /* ④ 反噬豁免（免疫一切反伤）+ 减伤成长 */
  const n15 = TD.BUFF_BY_ID.N15;
  assert.equal(n15.kind, 'limited', 'N15 是限次类');
  assert.equal(n15.mods.reflectImmune, 1, 'N15 应当提供 reflectImmune');
  assert.equal(n15.uses, 10, 'N15 限次 10 场');
  const c48 = TD.BUFF_BY_ID.C48;
  assert.equal(c48.kind, 'permanent', 'C48 应当永久类');
  assert.ok(c48.mods.winTakenMulPct > 0 && c48.mods.winTakenMulCap > 0, 'C48 应当有成长与上限');
  assert.ok(TD.endlessPool.some((b) => b.id === 'N15'), 'N15 应当在无尽塔池');
  assert.ok(TD.endlessPool.some((b) => b.id === 'C48'), 'C48 应当在无尽塔池');
  /* 实战：带 reflectImmune 时四种反伤都不掉血 */
  const mkF = (o) => Object.assign({ name: 'X', level: 50, power: 200, agility: 100, speed: 100,
    hp: 5000, maxHp: 5000, weapons: [{ id: 1, level: 5 }], skills: [], effects: {},
    baseStats: { power: 200, agility: 100, speed: 100 } }, o);
  const reflectTaken = (mods, foeMods) => {
    let sum = 0, n = 0;
    for (let i = 0; i < 60; i++) {
      const me = mkF({ name: '我', power: 300, mods: mods || {} });
      const foe = mkF({ name: '敌', power: 30, hp: 9999999, maxHp: 9999999, mods: foeMods || {} });
      const r = Sim.simulate(me, foe);
      for (const x of (r.rounds || [])) sum += (x.thornsDmg || 0) + (x.reboundHurt || 0);
      n++;
    }
    return sum / Math.max(1, n);
  };
  const withThorns = reflectTaken(null, { thornsPct: 0.30 });
  assert.ok(withThorns > 0, '对照组应当吃到反伤，实测 ' + withThorns);
  assert.equal(reflectTaken({ reflectImmune: 1 }, { thornsPct: 0.30 }), 0,
    '带反噬豁免时不该吃到任何反伤');
  /* 减伤成长：累计值真的并进 takenMul（用第一次受击对比） */
  const firstTaken = (mods, n) => {
    const vals = [];
    for (let i = 0; i < n; i++) {
      const foe = mkF({ name: 'F', power: 200, agility: 120, speed: 200 });
      const me = mkF({ name: 'M', power: 1, agility: 1, speed: 1, mods: mods || {} });
      const r = Sim.simulate(foe, me);
      for (const h of (r.rounds || []).filter((x) => x.attacker === 0 && x.dmg > 0 && x.action === 'common').slice(0, 3)) vals.push(h.dmg);
    }
    return vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
  };
  const noCut = firstTaken(null, 200), cut = firstTaken({ takenMul: -0.25 }, 200);
  assert.ok(cut < noCut * 0.85, '减伤 25% 应当明显降低受到的伤害：' + noCut.toFixed(1) + ' → ' + cut.toFixed(1));
  T.abandon('endless');
});

test('需求55：装备星标防误合误卖 / 天命所归（传奇即时）/ 战斗奖励稀有度上调', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;

  /* ① 装备星标：加了星的装备不能被卖掉 / 融合掉 */
  S.newGame('star' + Math.random(), { uiMode: 'modern' });
  S.state().level = 70;
  S.addGear(1); S.addGear(2); S.addGear(3);
  const gears = S.myGears();
  assert.ok(gears.length >= 3, '应当造出至少 3 件装备：' + gears.length);
  const g0 = gears[gears.length - 1];
  assert.equal(S.isGearStarred(g0), false, '默认没有星标');
  const on = S.toggleGearStar(g0.key);
  assert.ok(on.ok && on.starred === true, '加星标应当成功：' + JSON.stringify(on));
  assert.equal(S.isGearStarred(S.myGears().find((x) => x.key === g0.key)), true, '加星后应当读得到');
  /* 出售被拦（返回 0 且装备还在） */
  const before = S.state().gears.length;
  assert.equal(S.sellGear(g0.key), 0, '星标装备不该被卖掉');
  assert.equal(S.state().gears.length, before, '星标装备应当还在');
  /* 融合被拦 */
  const others = S.myGears().filter((x) => x.key !== g0.key).slice(0, 2);
  if (others.length === 2) {
    const r = S.mergeGears([g0.key, others[0].key, others[1].key]);
    assert.equal(r.ok, false, '含星标装备的融合应当被拒绝');
    assert.match(r.msg, /星标/, '提示里应当说明是星标挡住了：' + r.msg);
  }
  /* 取消星标后可以正常卖 */
  S.toggleGearStar(g0.key);
  assert.equal(S.isGearStarred(S.myGears().find((x) => x.key === g0.key)), false, '取消后应当读不到星标');
  assert.ok(S.sellGear(g0.key) > 0, '取消星标后应当能正常出售');
  /* 星标要能存进存档 */
  S.addGear(4);
  const g1 = S.myGears()[S.myGears().length - 1];
  S.toggleGearStar(g1.key);
  S.save();
  assert.equal(S.isGearStarred(S.myGears().find((x) => x.key === g1.key)), true, '存档往返后星标应当保留');
  const raw = JSON.parse(c.localStorage.getItem(S.saveKey) || '{}');
  assert.ok((raw.gears || []).some((x) => x.starred === true), '存档里应当有 starred 字段');

  /* ② 天命所归（C51）：2026-10 由**即时**改为**永久**，不可叠加、拥有后本局不再生成；
   *    史诗/传奇 ×2、普通 ×0.5 */
  const c51 = TD.BUFF_BY_ID.C51;
  assert.ok(c51, 'C51 应当存在');
  assert.equal(c51.name, '天命所归', 'C51 名称');
  assert.equal(c51.rarity, 3, 'C51 应当是传奇');
  assert.equal(c51.kind, 'permanent', 'C51 现在应当是永久类');
  assert.equal(c51.maxStacks, 1, 'C51 不可叠加');
  assert.equal(TD.hasTag(c51, 'unique'), true, 'C51 带 unique：背包里已有就不再生成');
  assert.equal(TD.hasTag(c51, 'repeatable'), false, 'C51 不再带 repeatable（改成同名唯一）');
  assert.equal(c51.mods.epicMul, 2, '史诗档 ×2');
  assert.equal(c51.mods.legendMul, 2, '传奇档 ×2');
  assert.equal(c51.mods.commonMul, 0.5, '普通档 ×0.5');
  assert.equal(c51.mods.repeatWeight, undefined, '不能再重复，就不需要 repeatWeight 降权了');
  assert.ok(TD.endlessPool.some((b) => b.id === 'C51'), 'C51 应当在无尽塔池');
  /* 权重真的变（普通降、史诗/传奇升） */
  const w0 = TD.tiltWeights(1, {}), w1 = TD.tiltWeights(1, { rarityBoost: 1 });
  assert.ok(w1[0] < w0[0], '普通档应当下降：' + w1[0] + ' vs ' + w0[0]);
  assert.ok(w1[2] > w0[2] * 1.8, '史诗档应当接近翻倍：' + w1[2] + ' vs ' + w0[2]);
  assert.ok(w1[3] > w0[3] * 1.8, '传奇档应当接近翻倍：' + w1[3] + ' vs ' + w0[3]);
  /* 永久获得会累加到 run 上（本局永久），并且**进 permanent 栏位** */
  S.newGame('c51' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const r = T._debugRun('endless');
  r.permanent = []; r.limited = []; r.slotFreeIds = [];
  assert.equal(T.rarityBoostOf(T._debugRun('endless')).common, 1, '没拿过时为 1');
  assert.equal(T.poolFilterOf(r, c51), true, '拿之前应当能进池');
  T.addBuff(T._debugRun('endless'), 'C51');
  const after1 = T._debugRun('endless');
  assert.equal(after1.rarityBoost, 1, '第 1 次获得应当记 1 层');
  assert.ok((after1.permanent || []).some((x) => x.id === 'C51'), 'C51 应当进 permanent 栏位');
  assert.ok(T.rarityBoostOf(after1).epic === 2, '史诗系数应当是 2');
  /* 不可叠加 + 已有就不再生成（真实奖励路径由 poolFilter/ownable 兜住） */
  assert.equal(T.poolFilterOf(after1, c51), false, '已有之后不该再进池');
  assert.equal(T.ownableOf(after1, c51), false, '已有之后不该再获得');
  const dup = T.addBuff(T._debugRun('endless'), 'C51');   // 兜底直调：addBuff 里也硬拦了一道
  assert.equal(dup.ok, false, '第二次直调也应当被拒（货架先摇后买的竞态要挡住）');
  assert.equal(T._debugRun('endless').rarityBoost, 1, '不该再叠到 2 层（不可叠加）');
  /* 卖掉 → 稀有度加成一起收回 */
  T.debugLoseBuff('C51');
  assert.equal(T._debugRun('endless').rarityBoost, 0, '失去 C51 后稀有度加成要一起收回');
  assert.equal(T.poolFilterOf(T._debugRun('endless'), c51), true, '卖掉之后又能进池');

  /* ③ 战斗奖励的稀有度：不再用第一页商店权重，而是约 10 币刷新后的水平 */
  const natural = TD.tiltWeights(1, {});
  const choice = TD.tiltWeights(TD.rerollTilt(10), {});
  assert.ok(choice[2] > natural[2] * 1.15,
    '战斗奖励的史诗出率应当明显高于第一页商店：' + choice[2] + ' vs ' + natural[2]);
  assert.ok(choice[0] < natural[0], '战斗奖励的普通出率应当低于第一页商店：' + choice[0] + ' vs ' + natural[0]);
  assert.ok(choice[3] > natural[3], '传奇也应当更高：' + choice[3] + ' vs ' + natural[3]);
  T.abandon('endless');
});

test('需求105：纯开关类永久增益「有了就不再出现」（unique）——天象之眼 / 风影身法 / 先机预判 / 逢五强化 / 生命源泉', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('uniq' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const run = T._debugRun('endless');

  /* ① 这五条必须是 unique（多份没有意义） */
  for (const id of ['C04', 'C09', 'C38', 'C45', 'C56']) {
    const b = TD.BUFF_BY_ID[id];
    assert.equal(TD.hasTag(b, 'unique'), true, id + '（' + b.name + '）应当带 unique');
    assert.equal(T.ownableOf({ permanent: [], limited: [], permSlotIds: [], pickBuffIds: [], instantIds: [], slotFreeIds: [], fragileGot: {}, rarityBoost: 0, acqSeq: 0 }, b), true,
      id + ' 在没拿到时应当可出现');
  }
  /* ② 拿到之后：既不可再获得、也不再进池（不会被「开新栏位」绕过） */
  for (const id of ['C04', 'C09', 'C38', 'C45', 'C56']) {
    const r = { permanent: [{ id: id, stacks: 1 }], limited: [], permSlotIds: [], pickBuffIds: [],
      instantIds: [], slotFreeIds: [], fragileGot: {}, rarityBoost: 0, acqSeq: 0 };
    assert.equal(T.ownableOf(r, TD.BUFF_BY_ID[id]), false, id + ' 已有 → 不可再获得');
    assert.equal(T.poolFilterOf(r, TD.BUFF_BY_ID[id]), false, id + ' 已有 → 不进池');
    assert.equal(T.permanentRestackableOf(TD.BUFF_BY_ID[id]), false, id + ' 不该走「开新栏位」那条路');
  }
  /* ③ 对照：可叠层的 C22 满 3 层后仍可出现（要走开新栏位），C13 这类照样能再拿 */
  assert.equal(T.ownableOf({ permanent: [{ id: 'C22', stacks: 3 }], limited: [], permSlotIds: [], pickBuffIds: [], instantIds: [], slotFreeIds: [], fragileGot: {}, rarityBoost: 0, acqSeq: 0 }, TD.BUFF_BY_ID.C22), true,
    'C22（stackable）满层后仍可出现');
  assert.equal(T.permanentRestackableOf(TD.BUFF_BY_ID.C13), true, 'C13 这类仍可开新栏位');
  /* ④ 实拿一次：真的进背包、第二次直接被拦 */
  run.permanent = []; run.limited = []; run.slotFreeIds = [];
  assert.ok(T.addBuff(T._debugRun('endless'), 'C45').ok, '第一份天象之眼应当能拿到');
  const second = T.addBuff(T._debugRun('endless'), 'C45');
  assert.equal(second.ok, false, '第二份天象之眼不该能拿到：' + JSON.stringify(second));
  assert.equal(T.ownableOf(run, TD.BUFF_BY_ID.C45), false, '拿到后 ownable 也必须变 false');
});
