'use strict';

const { test, assert, vm, readSrc, setup } = require('./helpers.cjs');

test('需求35：永久槽位的「占位口径」必须一致（修「7/8 拿到增益直接消失」）', () => {
  const c = setup();
  const T = c.Tower;
  /* 复刻玩家实测状态：两个背包扩容（C30 +1 / C31 +2 → 上限 8）、
   * 8 个永久增益、其中 C36 被虚空铭文附魔免占位 → 实际占用 7/8。 */
  const scene = () => {
    const r = T._debugRun('endless');
    r.permanent = ['C35', 'C13', 'C36', 'C14', 'C28', 'C18', 'C10', 'C07'].map((id) => ({ id: id, stacks: 1 }));
    r.permSlots = 3; r.permSlotIds = ['C31', 'C30']; r.slotFreeIds = ['C36'];
    r.limited = []; r.pendingPick = null;
    return r;
  };
  let r = scene();
  let info = T.endlessInfo().run;
  assert.equal(info.permCap, 8, '上限应当是 8（5 + 1 + 2）');
  assert.equal(info.permUsed, 7, '实际占用应当是 7（C36 免占位）');
  assert.equal(r.permanent.length, 8, '数组长度是 8（含 1 个免占位）');

  /* 关键回归：占用 7/8 时拿一个永久增益，**必须真的进去**。
   * 改前：addBuff 返回 ok=true（因为 permUsed 7 < 8 没满），列表变 9 项，
   * 紧接着 normalizeRun 的 `slice(0, permSlots)` 按数组长度 9 > 8 把
   * **最后一项（刚拿到的）** 切掉 —— 玩家看到的就是「拿到了直接消失」。 */
  const out = T.addBuff(r, 'C03');
  assert.ok(out.ok, '应当能拿到');
  const after = T._debugRun('endless');
  assert.ok(after.permanent.some((b) => b.id === 'C03'),
    '新拿到的 C03 必须留在构筑里：' + JSON.stringify(after.permanent.map((b) => b.id)));
  assert.equal(after.permanent.length, 9, '列表应当是 8 + 1 = 9 项（8 占位 + 1 免占位）');
  assert.equal(T.endlessInfo().run.permUsed, 8, '占用应当变成 8');
  assert.ok(after.permanent.some((b) => b.id === 'C36'), '免占位的 C36 不该被挤掉');

  /* 占用满 8 之后再拿 → 要求替换，且**不许丢任何已有增益** */
  const before = after.permanent.map((b) => b.id).join(',');
  const full = T.addBuff(T._debugRun('endless'), 'C45');
  assert.ok(full.needsReplace, '占用满时应当要求替换');
  assert.equal(T._debugRun('endless').permanent.map((b) => b.id).join(','), before,
    '要求替换时不该改动构筑');
  /* 替换掉一个**占位**的 → 成功且新增益入账 */
  const rep = T.addBuff(T._debugRun('endless'), 'C45', 'C13');
  assert.ok(rep.ok, '替换应当成功：' + (rep.msg || ''));
  const r3 = T._debugRun('endless');
  assert.ok(r3.permanent.some((b) => b.id === 'C45'), 'C45 应当入账');
  assert.ok(!r3.permanent.some((b) => b.id === 'C13'), 'C13 应当被替换掉');
  assert.equal(T.endlessInfo().run.permUsed, 8, '替换后占用仍是 8');
  /* 换掉**免占位**的那个腾不出位置 → 明确拒绝 */
  const bad = T.addBuff(T._debugRun('endless'), 'C02', 'C36');
  assert.ok(!bad.ok, '换掉免占位的增益腾不出槽位，应当拒绝');

  /* normalizeRun 再也不允许丢弃永久增益 */
  const src = readSrc('js', 'tower.js');
  assert.ok(!/cleanBuffs\(run\.permanent\)\.slice\(0, permSlots/.test(src),
    'normalizeRun 不该再按数组长度裁剪永久增益');
  assert.ok(src.indexOf('function repairPermanentSlots') > 0, '应当有只校验不丢弃的 repairPermanentSlots');
  /* 满格判定必须按「加入后的占用」而不是「当前占用」 */
  assert.ok(/permUsed\(run\) \+ 1 > permSlots\(run\)/.test(src),
    'addBuff 的满格判定应当按「加入后的占用」');
});

test('需求38：永久增益替换弹窗改为竖排可滚动列表（不再横排溢出）', () => {
  const ui = readSrc('js', 'tower-ui.js');
  const css = readSrc('css', 'tower.css');

  /* 结构：两个入口共用一个组件，行是竖排列的整行按钮，底部只留「取消」 */
  assert.ok(ui.indexOf('function offerPermanentReplace') > 0, '应当有统一的替换弹窗组件');
  assert.ok(/offerShopReplace[\s\S]{0,400}offerPermanentReplace\(/.test(ui), '商店入口应当复用它');
  assert.ok(/function offerReplace[\s\S]{0,400}offerPermanentReplace\(/.test(ui), '休整点入口应当复用它');
  assert.ok(/class="replace-pick r/.test(ui), '每行应当是 .replace-pick 按钮（整行可点）');
  assert.ok(/class="replace-pick-list"/.test(ui), '应当有 .replace-pick-list 列表容器');
  assert.ok(/data-action="rp/.test(ui), '行要带 data-action 供 bind 挂点击');
  assert.ok(/C\(\)\.bind\(m\.element, actions\)/.test(ui), '行点击要自己 bind（它们不在 .modal-buttons 里）');

  /* 关键回归：不许再把每个增益塞成 .modal-buttons 里的横排按钮 */
  const comp = ui.slice(ui.indexOf('function offerPermanentReplace'), ui.indexOf('function patrolRowHtml(', ui.indexOf('function offerPermanentReplace')));
  assert.ok(comp.indexOf("replace-btn") < 0,
    '替换弹窗不该再用 replace-btn 横排按钮');
  assert.ok((comp.match(/buttons\.push/g) || []).length === 0,
    '替换弹窗不该再往 .modal-buttons 里塞每个增益');
  assert.ok(/\{ label: '取消', cls: 'muted'/.test(comp), '底部应当只留「取消」');

  /* 样式：竖排 + 可滚动，而不是横排 */
  const listRule = (/\.replace-pick-list\s*\{([^}]*)\}/.exec(css) || [])[1] || '';
  assert.ok(/flex-direction:\s*column/.test(listRule), '列表必须竖排：' + listRule);
  assert.ok(/overflow-y:\s*auto/.test(listRule), '列表必须可滚动（增益再多也不溢出）：' + listRule);
  assert.ok(/max-height:\s*\d+px/.test(listRule), '列表必须有 max-height：' + listRule);
  const pickRule = (/\.replace-pick\s*\{([^}]*)\}/.exec(css) || [])[1] || '';
  assert.ok(/width:\s*100%/.test(pickRule), '每行应当撑满宽度：' + pickRule);
  assert.ok(/\.replace-pick:hover/.test(css), '行应当有悬停反馈');
  /* 旧的横排样式与描述列表都应当清掉 */
  assert.ok(!/\.replace-btn\s*\{/.test(css), '旧的 .replace-btn 样式应当删除');
  assert.ok(!/\.replace-row\b/.test(css), '旧的 .replace-row 样式应当删除');

  /* 真跑一遍：8 个永久增益 → 8 行、底部只有取消、点击能完成替换 */
  const c = setup();
  const T = c.Tower, S = c.State;
  const modals = [], binds = [];
  const mkEl = () => ({ querySelector: () => null, querySelectorAll: () => [], classList: { add() {} }, dataset: {} });
  const classic = {
    page: () => mkEl(),
    modal: (t, html, buttons) => { const m = { title: t, html: html, buttons: buttons, closed: 0, close() { this.closed++; }, element: mkEl() }; modals.push(m); return m; },
    btn: (l, a, cls) => '<button data-action="' + a + '">' + l + '</button>',
    bind: (root, actions) => { binds.push(actions); },
  };
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T._debugSetLayer(9); T.startEndlessRun();
  const r = T._debugRun('endless');
  r.permanent = ['C01', 'C02', 'C04', 'C05', 'C06', 'C10', 'C13', 'C14'].map((id) => ({ id: id, stacks: 1 }));
  r.permSlots = 3; r.permSlotIds = ['C31', 'C30']; r.slotFreeIds = [];
  r.phase = 'shop'; r.coins = 999;
  r.shop = { layer: r.layer, retrySold: false, rerollFree: true, rerollCount: 0, rerollPaid: 0, slots: [{ id: 'C03', sold: false, price: 20 }] };
  assert.ok(T.buyShopSlot(0).needsReplace, '占满 8 格时买新的应当要求替换');

  /* 用真实的 tower-ui 片段跑 offerShopReplace（只替换 C()/modal 等依赖） */
  const body = ui.slice(ui.indexOf('const RARITY_SHORT'), ui.indexOf('function milestoneModal('));
  /* 面板/弹窗的「附魔优先」排序函数在文件更前面，片段要把它一起带上。 */
  const ordSeg = ui.slice(ui.indexOf('  function orderPermanent('), ui.indexOf('  function carryBar('));
  const ctx = { Tower: T, State: S, esc: (x) => String(x == null ? '' : x), notice: () => {},
    modal: classic.modal, openShop: () => {}, openEndless: () => {},
    C: () => ({ bind: (root, actions) => { binds.push(actions); } }),
    console: { warn() {}, log() {} }, Math: Math, JSON: JSON, Object: Object, Number: Number, String: String, Array: Array };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ordSeg + body + '\nofferShopReplace(0, { id: "C03", name: "猎侠者" });', ctx, { filename: 'dlg.js' });
  const m = modals[modals.length - 1];
  assert.ok(m, '应当弹出替换弹窗');
  assert.equal(m.buttons.map((b) => b.label).join(','), '取消', '底部按钮只应有取消：' + m.buttons.map((b) => b.label).join(','));
  const rows = (m.html.match(/class="replace-pick r/g) || []).length;
  assert.equal(rows, 8, '应当有 8 行（当前 8 个永久增益），实测 ' + rows);
  assert.ok(m.html.indexOf('replace-pick-list') > 0, '应当用列表容器');
  assert.ok(m.html.indexOf('class="uc-button') < 0, '弹窗体里不该再有横排按钮堆');
  assert.ok(binds.length && Object.keys(binds[binds.length - 1]).length === 8, '8 行都要绑上点击');
  /* 点第一行 → 完成替换 */
  const keys = Object.keys(binds[binds.length - 1]);
  binds[binds.length - 1][keys[0]]();
  const after = T._debugRun('endless');
  assert.ok(after.permanent.some((b) => b.id === 'C03'), '点了行之后新增益应当入账');
  assert.equal(after.permanent.length, 8, '替换后仍是 8 项');
});

test('需求61：放弃永久增益的弹窗必须能真的选出候选（修「点不动」）', () => {
  const c = setup();
  const T = c.Tower, S = c.State;

  /* ① 根因回归：endlessInfo() 返回的 run 是**只读副本**，里面没有 permanent / limited。
   *    所以任何「用 info.run 当候选来源」的界面代码都会拿到空列表。 */
  S.newGame('r61' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const r = T._debugRun('endless');
  r.permanent = [{ id: 'C29', stacks: 1 }, { id: 'C27', stacks: 2 }];
  r.limited = []; r.slotFreeIds = []; r.pendingToasts = []; r.phase = null;
  T._debugSetEndlessLayer(20);
  const rr = T._debugRun('endless');
  rr.phase = 'shop'; rr.shop = {};
  assert.equal(T.continueFromShop().phase, 'sacrifice', '第 20 层应当进入放弃阶段');
  const info = T.endlessInfo();
  assert.equal(info.run.phase, 'sacrifice', '界面副本里能看到 sacrifice 阶段');
  assert.equal(info.run.permanent, undefined,
    '前置条件：endlessInfo().run 是只读副本，不含 permanent（这正是 bug 的根源）');
  /* 传副本 → 空候选；不传 → 真实候选 */
  assert.equal(T.sacrificeCandidatesOf(info.run).length, 0,
    '传界面副本时候选必然为空（bug 的复现条件）');
  const real = T.sacrificeCandidatesOf();
  assert.equal(real.map((x) => x.id).sort().join(','), 'C27,C29',
    '不传参（读真实 run）时应当拿到全部候选：' + JSON.stringify(real.map((x) => x.id)));

  /* ② 真跑一遍界面函数：弹窗要列出全部候选，点击要能完成放弃 */
  const ui = readSrc('js', 'tower-ui.js');
  const seg = ui.slice(ui.indexOf('  function openPermSacrifice()'), ui.indexOf('  function openCheckpoint()'));
  const ordSeg61 = ui.slice(ui.indexOf('  function orderPermanent('), ui.indexOf('  function carryBar('));
  assert.ok(seg.length > 200, '应当截到 openPermSacrifice 的实现');
  assert.ok(ordSeg61.length > 100, '应当截到 orderPermanent 的实现');
  /* 断言它**没有**把 info.run 传给 sacrificeCandidatesOf（修好的标志）。 */
  assert.ok(/Tower\.sacrificeCandidatesOf\(\)/.test(seg),
    'openPermSacrifice 必须调用 sacrificeCandidatesOf()（不传界面副本）：' + seg.slice(0, 300));

  const modals = [];
  const mkEl = () => {
    const els = [];
    return { querySelector: () => null,
      querySelectorAll: (sel) => (sel === '[data-sac]' ? els : []),
      _els: els, classList: { add() {} }, dataset: {}, appendChild(x) { els.push(x); } };
  };
  const notices = [];
  const classic = {
    modal: (t, html, buttons) => {
      const ids = [...String(html).matchAll(/data-sac="([^"]+)"/g)].map((mm) => mm[1]);
      const el = mkEl();
      for (const id of ids) el._els.push({ dataset: { sac: id }, onclick: null });
      const m = { title: t, html: String(html), buttons: buttons, closed: 0,
        close() { this.closed++; }, element: el };
      modals.push(m); return m;
    },
    bind: () => {},
  };
  const ctx = { Tower: T, State: S, esc: (x) => String(x == null ? '' : x),
    notice: (t) => notices.push(t), modal: classic.modal, openEndless: () => {}, bindTips: () => {},
    console: { warn() {}, log() {} }, C: () => ({ bind: () => {} }),
    Math: Math, JSON: JSON, Object: Object, Number: Number, String: String, Array: Array,
    setTimeout: () => {}, clearTimeout: () => {} };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(ordSeg61 + seg + '\nopenPermSacrifice();', ctx, { filename: 'sac.js' });
  const m = modals[modals.length - 1];
  assert.ok(m, '应当弹出「放弃一个永久增益」');
  assert.equal(m.title, '放弃一个永久增益', '弹窗标题：' + m.title);
  const ids = (m.element._els || []).map((e) => e.dataset.sac);
  /* 【2026-10 同名逐条】候选按 **uid**（精确到那一条栏位）传给界面，不再用 id。 */
  const wantRefs = real.map((x) => String(x.uid != null && Number(x.uid) > 0 ? x.uid : x.id)).sort();
  assert.equal(ids.sort().join(','), wantRefs.join(','),
    '弹窗应当列出全部候选（按 uid）：' + JSON.stringify(ids) + ' vs ' + JSON.stringify(wantRefs));
  assert.ok((m.element._els || []).every((e) => typeof e.onclick === 'function'),
    '每张卡片都必须绑上点击（原来点不动就是因为候选为空、卡片根本没生成）');
  assert.equal(notices.length, 0, '不应当先弹「只能放弃你已有的永久增益」：' + JSON.stringify(notices));
  /* 点第一张 → 真的放弃掉并推进到下一层 */
  const picked = m.element._els[0].dataset.sac;
  m.element._els[0].onclick();
  assert.equal(m.closed, 1, '点击后弹窗应当关闭');
  const after = T._debugRun('endless');
  assert.equal(after.layer, 21, '放弃后应当推进到第 21 层');
  assert.equal(after.phase, null, '放弃后阶段应当清空');
  const left = after.permanent.map((b) => b.id + 'x' + b.stacks).sort().join(',');
  const pickedId = (real.find((x) => String(x.uid) === picked) || {}).id;
  const expect = pickedId === 'C29' ? 'C27x2' : 'C29x1';
  assert.equal(left, expect, '被点的那一项应当被放弃（掉一层或移除）：' + left + '（点了 ' + picked + ' → ' + pickedId + '）');
  T.abandon('endless');
});
