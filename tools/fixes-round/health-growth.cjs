'use strict';

const { test, assert, setup } = require('./helpers.cjs');

test('需求43：战斗内专属的上限/战力加成不得在局外生效；空血上限只属于战斗', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('outside' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const mk = () => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 });
  /* 先打一场，让 run.lastMaxHp / baseMaxHp 落到真实值。 */
  let nx = T.nextBattle('endless');
  let me = mk(); nx.adjustMe(me);
  T.reportBattle('endless', T._debugRun('endless').attempt, true, me.maxHp, me.maxHp);
  const baseOut = T.endlessInfo().run.curMaxHp;

  /* 拿到三条「空血上限」增益后，**局外**展示的上限必须不变 ——
   * 它们只在战斗内抬高上限（曾经的 bug：局外也会跟着涨）。 */
  for (const id of ['C46', 'C47', 'N13']) {
    T.addBuff(T._debugRun('endless'), id);
    const outside = T.endlessInfo().run.curMaxHp;
    assert.equal(outside, baseOut,
      id + '（' + TD.BUFF_BY_ID[id].name + '）的空血上限不该在局外生效：局外 ' + outside + '，基准 ' + baseOut);
  }
  /* 战斗内必须生效（这才是设计意图）。 */
  nx = T.nextBattle('endless');
  me = mk(); nx.adjustMe(me);
  assert.ok(me.maxHp > baseOut, '战斗内空血上限应当生效：maxHp=' + me.maxHp + ' 基准 ' + baseOut);
  assert.ok(me.hp <= baseOut, '空血上限不该把当前血量一起抬上去：hp=' + me.hp);

  /* 战斗结束、还没有打下一场时，展示值要退回到「长期口径」，
   * 不能把上一场的临时上限一直挂着。 */
  T.reportBattle('endless', T._debugRun('endless').attempt, true, me.maxHp, me.maxHp);
  const afterInfo = T.endlessInfo().run;
  const longCap = T._debugRun('endless');
  assert.ok(afterInfo.curMaxHp <= baseOut * 3,
    '战后展示的上限应当是长期口径，实测 ' + afterInfo.curMaxHp);
  /* 长期成长（C07 的 run.winMaxHp / 以战养战的 run.winHpFlat）仍然要算进局外展示。 */
  const r = T._debugRun('endless');
  const before = T.endlessInfo().run.curMaxHp;
  r.winHpFlat = Math.max(0, Number(r.winHpFlat) || 0) + 500;   // 模拟以战养战再叠 500
  assert.equal(T.endlessInfo().run.curMaxHp, before + 500,
    '长期固定上限加成（winHpFlat）必须在局外立刻反映');
  T.abandon('endless');
});

test('需求45：全局实际血量计数器 —— 被上限压下来的部分要真正写入，进场血量不高于局外上限', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('counter' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const mk = () => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 });
  const info = () => { const e = T.endlessInfo().run; return { cap: e.curMaxHp, hp: e.curHp, counter: e.hpAbs }; };
  const fight = (hpAtEnd) => {
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能取到下一场');
    const me = mk(); nx.adjustMe(me);
    const a = T._debugRun('endless');
    const out = T.reportBattle('endless', a.attempt, true, hpAtEnd, a.lastMaxHp);
    assert.ok(out.ok, '结算应当成功');
    return { battleCap: a.lastMaxHp, outside: info() };
  };

  /* ⓪ 全新一局 + 空血上限：第一场进场血量就不能超过局外上限 */
  {
    T.abandon('endless');
    T.startEndlessRun();
    T.addBuff(T._debugRun('endless'), 'C47');
    const nx0 = T.nextBattle('endless');
    const me0 = mk(); nx0.adjustMe(me0);
    const cap0 = T.endlessInfo().run.curMaxHp;
    assert.ok(me0.maxHp > cap0, '战斗内上限应当高于局外上限：场内 ' + me0.maxHp + ' 场外 ' + cap0);
    assert.ok(me0.hp <= cap0, '第一场进场血量就不该超过局外上限：hp=' + me0.hp + ' 局外上限=' + cap0);
    /* 收尾：这一场已经取过 token，必须结算掉才能再取下一场。 */
    T.reportBattle('endless', T._debugRun('endless').attempt, true, me0.maxHp, me0.maxHp);
    T.abandon('endless');
    T.startEndlessRun();
  }

  /* ① 无临时上限时正常继承 */
  let r = fight(3000);
  assert.equal(r.outside.counter, 3000, '正常继承：计数器应当 = 剩余血量');
  assert.equal(r.outside.hp, 3000, '局外显示血量应当 = 3000');

  /* ② 战斗内上限被空血上限抬高 → 剩余血量超出局外上限时，**真裁**进计数器 */
  T.addBuff(T._debugRun('endless'), 'C47');           // +50% 空血上限
  r = fight(9000);
  assert.ok(r.battleCap > r.outside.cap, '战斗内上限应当高于局外上限：场内 ' + r.battleCap + ' 场外 ' + r.outside.cap);
  assert.equal(r.outside.counter, r.outside.cap,
    '计数器必须被局外上限真裁：实测 ' + r.outside.counter + '，局外上限 ' + r.outside.cap);
  assert.equal(r.outside.hp, r.outside.cap, '局外显示血量也要等于局外上限');

  /* ③ 再进战斗时血量不得高于局外上限 */
  let nx = T.nextBattle('endless');
  let me = mk(); nx.adjustMe(me);
  assert.ok(me.hp <= r.outside.cap,
    '进场血量不得高于局外上限：hp=' + me.hp + ' 局外上限=' + r.outside.cap);
  assert.equal(me.hp, r.outside.cap, '进场血量应当正好是计数器里那份');

  /* ④ 局外上限**变小**时，计数器向下同步（不保留多出来的血） */
  T.reportBattle('endless', T._debugRun('endless').attempt, true, me.maxHp, me.maxHp);
  const before = info();
  T._debugRun('endless').hpBonus = 0;                 // 失去长期上限加成（等价于卖掉/失去）
  const after = info();
  assert.ok(after.cap <= before.cap, '上限不该变大');
  assert.ok(after.counter <= after.cap,
    '计数器必须向下同步到新上限：计数器 ' + after.counter + ' 上限 ' + after.cap);

  /* ⑤ 只向下同步：上限变大不会凭空补血 */
  T._debugRun('endless').hpAbs = 1500;
  T._debugRun('endless').lastMaxHp = 5000;
  T._debugRun('endless').baseMaxHp = 5000;
  T.addBuff(T._debugRun('endless'), 'C29');           // +10% 长期上限
  const grew = info();
  assert.ok(grew.cap > 5000, '上限应当变大：' + grew.cap);
  assert.equal(grew.counter, 1500, '上限变大不该给计数器补血，实测 ' + grew.counter);
  assert.equal(grew.hp, 1500, '显示血量也不该被补');

  /* ⑥ 战斗开始后的回复类 buff 另外累加（不受裁剪影响） */
  const r6 = T._debugRun('endless');
  r6.hpAbs = 1000;
  /* 验证 healAbs：按最大生命百分比回血会**加**到计数器上 */
  const beforeHeal = info().counter;
  T.addBuff(T._debugRun('endless'), 'N08');           // 补给类：开战回血
  T.nextBattle('endless');                            // 开战 → 结算开战回血
  assert.ok(info().counter >= beforeHeal,
    '开战回血应当把计数器加上去（不受上限裁剪影响）：' + beforeHeal + ' → ' + info().counter);
  T.abandon('endless');
});

test('需求47：空血上限的基准是「当前上限」（含固定值成长），不是获得时的血量', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const mk = () => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 });
  /* 指定一组增益与固定值加成，返回这一场的上限与「空的部分」。 */
  const cap = (ids, flat, spendHp) => {
    S.newGame('empty' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    T.startEndlessRun();
    for (const id of ids) T.addBuff(T._debugRun('endless'), id);
    const r = T._debugRun('endless');
    if (flat) r.winHpFlat = flat;
    if (spendHp) r.spendGain = { power: 0, agility: 0, speed: 0, hp: spendHp };
    const nx = T.nextBattle('endless');
    const me = mk(); nx.adjustMe(me);
    return { maxHp: me.maxHp, hp: me.hp, empty: me.maxHp - me.hp };
  };

  /* ① 空血只按「百分比乘区」算时是对的 */
  const c46 = cap(['C46']);                       // +30% 空上限
  assert.equal(c46.maxHp, 6500, 'C46 把上限抬到 6500');
  assert.equal(c46.empty, 1500, '空的部分 = 5000 × 30%');

  /* ② **固定值成长必须并入空血基准**（这是本轮修的 bug）——
   * 以前写成 `me.maxHp × (1+百分比) × E`，固定值那部分没算进空血，
   * 于是以战养战 / 挥金如土叠起来后，空的部分明显偏小。 */
  const flat500 = cap(['C46'], 500);
  assert.equal(flat500.maxHp, 7150, '固定 +500 后上限应当是 7150，实测 ' + flat500.maxHp);
  assert.equal(flat500.empty, Math.round((5000 + 500) * 0.30),
    '空的部分要按「当前上限 5500」算 = 1650，实测 ' + flat500.empty);
  assert.ok(flat500.empty > c46.empty, '固定值成长变多时空的部分必须跟着变大');
  const spend500 = cap(['C46'], 0, 500);
  assert.equal(spend500.empty, flat500.empty, '挥金如土的固定生命同样要并入空血基准');

  /* ③ 多条空血上限按乘法叠加，空的部分乘数正确 */
  /* 多条空血上限在聚合层是**相加**的（agg.emptyMaxHpMul += …），
   * 所以 C46(30%) + C47(50%) = 80%：上限 9000、空的部分 4000。 */
  const both = cap(['C46', 'C47']);
  assert.equal(both.maxHp, 9000, 'C46+C47 的上限应当是 9000，实测 ' + both.maxHp);
  assert.equal(both.empty, 4000, '空的部分 = 5000 × (30%+50%) = 4000，实测 ' + both.empty);
  const n13 = cap(['N13']);                        // +100%
  assert.equal(n13.empty, 5000, 'N13 的空的部分 = 5000（一倍）');

  /* ④ 逐场重算：以战养战每胜 +5，空的部分应当随之上浮，而不是钉在获得时的值 */
  S.newGame('perbattle' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  T.addBuff(T._debugRun('endless'), 'C46');
  T.addBuff(T._debugRun('endless'), 'C11');        // 以战养战：每胜 +5 上限
  const empties = [];
  for (let i = 0; i < 4; i++) {
    const cur = T._debugRun('endless');
    if (!cur) break;
    if (cur.choices) { const p = T.pickChoice('endless', 0, null); if (p && !p.ok && p.needsReplace) T.pickChoice('endless', 0, ((cur.permanent || [])[0] || {}).id || null); continue; }
    if (cur.phase === 'shop') { T.continueFromShop(); continue; }
    if (cur.phase === 'checkpoint') { T.continueEndless(); continue; }
    const nx = T.nextBattle('endless');
    if (!nx || nx.ok === false) break;
    const me = mk(); nx.adjustMe(me);
    empties.push({ maxHp: me.maxHp, empty: me.maxHp - me.hp });
    const a = T._debugRun('endless');
    T.reportBattle('endless', a.attempt, true, me.maxHp, me.maxHp);
    if (!T._debugRun('endless')) break;
  }
  assert.ok(empties.length >= 3, '至少要跑出 3 场：' + JSON.stringify(empties));
  for (let i = 1; i < empties.length; i++) {
    assert.ok(empties[i].empty > empties[i - 1].empty,
      '空的部分必须随成长逐场上浮（第 ' + i + ' 场）：' + JSON.stringify(empties));
  }
  T.abandon('endless');
});

test('需求48：吞噬成长 / 以战养战 的累计生命上限在被替换后不消失', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const mk = () => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 });
  /* 攒 N 场，然后把永久槽填满并**替换掉** target，比较替换前后的上限。 */
  /* 这段测量假定槽位上限固定为 5（填满 5 个就必须替换）。若循环里恰好选到
   * 「扩容背包 / 仓库钥匙」这类 permSlot 增益，上限会变成 6/7，5 个占位就不再是满格，
   * 「应当要求替换」的断言会偶发红（实测约 1/12）。所以这里拒绝扩容类与增幅水晶。 */
  const pickNoSlotNoC15 = (run) => {
    const ch = (run && run.choices) || [];
    const bad = (x) => {
      const def = TD.BUFF_BY_ID[x && x.id];
      return !!(def && def.mods && (def.mods.permSlot || def.mods.globalMul));
    };
    let i = ch.findIndex((x) => !bad(x));
    if (i < 0) i = 0;
    const p = T.pickChoice('endless', i, null);
    if (p && !p.ok && p.needsReplace) T.pickChoice('endless', i, ((run.permanent || [])[0] || {}).id || null);
    return p;
  };
  const growThenReplace = (target, battles) => {
    S.newGame('keep' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    T.startEndlessRun();
    T.addBuff(T._debugRun('endless'), target);
    for (let i = 0; i < battles; i++) {
      const cur = T._debugRun('endless');
      if (!cur) break;
      cur.env = [];
      if (cur.choices) { pickNoSlotNoC15(cur); continue; }
      if (cur.phase === 'shop') { T.continueFromShop(); continue; }
      if (cur.phase === 'checkpoint') { T.continueEndless(); continue; }
      const nx = T.nextBattle('endless');
      if (!nx || nx.ok === false) break;
      const me = mk(); nx.adjustMe(me);
      const a = T._debugRun('endless');
      T.reportBattle('endless', a.attempt, true, me.maxHp, me.maxHp);
      if (!T._debugRun('endless')) break;
    }
    /* 只保留 target 的累计，把列表换成「target + 几个占位」并填满槽位 */
    const r = T._debugRun('endless');
    const cap = 5 + Math.max(0, Number(r.permSlots) || 0);
    const others = ['C21', 'C22', 'C23', 'C26', 'C27', 'C28'].filter((x) => x !== target).map((x) => ({ id: x, stacks: 1 }));
    r.permanent = [{ id: target, stacks: 1 }].concat(others).slice(0, cap);
    const before = { cap: T.endlessInfo().run.curMaxHp, winMaxHp: Number(r.winMaxHp) || 0,
      winHpFlat: Number(r.winHpFlat) || 0, hpBonus: Number(r.hpBonus) || 0 };
    const needs = T.addBuff(T._debugRun('endless'), 'C28', null);
    assert.ok(needs && needs.needsReplace, '槽位填满后应当要求替换');
    const out = T.addBuff(T._debugRun('endless'), 'C28', target);
    assert.ok(out && out.ok, '替换应当成功：' + ((out && out.msg) || ''));
    const r2 = T._debugRun('endless');
    const after = { cap: T.endlessInfo().run.curMaxHp, winMaxHp: Number(r2.winMaxHp) || 0,
      winHpFlat: Number(r2.winHpFlat) || 0, hpBonus: Number(r2.hpBonus) || 0 };
    assert.ok(!(r2.permanent || []).some((b) => b.id === target), target + ' 应当已被换掉');
    return { before: before, after: after };
  };

  /* ① C07 吞噬成长（百分比累计）：换掉后累计冻结进 run.hpBonus，上限不回落 */
  const c07 = growThenReplace('C07', 5);
  assert.ok(c07.before.winMaxHp > 0, '替换前应当攒到了成长：' + JSON.stringify(c07.before));
  assert.ok(c07.before.cap > 5000, '替换前上限应当高于基础：' + c07.before.cap);
  assert.equal(c07.after.winMaxHp, 0, '替换后成长累计字段清零');
  assert.ok(Math.abs(c07.after.hpBonus - (c07.before.hpBonus + c07.before.winMaxHp)) < 1e-9,
    '替换后应当把那份累计**追加**进 hpBonus：' + JSON.stringify(c07));
  assert.equal(c07.after.cap, c07.before.cap,
    'C07 被替换后上限不该回落：' + c07.before.cap + ' → ' + c07.after.cap);

  /* ② C11 以战养战（固定值累计）：换掉后按比例折算进 hpBonus，上限不回落 */
  const c11 = growThenReplace('C11', 5);
  assert.ok(c11.before.winHpFlat > 0, '替换前应当攒到固定值成长：' + JSON.stringify(c11.before));
  assert.ok(c11.before.cap > 5000, '替换前上限应当高于基础：' + c11.before.cap);
  assert.equal(c11.after.winHpFlat, 0, '替换后固定值累计字段清零');
  assert.ok(c11.after.hpBonus > c11.before.hpBonus,
    '替换后应当把固定值折算成比例**追加**进 hpBonus：' + JSON.stringify(c11));
  assert.equal(c11.after.cap, c11.before.cap,
    'C11 被替换后上限不该回落：' + c11.before.cap + ' → ' + c11.after.cap);

  /* ③ 静置不动时上限也不该自己变化（确认冻结值稳定） */
  const again = T.endlessInfo().run.curMaxHp;
  assert.equal(again, c11.after.cap, '冻结后上限应当稳定不变');
  T.abandon('endless');
});
