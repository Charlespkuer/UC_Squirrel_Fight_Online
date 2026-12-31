'use strict';

const { test, assert, readSrc, setup, safeChoiceIndex } = require('./helpers.cjs');

test('需求9.8：店的方向按「怎么开的」走 —— 战后立即进货关掉后回继续打，别把整层推走', () => {
  const c = setup();
  const T = c.Tower, S = c.State;
  const fresh = (layer) => {
    S.newGame('shop-route' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    T._debugSetLayer(9);
    try { if (T._debugRun('endless')) T.abandon('endless'); } catch (e) { /* 忽略 */ }
    assert.ok(T.startEndlessRun().ok, '应当能开一局');
    T._debugSetEndlessLayer(layer);
    const run = T._debugRun('endless');
    run.permanent = []; run.limited = []; run.choices = null; run.phase = null;
    return run;
  };
  const fight = (win) => {
    /* 隔离环境：环境里摇到「幻影回响」会把同一场再打一遍，场次计数就少一场
     *（本用例只关心「店的去向」，不该被它干扰 —— 实测这就是本用例偶发红的原因）。 */
    const r0 = T._debugRun('endless');
    if (r0) r0.env = [];
    const nx = T.nextBattle('endless');
    assert.ok(nx.ok, '应当能开战：' + nx.msg);
    return T.reportBattle('endless', nx.token, win !== false, 0.8, null);
  };
  const clearChoice = () => {
    const r = T._debugRun('endless');
    /* 挑一张不改流程的（E01 会开店、E15 会重开本层）—— 本用例要的是「店的去向」，别被它们打断 */
    if (r && r.choices) T.pickChoice('endless', safeChoiceIndex(r.choices), (r.permanent[0] || {}).id);
  };

  /* ---- 第 10 层：第 1 场打完用「立即进货」开店 ---- */
  const run = fresh(10);
  assert.ok(T.addBuff(T._debugRun('endless'), 'E01').ok, '应当能拿到立即进货');
  fight();
  let r = T._debugRun('endless');
  assert.equal(r.phase, 'shop', '战后应当开店');
  assert.equal(T.shopState().postBattle, true, 'shopState 要告诉界面「这家店是战后临时开的」');
  assert.equal(T.shopState().boundary, false, '它不是每 5 层的结算商店');
  /* 关店：必须回到「继续打」，不能去结算点；而且**店要真的收掉** ——
   * 只归位 phase 的话 shopState() 还会给出一家店，界面「离开」按钮就会以为「还有店要进」。 */
  assert.ok(T.closeShop().ok, '应当能关店');
  r = T._debugRun('endless');
  assert.equal(r.phase, null, '关掉战后商店之后应当回去继续打，实测 phase=' + r.phase);
  assert.equal(r.shop, null, '关店之后 run.shop 必须清空（实测 ' + JSON.stringify(r.shop) + '）');
  clearChoice();

  /* ---- 把本层剩下的场次打完：层通商店必须还在（用户报的「后面的商店消失了」） ---- */
  const planLen = r.plan.length;
  const shops = [];
  for (let i = 2; i <= planLen; i++) {
    const rw = fight();
    const rr = T._debugRun('endless');
    assert.equal(rr.layer, 10, '第 ' + i + ' 场之后仍然应当停在第 10 层，实测 ' + rr.layer);
    if (rr.phase === 'shop') shops.push({ after: i, boundary: !!T.shopState().boundary, complete: !!rw.layerComplete });
    if (rr.phase === 'shop') {
      assert.equal(T.shopState().boundary, true, '第 ' + i + ' 场后的店应当是每 5 层的结算商店');
      assert.ok(T.closeShop().ok);
      assert.equal(T._debugRun('endless').phase, 'checkpoint', '结算商店关掉后应当去结算点');
      assert.ok(T.continueEndless().ok, '应当能从结算点继续');
    }
    clearChoice();
  }
  assert.equal(shops.length, 1, '整层应当只出现一次结算商店（层通），实测 ' + JSON.stringify(shops));
  assert.equal(shops[0].after, planLen, '层通商店应当出现在本层最后一场之后');
  assert.equal(T._debugRun('endless').layer, 11, '继续之后应当进入第 11 层');

  /* ---- 休整商店：关掉也回继续打 ---- */
  fresh(10);
  const rr2 = T._debugRun('endless');
  rr2.choices = [{ type: 'buff', id: 'C02' }]; rr2.restShopUsed = false; rr2.phase = null;
  assert.ok(T.openRestShop().ok, '应当能开休整商店');
  assert.equal(T.shopState().rest, true, 'shopState 要带上 rest 标记');
  assert.ok(T.closeShop().ok);
  assert.equal(T._debugRun('endless').phase, null, '休整商店关掉后回继续打');
  assert.equal(T._debugRun('endless').shop, null, '休整商店关掉后也要收摊');

  /* ---- 界面接线：商店页的「离开」必须真的关店 ----
   * 用户报过：E01「立即进货」开的店进得去出不来 —— 根因就是这一支只 openEndless()
   * 而没调 Tower.closeShop，phase 还停在 'shop'，首页按钮继续写「进入试炼商店」。 */
  {
    const uiSrc = readSrc('js', 'tower-ui.js');
    const at = uiSrc.indexOf("on(p, 'leave'");
    assert.ok(at > 0, '找不到商店页的「离开」按钮');
    const body = uiSrc.slice(at, at + 800);
    assert.ok(/Tower\.closeShop\(\)/.test(body), '「离开」分支必须调 Tower.closeShop：' + body.slice(0, 200));
  }

  /* ---- 门庭若市：进店奖励由 Tower 领取一次（界面上只飘一次） ---- */
  fresh(10);
  const r3 = T._debugRun('endless');
  r3.permanent = [{ id: 'C59', stacks: 2 }]; r3.coins = 0; r3.shop = null; r3.phase = null;
  r3.choices = [{ type: 'buff', id: 'C02' }]; r3.restShopUsed = false;
  assert.ok(T.openRestShop().ok, '应当能开休整商店');
  assert.equal(T._debugRun('endless').coins, 160, '2 层门庭若市进店应当 +160（80 × 2 层）');
  assert.equal(T.claimShopEnterCoins(), 160, '第一次领取应当拿到 160');
  assert.equal(T.claimShopEnterCoins(), 0, '领过之后应当清零（界面不会重复飘字）');
  assert.equal(T.shopState().enterCoins, 0, 'shopState 里也该是 0 了');
});

test('需求90：铸币商店的「返回」不收摊、「继续战斗」才收摊；调试台可立即生成一家', () => {
  const c = setup();
  const T = c.Tower;
  T._debugSetEndlessLayer(7);
  const pre = T._debugRun('endless');
  pre.mintGroup = -1;
  assert.equal(T._debugNoFlowBuffs(), true, '流程类用例默认开着「排除 E01/E15」的开关');
  assert.equal(T._debugNoMintShop(), true, '也默认关掉了铸币商店的自动刷出');
  /* 调试接口：立即生成一个铸币商店（跳过概率/层区间，也不占本组自然刷出的名额） */
  const spawn = T._debugSpawnMintShop();
  assert.ok(spawn.ok, '应当能立刻生成：' + (spawn.msg || ''));
  assert.equal(spawn.layer, 7);
  assert.equal(spawn.slots, 5, '应当是 5 件货');
  const r1 = T._debugRun('endless');
  assert.equal(r1.phase, 'shop', '生成后应当直接进商店阶段');
  assert.ok(r1.shop && r1.shop.mint, '而且必须是铸币商店');
  assert.equal(r1.mintGroup, -1, '调试手开的店不该吃掉「本组已刷过」的名额');
  /* 没有进行中的对局时要给明确提示，而不是静默失败 */
  T.abandon('endless');
  const noRun = T._debugSpawnMintShop();
  assert.equal(noRun.ok, false, '没有对局时应当失败');
  assert.match(noRun.msg, /无尽塔对局/, '提示要说清原因：' + noRun.msg);

  /* 界面接线（真点击在 tools/test-mint-shop.cjs 里，这里守源码口径）：
   * 页脚「返回」只回上一页、店不收摊；主按钮叫「继续战斗」且收摊。 */
  const uiSrc = readSrc('js', 'tower-ui.js');
  const from = uiSrc.indexOf('function openMintShop');
  const to = uiSrc.indexOf('【U15】', from);
  const body = uiSrc.slice(from, to > from ? to : from + 6000);
  assert.ok(/back\(p, \(\) => openEndless\(\), '返回'\)/.test(body), '页脚返回不能关店：' + body.slice(0, 140));
  assert.ok(!/back\(p, \(\) => \{ Tower\.leaveMintShop/.test(body), '页脚返回不该再调 leaveMintShop');
  assert.ok(/C\(\)\.btn\('继续战斗', 'mintleave'/.test(body), '主按钮应当改叫「继续战斗」：' + body.slice(0, 200));
  assert.ok(/Tower\.leaveMintShop\(\); openEndless\(\)/.test(body), '「继续战斗」才收摊');
  /* 调试台要有这个按钮（走 Tower._debugSpawnMintShop） */
  const dbgSrc = readSrc('js', 'debug.js');
  assert.ok(/data-mint-shop/.test(dbgSrc), '调试面板要加按钮');
  assert.ok(/_debugSpawnMintShop/.test(dbgSrc), '按钮要接 _debugSpawnMintShop');
  assert.ok(/data-mint-shop[^>]*>铸币商店</.test(dbgSrc), '文案缩减为「铸币商店」');
});

test('需求102：E01「立即进货」在整层最后一场也必须开店（原来被吞掉）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const openLast = (layer) => {
    S.newGame('e01fix' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const run = T._debugRun('endless');
    T._debugSetEndlessLayer(layer);
    run.idx = run.plan.length - 1;                 // 整层最后一场
    run.choices = null;
    run.limited = [{ id: 'E01', stacks: 1, uses: 1, on: true, at: 1 }];
    return run;
  };
  const winLast = (layer) => {
    openLast(layer);
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能取到战斗');
    const a = T._debugRun('endless');
    const out = T.reportBattle('endless', a.attempt, true, 4242, Number(a.lastMaxHp) || 5000);
    return { out, run: T._debugRun('endless') };
  };

  /* ① 非 x5 层：层通关后必须补开「战后小店」，并且带 E01 的折扣 */
  const a = winLast(4);
  assert.equal(a.out.layerComplete, true, '应当是整层通关');
  assert.ok(a.run.shop, '整层最后一场用 E01 也应当开出商店（原来这里是空的）');
  assert.equal(!!a.run.shop.postBattle, true, '应当标记成「战后临时小店」');
  assert.equal(!!a.run.shop.boundary, false, '不该被当成 x5 结算商店');
  assert.equal(a.run.phase, 'shop', '应当停在商店阶段');
  assert.ok(Math.abs(Number(a.run.shop.discountPct) - 0.30) < 1e-9,
    '应当带上 E01 的 7 折：' + a.run.shop.discountPct);
  assert.equal(a.out.postBattleShop, true, '报告里也要标出来（界面据此渲染）');
  /* 关店后回到「新的一层」继续打，不会连跳两层 */
  const layerAfterClear = a.run.layer;
  T.closeShop();
  const b = T._debugRun('endless');
  assert.equal(b.layer, layerAfterClear, '关店不该再推进一次层号：' + b.layer + ' vs ' + layerAfterClear);
  assert.equal(b.idx, 0, '应当从新层的第 1 场继续');
  assert.equal(b.phase, null, '关店后回到战斗流程');

  /* ② x5 层：layerClear 已经开了结算商店并吃到折扣 → 不叠开第二家 */
  const d = winLast(5);
  assert.ok(d.run.shop, 'x5 层本来就有结算商店');
  assert.equal(!!d.run.shop.boundary, true, '应当是结算商店（boundary）');
  assert.equal(!!d.run.shop.postBattle, false, '不该变成战后小店');
  assert.equal(d.run.phase, 'shop');
  assert.ok(Math.abs(Number(d.run.shop.discountPct) - 0.30) < 1e-9,
    'E01 的价值以折扣兑现：' + d.run.shop.discountPct);
  assert.equal(d.out.postBattleShop, undefined, '不该再报一次「战后开店」');
  T.closeShop();
  assert.equal(T._debugRun('endless').phase, 'checkpoint', '结算商店关掉后应当去结算点');
});
