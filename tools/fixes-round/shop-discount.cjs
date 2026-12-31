'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

function winOneEndless(c) {
  const run = c.Tower._debugRun('endless');
  if (!run) return null;
  if (run.shop) { if (run.shop.mint) c.Tower.leaveMintShop(); else { run.shop = null; run.phase = null; } }
  run.choices = null;
  run.phase = null;
  const nx = c.Tower.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应当能开下一场：' + ((nx && nx.msg) || ''));
  return c.Tower.reportBattle('endless', nx.token, true, 1500, 2000);
}

function openTrialShop(c, layer) {
  c.Tower._debugSetEndlessLayer(layer);
  const run = c.Tower._debugRun('endless');
  run.env = [];
  run.coins = 100000;
  for (let i = 0; i < 6; i++) {
    const r = c.Tower._debugRun('endless');
    if (r.phase === 'shop') break;
    winOneEndless(c);
  }
  const st = c.Tower.shopState();
  assert.ok(st && !st.mint, '应当开出试炼商店');
  return st;
}

test('需求84：讨价还价（E14）—— 下一次进店每份让 1 件随机商品对折（向下取整、不重复）', () => {
  const c = setup();
  const TD = c.TowerData;
  const e14 = TD.BUFF_BY_ID.E14;
  assert.ok(e14, '应当有讨价还价（E14）');
  assert.equal(e14.kind, 'instant', '立即生效');
  assert.equal(e14.rarity, 0, '普通稀有度');
  assert.equal(e14.mods.shopHalf, 1);
  for (const t of ['endless', 'battle', 'shop', 'repeatable', 'ops']) {
    assert.ok(TD.hasTag(e14, t), 'E14 应当带标签 ' + t + '：' + JSON.stringify(e14.tags));
  }
  assert.equal(TD.hasTag(e14, 'oncePerRun'), false, '可叠加 → 不能是一局一次');

  /* 拿 1 份：进店时那一页正好 1 件对折、且价格 = floor(原价 / 2) */
  c.__rand(0.99);
  assert.ok(c.Tower.debugGrantBuff('E14').ok);
  assert.equal(c.Tower.shopHalfPendingOf(), 1, '拿到 1 份「待兑现」');
  const st = openTrialShop(c, 5);
  assert.equal(st.halfCount, 1, '这一页应当有 1 件对折：' + JSON.stringify(st.slots.map((s) => s.half)));
  const halved = st.slots.filter((s) => s.half);
  assert.equal(halved.length, 1);
  assert.equal(halved[0].price, Math.floor(halved[0].listPrice / 2), '对折价 = 原价 / 2（向下取整）');
  assert.ok(halved[0].listPrice > halved[0].price, '确实便宜了：' + halved[0].listPrice + ' → ' + halved[0].price);
  assert.equal(c.Tower.shopHalfPendingOf(), 0, '兑现之后清零');
  /* 买它对折的那一格：扣的就是对折价 */
  const index = st.slots.findIndex((s) => s.half);
  const coinsBefore = c.Tower._debugRun('endless').coins;
  const buy = c.Tower.buyShopSlot(index);
  assert.ok(buy.ok, '应当买得成：' + (buy.msg || ''));
  assert.equal(c.Tower._debugRun('endless').coins, coinsBefore - halved[0].price, '扣的应当是对折价');
  /* 刷新货架 → **每一页都重新触发**（用户口径：不是只有第一页） */
  const c2 = setup();
  c2.__rand(0.99);
  c2.Tower.debugGrantBuff('E14');
  const st2 = openTrialShop(c2, 5);
  assert.equal(st2.halfCount, 1);
  c2.__seed(777);
  assert.ok(c2.Tower.rerollShop().ok, '应当能刷新');
  assert.equal(c2.Tower.shopState().halfCount, 1, '刷新出的新一页也要重新触发对折');
  assert.equal(c2.Tower.shopHalfPendingOf(), 0, '刷新不再额外消耗「待兑现」份数（份数按店记账）');

  /* 叠加：N 份 = N 件**不同**的商品对折；一页装不下时剩下的留到下一家店 */
  const c3 = setup();
  c3.__rand(0.99);
  assert.ok(c3.Tower.debugGrantBuff('E14').ok);
  assert.ok(c3.Tower.debugGrantBuff('E14').ok);
  assert.ok(c3.Tower.debugGrantBuff('E14').ok);
  assert.equal(c3.Tower.shopHalfPendingOf(), 3, '三份可叠加');
  const st3 = openTrialShop(c3, 5);
  assert.equal(st3.halfCount, 3, '一份一件、互不重复');
  assert.equal(new Set(st3.slots.filter((s) => s.half).map((s) => s.id)).size, 3, '不能打在同一个格子上');
  /* 7 份 → 这一页 5 件全对折，剩 2 份留到下一家店 */
  const c4 = setup();
  c4.__rand(0.99);
  for (let i = 0; i < 7; i++) c4.Tower.debugGrantBuff('E14');
  const st4 = openTrialShop(c4, 5);
  assert.equal(st4.halfCount, 5, '一页最多 5 件全打上');
  assert.equal(c4.Tower.shopHalfPendingOf(), 2, '剩下的 2 份留到下一家店');
  c4.Tower.closeShop();
  c4.Tower.continueEndless();
  const st4b = openTrialShop(c4, 10);
  assert.equal(st4b.halfCount, 2, '下一家店继续兑现剩下的 2 份');
  assert.equal(c4.Tower.shopHalfPendingOf(), 0);

  /* 在店里买到它 → 只对**下一家**店生效（当前这一页早就开出来了） */
  const c5 = setup();
  c5.__rand(0.99);
  const st5 = openTrialShop(c5, 5);
  const run5 = c5.Tower._debugRun('endless');
  run5.shop.slots = [{ id: 'E14', sold: false, price: 1 }];
  run5.coins = 100;
  const buy5 = c5.Tower.buyShopSlot(0);
  assert.ok(buy5.ok, '应当能买到讨价还价：' + (buy5.msg || ''));
  assert.equal(c5.Tower.shopHalfPendingOf(), 1, '买到就攒下 1 份');
  assert.equal(st5.halfCount, 0, '当前这一页不对折（「下一次进店」才生效）');
});

test('需求85：讨价还价也能被**铸币商店**触发（固定价同样对折、向下取整）', () => {
  const c = setup();
  const TD = c.TowerData;
  /* 本用例要的正是「战后自动刷出铸币商店」→ 把 setup 里关掉的自动刷出重新打开。 */
  c.Tower._debugSetNoMintShop(false);
  c.__rand(0.99);
  assert.ok(c.Tower.debugGrantBuff('E14').ok);
  assert.equal(c.Tower.shopHalfPendingOf(), 1);
  /* 第 7 层：概率拉满 → 战后刷出铸币商店 */
  c.Tower._debugSetEndlessLayer(7);
  c.Tower._debugRun('endless').env = [];
  c.__rand(0);
  const rw = winOneEndless(c);
  assert.equal(rw.mintShop, true, '应当刷出铸币商店');
  const st = c.Tower.shopState();
  assert.ok(st.mint, '这是铸币商店');
  assert.equal(st.halfCount, 1, '铸币商店的货架也被对折了');
  assert.equal(c.Tower.shopHalfPendingOf(), 0, '兑现之后清零');
  const slot = st.slots.find((s) => s.half);
  const base = TD.mintPrice(TD.BUFF_BY_ID[slot.id]);
  assert.equal(slot.listPrice, base, '原价仍是按稀有度的固定价');
  assert.equal(slot.price, Math.floor(base / 2), '对折价 = floor(固定价 / 2)：' + base + ' → ' + slot.price);
  /* 买它：扣的就是对折后的铸币（1 铸币的稀有件会变成 0） */
  const run = c.Tower._debugRun('endless');
  run.retryToken = 5;
  const index = st.slots.findIndex((s) => s.half);
  const buy = c.Tower.buyMintSlot(index);
  assert.ok(buy.ok, '应当买得成：' + (buy.msg || ''));
  assert.equal(buy.price, slot.price, '结算价 = 对折价');
  assert.equal(c.Tower._debugRun('endless').retryToken, 5 - slot.price);
  /* 普通件（0 铸币）对折还是 0，不能变成负数 */
  const c2 = setup();
  c2.Tower._debugSetNoMintShop(false);           // 同上：这一段也要战后自动刷出铸币商店
  c2.__rand(0);
  c2.Tower.debugGrantBuff('E14');
  c2.Tower._debugSetEndlessLayer(7);
  winOneEndless(c2);
  const run2 = c2.Tower._debugRun('endless');
  run2.retryToken = 3;
  const st2 = c2.Tower.shopState();
  const zero = st2.slots.find((s) => TD.mintPrice(TD.BUFF_BY_ID[s.id]) === 0);
  if (zero) assert.equal(zero.price, 0, '0 铸币的赠品对折后仍是 0');
  /* 老存档 / 缺字段：shopHalfPending 归一化成 0 */
  delete run2.shopHalfPending;
  assert.equal(c2.Tower.shopHalfPendingOf(c2.Tower._debugRun('endless')), 0, '缺字段按 0 处理');
  run2.shopHalfPending = -5;
  assert.equal(c2.Tower.shopHalfPendingOf(c2.Tower._debugRun('endless')), 0, '坏值也归一化');
  /* 界面接线：两个商店页都渲染对折标记，无尽首页显示待兑现份数 */
  const pageSrc = readSrc('js/tower-ui.js');
  assert.ok(/half-hint/.test(pageSrc), '商店页要渲染「对折」提示');
  assert.ok(/shopHalfPending/.test(pageSrc), '无尽首页要显示待兑现的份数');
  assert.ok(/halfCount/.test(pageSrc) || /s\.half/.test(pageSrc), '商店页要按 s.half 渲染');
});

test('需求88：讨价还价 —— 商店**每一页刷新**都重新触发（试炼商店 + 铸币商店）', () => {
  const c = setup();
  const TD = c.TowerData;
  /* 试炼商店：进店 2 件对折 → 每次刷新的新一页照样 2 件，且不再消耗「待兑现」份数 */
  c.__rand(0.99);
  assert.ok(c.Tower.debugGrantBuff('E14').ok);
  assert.ok(c.Tower.debugGrantBuff('E14').ok);
  assert.equal(c.Tower.shopHalfPendingOf(), 2);
  const st = openTrialShop(c, 5);
  assert.equal(st.halfCount, 2, '第一页 2 件对折');
  assert.equal(st.halfPerPage, 2, '店上要记下「本店每页 2 件」');
  assert.equal(c.Tower.shopHalfPendingOf(), 0, '份数在进店那一刻兑现完');
  c.__seed(4242);
  assert.ok(c.Tower.rerollShop().ok, '第一次刷新（免费）');
  assert.equal(c.Tower.shopState().halfCount, 2, '免费刷新出的新一页也要触发');
  assert.equal(c.Tower.shopHalfPendingOf(), 0, '刷新不额外扣份数');
  c.__seed(999);
  c.Tower._debugRun('endless').coins = 1000;
  assert.ok(c.Tower.rerollShop().ok, '第二次刷新（付费）');
  const st3 = c.Tower.shopState();
  assert.equal(st3.halfCount, 2, '付费刷新的新一页同样触发');
  for (const s of st3.slots.filter((x) => x.half)) {
    assert.equal(s.price, Math.floor(s.listPrice / 2), s.name + ' 应当是对折价');
  }
  /* 铸币商店：免费刷新的新一页也触发 */
  const c2 = setup();
  c2.Tower._debugSetNoMintShop(false);           // 这一段要战后自动刷出铸币商店
  c2.Tower._debugSetEndlessLayer(7);              // 第 7 层才在铸币商店的刷出区间里
  c2.__rand(0.99);
  assert.ok(c2.Tower.debugGrantBuff('E14').ok);
  c2.Tower._debugRun('endless').env = [];
  c2.__rand(0);
  const rw = winOneEndless(c2);
  assert.equal(rw.mintShop, true, '应当刷出铸币商店');
  const m1 = c2.Tower.shopState();
  assert.equal(m1.halfCount, 1, '铸币商店第一页 1 件对折');
  assert.equal(m1.halfPerPage, 1);
  c2.__seed(31337);
  assert.ok(c2.Tower.rerollMintShop().ok, '铸币商店免费刷新');
  const m2 = c2.Tower.shopState();
  assert.equal(m2.halfCount, 1, '铸币商店刷新出的新一页也要触发');
  assert.equal(c2.Tower.shopHalfPendingOf(), 0, '铸币商店的刷新同样不扣份数');
  const slot = m2.slots.find((s) => s.half);
  assert.ok(slot, '新一页要有对折的格子');
  const base = TD.mintPrice(TD.BUFF_BY_ID[slot.id]);
  assert.equal(slot.price, Math.floor(base / 2), '对折价仍然按固定价算：' + base + ' → ' + slot.price);
  /* 界面要把「每页都会触发」写出来（否则玩家以为只有第一页） */
  const uiSrc = readSrc('js', 'tower-ui.js');
  assert.ok(/halfPerPage/.test(uiSrc), '两个商店页都要用到 halfPerPage 提示');
  assert.ok(/新一页同样有/.test(uiSrc) || /每次刷新出的新一页/.test(uiSrc), '要写明刷新出的新一页也会触发');
});
