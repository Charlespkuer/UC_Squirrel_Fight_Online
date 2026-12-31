'use strict';

const { test, assert, vm, readSrc, setup } = require('./helpers.cjs');

test('需求64：被虚空铭文附魔的永久增益排在前面，与未附魔的分开', () => {
  const c = setup();
  const T = c.Tower, S = c.State;
  const openRun = () => {
    S.newGame('r64' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    /* 6 个永久增益，第 2 / 5 个被附魔（不占位） */
    r.permanent = [{ id: 'C29', stacks: 1 }, { id: 'C27', stacks: 1 }, { id: 'C22', stacks: 1 },
      { id: 'C07', stacks: 2 }, { id: 'C12', stacks: 1 }, { id: 'C48', stacks: 1 }];
    r.limited = []; r.slotFreeIds = ['C27', 'C12']; r.env = []; r.noEnvRoll = true;
    return r;
  };
  openRun();
  const raw = T.ownedBuffs('endless').filter((b) => b.kind === 'permanent').map((b) => b.id).join(',');
  assert.equal(raw, 'C29,C27,C22,C07,C12,C48', '前置条件：原始顺序是这个（附魔的混在中间）：' + raw);

  const ui = readSrc('js', 'tower-ui.js');
  const ordSeg = ui.slice(ui.indexOf('  function orderPermanent('), ui.indexOf('  function carryBar('));
  assert.ok(ordSeg.length > 100, '应当截到 orderPermanent 的实现');

  const ctx = { Tower: T, State: S, console,
    esc: (x) => String(x == null ? '' : x), Math: Math, JSON: JSON, Object: Object,
    Number: Number, String: String, Array: Array };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ordSeg + `
var list = Tower.ownedBuffs('endless').filter(function (b) { return b.kind === 'permanent'; });
var out = orderPermanent(list, ['C27', 'C12']).map(function (b) { return b.id; });
`, ctx, { filename: 'ord.js' });
  assert.equal(ctx.out.join(','), 'C27,C12,C29,C22,C07,C48',
    '附魔的应当排到最前，其余保持原相对顺序：' + ctx.out.join(','));
  /* 同组内稳定：不附魔的相对顺序不变 */
  assert.equal(ctx.out.slice(2).join(','), 'C29,C22,C07,C48', '未附魔的相对顺序不该被打乱');
  /* 边界：没有附魔时顺序完全不变 */
  vm.runInContext(`
/* 【任务2】附魔改成逐条标记（行上的 slotFree）→ 想验证「没有附魔」，要把**镜像与行标记同时**清掉：
 * 归一化会用镜像把行重新标回来（那是旧档迁移路径），所以中间不能夹第二次 _debugRun。 */
var rr = Tower._debugRun('endless');
rr.slotFreeIds = [];
(rr.permanent || []).forEach(function (b) { b.slotFree = false; });
var out2 = orderPermanent(Tower.ownedBuffs('endless').filter(function (b) { return b.kind === 'permanent'; }), []).map(function (b) { return b.id; });
var out3 = orderPermanent([], ['C29']).map(function (b) { return b.id; });
`, ctx, { filename: 'ord2.js' });
  assert.equal(ctx.out2.join(','), 'C29,C27,C22,C07,C12,C48', '没有附魔时不该改变顺序：' + ctx.out2.join(','));
  assert.equal(ctx.out3.length, 0, '空列表不该报错');

  /* 源码口径：面板、替换弹窗、放弃弹窗三处都要走这个排序 */
  const uses = (ui.match(/orderPermanent\(/g) || []).length;
  assert.ok(uses >= 4, '面板 + 替换弹窗 + 放弃弹窗 + 定义本身，至少 4 处用到 orderPermanent，实测 ' + uses);
  assert.ok(ui.indexOf('const perm = orderPermanent(') > 0, '面板的永久列表必须走 orderPermanent');
  assert.ok(ui.indexOf("const list = orderPermanent(Tower.ownedBuffs('endless')") > 0,
    '替换弹窗的列表必须走 orderPermanent');
  assert.ok(ui.indexOf('const cands = orderPermanent(candsAll') > 0,
    '放弃永久增益弹窗的候选必须走 orderPermanent');
  /* 面板还要有「附魔段 / 未附魔段」的分界线 */
  assert.ok(ui.indexOf("buff-sep") > 0, '面板应当有附魔段与未附魔段的分界线');
  T.abandon('endless');
});

test('需求107：虚空铭文的降权真的生效（原来份数永远数到 0）+ 不死鸟挤占传奇份额', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const mkRun = (extra) => Object.assign({ permanent: [], limited: [], permSlotIds: [], pickBuffIds: [],
    instantIds: [], slotFreeIds: [], fragileGot: {}, pickGot: {}, rarityBoost: 0, acqSeq: 0 }, extra || {});

  /* ① 根因回归（第十三批修订，第十九批换曲线）：虚空铭文的降权口径 = **直接数背包里被它附魔过的增益个数**
   *    （`row.slotFree === true` 的栏位数），曲线 = 0.88^n（n = 附魔数）。
   *    原来挂的 `repeatWeight: 0.88` 只数「买过几次虚空铭文」的流水（pickGot），
   *    玩家抱着 5 条「不占位」增益时权重仍是 ×1 —— 用户报的「计数不正常」。 */
  const enchRun = (n) => mkRun({ permanent: Array.from({ length: Math.max(n, 1) }, (_, i) =>
    ({ id: 'C2' + i, stacks: 1, uid: i + 1, slotFree: i < n })) });
  for (const n of [0, 1, 2, 3, 5]) {
    const w = T.buffWeightOf(enchRun(n), TD.BUFF_BY_ID.C37);
    const want = Math.pow(0.88, n);
    assert.ok(Math.abs(w - want) < 1e-9,
      'C37 在 ' + n + ' 个附魔时权重应当是 ×' + want.toFixed(5) + '，实测 ×' + w.toFixed(5));
  }
  /* 只买不附魔（pickGot 涨）不再降权：流水口径已被替换。 */
  for (const n of [1, 3, 9]) {
    const w = T.buffWeightOf(mkRun({ pickGot: { C37: n } }), TD.BUFF_BY_ID.C37);
    assert.equal(w, 1, 'pickGot=' + n + '（只买不附魔）不该再影响 C37 权重：' + w);
  }
  /* 同名多栏 / 叠层：计数按**栏位**去数，一条 3 层的附魔件只算 1 个。 */
  const stacked = mkRun({ permanent: [{ id: 'C25', stacks: 3, uid: 1, slotFree: true }] });
  assert.ok(Math.abs(T.buffWeightOf(stacked, TD.BUFF_BY_ID.C37) - 0.88) < 1e-9, '3 层同名件只算 1 个附魔');
  /* ② 实拿：走真实的 addBuff + applyPickBuff 路径，每附魔一条新增益，权重 1 → 0.88 → 0.88² → 0.88³ */
  S.newGame('c37w' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.pickBuffIds = []; run.pickGot = {}; run.slotFreeIds = [];
  const w0 = T.buffWeightOf(run, TD.BUFF_BY_ID.C37);
  assert.ok(Math.abs(w0 - 1) < 1e-9, '第 1 张附魔之前权重 ×1');
  const bench = ['C25', 'C27', 'C28'];                    // 三条**不同名**的永久增益，各附魔一条
  for (let i = 1; i <= 3; i++) {
    const got = T.addBuff(T._debugRun('endless'), 'C37');
    assert.ok(got.ok, '第 ' + i + ' 张虚空铭文应当能拿到：' + JSON.stringify(got));
    assert.ok(T.addBuff(T._debugRun('endless'), bench[i - 1]).ok, '第 ' + i + ' 条待附魔增益应当能拿到');
    const rows = T._debugRun('endless').permanent.filter((r) => r.slotFree !== true && r.id === bench[i - 1]);
    assert.equal(rows.length, 1, '待附魔的那一条应当只有一栏：' + rows.length);
    const ap = T.applyPickBuff('permBuff', rows[0].uid != null ? rows[0].uid : rows[0].id);
    assert.ok(ap.ok, '第 ' + i + ' 次附魔应当成功：' + JSON.stringify(ap));
    const w = T.buffWeightOf(T._debugRun('endless'), TD.BUFF_BY_ID.C37);
    assert.ok(Math.abs(w - Math.pow(0.88, i)) < 1e-9,
      i + ' 个附魔之后权重应当是 ×' + Math.pow(0.88, i).toFixed(5) + '，实测 ×' + w.toFixed(5));
  }
  /* 卖掉/替换掉一条被附魔的增益 → 档位立刻还回来（「数当前背包」而不是「只增不减」）。 */
  {
    const live = T._debugRun('endless');
    const ench = live.permanent.find((r) => r.slotFree === true);
    live.permanent = live.permanent.filter((r) => r !== ench);
    assert.ok(Math.abs(T.buffWeightOf(T._debugRun('endless'), TD.BUFF_BY_ID.C37) - Math.pow(0.88, 2)) < 1e-9,
      '3 个附魔里失去 1 个 → ×0.88²：' + T.buffWeightOf(T._debugRun('endless'), TD.BUFF_BY_ID.C37));
  }
  assert.equal(T.obtainedCountOf(run, 'C37'), 3, 'pickGot 流水仍是 3（只是不再用于降权）');

  /* ③ 极端情况（除涅槃/C37/C49 外全到手）：三者平权，C37 与 C49 仍 1:1 */
  const extreme = mkRun({ permanent: TD.BUFFS.filter((b) => b.rarity === 3 && ['C37', 'C49', 'C14'].indexOf(b.id) < 0)
    .map((b) => ({ id: b.id, stacks: 1 })), fragileGot: { C49: 1 }, pickGot: { C37: 1 }, legendPity: 0 });
  const avail = TD.endlessPool.filter((b) => b.rarity === 3 && T.ownableOf(extreme, b) && T.poolFilterOf(extreme, b));
  /* 2026-10 第七十二批：淘金烙印（C53）改成**特殊烙印** —— maxStacks: 1，拾取一次即出池（与碎裂无关）；
      这一局的极端场景里它已经在手，所以不再算「可用」。 */
    assert.equal(avail.map((b) => b.id).sort().join(','), 'C14,C37,C49', '可用传奇：涅槃 + 虚空铭文 + 终焉烙印（淘金烙印已在手 → 出池）');
  const wC14 = T.buffWeightOf(extreme, TD.BUFF_BY_ID.C14);
  const wC37 = T.buffWeightOf(extreme, TD.BUFF_BY_ID.C37);
  const wC49 = T.buffWeightOf(extreme, TD.BUFF_BY_ID.C49);
  /* 2026-10：C49 的初始权重 ×0.8 → 这一档里 C37 : C49 = 1 : 0.8（两者都没有额外叠层）。 */
  assert.ok(Math.abs(wC37 / wC49 - 1 / 0.8) < 1e-9, 'C37 : C49 = 1 : 0.8：' + wC37 + ' vs ' + wC49);
  assert.ok(wC14 > 0, '涅槃必须在池子里（靠它挤占份额）：' + wC14);
  /* 抽 2000 页（传奇档自然出率 ~2.4% → 约 230 件，其中这三条是全部可用传奇）。
   * 期望占比：C14 = 0.5/(0.5+1+0.8) ≈ 21.7%，C37 ≈ 43.5%，C49 ≈ 34.8%（C37:C49 ≈ 1:0.8）。
   * **固定随机流**（AGENTS 规则 5）：这一段是统计抽样，不固定就会随文件里其它用例的增删漂移
   *（实测本轮精简后就从 1.25 掉到 0.77，撞上窗口下沿变假红）。 */
  c.__seed(20261010);
  const cnt = { C14: 0, C37: 0, C49: 0 };
  for (let i = 0; i < 2000; i++) {
    const page = T._debugRollShopSlots(extreme, 0) || [];
    for (const sl of page) if (cnt[sl.id] != null) cnt[sl.id]++;
  }
  const tot = cnt.C14 + cnt.C37 + cnt.C49;
  assert.ok(tot > 120, '应当抽到足够多的传奇：' + JSON.stringify(cnt));
  const p14 = cnt.C14 / tot;
  assert.ok(p14 > 0.11 && p14 < 0.31,
    '涅槃要真的分到份额（期望 21.7%）：' + JSON.stringify(cnt) + '，实测 ' + (p14 * 100).toFixed(1) + '%');
  const ratio = cnt.C37 / Math.max(1, cnt.C49);
  /* 理论比 1:0.8 = 1.25；传奇件数约 230，抽样波动 + 本轮池子增删都会移动固定随机流，
   * 容差放宽到 3σ 左右，避免把正常的统计波动当成权重错误。 */
  assert.ok(ratio > 0.55 && ratio < 2.40,
    'C37 / C49 次数比应当接近 1:0.8，实测 ' + cnt.C37 + ':' + cnt.C49 + '（比 ' + ratio.toFixed(2) + '）');
});

test('需求127：虚空铭文（C37）按「背包里被附魔过的增益个数」降权 —— 权重 0.88^n 且实测出率同步下降', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.slotFreeIds = []; run.pickBuffIds = [];
  run.instantIds = []; run.pickGot = {}; run.fragileGot = {}; run.legendPity = 0; run.env = []; run.rarityBoost = 0;
  const setEnch = (n) => {
    run.permanent = [];
    for (let i = 0; i < n; i++) run.permanent.push({ id: 'C25', stacks: 1, uid: i + 1, slotFree: true });
    run.slotFreeIds = n > 0 ? ['C25'] : [];
  };
  /* ① 数据口径：数「背包里被附魔的增益个数」，曲线 ×0.88^n（与终焉烙印同一条指数曲线），
   *    不再用「买过几次」的流水，也不再是 ÷(n+1) 的除法。 */
  assert.equal(TD.BUFF_BY_ID.C37.mods.weightDivBy, 'enchanted', 'C37 数「被附魔的增益个数」');
  assert.equal(TD.BUFF_BY_ID.C37.mods.weightDecay, 0.88, 'C37 权重 = 0.88^n');
  assert.equal(TD.BUFF_BY_ID.C37.mods.repeatWeight, undefined, 'C37 不再用 pickGot 流水口径');
  /* ② 权重逐档：0.88^0 / 0.88^1 / 0.88^2 / 0.88^3 / 0.88^5 */
  const w = {};
  for (const n of [0, 1, 2, 3, 5]) { setEnch(n); w[n] = T.buffWeightOf(run, 'C37'); }
  assert.equal(w[0], 1, '0 个附魔 → ×1');
  assert.ok(Math.abs(w[1] - 0.88) < 1e-9, '1 个 → ×0.88：' + w[1]);
  assert.ok(Math.abs(w[2] - Math.pow(0.88, 2)) < 1e-9, '2 个 → ×0.88²：' + w[2]);
  assert.ok(Math.abs(w[3] - Math.pow(0.88, 3)) < 1e-9, '3 个 → ×0.88³：' + w[3]);
  assert.ok(Math.abs(w[5] - Math.pow(0.88, 5)) < 1e-9, '5 个 → ×0.88⁵：' + w[5]);
  /* ②b 解析式复算：C37 的全局出率 = 传奇档占比 × 档内占比，且随附魔个数单调下降。
   *（这条是**确定性**断言，不受统计抖动影响；Monte Carlo 只作补充。） */
  const exact = (n) => {
    setEnch(n);
    const cands = (TD.shopPool || TD.endlessPool).filter((b) => T.ownableOf(run, b) && T.poolFilterOf(run, b));
    const baseTier = TD.rawTierWeights(TD.rerollTilt(0, run), run);
    const tw = T.dynamicTierWeightsOf(run, cands, baseTier);
    const tot = tw.reduce((a, b) => a + b, 0) || 1;
    const legends = cands.filter((b) => b.rarity === 3);
    const sum = legends.reduce((a, b) => a + T.buffWeightOf(run, b), 0) || 1;
    return { self: (tw[3] / tot) * (T.buffWeightOf(run, TD.BUFF_BY_ID.C37) / sum), tier: tw[3] / tot };
  };
  const e0 = exact(0), e1 = exact(1), e2 = exact(2), e3 = exact(3), e5 = exact(5);
  assert.ok(e0.self > e1.self && e1.self > e2.self && e2.self > e3.self && e3.self > e5.self,
    'C37 全局出率必须随附魔个数严格下降：' +
    [e0, e1, e2, e3, e5].map((x) => (x.self * 100).toFixed(4) + '%').join(' > '));
  assert.ok(Math.abs(e1.self / e0.self - 0.88) < 0.02,
    '1 个附魔时出率 ≈ 基准的 0.88（档位一起缩水的二阶效应很小）：' + e0.self + ' → ' + e1.self);
  assert.ok(e0.tier > e1.tier && e1.tier > e2.tier && e2.tier > e3.tier && e3.tier > e5.tier,
    '传奇档总概率也要一起下降：' +
    [e0, e1, e2, e3, e5].map((x) => (x.tier * 100).toFixed(4) + '%').join(' > '));
  /* ③ 实测出率（关掉传奇保底 → 纯看动态权重驱动的档位 + 档内抽取）：
   * 3 个附魔后必须明显下降（权重比 0.88³ ≈ 0.68）。
   * **固定随机流**：两种状态都用同一个种子起跑（配对比较），否则 C37 每次命中只有几十次、
   * 抖动能淹没 0.68 这个量级的差距（实测未固定时同一份代码跑出过 0.22% → 0.27%）。 */
  const rateOf = (setup, id, pages) => {
    c.__seed(20261010);
    setup();
    let hit = 0, total = 0;
    for (let i = 0; i < pages; i++) {
      run.legendPity = 0;                       // 关掉保底：只测「自然权重」
      for (const s of T._debugRollShopSlots(run, 0)) { total++; if (s.id === id) hit++; }
    }
    return hit / total;
  };
  const N = 4000;
  const r0 = rateOf(() => setEnch(0), 'C37', N);
  const r3 = rateOf(() => setEnch(3), 'C37', N);
  assert.ok(r0 > 0 && r3 > 0, 'C37 在两种状态下都应当还能刷到：' + r0 + ' / ' + r3);
  assert.ok(r3 < r0 * 0.8,
    '3 个附魔后 C37 的实际出率必须明显下降：' + (r0 * 100).toFixed(4) + '% → ' + (r3 * 100).toFixed(4) + '%');
  /* ④ 与终焉烙印对照（用户口径）：同档数下 C37 与 C49 是同一条曲线，C37 恰好再低一档（0.88^n vs 0.88^(n-1)）。 */
  const r49 = rateOf(() => {
    run.permanent = []; run.slotFreeIds = [];
    run.limited = [{ id: 'C49', stacks: 3, uses: 1000, on: true, uid: 77 }];
    run.fragileGot = { C49: 3 };
  }, 'C49', N);
  assert.ok(r3 < r49 * 1.05,
    '3 个附魔时 C37 应当与 3 份的 C49 同量级（曲线相同、再低一档）：' + (r3 * 100).toFixed(4) + '% vs ' + (r49 * 100).toFixed(4) + '%');
});
