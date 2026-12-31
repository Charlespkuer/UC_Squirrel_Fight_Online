'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求96：动态稀有度权重——个体降权会按比例缩小整档预算，再按比例分给别的档', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const run = T._debugRun('endless');
  run.slotFreeIds = []; run.permanent = []; run.limited = []; run.acqSeq = 0;
  const share = (pool) => {
    const w = T.dynamicTierWeightsOf(run, pool);
    const tot = w.reduce((a, b) => a + b, 0) || 1;
    return w.map((v) => v / tot);
  };
  /* ① 没有任何动态惩罚时，与旧的档位权重（tiltWeights）**逐位一致** —— 老平衡不被改动 */
  const base = TD.tiltWeights(1, run);
  const now = share(TD.endlessPool);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(base[i] - now[i]) < 1e-9,
      TD.RARITY_NAME[i] + ' 档默认占比应当与旧口径一致：' + now[i] + ' vs ' + base[i]);
  }
  /* ② 个体降权 → 整档预算按「档内平均倍率」缩水（用户公式：δ - k·δ/d 的等价写法）。
   * 2026-10 第十九批：C37 的降权曲线改成**指数** 0.88^n（n = 附魔数）→ 3 个附魔时权重 ×0.88³。 */
  const setEnch = (n) => {
    run.permanent = [];
    for (let i = 0; i < n; i++) run.permanent.push({ id: 'C25', stacks: 1, uid: i + 1, slotFree: true });
  };
  setEnch(0);
  const before = share(TD.shopPool);
  setEnch(3);
  const after = share(TD.shopPool);
  assert.ok(after[3] < before[3], '传奇档的总概率必须跟着 C37 降权一起变小：' +
    (before[3] * 100).toFixed(3) + '% → ' + (after[3] * 100).toFixed(3) + '%');
  const otherGain = (after[0] - before[0]) + (after[1] - before[1]) + (after[2] - before[2]);
  assert.ok(Math.abs(otherGain - (before[3] - after[3])) < 1e-9,
    '从传奇档省下来的概率应当**全部**按比例分给别的档（守恒）：' + otherGain + ' vs ' + (before[3] - after[3]));
  /* 2026-10（第六十一批）：现在**每一档都有一张铭文**（普通碎裂 / 稀有延续 / 史诗水晶 / 传奇虚空），
   * 附魔数一涨，四档的「档内平均倍率」都会往下走 —— 谁涨谁跌取决于该档里铭文占多大比重
   *（实测 3 个附魔：普通 −0.044 / 稀有 +0.081 / 史诗 +0.044 / 传奇 −0.081），
   * 所以这里只断言「传奇档确实被压小」+ 上面那条守恒，不再逐档断言谁上升。 */
  assert.ok(after[3] < before[3], '传奇档必须被压小：' + (before[3] * 100).toFixed(3) + '% → ' + (after[3] * 100).toFixed(3) + '%');
  /* ③ 该档只剩 1 件可用时，个体权重也必须继续生效（旧版 list.length===1 直接返回，权重被忽略） */
  const only37 = TD.shopPool.filter((b) => b.id === 'C37');
  setEnch(0);
  const one1 = T.dynamicTierWeightsOf(run, only37);          // 0 个附魔 → 无降权
  setEnch(3);                                               // 3 个附魔 → ×0.88³
  const one0 = T.dynamicTierWeightsOf(run, only37);
  const baseLegend = TD.rawTierWeights(1, run)[3];
  assert.ok(Math.abs(one1[3] - baseLegend) < 1e-9, '没有降权时传奇档预算 = 基准：' + one1[3]);
  assert.ok(Math.abs(one0[3] - baseLegend * Math.pow(0.88, 3)) < 1e-9,
    '只剩 C37 且权重 ×0.88³ 时，整档预算也应当按同倍数缩水：' + one0[3] + ' vs ' + (baseLegend * Math.pow(0.88, 3)));
  /* ④ C37 自身概率随**背包里的附魔个数**单调下降，且传奇档一起下降 */
  const own = (n) => {
    setEnch(n);
    const w = T.dynamicTierWeightsOf(run, TD.shopPool);
    const tot = w.reduce((a, b) => a + b, 0) || 1;
    const legends = TD.shopPool.filter((b) => b.rarity === 3);
    const sum = legends.reduce((a, b) => a + T.buffWeightOf(run, b), 0) || 1;
    return { tier: w[3] / tot, self: (w[3] / tot) * (T.buffWeightOf(run, TD.BUFF_BY_ID.C37) / sum) };
  };
  const o0 = own(0), o1 = own(1), o3 = own(3);
  assert.ok(o0.self > o1.self && o1.self > o3.self,
    'C37 自身概率应当随附魔个数单调下降：' + [o0.self, o1.self, o3.self].map((v) => (v * 100).toFixed(4) + '%').join(' > '));
  assert.ok(o0.tier > o1.tier && o1.tier > o3.tier,
    '传奇档总概率也应当随附魔个数单调下降：' + [o0.tier, o1.tier, o3.tier].map((v) => (v * 100).toFixed(3) + '%').join(' > '));
  /* ⑤ 商店刷新倾斜仍然叠在动态权重之上（越刷越偏向高稀有度） */
  const legendAt = (paid) => {
    const w = T.dynamicTierWeightsOf(run, TD.shopPool, TD.rawTierWeights(TD.rerollTilt(paid, run), run));
    const tot = w.reduce((a, b) => a + b, 0) || 1;
    return w[3] / tot;
  };
  assert.ok(legendAt(40) > legendAt(0), '刷新倾斜应当抬高传奇档占比：' +
    (legendAt(0) * 100).toFixed(3) + '% → ' + (legendAt(40) * 100).toFixed(3) + '%');
  /* ⑥ 抽取口子必须接上动态档位权重：
   *   · 战斗奖励 / 试炼商店 → 走 rollOneCandidate（内部调 dynamicTierWeights，含传奇保底）；
   *   · 铸币商店 → 直接调 dynamicTierWeights。 */
  const src = readSrc('js', 'tower.js');
  assert.match(src, /function dynamicTierWeights\(baseTier, run, list\)/, '动态档位权重要有定义');
  assert.match(src, /dynamicTierWeights\(baseTier, run, candidates\)/, 'rollOneCandidate 里要用动态档位权重');
  assert.match(src, /dynamicTierWeights\(baseTier, run, allCands\)/, '铸币商店也要用动态档位权重');
  assert.equal((src.match(/const got = rollOneCandidate\(run, candidates, baseTier\)/g) || []).length, 2,
    '战斗奖励与试炼商店都要走 rollOneCandidate');
  run.slotFreeIds = [];
});

test('需求98：传奇保底（B 方案）——repeatable 不再被 ownable 误杀 + C37:C49 保底 1:1', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const mkRun = (extra) => Object.assign({ permanent: [], limited: [], permSlotIds: [], pickBuffIds: [],
    instantIds: [], slotFreeIds: [], fragileGot: {}, rarityBoost: 0, acqSeq: 0, legendPity: 0, env: [], noEnvRoll: true }, extra || {});

  /* ① repeatable 不该被 ownable 的「同名唯一」误杀（否则 C37 的自降权永远触发不到第二次） */
  const owned1 = (id) => {
    const b = TD.BUFF_BY_ID[id];
    if (b.kind === 'instant') return mkRun({ instantIds: [{ id }] });
    if (b.kind === 'limited') return mkRun({ limited: [{ id, stacks: 1, uses: 1000, on: true }] });
    return mkRun({ permanent: [{ id, stacks: 1 }] });
  };
  for (const id of ['E14', 'C37', 'C52']) {
    const b = TD.BUFF_BY_ID[id], r = owned1(id);
    assert.equal(TD.hasTag(b, 'repeatable'), true, id + ' 应当是 repeatable');
    assert.equal(T.ownableOf(r, b), true, id + '：带 repeatable，拥有 1 份后仍应能被抽到');
    assert.equal(T.poolFilterOf(r, b), true, id + '：poolFilter 也放行');
  }
  /* oncePerRun 的仍然只给一次（不能被这次改动放开） */
  const once = mkRun({ instantIds: [{ id: 'C51' }] });
  assert.equal(T.poolFilterOf(once, TD.BUFF_BY_ID.C51), false, 'C51 一局一次，拿过就不该再进池');
  /* C36 挥金如土：一局一次、不可叠加（用户口径）——ownable 与 poolFilter 两道闸都要拦住 */
  const c36 = TD.BUFF_BY_ID.C36, c36Run = mkRun({ permanent: [{ id: 'C36', stacks: 1 }] });
  assert.equal(TD.hasTag(c36, 'oncePerRun'), true, 'C36 应当是「一局一次」');
  assert.equal(TD.hasTag(c36, 'repeatable'), false, 'C36 不再可重复获得');
  assert.equal(c36.maxStacks, 1, 'C36 maxStacks = 1（不可叠加）');
  assert.equal(T.ownableOf(c36Run, c36), false, '拿到 C36 之后不该再被抽到（ownable）');
  assert.equal(T.poolFilterOf(c36Run, c36), false, '拿到 C36 之后不该再进池（poolFilter）');
  assert.equal(TD.stackCap(c36), 1, '叠层上限 = 1');
  const c36Fresh = mkRun();
  assert.equal(T.ownableOf(c36Fresh, c36), true, '没拿到时仍能出');
  assert.equal(T.addBuff(c36Run, 'C36').ok, false, '直接 addBuff 也不该叠第二层');

  /* ② 保底参数与计数口径 */
  assert.equal(TD.LEGEND_PITY.slots, 120, '保底阈值写在 data 里');
  assert.equal(T.legendPityNeed(), 120);
  const r0 = mkRun();
  assert.equal(T.legendPityOf(r0), 0, '新局从 0 开始');
  assert.equal(T._debugNotePityRoll(r0, null, true), 1, '非传奇 +1');
  assert.equal(T._debugNotePityRoll(r0, null, true), 2, '继续累加');
  assert.equal(T._debugNotePityRoll(r0, { rarity: 3 }, true), 0, '掷到传奇清零');
  assert.equal(T._debugNotePityRoll(r0, null, true), 1, '清零后重新计数');
  assert.equal(T._debugNotePityRoll(r0, null, false), 1, '传奇池为空时不累加（不空转）');

  /* ③ 极端情况：全部传奇到手。2026-10 回调后：涅槃拿满 2 层出池、后发制人拿到出池、
   *    C36 是 oncePerRun、C51 是 unique（永久且已有）、E17（第十八批新增传奇限次）也拿到手
   *    → 极端情况**只剩 C37/C49**。 */
  const legIds = ['C51', 'C31', 'E15', 'E17', 'C36', 'C37', 'C53', 'C55', 'C49'];
  const extreme = mkRun({
    permanent: legIds.filter((id) => id !== 'C49').map((id) => ({ id, stacks: 1 })).concat([{ id: 'C14', stacks: 2 }]),
    limited: [{ id: 'C49', stacks: 1, uses: 1000, on: true }],
    instantIds: [{ id: 'C51' }],
    slotFreeIds: new Array(20).fill('x'), fragileGot: { C49: 1 },
  });
  const avail = TD.shopPool.filter((b) => T.ownableOf(extreme, b) && T.poolFilterOf(extreme, b) && b.rarity === 3);
  assert.equal(avail.map((b) => b.id).sort().join(','), 'C37,C49',
    '极端情况可用传奇：' + avail.map((b) => b.id).join('、'));
  assert.equal(TD.BUFF_BY_ID.C36.mods.pityWeight, 0, 'C36 不进保底池（运营向）');
  assert.equal(TD.BUFF_BY_ID.C37.mods.pityWeight, 1, 'C37 保底权重 1');
  assert.equal(TD.BUFF_BY_ID.C49.mods.pityWeight, 1, 'C49 保底权重 1 → 与 C37 形成 1:1（用户口径）');

  /* ④ 真实抽取路径：计数顶满后第一格必是传奇；保底池 = 当前所有可用传奇
   *（只剩 C37/C49 两条，pityWeight 同为 1 → 必须是 1:1）。 */
  const pityCount = {};
  const N = 1500;
  for (let i = 0; i < N; i++) {
    extreme.legendPity = T.legendPityNeed();
    const slots = T._debugRollShopSlots(extreme, 0);
    const first = TD.BUFF_BY_ID[slots[0].id];
    assert.equal(first.rarity, 3, '保底那一格必须是传奇，实测 ' + first.id);
    assert.ok(avail.some((b) => b.id === first.id), '保底只能给当前可用的传奇：' + first.id);
    pityCount[first.id] = (pityCount[first.id] || 0) + 1;
  }
  for (const b of avail) {
    assert.ok((pityCount[b.id] || 0) > 0, b.id + ' 也应当被保底抽到过：' + JSON.stringify(pityCount));
  }
  const c37 = pityCount.C37 || 0, c49 = pityCount.C49 || 0;
  assert.equal(avail.length, 2, '极端情况可用传奇 2 条（C37 / C49）');
  /* 1:1 是统计性质：每次保底按 1:1 加权，N 次后「两者次数之差」服从 σ = √(2Np(1−p))。
   * N=1500、p=1/2 → σ ≈ 27.4。留 **5σ**（≈137）的容差。 */
  const sigma = Math.sqrt(2 * N * 0.5 * 0.5);
  assert.ok(Math.abs(c37 - c49) < 5 * sigma,
    'C37 与 C49 必须 1:1（实测 ' + c37 + ' : ' + c49 + '，N=' + N + '，5σ=' + (5 * sigma).toFixed(0) + '）');
  /* 保底池只有这两条 → 每条 p≈1/2。 */
  for (const id of Object.keys(pityCount)) {
    assert.ok(pityCount[id] > N * 0.4 && pityCount[id] < N * 0.6,
      id + ' 应当占 ≈1/2（实测 ' + (pityCount[id] / N * 100).toFixed(1) + '%）');
  }

  /* ④b 2026-10 修复：**保底池也要吃「叠了多少份」的降权**。
   * 以前 pickByPityWeight 只看 pityWeight，于是「终焉烙印叠了十几份」时保底仍按满权重发它 ——
   * 玩家实测「第 10 次之后出现概率还是很高」的主因。现在累计 11 份（惩罚 0.88^10）后，
   * 保底给 C37 的份额应当是 1/(1+0.88^10) ≈ 78%（旧口径恒为 50%）。 */
  extreme.fragileGot = { C49: 11 };
  const pityCount2 = { C37: 0, C49: 0 };
  for (let i = 0; i < N; i++) {
    extreme.legendPity = T.legendPityNeed();
    const s0 = T._debugRollShopSlots(extreme, 0)[0];
    pityCount2[s0.id] = (pityCount2[s0.id] || 0) + 1;
  }
  const wantBias = 1 / (1 + Math.pow(0.88, 10));
  const gotBias = pityCount2.C37 / Math.max(1, pityCount2.C37 + pityCount2.C49);
  assert.ok(Math.abs(gotBias - wantBias) < 0.08,
    '叠了 11 份终焉烙印后，保底应当明显偏向虚空铭文（期望 C37 占 ' + (wantBias * 100).toFixed(1) +
    '%，实测 ' + (gotBias * 100).toFixed(1) + '%，' + JSON.stringify(pityCount2) + '）');

  /* ⑤ 计数语义：复刻 notePityRoll —— 逐格「遇到传奇清零，否则 +1」。
   * 注意不能简单用「非传奇格数」：保底那一格之后还可能**自然**出传奇（又清零一次），
   * 所以正确口径是「**最后一格传奇之后**的格数」。 */
  extreme.legendPity = T.legendPityNeed();
  const page = T._debugRollShopSlots(extreme, 0);
  let expectPity = 0;
  for (const s of page) {
    if (TD.BUFF_BY_ID[s.id].rarity === 3) expectPity = 0; else expectPity++;
  }
  assert.equal(T.legendPityOf(extreme), expectPity,
    '计数 = 最后一格传奇之后的格数：' + T.legendPityOf(extreme) + ' vs ' + expectPity);
  assert.ok(T.legendPityOf(extreme) <= T.legendPityNeed(), '计数不会超过阈值');

  /* ⑥ 战斗奖励走同一套保底。注意奖励用的是 `endlessPool`，与商店的 `shopPool` **不是同一个池子**
   *（只在战斗奖励里出的烙印，例如 C53 淘金烙印，就不在 shopPool 里）—— 期望值必须按各自池子算，
   *  否则保底恰好摇到 C53 时会随机红（本用例历史上的偶发失败点，实测约 1/3 概率）。 */
  const availChoices = TD.endlessPool.filter((b) => T.ownableOf(extreme, b) && T.poolFilterOf(extreme, b) && b.rarity === 3);
  extreme.legendPity = T.legendPityNeed();
  const picked = T._debugRollChoices('endless', extreme);
  assert.ok(picked.length >= 3, '一组选项至少 3 个');
  const firstPick = TD.BUFF_BY_ID[picked[0].id];
  assert.equal(firstPick.rarity, 3, '战斗奖励的第一个选项应当是保底传奇，实测 ' + firstPick.id);
  assert.ok(availChoices.some((b) => b.id === firstPick.id),
    '保底只可能给当前可用的传奇：' + firstPick.id + '（奖励池可用 ' + availChoices.map((b) => b.id).join('、') + '）');
});

test('需求116：豪掷千金 —— 10 币刷新档位 + 每件动态权重「混在一起直接抽签」', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const m = TD.BUFF_BY_ID.C58.mods;
  assert.equal(m.limitedRarityMul, undefined, '旧的按稀有度倍率已移除');
  assert.equal(m.limitedDefaultRerollPaid, 10, '基准刷新档应当是「花 10 试炼币刷新」那一档');
  const run = T._debugRun('endless');
  run.permanent = [{ id: 'C58', stacks: 1 }]; run.limited = []; run.slotFreeIds = [];
  const pool = TD.endlessPool.filter((b) => b.kind === 'limited');
  /* ③ 权重表：每件 = 档位预算（10 币刷新）× 档内个体权重占比。
   *    个体权重 = buffWeightOf = shopWeight × 动态惩罚（2026-10 起 E01「立即进货」是 0.5，
   *    所以「档位预算 ÷ 档内件数」只在个体权重全为 1 时才成立）。 */
  const base = TD.rawTierWeights(TD.rerollTilt(10), run);
  const tier = T.dynamicTierWeightsOf(run, pool, base);
  const wOf = (b) => T.buffWeightOf(run, b);
  const sumW = [0, 0, 0, 0];
  for (const b of pool) sumW[b.rarity] += wOf(b);
  const flat = T.limitedGrantWeightsOf(run);
  for (const b of pool) {
    const row = flat.find((x) => x.id === b.id);
    if (!row) continue;
    const want = sumW[b.rarity] > 0 ? tier[b.rarity] * wOf(b) / sumW[b.rarity] : 0;
    assert.ok(Math.abs(row.weight - want) < 1e-6,
      b.id + ' 权重应当是「档位预算 × 档内权重占比」：' + row.weight + ' vs ' + want);
    assert.ok(Math.abs(T.limitedGrantWeightOf(run, b.id) - row.weight) < 1e-9, b.id + ' 单件导出与整池一致');
  }
  /* 终焉烙印（C49）的份额必须明显低于「等权」与旧的 limitedRarityMul 口径。 */
  const tot = flat.reduce((a, x) => a + x.weight, 0) || 1;
  const shareC49 = flat.filter((x) => x.id === 'C49').reduce((a, x) => a + x.weight, 0) / tot;
  const oldShare = 0.35 / (6 + 8 + 3 * 0.5 + 3 * 0.35);      // 旧口径（limitedRarityMul）下的 C49 份额
  assert.ok(shareC49 < oldShare,
    'C49 的抽取概率应当低于旧口径：' + (shareC49 * 100).toFixed(3) + '% vs 旧 ' + (oldShare * 100).toFixed(3) + '%');
  /* 权重表是「混在一起直接抽」的输入：真实抽一次应当命中池子里的限次件。 */
  const got = T._debugGrantRandomLimited(run);
  assert.ok(got && pool.some((b) => b.id === got), '真实抽取应当命中限次池：' + got);
});
