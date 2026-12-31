'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求9：商店左下角是铸币（50 币），失败可花 1 枚回滚本场再打', () => {
  const c = setup();
  const TD = c.TowerData;
  assert.equal(TD.SHOP.retryPrice, 50, '铸币定价应当 50');
  assert.equal(TD.SHOP.healPrice, undefined, '旧的治疗泉水应当已经移除');

  // 买币要扣 50、记 1 枚
  let run = c.Tower._debugRun('endless');
  run.coins = 200; run.phase = 'shop';
  run.shop = { layer: run.layer, retrySold: false, rerollFree: true, slots: [] };
  const st = c.Tower.shopState();
  assert.equal(st.retryPrice, 50, 'shopState 要报出定价');
  assert.equal(st.retryToken, 0, '初始 0 枚');
  const buy = c.Tower.buyRetryToken();
  assert.ok(buy.ok, '应当能买：' + JSON.stringify(buy));
  assert.equal(c.Tower._debugRun('endless').coins, 150, '应当扣掉 50');
  assert.equal(c.Tower._debugRun('endless').retryToken, 1, '应当有 1 枚');
  assert.ok(!c.Tower.buyRetryToken().ok, '同一家店只能买 1 枚');
  c.Tower.continueFromShop();

  // 记下战前状态（血量/币/分数/环境剩余/限次次数）
  const before = (() => { const r = c.Tower._debugRun('endless'); return {
    layer: r.layer, idx: r.idx, carry: +r.carry.toFixed(6), coins: r.coins, score: r.score,
    env: (r.env || []).map((e) => e.id + ':' + e.left).join(','),
    lim: (r.limited || []).map((b) => b.id + ':' + b.uses).join(','), token: r.retryToken }; })();

  const nx = c.Tower.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应当能开战');
  assert.ok(c.Tower.canRetry(c.Tower._debugRun('endless')), '开战后应当有可回滚的快照');

  // 模拟战斗中掉血 / 掉次数，然后打输
  const live = c.Tower._debugRun('endless');
  live.carry = 0.05;
  (live.limited || []).forEach((b) => { b.uses--; });
  (live.env || []).forEach((e) => { e.left = 1; });
  const rw = c.Tower.reportBattle('endless', live.attempt, false, 0.05);
  assert.ok(rw.retryable, '有币时失败应当先给「要不要回滚」的机会：' + JSON.stringify(rw));
  assert.ok(!rw.settled, '还没结算');
  assert.equal(rw.retryLeft, 1, '要报出剩余枚数');
  assert.ok(c.Tower._debugRun('endless'), '对局要保留（没被结算掉）');

  // 回滚
  const rt = c.Tower.retryBattle();
  assert.ok(rt.ok, '应当能回滚：' + JSON.stringify(rt));
  const after = (() => { const r = c.Tower._debugRun('endless'); return {
    layer: r.layer, idx: r.idx, carry: +r.carry.toFixed(6), coins: r.coins, score: r.score,
    env: (r.env || []).map((e) => e.id + ':' + e.left).join(','),
    lim: (r.limited || []).map((b) => b.id + ':' + b.uses).join(','), token: r.retryToken }; })();
  for (const k of Object.keys(before)) {
    if (k === 'token') continue;
    assert.equal(String(after[k]), String(before[k]), '「' + k + '」应当回滚到战前：' + before[k] + ' → ' + after[k]);
  }
  assert.equal(after.token, before.token - 1, '应当消耗 1 枚');
  assert.ok(!c.Tower.canRetry(c.Tower._debugRun('endless')), '回滚后旧快照作废，别重复用');
  // 回滚后还能立刻再打同一场
  const again = c.Tower.nextBattle('endless');
  assert.ok(again && again.ok !== false, '回滚后应当能再打一次：' + ((again && again.msg) || ''));
  assert.equal(again.battleNo, before.idx + 1, '应当回到同一场');

  // 没币时失败 → 正常结算
  const live2 = c.Tower._debugRun('endless');
  const rw2 = c.Tower.reportBattle('endless', live2.attempt, false, 0);
  assert.ok(!rw2.retryable, '没币就不该再问：' + JSON.stringify(rw2));
  assert.ok(rw2.settled, '应当直接结算');
  assert.ok(!c.Tower._debugRun('endless'), '结算后对局结束');
});

test('需求9b：有币时选择「放弃本局」→ 才真正结算失败', () => {
  const c = setup();
  c.Tower._debugSetEndlessLayer(16);
  const run = c.Tower._debugRun('endless');
  run.coins = 500; run.phase = 'shop';
  run.shop = { layer: 16, retrySold: false, rerollFree: true, slots: [] };
  c.Tower.buyRetryToken();
  c.Tower.continueFromShop();
  c.Tower.nextBattle('endless');
  const live = c.Tower._debugRun('endless');
  const rw = c.Tower.reportBattle('endless', live.attempt, false, 0);
  assert.ok(rw.retryable, '应当先进入可重试状态');
  const ticketsBefore = c.State.state().props[50] || 0;
  const out = c.Tower.declineRetry();
  assert.ok(out.settled, '放弃时应当结算：' + JSON.stringify(out));
  assert.ok(out.tickets > 0, '应当按层数发抽奖卷：' + out.tickets);
  assert.equal(c.State.state().props[50] || 0, ticketsBefore + out.tickets, '抽奖卷要真的入账');
  assert.ok(!c.Tower._debugRun('endless'), '放弃后对局结束');
});

test('需求89：涅槃（C14）「每层 N 次」在真实战斗里也记账（修界面不传战斗结果）', () => {
  const c = setup();
  const T = c.Tower, S = c.State, Sim = c.Sim, TD = c.TowerData;
  assert.equal(TD.BUFF_BY_ID.C14.maxStacks, 2, '涅槃可叠 2 层');
  assert.equal(TD.BUFF_BY_ID.C14.mods.revivePct, 0.50, '复活回复 50% 生命上限');
  assert.equal(TD.BUFF_BY_ID.C14.mods.reviveStatMul, 0.50, '复活后本场力/敏/速 +50%');
  assert.match(TD.BUFF_BY_ID.C14.desc, /每层/, '描述写的是「每层」：' + TD.BUFF_BY_ID.C14.desc);

  /** 起一局：第 7 层、带 2 层涅槃、环境清空。 */
  const boot = () => {
    const c = setup();
    c.State.newGame('c14-' + Math.random());
    const st = c.State.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    c.Tower._debugSetLayer(9); c.Tower.startEndlessRun(); c.Tower._debugSetEndlessLayer(7);
    const run = c.Tower._debugRun('endless');
    run.permanent = [{ id: 'C14', stacks: 2 }];
    run.env = []; run.noEnvRoll = true;
    return c;
  };
  const mkMe = () => ({ name: 'p', level: 30, power: 1, agility: 1, speed: 1, maxHp: 400, hp: 400,
    baseStats: { power: 1, agility: 1, speed: 1 }, weapons: [{ id: 1, level: 1 }], skills: [], wears: [],
    effects: {}, masterLevel: 0 });
  /** 真打一场（1 血进场 → 几乎必被一击打死并触发涅槃），结果对象与界面传的是同一个。 */
  const fightReal = (c) => {
    const T = c.Tower;
    const r0 = T._debugRun('endless');
    r0.choices = null; r0.phase = null; r0.env = []; r0.noEnvRoll = true;
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能开战：' + ((nx && nx.msg) || ''));
    const me = mkMe(); nx.adjustMe(me);
    /* 调完面板之后把血改成 1 点：对手任意一击都能带走，这场必触发涅槃（复活也回 1 血）。 */
    me.maxHp = 1; me.hp = 1;
    const granted = (me.mods.deathSaves || []).filter((s) => s.revive).length;
    const res = c.Sim.simulate(me, nx.foe);                // 玩家是 side 0
    const revives = (res.rounds || []).filter((r) => r.deathSave && r.revive).length;
    T.reportBattle('endless', nx.token, true, 1, 1, res);   // 界面现在就是这么传的
    return { granted, revives, run: T._debugRun('endless') };
  };

  /* 真实战斗：1 血进场必死 → 用掉几次就记几次（这一段证明真实路径确实会记账）。
   * sim 有极小概率整场都在闪避（没死成），所以换一局重试 —— 每次都是**独立的满配局面**，
   * 只有成功那一次的账拿来做断言，不会互相污染。 */
  let f1 = null;
  for (let i = 0; i < 6; i++) {
    const cc = boot();
    f1 = fightReal(cc);
    if (f1.revives > 0) break;
  }
  assert.ok(f1.revives >= 1, '真实战斗里应当出现过涅槃复活（连试 6 局都没死成，sim 可能出问题了）');
  assert.equal(f1.run.reviveLayer, 7, '本层已用次数要记账到第 7 层');
  assert.equal(f1.run.reviveUsed, f1.revives, '用掉几次记几次，实测 ' + f1.run.reviveUsed);
  assert.ok(f1.revives <= f1.granted, '用掉的次数不该超过赛前发下来的：' + f1.revives + ' / ' + f1.granted);
  assert.ok(f1.run.deathSaves >= 1, '隐藏成就「死而复生」的计数也要涨（同一个根因）：' + f1.run.deathSaves);

  /* 逐次递减与「换层才重置」用合成报告精确核对（每场死一次，不受 sim 随机性影响） */
  const c2 = setup();
  const T2 = c2.Tower, S2 = c2.State;
  S2.newGame('c14b-' + Math.random());
  const st2 = S2.state(); st2.level = 70; st2.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st2.stages[i] = { npcIndex: 3, passed: true };
  T2._debugSetLayer(9); T2.startEndlessRun(); T2._debugSetEndlessLayer(7);
  const run2 = T2._debugRun('endless');
  run2.permanent = [{ id: 'C14', stacks: 2 }];
  run2.env = []; run2.noEnvRoll = true;
  const fight2 = (revives) => {
    const r0 = T2._debugRun('endless');
    r0.choices = null; r0.phase = null; r0.env = []; r0.noEnvRoll = true;
    const nx = T2.nextBattle('endless');
    const me = { name: 'p', level: 70, power: 100, agility: 100, speed: 100, maxHp: 1000, hp: 1000,
      baseStats: { power: 100, agility: 100, speed: 100 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    const granted = (me.mods.deathSaves || []).filter((s) => s.revive).length;
    const result = { rounds: Array.from({ length: revives }, () => ({ deathSave: true, revive: 1 })) };
    T2.reportBattle('endless', nx.token, true, 1000, me.maxHp, result);
    return { granted, run: T2._debugRun('endless') };
  };
  const a1 = fight2(1);
  assert.equal(a1.granted, 2, '第 1 场赛前给 2 次（2 层）');
  assert.equal(a1.run.reviveUsed, 1, '用掉 1 次就记 1 次');
  const a2 = fight2(1);
  assert.equal(a2.granted, 1, '第 2 场赛前只剩 1 次');
  assert.equal(a2.run.reviveUsed, 2);
  const a3 = fight2(1);
  assert.equal(a3.granted, 0, '本层用满之后不该再补复活机会（每层 2 次）');
  /* 同一层的第 4 场仍然不给（不是「每场重置」） */
  assert.equal(fight2(0).granted, 0, '同一层继续打也不给');
  /* 换一层 → 次数重置（这才是「每层 N 次」） */
  T2._debugSetEndlessLayer(8);
  const b1 = T2._debugRun('endless');
  b1.env = []; b1.noEnvRoll = true;
  assert.equal(fight2(1).granted, 2, '换到第 8 层应当重新给 2 次');
  /* 1 层的剧本：每层就 1 次 */
  const c3 = setup();
  c3.State.newGame('c14c');
  const st3 = c3.State.state(); st3.level = 70; st3.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st3.stages[i] = { npcIndex: 3, passed: true };
  c3.Tower._debugSetLayer(9); c3.Tower.startEndlessRun(); c3.Tower._debugSetEndlessLayer(7);
  const run3 = c3.Tower._debugRun('endless');
  run3.permanent = [{ id: 'C14', stacks: 1 }];
  run3.env = []; run3.noEnvRoll = true;
  const fight3 = () => {
    const r0 = c3.Tower._debugRun('endless');
    r0.choices = null; r0.phase = null; r0.env = []; r0.noEnvRoll = true;
    const nx = c3.Tower.nextBattle('endless');
    const me = { name: 'p', level: 70, power: 100, agility: 100, speed: 100, maxHp: 1000, hp: 1000,
      baseStats: { power: 100, agility: 100, speed: 100 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    const granted = (me.mods.deathSaves || []).filter((s) => s.revive).length;
    c3.Tower.reportBattle('endless', nx.token, true, 1000, me.maxHp, { rounds: [{ deathSave: true, revive: 1 }] });
    return granted;
  };
  assert.equal(fight3(), 1, '1 层涅槃：每层 1 次');
  assert.equal(fight3(), 0, '1 层涅槃：同一层用掉就没了');

  /* 根因守卫：界面必须把战斗结果一起交给状态机（否则上面这些计数永远是 0） */
  const uiSrc = readSrc('js', 'tower-ui.js');
  const at = uiSrc.indexOf('Tower.reportBattle(');
  assert.ok(at > 0, '找不到界面里的 reportBattle 调用');
  const call = uiSrc.slice(at, uiSrc.indexOf(';', at));
  assert.match(call, /Tower\.reportBattle\([^;]*,\s*r\)/, '界面必须把结果 r 传进去：' + call);
});
