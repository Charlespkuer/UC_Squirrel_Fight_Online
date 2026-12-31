'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求9.3：无尽塔主界面右上角标注「本场战斗获得多少试炼币」', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  c.State.newGame('coin-gain');
  const st = c.State.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T._debugSetLayer(9);
  assert.ok(T.startEndlessRun().ok);
  T._debugSetEndlessLayer(3);
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.choices = null; run.phase = null; run.coins = 0;
  run.lastCoinsGained = 0;

  /* ---- 赢一场：coins 增量 = 该层的基础试炼币（分层表见需求9.3 后半段；没有战利品加成时） ---- */
  const layerBase = TD.coinBattleBase(run.layer);
  const nx = T.nextBattle('endless');
  assert.ok(nx.ok, '应当能开战：' + nx.msg);
  const rw = T.reportBattle('endless', nx.token, true, 0.8, null);
  const after = T._debugRun('endless');
  assert.equal(after.coins, layerBase, '战利品应当是本层基础值：' + after.coins);
  assert.equal(after.lastCoinsGained, layerBase,
    '赢一场后 lastCoinsGained 应当是本场增量：' + after.lastCoinsGained);
  assert.equal(rw.coinsGained, layerBase, '返回结果里也要带上本次增量：' + rw.coinsGained);
  /* 无尽主界面读的就是 endlessInfo().run（这是个白名单拷贝，漏了字段界面就看不到） */
  assert.equal(T.endlessInfo().run.lastCoinsGained, layerBase,
    'endlessInfo().run 必须带上 lastCoinsGained，否则右上角标不出来');
  /* ---- 2026-10 平衡：战斗基础试炼币按层分段 1-5→5 / 6-10→6 / 11-15→7 / 16 起→8（封顶不变） ---- */
  for (const [layer, want] of [[1, 5], [5, 5], [6, 6], [10, 6], [11, 7], [15, 7], [16, 8], [40, 8]]) {
    assert.equal(TD.coinBattleBase(layer), want, '第 ' + layer + ' 层基础应当是 ' + want);
  }
  assert.equal(TD.coinBattleBase(16), TD.COINS.battle, '16 层起 = COINS.battle（封顶值 8，旧调用点口径不变）');
  assert.equal(TD.coinBattleTierLabel(8), '第 6-10 层', '档位文案');
  assert.equal(TD.coinBattleTableText(), '1-5 层 5 / 6-10 层 6 / 11-15 层 7 / 16 层起 8', '分级文案');
  /* 精英改成**倍率**（不再是固定 +N）：把本层最后一场摆成精英（x5 层最后一战）后，进账 = 基础 × eliteMul。 */
  {
    const c2 = setup();
    const T2 = c2.Tower, TD2 = c2.TowerData;
    T2._debugSetEndlessLayer(5);                        // x5 且非 x10 → 本层最后一战算精英
    const r2 = T2._debugRun('endless');
    r2.choices = null; r2.phase = null; r2.env = []; r2.coins = 0;
    r2.idx = r2.plan.length - 1;
    const n2 = T2.nextBattle('endless');
    assert.ok(n2.ok, '应当能开战：' + n2.msg);
    T2.reportBattle('endless', n2.token, true, 0.8, null);
    const rr = T2._debugRun('endless');
    const b5 = TD2.coinBattleBase(5);
    assert.equal(rr.lastCoinBreak.elite, true, 'x5 层最后一战应当算精英');
    assert.equal(TD2.COINS.elite, undefined, '旧的固定加成字段已经移除');
    /* 用**本场增量**比，不用余额 —— 打完本层最后一战还会有层通关奖励（COINS.layer）。 */
    assert.equal(rr.lastCoinsGained, Math.round(b5 * TD2.COINS.eliteMul),
      '精英进账 = 基础 ' + b5 + ' × ' + TD2.COINS.eliteMul + '：' + rr.lastCoinsGained);
    assert.equal(rr.lastCoinBreak.eliteMul, TD2.COINS.eliteMul, '明细里要记下本场的精英倍率');
  }

  /* ---- 输一场：本场增量归零（不会留着上一场的数字） ---- */
  const nx2 = T.nextBattle('endless');
  if (nx2.ok) {
    T.reportBattle('endless', nx2.token, false, 0.01, null);
    const r2 = T._debugRun('endless');
    if (r2) assert.equal(Number(r2.lastCoinsGained) || 0, 0, '输掉的这一场增量应当是 0');
  }

  /* ---- 界面接线：试炼币那一项要渲染出 +N 的增量，并写进悬停 ---- */
  const ui = readSrc('js', 'tower-ui.js');
  assert.match(ui, /delta:\s*gained/, '试炼币项要带上 delta 字段');
  assert.match(ui, /currency-delta/, '要渲染出 .currency-delta 增量元素');
  assert.match(ui, /上一场战斗获得/, '悬停里要说明这是上一场战斗获得的');
  const css = readSrc('css', 'tower.css');
  assert.match(css, /\.tower-currency \.currency-delta/, '增量要有自己的样式');
});

test('需求73：无尽主界面右上角显示「实际退出到手」的抽奖卷（本轮已去掉标题下方那行拆解）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const openRun = (layer) => {
    S.newGame('r73' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    if (layer) T._debugSetEndlessLayer(layer);
    const r = T._debugRun('endless');
    r.permanent = []; r.limited = []; r.slotFreeIds = []; r.env = []; r.noEnvRoll = true;
    return r;
  };

  /* ① 数据口径：本层应得 / 退出总额（= 本层应得 + 铸币；试炼币不折现）/ 铸币 */
  const run0 = openRun(6);
  run0.coins = 24;
  const info = T.endlessInfo().run;
  assert.ok(info, '应当有进行中的对局');
  assert.equal(info.layer, 6, '层数应当是 6');
  assert.equal(info.ticketsIfSettle, TD.endlessTickets(6), '本层应得应当等于 endlessTickets(当前层)');
  assert.equal(info.ticketsIfSettle, 2, '第 6 层（第 2 段）应当是 2 张');
  assert.equal(info.ticketsOnExit, 2, '有 24 试炼币也不该进总额，实测 ' + info.ticketsOnExit);
  assert.equal(info.retryToken, 0, '开局没有铸币');
  /* 拿到铸币（E10 即时类）后总额要跟着涨 */
  T.applyInstant(T._debugRun('endless'), TD.BUFF_BY_ID.E10);
  assert.equal(T.endlessInfo().run.retryToken, 3, 'E10 的 3 枚要能读出来（本轮增益表重做后的数值）');
  assert.equal(T.endlessInfo().run.ticketsOnExit, T.endlessInfo().run.ticketsIfSettle + 3,
    '铸币要 1:1 进总额：' + T.endlessInfo().run.ticketsOnExit);
  /* 换一层：档位跟着走 */
  const tb = T._debugRun('endless');
  tb.layer = 26;
  assert.equal(T.endlessInfo().run.ticketsIfSettle, TD.endlessTickets(26), '换层后应当跟着变');
  assert.ok(TD.endlessTickets(26) > TD.endlessTickets(6), '更深的层应当更多');

  /* ② 界面口径（2026-10 第八十四批用户口径更新）：
   *    标题下方那行「离场可得 +N 抽奖卷」早已去掉；**右上角那枚抽奖卷也一并去掉** ——
   *    局内只留 试炼币 + 铸币，抽奖卷的账挪到玩家真要结算时算（「放弃本局」弹窗）。
   *    ⚠ 所以这里不再断言界面显示这个数；但**数据出口必须留着**，弹窗要用它。 */
  const ui = readSrc('js', 'tower-ui.js');
  assert.ok(ui.indexOf('endlessLeaveHtml') < 0, 'tower-ui 里不该再有 endlessLeaveHtml');
  assert.ok(ui.indexOf('endless-leave-line') < 0 && ui.indexOf('leave-chip') < 0, '不该再有离场结算那一行的结构');
  const css = readSrc('css', 'tower.css');
  assert.ok(!/\.endless-leave-line|\.leave-inner|\.leave-chip/.test(css), 'CSS 里不该再有离场结算那一行的样式');
  /* 右上角不再显示抽奖卷：老的「run ? exitT : S.props[...]」写法必须消失，且不得再读 ticketsOnExit
   * / ticketsIfSettle（只看**代码**，注释里留着说明不算）。 */
  const uiCode = ui.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/CURRENCY_PROP\s*\.\s*ticket/.test(uiCode), '右上角不该再用 CURRENCY_PROP.ticket 拼抽奖卷那一枚');
  assert.ok(!/ticketsOnExit|ticketsIfSettle/.test(uiCode), '右上角不该再读 ticketsOnExit / ticketsIfSettle');
  assert.match(uiCode, /on\(p, 'abandon', confirmEndlessAbandon\)/, '放弃本局要接入结算弹窗');
  const abandonBlock = (uiCode.match(/function confirmEndlessAbandon\(\) \{[\s\S]*?\n  \}/) || [''])[0];
  assert.ok(/previewSettleTickets/.test(abandonBlock),
    '结算的账要挪到「放弃本局」弹窗里算（走 Tower.previewSettleTickets）：' + abandonBlock.slice(0, 200));
  assert.match(abandonBlock, /onlineTicketBlock\(pv\)/, '联机弹窗展示服务器预览');
  assert.match(uiCode, /function onlineTicketBlock\(pv\)[^]*?预计结算<\/span><b>共 ' \+ n\(pv\.total\)/, '联机预览写出预计实际到手的票数');
  assert.ok(/结算到手/.test(abandonBlock), '离线演练仍显示结算到手');

  /* ③ 端到端：放弃本局实际到手的张数 == previewSettleTickets() 算出来的总额 */
  openRun(6);
  T._debugRun('endless').coins = 24;           // 试炼币：不折现
  T._debugRun('endless').retryToken = 3;       // 铸币：1:1 折现
  const pv = T.previewSettleTickets();
  assert.equal(pv.layer, 6, '预览要对准当前层');
  assert.equal(pv.layerTickets, TD.endlessTickets(6), '本层应得 = endlessTickets(当前层)');
  assert.equal(pv.mintConverted, 3, '3 枚铸币都在折现上限内');
  assert.equal(pv.total, TD.endlessTickets(6) + 3, '总额应当 = 2 + 3 = 5（24 试炼币不算），实测 ' + pv.total);
  const beforeTickets = Number(S.state().props[50] || 0);
  const ab = T.abandon('endless');
  assert.equal(ab.ok, true, '应当能放弃本局');
  assert.equal(Number(S.state().props[50] || 0) - beforeTickets, pv.total,
    '放弃本局实际到手应当等于预览的总额：' + pv.total + ' vs ' + (Number(S.state().props[50] || 0) - beforeTickets));
});

test('需求74：所有退出本局的方式收益完全一致（本层应得 + 铸币 1:1 折现；试炼币作废）', () => {
  const c = setup();
  const T = c.Tower, S = c.State, TD = c.TowerData;
  const TICKET = 50;
  const COINS = 24, TOKENS = 5, LAYER = 6;
  const LAYER_T = TD.endlessTickets(LAYER);          // 第 6 层（第 2 段）= 2 张
  const TOTAL = LAYER_T + TOKENS;                    // 2 + 5 = 7（试炼币不参与）
  const newRun = () => {
    S.newGame('r74' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    T._debugSetEndlessLayer(LAYER);
    const r = T._debugRun('endless');
    r.coins = COINS; r.retryToken = TOKENS; r.env = []; r.noEnvRoll = true;
    return r;
  };
  assert.equal(TOTAL, 7, '基准：第 6 层 2 张 + 5 枚铸币 = 7 张（24 试炼币不算），实测 ' + TOTAL);

  /* ① 放弃本局 */
  newRun();
  const before1 = Number(S.state().props[TICKET] || 0);
  const r1 = T.abandon('endless');
  assert.equal(r1.tickets, TOTAL, '放弃本局应当发 ' + TOTAL + ' 张，实测 ' + r1.tickets);
  assert.equal(r1.layerTickets, LAYER_T, '本层应得那份：' + r1.layerTickets);
  assert.equal(r1.retryLeft, TOKENS, '折现的铸币数：' + r1.retryLeft);
  assert.equal(r1.forfeitCoins, COINS, '作废的试炼币数要报出来：' + r1.forfeitCoins);
  assert.equal(r1.coinsLeft, undefined, '不该再有「试炼币折现」字段');
  assert.equal(Number(S.state().props[TICKET] || 0) - before1, TOTAL, '放弃本局实际入包张数');
  assert.equal(T._debugRun('endless'), null, '放弃后本局结束');

  /* ② 结算点「结算离场」 */
  const run2 = newRun();
  run2.phase = 'checkpoint';
  const info2 = T.checkpointInfo();
  assert.equal(info2.ticketsNow, LAYER_T, '结算点「本层应得」= ' + LAYER_T);
  assert.equal(info2.retryToken, TOKENS, '结算点要带出铸币数量');
  assert.equal(info2.ticketsNowTotal, TOTAL, '结算点「立刻能领」= 本层 + 铸币：' + info2.ticketsNowTotal);
  const before2 = Number(S.state().props[TICKET] || 0);
  const r2 = T.settleEndless();
  assert.equal(r2.tickets, TOTAL, '结算离场应当发 ' + TOTAL + ' 张，实测 ' + r2.tickets);
  assert.equal(r2.layerTickets, LAYER_T, '结算离场也要报本层应得那份');
  assert.equal(r2.retryLeft, TOKENS, '结算离场也要折现铸币');
  assert.equal(Number(S.state().props[TICKET] || 0) - before2, TOTAL, '结算离场实际入包张数');
  assert.equal(T._debugRun('endless'), null, '结算后本局结束');

  /* ③ 失败结算（真的打输一场，走 endlessFail → doFail） */
  newRun();
  const nb = T.nextBattle('endless');
  assert.ok(nb.ok, '应当能开一场：' + nb.msg);
  const me = c.State.genAI(35, '', { levelJitter: 0 });
  me.maxHp = me.hp; nb.adjustMe(me);
  const run3 = T._debugRun('endless');
  run3.coins = COINS; run3.retryToken = 0;            // 无铸币 → 直接失败结算
  const before3 = Number(S.state().props[TICKET] || 0);
  const r3 = T.reportBattle('endless', nb.token, false, 0.3);
  assert.equal(r3.tickets, LAYER_T, '失败结算（无铸币）应当发 ' + LAYER_T + ' 张，实测 ' + r3.tickets);
  assert.equal(r3.layerTickets, LAYER_T, '失败结算也要报本层应得那份');
  assert.equal(r3.forfeitCoins, COINS, '失败结算也要报作废的试炼币');
  assert.equal(Number(S.state().props[TICKET] || 0) - before3, LAYER_T, '失败结算实际入包张数');
  assert.equal(T._debugRun('endless'), null, '失败后本局结束');

  /* ④ declineRetry（有铸币时选择放弃重打 → 同一个 doFail）也要折现铸币 */
  newRun();
  const nb4 = T.nextBattle('endless');
  const me4 = c.State.genAI(35, '', { levelJitter: 0 });
  me4.maxHp = me4.hp; nb4.adjustMe(me4);
  const run4 = T._debugRun('endless');
  run4.coins = COINS; run4.retryToken = 3;
  const fail4 = T.reportBattle('endless', nb4.token, false, 0.3);
  assert.equal(fail4.retryable, true, '有铸币时失败应当先不结算：' + JSON.stringify(fail4));
  assert.equal(T._debugRun('endless').coins, COINS, '铸币待命期间不该动币');
  const before4 = Number(S.state().props[TICKET] || 0);
  const r4 = T.declineRetry();
  assert.equal(r4.retryLeft, 3, '明细里要报「折现了 3 枚铸币」，实测 ' + r4.retryLeft);
  assert.equal(r4.tickets, LAYER_T + 3, '放弃重打应当发 ' + (LAYER_T + 3) + ' 张，实测 ' + r4.tickets);
  assert.equal(Number(S.state().props[TICKET] || 0) - before4, LAYER_T + 3, '放弃重打实际入包张数');
});
