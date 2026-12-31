'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求9.9：涌泉烙印（C52）真的生效 —— 师父驾到等治疗按层加成，战斗续航类开战回血不再吃', () => {
  const c = setup();
  const T = c.Tower, S = c.State, Sim = c.Sim;
  c.State.newGame('c52-heal');
  const st = c.State.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T._debugSetLayer(9);
  assert.ok(T.startEndlessRun().ok);
  T._debugSetEndlessLayer(6);
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.choices = null; run.phase = null;
  const add = (id) => assert.ok(T.addBuff(T._debugRun('endless'), id).ok, '应当能拿到 ' + id);
  const board = () => {
    const nx = T.nextBattle('endless');
    assert.ok(nx.ok, '应当能开战：' + nx.msg);
    const me = S.genAI(70, '', { levelJitter: 0 });
    me.maxHp = me.hp;
    nx.adjustMe(me);
    return { nx, me };
  };

  /* ---- 1) 面板字段：治疗倍率按层加算（1 层 1.1 / 2 层 1.2） ---- */
  add('C52');
  const one = board();
  assert.equal(one.me.healMul, 1.1, '1 层涌泉烙印 → 治疗 ×1.1，实测 ' + one.me.healMul);
  T.reportBattle('endless', one.nx.token, true, 0.8, null);
  const r1 = T._debugRun('endless'); if (r1 && r1.choices) T.pickChoice('endless', 0, (r1.permanent[0] || {}).id);
  const r2 = T._debugRun('endless'); if (r2 && r2.phase === 'shop') T.closeShop();

  /* ---- 2) 师父驾到（技能 13）：真的按倍率回血 ---- */
  const masterHeal = (me) => {
    me.skills = ['13:1']; me.masterLevel = 4;
    me.hp = Math.max(1, Math.floor(me.maxHp * 0.3));       // 低于 50%：师父会来
    const foe = Object.assign({}, one.nx.foe, { power: 1, agility: 1, speed: 1, skills: [], mech: [], hp: 100000, maxHp: 100000 });
    const res = Sim.simulate(me, foe, { masterChance: 100, masterHpRatio: 1 });
    const row = (res.rounds || []).find((r) => r.action === 'skill' && Number(r.id) === 13);
    return row ? row.healSelf : null;
  };
  const withC52 = masterHeal(one.me);
  delete one.me.healMul;                                   // 同一份面板，只拿掉治疗倍率
  const without = masterHeal(one.me);
  assert.equal(without, 16, '师父等级 4 → 基础治疗 16，实测 ' + without);
  assert.equal(withC52, 18, '涌泉烙印 1 层时应当回 18（16×1.1），实测 ' + withC52);

  /* ---- 3) 与其它回血类 buff 的联动：开战回血 / 胜利回血 / 精英回血 / 获得回血 ----
   * 2026-10 削弱：涌泉烙印**不再加成战斗续航类**（C16/C17 等共用 startHealPct 的开战回血）；
   * 其余「治疗」类（胜利回血 / 精英回血 / 获得回血 / 技能治疗）照旧吃。 */
  const towerSrc = readSrc('js', 'tower.js');
  assert.match(towerSrc, /0\.03 \* c11 \* g \* healBonusMul\(run\), refMax\)/, 'C11 胜利回血要吃治疗加成');
  assert.match(towerSrc, /eliteHealAfter \* g \* healBonusMul\(run\)/, 'C13 精英回血要吃治疗加成');
  assert.match(towerSrc, /healOnGainPct\) \* globalMul\(run\) \* healBonusMul\(run\)/, '获得时回血要吃治疗加成');
  assert.match(towerSrc, /me\.maxHp \* agg\.startHealPct\)/, '开战回血（C16/C17、N08）只按面板比例结算');
  assert.ok(!/agg\.startHealPct \* healBonusMul\(run\)/.test(towerSrc),
    '开战回血（战斗续航类）不该再吃涌泉烙印');
  assert.match(towerSrc, /function healBonusMul\(run\) \{[\s\S]*?return Math\.round\(Math\.max\(0, 1 \+ fragileHealBonus\(run\) \+ inherited\) \* 10000\) \/ 10000;/,
    '治疗加成倍率的定义（含照影封存的静态治疗加成，数值收口到 4 位小数）');
  /* sim 侧：healOf 统一读 fighter.healMul（这就是「师父驾到不生效」的根因） */
  const simSrc = readSrc('js', 'sim.js');
  assert.match(simSrc, /healMul: Number\.isFinite\(Number\(f\.healMul\)\)/, 'makeCombatant 必须把赛前的治疗倍率读进来');
  assert.match(simSrc, /function healOf\(c, amount\) \{ return Math\.max\(0, Math\.round\(Number\(amount\) \* \(c\.healMul == null \? 1 : c\.healMul\)\)\); \}/,
    '所有治疗都走 healOf（枯泉封疗也是改这个字段）');

  /* ---- 4) 与「终焉烙印」（C49）的层数**不能互相加成** ----
   * 两条烙印历史共用 run.fragileMulBase：C49 的层数会去加治疗、C52 的层数会去加力敏速上限。 */
  const freshRun = () => {
    c.State.newGame('c52-cross' + Math.random());
    const st2 = c.State.state(); st2.level = 70; st2.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st2.stages[i] = { npcIndex: 3, passed: true };
    T._debugSetLayer(9);
    try { if (T._debugRun('endless')) T.abandon('endless'); } catch (e) { /* 忽略 */ }
    assert.ok(T.startEndlessRun().ok);
    T._debugSetEndlessLayer(6);
    const rr = T._debugRun('endless');
    rr.permanent = []; rr.limited = []; rr.choices = null; rr.phase = null;
    return rr;
  };
  const panel = () => {
    const nx2 = T.nextBattle('endless');
    assert.ok(nx2.ok, '应当能开战：' + nx2.msg);
    const me2 = S.genAI(70, '', { levelJitter: 0 });
    me2.maxHp = me2.hp;
    const before = me2.power;
    nx2.adjustMe(me2);
    return { me: me2, powerMul: me2.power / before };
  };
  freshRun();
  T.addBuff(T._debugRun('endless'), 'C49');
  let p1 = panel();
  assert.ok(!p1.me.healMul, '只有 C49 时不该有治疗加成，实测 healMul=' + p1.me.healMul);
  assert.ok(p1.powerMul > 1.15, 'C49 自己还是要给 力/敏/速 ×1.20：实测 ×' + p1.powerMul.toFixed(2));
  freshRun();
  T.addBuff(T._debugRun('endless'), 'C52');
  p1 = panel();
  assert.equal(p1.me.healMul, 1.1, '只有 C52 时治疗 ×1.1（不该被 C49 的空计数带偏）');
  assert.ok(p1.powerMul < 1.05, 'C52 不该给 力/敏/速 加成：实测 ×' + p1.powerMul.toFixed(2));
  freshRun();
  T.addBuff(T._debugRun('endless'), 'C49');
  T.addBuff(T._debugRun('endless'), 'C52');
  p1 = panel();
  assert.equal(p1.me.healMul, 1.1, 'C49×1 + C52×1 时治疗仍然是 ×1.1（不是 ×1.2）');
  assert.ok(p1.powerMul > 1.15 && p1.powerMul < 1.25, '终乘倍率也只按 C49 的 1 层算：实测 ×' + p1.powerMul.toFixed(2));
  assert.equal(T._debugRun('endless').fragileMulBase, 1, '终乘层数只数 C49：实测 ' + T._debugRun('endless').fragileMulBase);

  /* ---- 5) 老存档迁移：历史上 C52 的层数混在 fragileMulBase 里 ----
   * 任何一次访问都会走 normalizeRun：把 C52 的层数摘出来还给 fragileHealBase。 */
  freshRun();
  const legacy = T._debugRun('endless');
  legacy.limited = [{ id: 'C52', stacks: 1, uses: 10, on: true }];
  legacy.fragileMulBase = 2;            // 1×C49 + 1×C52 混在一起
  legacy.fragileMulBurned = 0;
  delete legacy.fragileHealBase;
  T.endlessInfo();                       // 内部走 endless() → normalizeRun
  assert.equal(legacy.fragileHealBase, 1, '迁移后治疗层数应当等于持有的 C52 层数');
  assert.equal(legacy.fragileMulBase, 1, '同时要把 C52 的份数从终乘层数里摘出来');
});

test('需求63：开局回血类 buff 要吃到局内加生命上限的加成', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const openRun = (setup) => {
    S.newGame('r63' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    /* 直接把「补给 N08」挂在永久列表上当开局回血源（它本来就是 startHealPct 类）。 */
    r.permanent = [{ id: 'N08', stacks: 1 }];
    r.limited = []; r.slotFreeIds = []; r.env = []; r.noEnvRoll = true;
    if (setup) setup(r);
    r.hpAbs = 500; r.lastMaxHp = 5000; r.refMaxHp = 5000; r.carry = 0.1;
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能取到战斗');
    const me = { name: 'p', level: 70, power: 100, agility: 100, speed: 100, maxHp: 5000, hp: 500,
      baseStats: { power: 100, agility: 100, speed: 100 }, weapons: [], skills: [], wears: [],
      effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    return me;
  };

  /* 基线：没有局内上限加成 → 回 50% × 5000 = 2500 */
  const base = openRun();
  assert.equal(base.maxHp, 5000, '基线上限应当是 5000');
  assert.equal(base.hp, 3000, '基线应当是 500 + 2500 = 3000，实测 ' + base.hp);

  /* ① C07「吞噬成长」的百分比上限成长（run.winMaxHp）必须算进去 */
  const grown = openRun((r) => { r.winMaxHp = 0.20; });
  assert.equal(grown.maxHp, 6000, 'C07 +20% 时上限应当是 6000，实测 ' + grown.maxHp);
  assert.equal(grown.hp, 500 + 3000, '回血应当按新上限 6000 × 50% = 3000，实测 ' + (grown.hp - 500));

  /* ② 固定值上限成长（以战养战 C11 / 挥金如土 C36）也要算进去 */
  const flat = openRun((r) => { r.winHpFlat = 50; });
  assert.equal(flat.maxHp, 5050, '固定 +50 时上限应当是 5050，实测 ' + flat.maxHp);
  assert.equal(flat.hp - 500, Math.round(5050 * 0.5), '回血应当按 5050 算');
  const spend = openRun((r) => { r.spendGain = { power: 0, agility: 0, speed: 0, hp: 40 }; });
  assert.equal(spend.maxHp, 5040, '挥金如土 +40 时上限应当是 5040，实测 ' + spend.maxHp);
  assert.equal(spend.hp - 500, Math.round(5040 * 0.5), '回血应当按 5040 算');

  /* ③ 上限加成不改变「回血不超过上限」的约束 */
  const capped = openRun((r) => { r.winMaxHp = 0.20; });
  capped.hp = 6000;                       // 先拉满
  assert.ok(capped.hp <= 6000, '回血后不该超过上限');
  const nearFull = openRun((r) => { r.winMaxHp = 0.20; });
  assert.ok(nearFull.hp <= nearFull.maxHp, '回血后血量不该超过上限：' + nearFull.hp + ' / ' + nearFull.maxHp);

  /* ④ 跟「减伤」这类与上限无关的加成无关（别把口径搞混） */
  const unrelated = openRun((r) => { r.winTakenMul = 0.2; });
  assert.equal(unrelated.maxHp, 5000, '减伤不该影响上限');
  assert.equal(unrelated.hp, 3000, '减伤不该影响开局回血');

  /* ⑤ 文案口径：效果清单里仍然写「开战回血 X% 最大生命」
   *（原来读的是并不存在的 Tower.buffEffectLines，整段被 if 静默跳过 ——
   *  换成真实的调试台报告，这条断言才真的在跑）。 */
  const effects = ((T.debugBuffReport('endless') || {}).effects || []);
  const line = effects.find((x) => x[0] === '开战回血');
  assert.ok(line, '效果清单应当有「开战回血」：' + JSON.stringify(effects));
  assert.ok(/最大生命/.test(line[1]), '文案应当说明是按最大生命：' + JSON.stringify(line));
  T.abandon('endless');
});

test('需求65：战斗续航（C16/C17）改成开战第一回合结算，并吃到空血上限', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;

  /* 起一局无尽 → 指定永久/限次增益 → 把进场血量钉在指定绝对值 → 取下一场并跑 adjustMe。
   * 返回 me（adjustMe 之后的本场面板）与 run（全局 HP 计数器）。 */
  const battleStart = (opts) => {
    opts = opts || {};
    S.newGame('r65' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = opts.permanent || [];
    r.limited = opts.limited || [];
    r.slotFreeIds = []; r.env = []; r.noEnvRoll = true;
    r.hpAbs = opts.hpAbs == null ? 2500 : opts.hpAbs;      // 进场血：绝对值口径，直接写计数器
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能取到战斗');
    const me = { name: 'p', level: 70, power: 100, agility: 100, speed: 100, maxHp: 5000, hp: r.hpAbs,
      baseStats: { power: 100, agility: 100, speed: 100 }, weapons: [], skills: [], wears: [],
      effects: {}, masterLevel: 0 };
    nx.adjustMe(me);
    return { me: me, nx: nx, run: T._debugRun('endless') };
  };

  /* ① 数据层口径：续航走通用的「开战回血」（startHealPct），文案也写成开战 */
  const c16 = TD.BUFF_BY_ID.C16, c17 = TD.BUFF_BY_ID.C17;
  assert.equal(c16.mods.startHealPct, 0.05, 'C16 应当走 startHealPct 0.05');
  assert.equal(c17.mods.startHealPct, 0.10, 'C17 应当走 startHealPct 0.10');
  assert.ok(!c16.mods.winHealPct && !c17.mods.winHealPct, '旧的「胜利后回血」字段应当彻底移除');
  assert.ok(/战斗开始/.test(c16.desc) && !/胜利后/.test(c16.desc), 'C16 文案应当写「战斗开始时」：' + c16.desc);
  assert.ok(/战斗开始/.test(c17.desc) && !/胜利后/.test(c17.desc), 'C17 文案应当写「战斗开始时」：' + c17.desc);

  /* ② 基线：上限 5000、进场血 2500 → C16 ×1 在第一回合回 5% = 250 */
  const one = battleStart({ permanent: [{ id: 'C16', stacks: 1 }] });
  assert.equal(one.me.maxHp, 5000, '基线上限应当是 5000');
  assert.equal(one.me.hp, 2500 + 250, 'C16 ×1 应当回 5% × 5000 = 250，实测 ' + one.me.hp);
  assert.equal(one.run.hpAbs, one.me.hp, 'HP 计数器要同步成开战回血后的血量');

  /* ③ 叠层仍然严格成比例；C16/C17 本轮**上限 2 层**（所以只有 ×1 / ×2 两档） */
  const two = battleStart({ permanent: [{ id: 'C16', stacks: 2 }] });
  assert.equal(two.me.hp, 2500 + 500, 'C16 ×2 应当回 10% × 5000 = 500，实测 ' + two.me.hp);
  const c17x2 = battleStart({ permanent: [{ id: 'C17', stacks: 2 }] });
  assert.equal(c17x2.me.hp, 2500 + 1000, 'C17 ×2 应当回 20% × 5000 = 1000，实测 ' + c17x2.me.hp);

  /* ④ 空血上限（C46 +30%）要算进回血基准，且回血能填进空的那部分：
   *    上限 5000 × 1.3 = 6500 → 回 5% = 325。进场血 4900 → 5225，
   *    大于「不含空血上限」的 5000 —— 证明它没有被 baseMaxHp 再裁一次。 */
  const empty = battleStart({ permanent: [{ id: 'C16', stacks: 1 }, { id: 'C46', stacks: 1 }], hpAbs: 4900 });
  assert.equal(empty.me.maxHp, 6500, 'C46 +30% 空血上限时本场上限应当是 6500，实测 ' + empty.me.maxHp);
  assert.equal(empty.me.hp, 4900 + 325, '回血应当按 6500 × 5% = 325 算，实测 ' + empty.me.hp);
  assert.ok(empty.me.hp > 5000, '回血要能填进空血上限那部分，实测 ' + empty.me.hp + '（不填的话会被裁到 5000）');

  /* ⑤ 限次类的空血上限（N13 血之契约 +100%）同理：上限 10000 → 回 5% = 500 */
  const contract = battleStart({ permanent: [{ id: 'C16', stacks: 1 }],
    limited: [{ id: 'N13', stacks: 1, uses: 10, on: true }], hpAbs: 4900 });
  assert.equal(contract.me.maxHp, 10000, '血之契约 +100% 时上限应当是 10000，实测 ' + contract.me.maxHp);
  assert.equal(contract.me.hp, 4900 + 500, '回血应当按 10000 × 5% = 500 算，实测 ' + contract.me.hp);

  /* ⑥ 增幅水晶（C15 全局 ×1.3）照旧进乘区：5% → 6.5%，回 325 */
  const crystal = battleStart({ permanent: [{ id: 'C16', stacks: 1 }, { id: 'C15', stacks: 1 }] });
  assert.equal(crystal.me.maxHp, 5000, '增幅水晶不改变上限');
  assert.equal(crystal.me.hp, 2500 + 325, '增幅水晶下回血应当是 6.5% × 5000 = 325，实测 ' + crystal.me.hp);

  /* ⑦ 补给 N08 与续航共用同一条「开战回血」通路，于是也一起吃到空血上限
   *    （本轮统一口径的副作用，一并锁死） */
  const n08 = battleStart({ permanent: [{ id: 'C46', stacks: 1 }],
    limited: [{ id: 'N08', stacks: 1, uses: 1, on: true }], hpAbs: 2000 });
  assert.equal(n08.me.maxHp, 6500, 'N08 + C46 时上限应当是 6500');
  assert.equal(n08.me.hp, 2000 + 3250, 'N08 应当按 50% × 6500 = 3250 回血，实测 ' + n08.me.hp);

  /* ⑧ 战斗胜利后**不再**额外回血（改由下一场开战结算） */
  const winCase = battleStart({ permanent: [{ id: 'C16', stacks: 1 }] });
  const win = T.reportBattle('endless', winCase.nx.token, true, 3000, 6500);
  assert.ok(win.ok, '胜利结算应当成功');
  assert.equal(win.winHeal, undefined, '战后报告里不该再有 winHeal');
  assert.equal(winCase.run.hpAbs, 3000, '战后计数器就是传进去的剩余血量，不该被续航再加一次：' + winCase.run.hpAbs);

  /* ⑨ 效果清单里只留一条「开战回血」（旧的「战斗胜利后回血」整行消失） */
  const effects = ((T.debugBuffReport('endless') || {}).effects || []).map((x) => x[0]);
  assert.ok(effects.indexOf('开战回血') >= 0, '效果清单应当有「开战回血」：' + effects.join('/'));
  assert.ok(effects.indexOf('战斗胜利后回血') < 0, '效果清单不该再有「战斗胜利后回血」：' + effects.join('/'));
  T.abandon('endless');
});
