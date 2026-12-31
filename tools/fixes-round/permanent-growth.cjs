'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求17：轻装上阵的叠层在详情里正确显示，且实际效果一致', () => {
  const c = setup();
  const run = c.Tower._debugRun('endless');
  run.permanent = []; run.limited = [];
  c.Tower.debugGrantBuff('C34');
  // 1 个永久位（C34 自己）→ 4 个空槽 × 20% = +80%
  let info = c.Tower.ownedBuffs('endless').find((b) => b.id === 'C34');
  assert.match(info.progress, /4 个空槽/, '详情要写出当前空槽数：' + info.progress);
  assert.match(info.progress, /\+80%/, '详情要算出 +80%：' + info.progress);
  let line = c.Tower.debugBuffReport('endless').effects.find(([k]) => k === '攻击');
  assert.ok(line, '效果清单要有攻击');
  assert.match(line[1], /\+80%/, '实际效果也要 +80%：' + line[1]);
  // 占满到只剩 1 个空槽 → +20%
  const r = c.Tower._debugRun('endless');
  r.permanent = [{ id: 'C34', stacks: 1 }, { id: 'C02', stacks: 1 }, { id: 'C21', stacks: 1 }, { id: 'C22', stacks: 1 }];
  info = c.Tower.ownedBuffs('endless').find((b) => b.id === 'C34');
  assert.match(info.progress, /1 个空槽/, '详情要跟着变：' + info.progress);
  assert.match(info.progress, /\+20%/, '详情要算出 +20%：' + info.progress);
  /* 2026-10 修正后：**没有 stackable 标签的件不再同栏叠层**（C34 就是这种），
   * 拿两份会**并排占两个背包栏位**、每栏 1 层。面板按栏位分别显示，实际效果按栏求和。 */
  r.permanent = [{ id: 'C34', stacks: 1 }, { id: 'C34', stacks: 1 }];
  const dup = c.Tower.ownedBuffs('endless').filter((b) => b.id === 'C34');
  assert.equal(dup.length, 2, '两份 C34 应当是两个栏位：' + JSON.stringify(dup.map((d) => d.stacks)));
  assert.equal(dup[0].stacks, 1, '每栏各 1 层（不再同栏叠 2 层）');
  info = dup[0];
  /* progressOf 是**按件**汇总的口径（stacksOf 跨栏位求和）：2 份 → 「× 2 层」+ 总量 120%。
   * 两栏共占 2 个永久位 → 3 个空槽；每份 3×20% → 合计 +120%。 */
  assert.match(info.progress, /3 个空槽/, '空槽数要按实际占用算：' + info.progress);
  assert.match(info.progress, /× 2 层/, '两栏合计要写成 ×2 层：' + info.progress);
  assert.match(info.progress, /\+120%/, '合计 +120%：' + info.progress);
  assert.match(info.progress, /2\/5/, '永久位应当是 2/5：' + info.progress);
  line = c.Tower.debugBuffReport('endless').effects.find(([k]) => k === '攻击');
  assert.match(line[1], /\+120%/, '两栏各 +60% → 合计 +120%：' + line[1]);
});

test('需求36：所有可叠层增益都必须随层数成比例（修 C06 不叠层 / C12 恒为 0）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const STACKABLE = TD.BUFFS.filter((b) => TD.hasTag(b, 'stackable')).map((b) => b.id).sort();
  /* 本轮新增的可叠层（对应「Cxx 可叠加 N 层」那组需求）：
   *   C03/C10/C19/C22/C23 → 3 层；C24 → 2 层；C26-C29 → **无上限**（unlimitedStacks）；
   *   C64 巨力重拳 → 普通无限叠加；C21 暴击精通已改为每次拾取占新栏位，不在本清单。
   * C50「抉择扩充」也是 stackable，但叠层效果是「选项数 +1/层」而不是属性成比例；
   * C14「涅槃」同理（每层多一次复活机会）。这两条摘出来单独断言。
   * C16/C17 改成「开战第一回合回血」后按胜场量不到，比例由需求65 单独覆盖。 */
  /* 本轮新增的可叠层：C54「越战越勇」（2 层，每层每回合 +1.5%）、
   * C59「门庭若市」（3 层，每层每进一次商店 +100 试炼币）。 */
  /* 2026-10 用户口径：以战养战（C11）不能再叠加、登顶者（C12）削弱为 1/3（锁定 1 份）
   * → 两条都去掉了 stackable，改用 oncePerRun + maxStacks 1。
   * 2026-10 第七十七批：补给（N08）改成可叠层 —— 用户口径「获得后还能继续刷出、次数无限叠加」。 */
  /* 2026-10 用户口径：暴击精通（C21）去掉 stackable，改成每次拾取占新栏位；
   * 新增普通无限叠层暴伤 C64。 */
  assert.equal(STACKABLE.join(','),
    'C03,C06,C07,C10,C14,C16,C17,C19,C22,C23,C24,C26,C27,C28,C29,C50,C54,C59,C64,N08',
    '可叠层增益清单变了：' + STACKABLE.join(','));
  /* 补给（N08）的「无限叠加」= 叠层上限无穷 → poolFilter 那条「叠满即出池」永远不命中，能一直刷出来。 */
  assert.equal(TD.stackCap(TD.BUFF_BY_ID.N08), Infinity, '补给（N08）要没有叠层上限');

  /* 跑一小段真实流程，取某个累计字段（固定层数，排除推进噪声）。 */
  const measure = (id, stacks, wins, field, fixedLayer) => {
    S.newGame('stack' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    T._debugSetLayer(9); T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = [{ id: id, stacks: stacks }];
  /* 这些测量都按「每层/每场」的期望值断言，而期望值里含**全局倍率 g**
   *（增幅水晶 C15 的 globalMul^层数）。g 会随「这一局恰好选到什么」而变化，
   * 随机波动会让比值假报（实测 C07 出现 ×2.00 / 上限 60% 而不是 30%）。
   * 这里统一拒绝把 C15 选进来，把 g 锁死在 1，测量才可复现。 */
  const pickNoC15 = (run, avoidId) => {
    /* avoidId：把「本次测试正在观察的那条增益」也排除掉 ——
     * 否则循环里又选到它自己，层数从 1 变 2，期望值就会对不上（实测踩过）。 */
    const ch = (run && run.choices) || [];
    let i = ch.findIndex((x) => x && x.id !== 'C15' && x.id !== avoidId);
    if (i < 0) i = ch.findIndex((x) => x && x.id !== 'C15');
    if (i < 0) i = 0;
    const p = T.pickChoice('endless', i, null);
    if (p && !p.ok && p.needsReplace) T.pickChoice('endless', i, ((run.permanent || [])[0] || {}).id || null);
    return p;
  };
    let won = 0, wonAfter10 = 0;
    for (let i = 0; i < wins; i++) {
      const cur = T._debugRun('endless');
      if (!cur) break;
      if (fixedLayer) cur.layer = fixedLayer;
      if (cur.choices) { pickNoC15(cur, id); continue; }
      if (cur.phase === 'shop') { T.continueFromShop(); continue; }
      if (cur.phase === 'checkpoint') { T.continueEndless(); continue; }
      const nx = T.nextBattle('endless');
      if (!nx || nx.ok === false) break;
      const a = T._debugRun('endless');
      if (!a || !a.attempt) break;
      if (fixedLayer) a.layer = fixedLayer;
      T.reportBattle('endless', a.attempt, true, 1, null);   // 只推流程：本轮不再从战后报告里取回血量
      won++;
      const lay = Number((T._debugRun('endless') || {}).layer) || 0;
      /* 只有第 10 层起的胜场才计入 C12/C07 之类「层 10 起」的成长。 */
      if (!fixedLayer || lay >= 10) wonAfter10++;
      if (!T._debugRun('endless')) break;
    }
    const rr = T._debugRun('endless');
    /* 同时返回**实际打赢的场数**：请求 N 场不代表正好打了 N 场
     *（中途层数推进/战斗结束都会让实际值不同），用它推导期望才稳。 */
    return { value: rr ? Number(rr[field] || 0) : NaN, wins: won, counted: wonAfter10 };
  };

  const CASES = [
    /* C06 按**击杀数**成长，而击杀数受战斗难度随机影响 —— 场次给足才压得住抖动
     *（7 场时实测比值会落到 2.7~3.5）。 */
    ['C06', 'killPower', 14, 10],   // 猎杀时刻：每击杀 +2%（×层数）
    ['C07', 'winMaxHp', 7, null],   // 吞噬成长：每胜 +2%（×层数）
    /* 2026-10：以战养战（C11）与登顶者（C12）都锁死 1 份、不再可叠层
     *（用户口径：C11 不可叠加、C12 削弱为原来的 1/3），所以从「叠层成比例」用例里摘掉 ——
     *强行塞 stacks:3 会在存档归一化时被 stackCap 夹回 1（实测比值恒为 1.00）。
     * 它们的「一局一次 + 新栏位不适用」由需求36 的 stackable 清单与需求42 ③ 覆盖。 */
    /* C16/C17「战斗续航」本轮改成**开战第一回合**回血（不再按胜场结算），
     * 这个「按胜场归一化」的循环量不到它 —— 叠层比例由需求65 单独覆盖。 */
  ];
  /* 击杀数/胜利场数带随机性，单次测量的比值会抖。取 3 次测量的中位数，
   * 既能压掉抖动，又保持「必须严格成比例」的断言强度。 */
  const median = (id, stacks, wins, field, layer) => {
    const vals = [];
    for (let i = 0; i < 3; i++) vals.push(measure(id, stacks, wins, field, layer));
    vals.sort((a, b) => (a.value / Math.max(1, a.counted || a.wins)) - (b.value / Math.max(1, b.counted || b.wins)));
    return vals[1];
  };
  for (const [id, field, wins, layer] of CASES) {
    const one = median(id, 1, wins, field, layer);
    const three = median(id, 3, wins, field, layer);
    assert.ok(Number.isFinite(one.value) && one.value > 0, id + ' 的单层效果应当可测到：' + JSON.stringify(one));
    /* 按「每场每层」归一化再比：两边的实际场数可能不同（层数推进/战斗结束），
     * 直接比原始值会假报（实测 C11 因此出现 ×2.50）。 */
    /* 归一化用**真正计入成长**的胜场数（层 10 起），否则早期胜场会把比值稀释
     *（C07/C12 只在第 10 层起成长，实测因此出现 ×2.00 的假报）。 */
    const cOne = Math.max(1, one.counted || one.wins), cThree = Math.max(1, three.counted || three.wins);
    const perOne = one.value / cOne, perThree = three.value / cThree;
    const ratio = perThree / perOne;
    assert.ok(Math.abs(ratio - 3) < 0.35,
      id + ' 的叠层应当严格 3 倍（按计入成长的胜场归一化）：×1=' + one.value + '/' + cOne + ' 场，×3=' + three.value + '/' + cThree + ' 场（比值 ' + ratio.toFixed(2) + '）');
  }

  /* C12 现已改为「固定 +1 力/敏/速」；断言旧口径（winPower 百分比）已彻底移除，
   * 且新字段真的落到 run 上。 */
  const src = readSrc('js', 'tower.js');
  assert.ok(!/run\.winPower\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')),
    'C12 不该再引用旧的 winPower（百分比口径）');
  assert.ok(/run\.winStatPower = Math\.max\(0, Number\(run\.winStatPower\)/.test(src),
    'C12 应当累加 run.winStatPower');
  assert.ok(/me\.agility \+= Math\.max\(0, Number\(run\.winStatAgility\)/.test(src),
    'C12 的敏捷累计应当加到面板属性上');
  assert.ok(/winStatAfter10: 1/.test(readSrc('js', 'tower-data.js')),
    'C12 的 mods 应当是 winStatAfter10');
});

test('需求37：成长类增益的「面板文字」必须等于「真实累计」（修 C07 显示恒为 +0%）', () => {
  const c = setup();
  const T = c.Tower, S = c.State;
  /* 这些测量都按「每层/每场」的期望值断言，而期望值里含**全局倍率 g**
   *（增幅水晶 C15 的 globalMul^层数）。g 会随「这一局恰好选到什么」而变化，
   * 随机波动会让比值假报（实测 C07 出现 ×2.00 / 上限 60% 而不是 30%）。
   * 这里统一拒绝把 C15 选进来，把 g 锁死在 1，测量才可复现。 */
  const pickNoC15 = (run, avoidId) => {
    /* avoidId：把「本次测试正在观察的那条增益」也排除掉 ——
     * 否则循环里又选到它自己，层数从 1 变 2，期望值就会对不上（实测踩过）。 */
    const ch = (run && run.choices) || [];
    let i = ch.findIndex((x) => x && x.id !== 'C15' && x.id !== avoidId);
    if (i < 0) i = ch.findIndex((x) => x && x.id !== 'C15');
    if (i < 0) i = 0;
    const p = T.pickChoice('endless', i, null);
    if (p && !p.ok && p.needsReplace) T.pickChoice('endless', i, ((run.permanent || [])[0] || {}).id || null);
    return p;
  };
  /* 跑真实流程：拿到某条成长增益 → 连打 N 场 → 对比「面板 progress」与「run 里的真实累计字段」。 */
  const grow = (id, stacks, wins, field, layer) => {
    S.newGame('g' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    T._debugSetLayer(9); T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = [{ id: id, stacks: stacks }];
    for (let i = 0; i < wins; i++) {
      const cur = T._debugRun('endless');
      if (!cur) break;
      if (layer) cur.layer = layer;
      if (cur.choices) { pickNoC15(cur, id); continue; }
      if (cur.phase === 'shop') { T.continueFromShop(); continue; }
      if (cur.phase === 'checkpoint') { T.continueEndless(); continue; }
      const nx = T.nextBattle('endless');
      if (!nx || nx.ok === false) break;
      const a = T._debugRun('endless');
      if (!a || !a.attempt) break;
      if (layer) a.layer = layer;
      T.reportBattle('endless', a.attempt, true, (a.lastHp || a.lastMaxHp || 1), (a.lastMaxHp || 0), null);
      if (!T._debugRun('endless')) break;
    }
    const rr = T._debugRun('endless');
    const ob = T.ownedBuffs('endless').find((b) => b.id === id);
    return { value: rr ? Number(rr[field] || 0) : NaN, progress: ob ? String(ob.progress || '') : '' };
  };

  /* C07 吞噬成长：面板要显示真实百分比，而不是恒定的 +0%。
   * 这个 bug 之所以长期没被发现，就是因为此前只断言了「进度文本非空」。 */
  const one = grow('C07', 1, 5, 'winMaxHp');
  assert.ok(one.value > 0, 'C07 的真实累计应当大于 0：' + one.value);
  const shown = Number((/生命上限 \+(\d+)%（上限/.exec(one.progress) || [])[1]);
  assert.equal(shown, Math.round(one.value * 100),
    'C07 面板显示的百分比必须等于真实累计：面板「' + one.progress + '」 vs 实际 ' + (one.value * 100) + '%');
  assert.ok(shown > 0, 'C07 面板不该再显示 +0%：' + one.progress);
  /* 上限也要显示真实值（×层数 ×全局倍率）。
   * 注意：循环里可能还是抽到了增幅水晶（pickNoC15 只能尽力而为），
   * 所以期望值要用**真实的 globalMulOf(run)** 推导，而不是写死 30%。 */
  const capShown = Number((/（上限 \+(\d+)%）/.exec(one.progress) || [])[1]);
  /* pickNoC15 已经避开了增幅水晶与「测试目标自己」，所以这里 g=1、层数=1。 */
  assert.equal(capShown, Math.round(0.30 * 1 * 100), 'C07 ×1 的上限应当是 30%：' + one.progress);
  const three = grow('C07', 3, 5, 'winMaxHp');
  const capShown3 = Number((/（上限 \+(\d+)%）/.exec(three.progress) || [])[1]);
  assert.equal(capShown3, Math.round(0.30 * 3 * 100), 'C07 ×3 的上限应当是 90%：' + three.progress);

  /* C06 猎杀时刻：面板显示的攻击累计要与 run.killPower 一致 */
  const c06 = grow('C06', 1, 5, 'killPower');
  const shown6 = Number((/攻击 \+(\d+)%（上限/.exec(c06.progress) || [])[1]);
  assert.equal(shown6, Math.round(c06.value * 100),
    'C06 面板显示必须等于真实累计：面板「' + c06.progress + '」 vs 实际 ' + (c06.value * 100) + '%');

  /* 死字段不许再被引用（它曾让 C07 的显示恒为 0） */
  const src = readSrc('js', 'tower.js');
  assert.ok(!/run\.killMaxHp\b/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')),
    'tower.js 代码里不该再引用死字段 run.killMaxHp');
  assert.ok(!/mods\.killMaxHpCap/.test(src), '不该引用不存在的 mods.killMaxHpCap');
  assert.ok(/mods\.winMaxHpCap/.test(src), 'C07 的上限应当读 mods.winMaxHpCap');
  assert.ok(/run\.winMaxHp = 0/.test(src), 'resetGrowth 应当清 run.winMaxHp');
});
