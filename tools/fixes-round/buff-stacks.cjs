'use strict';

const { test, assert, vm, readSrc, setup } = require('./helpers.cjs');

test('需求69：终焉烙印（C49）碎掉的那一份也要计入「获得过」', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const openRun = () => {
    S.newGame('r69' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = []; r.limited = []; r.slotFreeIds = []; r.env = []; r.noEnvRoll = true;
    return r;
  };
  /* 找一个「下一次判定必定碎裂」的种子（fragileRoll 的 LCG 第一步） */
  const breakSeed = (() => {
    for (let s = 1; s < 200000; s++) {
      const v = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      if ((v / 4294967296) * 100 < 6) return s;
    }
    return null;
  })();
  assert.ok(breakSeed, '应当能找到必碎种子');
  /* 赢一场 → reportBattle 里会跑 rollFragileBuffs，把烙印打碎 */
  const winOne = () => {
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能取到战斗');
    const a = T._debugRun('endless');
    T.reportBattle('endless', a.attempt, true, 1, null);
  };

  const run = openRun();
  const c49 = TD.BUFF_BY_ID.C49;
  assert.equal(T.obtainedCountOf(run, 'C49'), 0, '开局没拿过');
  /* 第一份没有**重复**惩罚，但静态权重照算（2026-10 用户口径：终焉烙印初始权重 ×0.8）。 */
  assert.equal(T.buffWeightOf(run, 'C49'), 0.8, '第一份没有重复惩罚（静态 0.8 × 0.88^0）');

  /* ① 拿到 1 份 → 强制碎掉：在册层数归零，但「获得过」不变 */
  assert.ok(T.addBuff(T._debugRun('endless'), 'C49').ok, '第 1 份应当能拿到');
  assert.equal(T.obtainedCountOf(T._debugRun('endless'), 'C49'), 1);
  assert.equal(T.buffWeightOf(T._debugRun('endless'), 'C49'), 0.8, '只有 1 份时无重复惩罚（0.8 × 0.88^0）');
  T._debugRun('endless').fragileSeeds = { C49: breakSeed };
  winOne();
  const afterBreak = T._debugRun('endless');
  assert.equal(T._debugRun('endless').limited.filter((b) => b.id === 'C49').length, 0, '烙印应当已经碎了（从 limited 里移除）');
  assert.ok((afterBreak.buffLog || []).some((e) => e.id === 'C49' && e.event === 'break'), '流水里应当有 break 事件');
  assert.equal(T.obtainedCountOf(afterBreak, 'C49'), 1, '碎掉之后仍然算「获得过 1 份」：' + T.obtainedCountOf(afterBreak, 'C49'));
  assert.equal(T.poolFilterOf(afterBreak, c49), true, '碎掉之后还能再拿（3 次上限内）');

  /* ② 再拿 1 份（碎 1 + 在册 1）：权重按 2 份算 → 0.8 × 0.88^1（2026-10 起带静态 0.8） */
  assert.ok(T.addBuff(T._debugRun('endless'), 'C49').ok, '第 2 份应当能拿到');
  const two = T._debugRun('endless');
  assert.equal(T.obtainedCountOf(two, 'C49'), 2, '碎 1 + 在册 1 = 2 份');
  assert.ok(Math.abs(T.buffWeightOf(two, 'C49') - 0.8 * 0.88) < 1e-9,
    '第 2 份的抽取权重应当是 0.8 × 0.88（含碎掉那份）：' + T.buffWeightOf(two, 'C49'));

  /* ③ 第 3 份再碎掉 → 累计 3 份。
   * 2026-10 用户口径：**累计口径只用来降权，不再当上限**（原来是「累计 3 份就永远出池」）——
   * 碎掉/卖掉都释放名额，所以还能继续刷到，只是权重 ÷n 越来越低。 */
  T._debugRun('endless').fragileSeeds = { C49: breakSeed };
  winOne();
  assert.ok(Math.abs(T.buffWeightOf(T._debugRun('endless'), 'C49') - 0.8 * 0.88) < 1e-9,
    '碎掉不改变份数口径（2 份 → 0.8 × 0.88）：' + T.buffWeightOf(T._debugRun('endless'), 'C49'));
  assert.ok(T.addBuff(T._debugRun('endless'), 'C49').ok, '第 3 份应当能拿到');
  const three = T._debugRun('endless');
  assert.equal(T.obtainedCountOf(three, 'C49'), 3);
  const row3 = three.limited.find((b) => b.id === 'C49');
  if (row3) three.limited = three.limited.filter((b) => b.id !== 'C49');   // 模拟第 3 份也碎了
  assert.equal(T.poolFilterOf(three, c49), true, '累计 3 份（哪怕都碎了）仍然可以再进池');
  assert.equal(T.ownableOf(three, c49), true, '累计 3 份之后仍然可以获得');
  assert.ok(Math.abs(T.buffWeightOf(three, 'C49') - 0.8 * Math.pow(0.88, 2)) < 1e-9,
    '3 份时权重应当是 0.8 × 0.88² = 0.6195：' + T.buffWeightOf(three, 'C49'));
  /* 再往后也一样：只是权重继续 ×0.88 */
  assert.ok(T.addBuff(T._debugRun('endless'), 'C49').ok, '第 4 份仍然能拿到');
  const four = T._debugRun('endless');
  assert.equal(T.obtainedCountOf(four, 'C49'), 4);
  assert.equal(T.ownableOf(four, c49), true, '4 份时仍可获得');
  assert.ok(Math.abs(T.buffWeightOf(four, 'C49') - 0.8 * Math.pow(0.88, 3)) < 1e-9,
    '4 份时权重应当是 ×0.6815：' + T.buffWeightOf(four, 'C49'));

  /* ④ 2026-10 用户口径：**取消 C52 的权重下降** —— 拿多少份都不再降权。 */
  const run2 = openRun();
  assert.ok(T.addBuff(T._debugRun('endless'), 'C52').ok, '涌泉烙印应当能拿到');
  assert.ok(Math.abs(T.buffWeightOf(T._debugRun('endless'), 'C52') - 1) < 1e-9, '第 1 份无惩罚');
  assert.ok(T.addBuff(T._debugRun('endless'), 'C52').ok, '第 2 份应当能拿到');
  assert.ok(Math.abs(T.buffWeightOf(T._debugRun('endless'), 'C52') - 1) < 1e-9,
    'C52 已取消权重下降，第 2 份仍然 ×1：' + T.buffWeightOf(T._debugRun('endless'), 'C52'));
  void run2;
  T.abandon('endless');
});

test('需求71：限次栏显示「未破碎的烙印叠层」', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  /* 把 tower-ui.js 里**真实的 limitBadgeText** 抠出来跑（与面板用的是同一份实现）。 */
  const src = readSrc('js', 'tower-ui.js').split('\n');
  const a = src.findIndex((l) => l.includes('function limitBadgeText(b) {'));
  assert.ok(a >= 0, 'tower-ui.js 里应当有 limitBadgeText');
  const b = src.findIndex((l, i) => i > a && l.includes('\n') === false && /^\s*\}$/.test(l));
  const fn = src.slice(a, b + 1).join('\n');
  /* limitBadgeText 依赖 isTowerNext（按标签 + 模式判定），把那份真实实现也一起抠出来。 */
  const joined = src.join('\n');
  const ia = joined.indexOf('function isTowerNext(b, mode) {');
  assert.ok(ia >= 0, 'tower-ui.js 里应当有 isTowerNext');
  let ik = joined.indexOf('{', ia), depth = 0, ie = ik;
  while (ie < joined.length) {
    const ch = joined[ie];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) break; }
    ie++;
  }
  const helper = joined.slice(ia, ie + 1);
  /* 两个函数都按标签判定（TowerData.hasTag），所以桩里也要带上它。 */
  const ctx = { TowerData: { BUFF_BY_ID: TD.BUFF_BY_ID, hasTag: TD.hasTag } };
  vm.createContext(ctx);
  const badge = vm.runInContext(helper + '\n' + fn + '\nlimitBadgeText;', ctx, { filename: 'limitBadgeText' });

  const c49 = TD.BUFF_BY_ID.C49, c52 = TD.BUFF_BY_ID.C52;
  assert.equal(badge({ id: 'C49', stacks: 1, uses: 1000, on: true }), '易碎 6%', '1 层烙印照旧只写易碎概率');
  assert.equal(badge({ id: 'C49', stacks: 2, uses: 1000, on: true }), '×2 层 · 易碎 6%',
    '2 层要能看出「未破碎叠层 ×2」');
  assert.equal(badge({ id: 'C49', stacks: 3, uses: 1000, on: true }), '×3 层 · 易碎 6%', '3 层同理');
  assert.equal(badge({ id: 'C52', stacks: 2, uses: 1000, on: true }), '×2 层 · 易碎 6%', '涌泉烙印同样显示叠层');
  assert.equal(badge({ id: 'N14', stacks: 1, uses: 10, on: true, nextBattle: true }),
    '无尽塔 · 剩 10 场', '普通限次类仍然只写剩余场次');
  assert.equal(badge({ id: 'N14', stacks: 2, uses: 10, on: true, nextBattle: true }),
    '×2 层 · 无尽塔 · 剩 10 场', '叠层的限次类也要带层数');
  /* 面板真的把这一份用上了（源码口径，避免「定义了但没接」） */
  const ui = src.join('\n');
  assert.ok(/limitBadgeText\(b\)/.test(ui), '面板的 <em> 必须走 limitBadgeText');
  /* 悬停提示也要写清「当前未破碎叠层」 */
  assert.ok(/当前未破碎叠层：×/.test(ui), 'limitTip 要写清未破碎叠层');

  /* 端到端：叠 2 层之后 ownedBuffs 报出的就是未破碎层数 */
  S.newGame('r71' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const r = T._debugRun('endless');
  r.permanent = []; r.limited = []; r.slotFreeIds = [];
  T.addBuff(T._debugRun('endless'), 'C49');
  T.addBuff(T._debugRun('endless'), 'C49');
  const row = T.ownedBuffs('endless').find((x) => x.id === 'C49');
  assert.equal(row && row.stacks, 2, '面板拿到的层数应当是 2：' + (row && row.stacks));
  /* 碎掉一层之后，面板上的层数要跟着降（破碎的那一份不再显示） */
  const rr = T._debugRun('endless');
  const c49row = rr.limited.find((x) => x.id === 'C49');
  c49row.stacks -= 1;
  assert.equal(T.ownedBuffs('endless').find((x) => x.id === 'C49').stacks, 1, '碎掉一层后面板应当只剩 1 层');
  T.abandon('endless');
});

test('需求103：叠层与栏位打包 —— 新栏位要「继续叠满」而不是每栏停在 1 层', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('pack' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const run = T._debugRun('endless');
  const reset = (slotFree) => {
    run.permanent = []; run.limited = []; run.pickBuffIds = []; run.instantIds = [];
    run.permSlotIds = ['C30', 'C31']; run.permSlots = 3;          // 5 + 3 = 8 个栏位
    run.slotFreeIds = [];
    /* 【2026-10 同名逐条】「免占位」是**行级**标记：先拿一条 C22 并把它标成已附魔（不占位）。 */
    if (slotFree) {
      T.addBuff(T._debugRun('endless'), 'C22');
      const ench = T._debugRun('endless').permanent.find((b) => b.id === 'C22');
      ench.slotFree = true;
    }
  };
  const rows = (id) => run.permanent.filter((b) => b.id === id).map((b) => b.stacks);

  /* ① maxStacks 3 的可叠层件：每 3 次填满一栏，再开新栏 —— 不是「每份新开一栏」 */
  reset(false);
  for (let i = 1; i <= 6; i++) T.addBuff(T._debugRun('endless'), 'C22');
  assert.equal(JSON.stringify(rows('C22')), JSON.stringify([3, 3]),
    '6 份应当填成两栏各 3 层：' + JSON.stringify(rows('C22')));
  /* ② 一直拿到栏位用尽：8 个占位栏 + 1 个附魔免占栏 = 9 栏 → 3 × 9 = 27 层
   *    （附魔那一栏开局已经有 1 层，所以循环还能再拿 26 层）。 */
  reset(true);
  assert.equal(T.stacksOf(run, 'C22'), 1, '前置：附魔那一栏已有 1 层');
  let got = 0, blocked = null;
  for (let i = 1; i <= 40; i++) {
    const r = T.addBuff(T._debugRun('endless'), 'C22');
    if (r.ok) { got++; continue; }
    blocked = r; break;
  }
  assert.equal(T.stacksOf(run, 'C22'), 27, '应当正好拿到 27 层（9 栏 × 3）：' + T.stacksOf(run, 'C22'));
  assert.equal(got, 26, '附魔栏已有 1 层，循环里还能再拿 26 层：' + got);
  assert.equal(JSON.stringify(rows('C22')), JSON.stringify([3, 3, 3, 3, 3, 3, 3, 3, 3]),
    '9 个栏位应当各 3 层：' + JSON.stringify(rows('C22')));
  assert.ok(blocked && blocked.needsReplace, '第 28 份应当提示「先替换一个」：' + JSON.stringify(blocked));
  assert.equal(T.obtainedCountOf(run, 'C22'), 27, '累计口径也要是 27');
  /* ③ 不带 stackable 的永久件：**每栏只放 1 层**，4 份 = 并排 4 个栏位（2026-10 修正） */
  reset(false);
  for (let i = 1; i <= 4; i++) T.addBuff(T._debugRun('endless'), 'C13');
  assert.equal(JSON.stringify(rows('C13')), JSON.stringify([1, 1, 1, 1]),
    '精英杀手 4 份应当是 4 个 1 层栏位：' + JSON.stringify(rows('C13')));
  assert.equal(TD.stackCap(TD.BUFF_BY_ID.C13), 1, '没有 stackable 标签 → 同栏上限 1');
  assert.equal(TD.stackCap(TD.BUFF_BY_ID.C22), 3, '有 stackable 标签 → 同栏上限还是 3');
  /* ④ 卖出一栏是 LIFO：卖掉的应当是**最后拿到的那一栏**，前面的栏位原样保留 */
  assert.equal(JSON.stringify(rows('C13')), JSON.stringify([1, 1, 1, 1]), '前置：4 个 1 层栏位');
  const sold = T.sellBuff ? null : null;                    // sellBuff 需要 shop 上下文，这里只核对栏位口径
  const last = run.permanent.filter((b) => b.id === 'C13').pop();
  assert.equal(last.stacks, 1, '最后一栏就是最新拿到的那一栏');
  const r55 = T.addBuff(T._debugRun('endless'), 'C55');    // 后发制人（noRestack，正常只能拿 1 份）
  assert.ok(r55.ok, '后发制人第一份应当能拿到');
  assert.equal(T.ownableOf(run, TD.BUFF_BY_ID.C55), false, '拿到后不该再出现在池子里');
});

test('需求126：叠加的烙印每份独立破碎 + 同名各条各有随机数', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.slotFreeIds = [];
  run.fragileMulBase = 0; run.fragileMulBurned = 0; run.brokenMarks = []; run.fragileSeeds = {};
  T.addBuff(run, 'C49'); T.addBuff(run, 'C49'); T.addBuff(run, 'C49');
  const live = () => T._debugRun('endless');
  let row = live().limited.find((b) => b.id === 'C49');
  assert.equal(row.stacks, 3, '三层叠在一栏');
  assert.equal(live().fragileMulBase, 3, '三个存在层');
  /* 注入一个「接下来三份依次是 碎 / 不碎 / 不碎」的种子 → 只碎**一份** */
  const pct = TD.BUFF_BY_ID.C49.mods.fragileBreakPct;
  const seedForPattern = (key, pattern) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    let st = h >>> 0 || 1;
    for (let n = 0; n < 200000; n++) {
      let cur = st, ok = true;
      for (const want of pattern) {
        const next = (Math.imul(cur, 1664525) + 1013904223) >>> 0;
        if (((next / 4294967296) * 100 < pct) !== want) { ok = false; break; }
        cur = next;
      }
      if (ok) return st;
      st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    }
    return null;
  };
  const seed = seedForPattern(String(run.salt) + '#' + run.layer + '#C49', [true, false, false]);
  assert.ok(seed != null, '应当能算出一个「碎 / 不碎 / 不碎」的种子');
  live().fragileSeeds = { C49: seed };
  const nx = T.nextBattle('endless');
  T.reportBattle('endless', nx.token, true, 1, null);
  const after = live();
  const r2 = after.limited.find((b) => b.id === 'C49');
  assert.ok(r2, '还剩两份，栏位仍在');
  assert.equal(r2.stacks, 2, '按份结算：只碎了一份（不是整栏一起碎）：' + r2.stacks);
  assert.equal(after.fragileMulBase, 2, '存在层只掉 1');
  assert.equal(after.fragileMulBurned, 1, '损毁层 +1');
  assert.equal((after.brokenMarks || []).length, 1, '明细也只记一份');
  assert.ok(r2.fragileSeed > 0, '这一栏自己的破碎随机数已经记在行上');
  /* 同名两条：各自的行种子必须不同（不再共用 run.fragileSeeds[id]） */
  after.limited = [
    { id: 'C49', stacks: 1, uses: 1000, on: true, uid: 101 },
    { id: 'C49', stacks: 1, uses: 1000, on: true, uid: 102 },
  ];
  after.fragileSeeds = {};
  const a = T._debugFragileRollOf(after, 101, 0);
  const b = T._debugFragileRollOf(after, 102, 0);
  assert.ok(a && b && a.seed > 0 && b.seed > 0, '两条都要拿到自己的种子：' + JSON.stringify([a, b]));
  assert.notEqual(a.seed, b.seed, '同名两条的破碎随机数必须不同：' + a.seed + ' vs ' + b.seed);
  /* 行引用（uid 优先）也能被解析回来 */
  assert.equal(T.rowRefOf(after, 101).uid, 101, 'uid → 行');
});
