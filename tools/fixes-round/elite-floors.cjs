'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求131：狂战套只准出现在 10 的整数层（无尽第 4 场抽到狂战松鼠时也换成普通套装）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.state().props[23] = 9999;
  const BERSERK = [201, 202, 203, 204];
  const berserkCount = (wears) => (wears || []).filter((w) => BERSERK.includes(w.id)).length;
  /* ① 非 x10 层：第 4 场如果是狂战松鼠，必须换成该层的普通套装，且**预告 = 实战** */
  const orig = TD.bossFor;
  TD.bossFor = () => ({ kind: 'warlord', id: 'warlord' });
  for (const layer of [1, 3, 7, 9, 11, 19, 21, 29]) {
    const ss = S.state(); if (ss.endless) ss.endless.run = null;
    T.startEndlessRun();
    const run = T._debugRun('endless');
    run.layer = layer;
    run.plan[run.plan.length - 1] = { kind: 'warlord', id: 'warlord', _layer: layer, _salt: run.salt };
    const pv = T.preview(layer, run.salt, true);
    assert.equal(pv[3].kind, 'warlord', layer + ' 层第 4 场应当是狂战松鼠');
    assert.notEqual(pv[3].gear, 'berserk',
      layer + ' 层（非整数层）的预告不该画成狂战套：' + pv[3].gear);
    run.idx = 3;
    const nx = T.nextBattle('endless');
    assert.equal(nx.entry.kind, 'warlord');
    assert.equal(berserkCount(nx.foe.wears), 0,
      layer + ' 层第 4 场不该穿任何狂战件：' + JSON.stringify((nx.foe.wears || []).map((w) => w.id)));
    assert.equal(TD.wearsOf(pv[3].gear).map((w) => w.id).join(','), (nx.foe.wears || []).map((w) => w.id).join(','),
      layer + ' 层预告的套装必须与实战一致（' + pv[3].gear + '）');
    const ss2 = S.state(); if (ss2.endless) ss2.endless.run = null;
  }
  TD.bossFor = orig;
  /* ② x10 层第 5 场的守关首领：仍然整套狂战，预告也是狂战 */
  for (const layer of [10, 20, 30]) {
    const ss = S.state(); if (ss.tower) ss.tower.run = null;
    T._debugSetLayer(layer - 1);
    T.startTowerRun();
    const run = T._debugRun('tower');
    run.idx = 4;
    const nx = T.nextBattle('tower');
    assert.match(nx.info.name, /狂战松鼠/, layer + ' 层第 5 场必须是塔顶首领');
    assert.equal(berserkCount(nx.foe.wears), 4,
      layer + ' 层塔顶首领应当整套狂战：' + JSON.stringify((nx.foe.wears || []).map((w) => w.id)));
    assert.equal(T.preview(layer, undefined, false, 'tower')[4].gear, 'berserk', 'x10 层的预告仍是狂战套（挑战塔口径）');
    const ss2 = S.state(); if (ss2.tower) ss2.tower.run = null;
  }
  /* ③ 真实抽卡：x10 层第 4 场永远不会抽到狂战（狂战套只属于塔顶那一场） */
  assert.ok(!TD.BOSS_POOL.some((x) => x.kind === 'warlord'), '挑战塔随机池不加狂战');
  for (let s = 0; s < 60; s++) {
    for (let layer = 1; layer <= 40; layer++) {
      const e = TD.bossFor(layer, 'k' + s, true);
      if (layer % 10 === 0) assert.notEqual(e.kind, 'warlord', 'x10 层第 4 场不该抽到狂战');
    }
  }
  /* ④ gearKeyForLayer 的既有口径不变：x10 → 狂战；非 x10 → 普通档位 */
  assert.equal(TD.gearKeyForLayer(10, 'ninja1'), 'berserk', 'x10 层仍是狂战');
  assert.notEqual(TD.gearKeyForLayer(9, 'berserk'), 'berserk', '非 x10 层不允许狂战套');
  assert.notEqual(TD.gearKeyForLayer(11, 'berserk'), 'berserk', '非 x10 层不允许狂战套');
});

test('需求132：每 5 层（非 x10）的最后一战改为精英 —— 原来 x5 与普通层毫无区别', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.state().props[23] = 9999;
  const openBattle = (mode, layer, idx) => {
    const ss = S.state(); if (ss.tower) ss.tower.run = null; if (ss.endless) ss.endless.run = null;
    T._debugSetLayer(layer - 1);
    if (mode === 'tower') T.startTowerRun(); else { T._debugSetEndlessLayer(layer); T.startEndlessRun(); }
    const run = T._debugRun(mode);
    run.layer = layer; run.idx = idx;
    return { run, nx: T.nextBattle(mode) };
  };
  for (const mode of ['tower', 'endless']) {
    const only = mode !== 'tower';
    /* ① x5 层：最后一战（第 4 场）是精英，预告与实战一致。
     * 注意预告必须用**这一局的 salt**（挑战塔无 salt）——否则抽到的是另一只 boss，比较无意义。 */
    for (const layer of [5, 15, 25]) {
      const { run, nx } = openBattle(mode, layer, 3);
      const pv = T.preview(layer, mode === 'tower' ? undefined : run.salt, only);
      assert.equal(pv.length, 4, layer + ' 层应当是 4 场');
      assert.equal(pv[pv.length - 1].elite, true, mode + ' ' + layer + ' 层最后一战应当是精英（原来与普通层没区别）');
      assert.ok(pv[pv.length - 1].type, '精英仍然带类型标签');
      assert.equal(nx.elite, true, mode + ' ' + layer + ' 层实战 elite 标记');
      assert.equal(nx.info.elite, true, '战报的 info.elite 也要一致');
      assert.equal(pv[pv.length - 1].name, nx.info.name, '预告 = 实战：' + pv[pv.length - 1].name + ' vs ' + nx.info.name);
    }
    /* ② 非 x5 层：最后一战照旧不是精英（唯一例外是无尽池里随机抽到的狂战松鼠 —— 它本来就是精英） */
    for (const layer of [4, 6, 14, 16, 24, 26, 29]) {
      const { nx } = openBattle(mode, layer, 3);
      const warlord = nx.entry.kind === 'warlord';
      assert.equal(nx.elite, warlord,
        mode + ' ' + layer + ' 层（非 x5）的精英标记只能来自狂战松鼠：' + nx.entry.kind);
      assert.equal(nx.info.elite, nx.elite, '战报的 info.elite 也要一致');
    }
    /* ③ x10 层：第 4 场是随机狂战松鼠（精英）、第 5 场是征战动物 boss（精英）。
     *   注：「觐见魔王」的三连战只在**整百层**（100 / 200…）触发，10/20 层是普通结构。 */
    for (const layer of [10, 20]) {
      const pv = T.preview(layer, 'x5test', only, mode);
      assert.equal(pv.length, 5, layer + ' 层应当是 5 场');
      assert.equal(pv[3].elite, false, layer + ' 层第 4 场不该是精英');
      assert.equal(pv[4].elite, true, layer + ' 层第 5 场（塔顶首领）必须是精英');
      assert.equal(openBattle(mode, layer, 3).nx.elite, false, layer + ' 层第 4 场实战不该是精英');
      assert.equal(openBattle(mode, layer, 4).nx.elite, true, layer + ' 层第 5 场实战必须是精英');
    }
    /* ④ 整百层（无尽塔）：三连战 觐见魔王 —— 两名近卫 + 魔王，三场都算精英位。 */
    if (mode === 'endless') {
      const pv100 = T.preview(100, 'x5test', true, 'endless');
      assert.equal(pv100.length, 3, '100 层应当是 3 场（觐见魔王三连战）');
      assert.equal(pv100[0].elite, true, '近卫 1 是精英位');
      assert.equal(pv100[1].elite, true, '近卫 2 是精英位');
      assert.equal(pv100[2].kind, 'patrol', '第三场是魔王');
      assert.equal(pv100[2].elite, true, '魔王算精英 + 首领');
      assert.equal(T.preview(10, 'x5test', true, 'endless').length, 5, '10 层仍是普通 5 场');
    }
  }
  /* ④ 精英奖励真的发：x5 层最后一战击败后至少拿到 SCORE.elite */
  {
    const { run, nx } = openBattle('endless', 5, 3);
    const before = run.score;
    T.reportBattle('endless', nx.token, true, 1, null);
    const after = T._debugRun('endless');
    const expect = TD.SCORE && Number(TD.SCORE.elite) ? Number(TD.SCORE.elite) : 50;
    assert.ok(after.score - before >= expect,
      '击败 x5 精英应当拿到精英分（≥' + expect + '），实测 +' + (after.score - before));
  }
});

test('需求133：无尽专属调试 —— 快速爬塔「层数 +1 / -1」与手开「铸币商店 / 普通商店」', () => {
  const c = setup();
  const T = c.Tower;
  /* ① 快速爬塔：没有对局时 ±1 都先开一局（落在第 1 层），有对局时按 ±1 挪层并夹在第 1 层 */
  assert.ok(T.abandon('endless').ok, '先清掉 setup 里那局');
  assert.equal(T._debugRun('endless'), null);
  assert.equal(T._debugShiftEndlessLayer(1).layer, 1, '没有对局时 +1 先开局（落在第 1 层）');
  assert.ok(T._debugRun('endless'), '应当已经开了一局');
  assert.equal(T._debugShiftEndlessLayer(1).layer, 2, '+1');
  assert.equal(T._debugShiftEndlessLayer(1).layer, 3, '+1');
  assert.equal(T._debugShiftEndlessLayer(-1).layer, 2, '-1');
  assert.equal(T._debugShiftEndlessLayer(-1).layer, 1, '-1');
  assert.equal(T._debugShiftEndlessLayer(-1).layer, 1, '最低夹在第 1 层');
  assert.equal(T._debugShiftEndlessLayer(-99).layer, 1, '再退也不低于 1');
  /* 挪层口径与 _debugSetEndlessLayer 一致：plan 重建、层内进度归零 */
  assert.equal(T._debugShiftEndlessLayer(9).layer, 10, '1 + 9 = 10');
  const run = T._debugRun('endless');
  assert.equal(run.idx, 0, '层内序号归零');
  assert.equal(run.phase, null, '不在商店 / 结算阶段');
  assert.equal(run.choices, null, '不残留上一层的选牌');
  assert.equal(run.plan.length, 5, '第 10 层（x10）应当是 5 场 —— 觐见魔王只在整百层');
  /* 层数与预告对得上（重建 plan 用的是同一套 salt） */
  assert.equal(T.planInfo('endless').length, run.plan.length, '界面预告与实战 plan 同源');

  /* ② 手开「普通商店」：试炼商店 + 战后临时小店（关掉后回去继续打，不会被当成结算商店） */
  const sp = T._debugSpawnShop();
  assert.ok(sp.ok, '应当能立刻开出普通商店：' + (sp.msg || ''));
  assert.equal(sp.layer, 10);
  assert.equal(sp.slots, T.shopState().slots.length, '报告件数与实际货架一致');
  assert.equal(T.shopState().mint, false, '必须是普通（试炼）商店');
  assert.equal(T.shopState().postBattle, true, '标记成战后临时小店');
  assert.equal(T._debugRun('endless').phase, 'shop');
  assert.ok(T.closeShop().ok, '应当能关掉');
  assert.equal(T._debugRun('endless').phase, null, '关掉后回到战斗流程');
  assert.equal(T._debugRun('endless').shop, null);
  assert.equal(T._debugRun('endless').layer, 10, '不该顺带把整局推进到结算点');

  /* ③ 没有对局时两个手开接口都给明确提示 */
  T.abandon('endless');
  const noShop = T._debugSpawnShop();
  assert.equal(noShop.ok, false);
  assert.match(noShop.msg, /无尽塔对局/, '提示要说清原因：' + noShop.msg);
  const noMint = T._debugSpawnMintShop();
  assert.equal(noMint.ok, false);
  assert.match(noMint.msg, /无尽塔对局/, '铸币商店也是同一口径：' + noMint.msg);

  /* ④ 界面接线（真点击在 tools/test-mint-shop.cjs 里，这里守源码口径） */
  const dbgSrc = readSrc('js', 'debug.js');
  assert.ok(/data-endless-layer="1"/.test(dbgSrc) && /data-endless-layer="-1"/.test(dbgSrc), '要有层数 +1 / -1 按钮');
  assert.ok(/_debugShiftEndlessLayer/.test(dbgSrc), '层数按钮要接 _debugShiftEndlessLayer');
  assert.ok(/data-shop="1"/.test(dbgSrc) && /_debugSpawnShop/.test(dbgSrc), '要有普通商店按钮并接 _debugSpawnShop');
  assert.ok(/data-mint-shop[^>]*>铸币商店</.test(dbgSrc), '铸币商店按钮文案缩减为「铸币商店」：' + dbgSrc.match(/data-mint-shop[^>]*>[^<]*</));
  assert.ok(/data-shop[^>]*>普通商店</.test(dbgSrc), '普通商店按钮文案写「普通商店」：' + dbgSrc.match(/data-shop[^>]*>[^<]*</));
  const cssSrc = readSrc('css', 'debug.css');
  assert.ok(/\.debug-quick\{/.test(cssSrc), '快捷行要有自己的两列布局');
});
