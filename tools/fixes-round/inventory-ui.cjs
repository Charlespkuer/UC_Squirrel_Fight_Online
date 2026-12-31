'use strict';

const { test, assert, vm, readSrc, setup } = require('./helpers.cjs');

test('需求8：每日抽奖后抽奖卷数量即时刷新（且不依赖全局 $$）', () => {
  const src = readSrc('js', 'classic-extras.js');
  // refreshTickets 不能再引用不存在的全局 $$（它只在 classic-ui.js 内部）
  const fnStart = src.indexOf('function refreshTickets()');
  assert.ok(fnStart > 0, '应当有 refreshTickets');
  const fnEnd = src.indexOf('\n  }', fnStart);
  assert.ok(fnEnd > fnStart, '应当能定位 refreshTickets 的结尾');
  /* 去掉外层 function 签名与最后一个大括号，只留函数体（vm 里直接包一层 function）。 */
  const body = src.slice(src.indexOf('{', fnStart) + 1, src.lastIndexOf('}', fnEnd + 4));
  assert.ok(!/\$\$\(/.test(body), 'refreshTickets 不该用未定义的全局 $$：' + body);
  assert.match(body, /data-lottery-ticket/, '要刷新页面里的抽奖卷数字');
  assert.match(body, /data-live-ticket/, '也要刷新其它展示位');
  // 抽奖动画结束时必须调用它
  const spinIdx = src.indexOf('function lottery()');
  const tail = src.slice(spinIdx);
  assert.match(tail, /refreshTickets\(\)/, '抽奖结算后要调 refreshTickets 让数字即时更新');
  // 无 DOM 环境不能抛错
  const ctx = vm.createContext({
    State: { state: () => ({ props: { 50: 3 } }) },
    document: undefined,
    window: { UI: { refreshHeader() {} } },
    UI: { refreshHeader() {} },
    console,
  });
  const shot = vm.runInContext('(function () {' + body + '})', ctx, { filename: 'refreshTickets.js' });
  assert.doesNotThrow(() => shot(), '没有 DOM 时也该静默跳过，不能抛错');
});

test('需求27：弹窗按钮按「主操作靠右、取消/返回靠左」排序', () => {
  const src = readSrc('js', 'classic-ui.js');
  const a = src.indexOf('const btnRank = (b, i) => {');
  assert.ok(a > 0, 'classic-ui.js 里应当有 btnRank');
  const b = src.indexOf('const orderedIdx = buttons.map', a);
  assert.ok(b > a, '应当能定位 btnRank 的结尾');
  const ctx = vm.createContext({});
  /* 直接用源码里的排序规则，避免测试复制实现。 */
  const rank = vm.runInContext(src.slice(a, b) + '\nbtnRank;', ctx, { filename: 'btnRank.js' });
  const order = (buttons) => buttons
    .map((x, i) => ({ x, i }))
    .sort((p, q) => rank(p.x, p.i) - rank(q.x, q.i) || p.i - q.i)
    .map((p) => p.x.label);

  // 需求点名的三处
  assert.equal(order([{ label: '开始战斗' }, { label: '返回', cls: 'muted' }]).join('|'),
    '返回|开始战斗', '常驻挑战：开始战斗应当在返回右边');
  assert.equal(order([{ label: '继续战斗' }, { label: '稍后继续' }]).join('|'),
    '稍后继续|继续战斗', '胜利后的继续战斗（主操作）应当在「稍后继续」右边');
  assert.equal(order([{ label: '继续闯关' }, { label: '返回菜单', cls: 'muted' }]).join('|'),
    '返回菜单|继续闯关', '继续闯关应当在返回菜单右边');
  // 三按钮：取消最左、主操作最右
  /* 三按钮（游戏里的真实组合）：「结束本轮」是最破坏性的操作、标了 muted → 最左；
   * 「稍后继续」居中；「继续挑战」是主操作 → 最右。 */
  assert.equal(order([{ label: '继续挑战' }, { label: '稍后继续' }, { label: '结束本轮', cls: 'muted' }]).join('|'),
    '结束本轮|稍后继续|继续挑战', '三按钮：破坏性操作最左、主操作最右');
  /* 不看 cls 的纯语义排序也要成立（cls 只是加强信号）。 */
  assert.equal(order([{ label: '继续挑战' }, { label: '稍后继续' }, { label: '结束本轮' }]).join('|'),
    '稍后继续|结束本轮|继续挑战', '纯语义：稍后/结束居中偏左、继续类最右');
  assert.equal(order([{ label: '复活再战' }, { label: '结束本轮' }]).join('|'),
    '结束本轮|复活再战', '纯语义：复活再战最右');
  assert.equal(order([{ label: '复活再战' }, { label: '稍后继续', cls: 'gold' }]).join('|'),
    '稍后继续|复活再战', '复活再战是主操作，应当在最右');
  // 顺序不影响 data-action 的索引映射（排序后仍按原索引生成）
  assert.match(src, /orderedIdx\.map\(\(i\) => btn\(buttons\[i\]\.label, String\(i\)/,
    '排序后必须仍按原索引生成 data-action，否则点击会错位');
});

test('需求29：两座塔页面的「返回」都回关卡页（上一级界面）；通关弹窗里那颗仍回主界面', () => {
  const ui = readSrc('js', 'tower-ui.js');
  /* 【2026-10 用户口径】挑战塔与无尽塔都是从**关卡页**里那两颗入口进来的
   * （`[data-action="tower-entry"]` / `[data-action="endless-entry"]`），
   * 所以两处页面「返回」都回关卡页；通关 / 失败弹窗里的「返回」是另一个语境
   *（本局结束了、回主界面），保持原样。 */
  /* 按函数定位，不按 `back(p,` 的出现顺序：两座塔之间还夹着勇者准备 / 际遇页，
   * 它们也有自己的 `back(p, () => openEndless(), …)`，按位置取前两处会误判。 */
  const towerAt = ui.indexOf('function openTower(');
  const endlessAt = ui.indexOf('function openEndless(');
  const afterEndless = ui.indexOf('function beginEndlessRun', endlessAt);
  assert.ok(towerAt > 0 && endlessAt > towerAt && afterEndless > endlessAt,
    '应当能定位挑战塔 / 无尽塔页面的函数体');
  for (const [body, label] of [[ui.slice(towerAt, endlessAt), '挑战塔'],
    [ui.slice(endlessAt, afterEndless), '无尽塔']]) {
    /* 新增：从经典村庄「征战」进来的塔走 towerBack → 回村庄征战；从关卡页进来仍回关卡页。 */
    assert.match(body, /back\(p, towerBack/, label + '页面应当走 towerBack');
  }
  assert.match(ui, /function towerBack\(\)[\s\S]{0,200}?backToStages/, 'towerBack 要保留回关卡页的默认路径');
  assert.match(ui, /towerOrigin === 'village'[\s\S]{0,200}?backToVillageWar/, '村庄来源要回村庄征战');
  const h = ui.indexOf('function backToStages()');
  assert.ok(h > 0, '应当有 backToStages');
  const helper = ui.slice(h, ui.indexOf('\n  }', h));
  assert.match(helper, /runAction\('stages'\)/, 'backToStages 要打开关卡页');
  assert.match(helper, /C\(\)\.home\(\)/, '拿不到 runAction 时要退回主界面（不能抛）');

  // 胜利弹窗的「返回」也要回主界面（抽出 towerClear 用桩跑一遍，直接看导航）
  const a = ui.indexOf('function towerClear(rw)');
  assert.ok(a > 0, '应当有 towerClear');
  const b = ui.indexOf('function towerDefeat(', a);
  assert.ok(b > a, '应当能定位 towerClear 的结尾');
  const calls = [];
  const ctx = vm.createContext({
    modal: (t, html, buttons) => { calls.push({ t: t, buttons: buttons || [] }); return { close() {}, element: null }; },
    C: () => ({ home: () => calls.push({ nav: 'home' }) }),
    /* towerClear 在「层数通关」里要判黑装开关；最小桩跑真实函数时补上。 */
    State: { blackGearEnabled: () => false },
    esc: (v) => String(v), UI: { classic: { pickupResult: () => {} } },
    openTower: () => calls.push({ nav: 'tower' }),
  });
  vm.runInContext(ui.slice(a, b) + '\ntowerClear({ layer: 3, gold: 10, drop: null, prizes: null });', ctx, { filename: 'towerClear.js' });
  const btns = calls[0].buttons;
  assert.equal(btns.map((x) => x.label).join('/'), '继续爬塔/返回', '胜利弹窗按钮：' + btns.map((x) => x.label).join('/'));
  const back = btns.find((x) => x.label === '返回');
  assert.ok(back, '要有返回按钮');
  calls.length = 0;
  back.run();
  assert.equal(calls[0] && calls[0].nav, 'home', '胜利弹窗的返回必须回主界面');
  const climb = btns.find((x) => x.label === '继续爬塔');
  calls.length = 0;
  climb.run();
  assert.equal(calls[0] && calls[0].nav, 'tower', '继续爬塔应当回塔页面');
});

test('需求67：装备出售界面倒序（新合成/新融合的排最前）', () => {
  const c = setup();
  const T = c.Tower, S = c.State;
  /* 把 classic-ui.js 里**真实的 openGearSell** 抠出来跑（不复制一份实现），
   * 只桩掉它依赖的渲染/状态接口，检查它给每张卡生成的 data-sell 顺序。 */
  const src = readSrc('js', 'classic-ui.js').split('\n');
  const a = src.findIndex((l) => l.includes('function openGearSell(pg) {'));
  assert.ok(a >= 0, 'classic-ui.js 里应当有 openGearSell');
  const b = src.findIndex((l, i) => i > a && l.includes('function askSellGear('));
  assert.ok(b > a, '找不到 openGearSell 的结束位置');
  const fn = src.slice(a, b).join('\n');

  /* 装备三件（数组顺序就是「先进先出」，和后端 addGear 的 push 一致） */
  const gears = [
    { id: 1, name: '旧头巾', quality: 0, key: 'g1', used: false },
    { id: 2, name: '新衣服', quality: 1, key: 'g2', used: false },
    { id: 3, name: '刚融合的鞋', quality: 2, key: 'g3', used: false }
  ];
  const pages = [];
  const node = () => ({ textContent: '', onclick: null, addEventListener() {} });
  const ctx = {
    console,
    State: {
      myGears: () => gears.slice(),
      state: () => ({ goldPoint: 0 }),
      gearSellRange: () => [60, 65],
      isGearStarred: () => false,
      gearCapacity: () => 60
    },
    gearImg: () => '<i></i>', esc: (v) => String(v),
    page: (group, active, html) => { pages.push({ group, active, html }); return node(); },
    $: () => node(),
    $$: () => [],
    btn: () => '<b></b>', openStatus: () => {}, askSellGear: () => {},
    GEAR_SELL_PER: 6, QUALITY_LABEL: ['普通', '优秀', '杰出', '卓越', '传说']
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext('let gearSellPage = 0;\n' + fn + '\nopenGearSell(0);', ctx, { filename: 'openGearSell' });

  assert.ok(pages.length > 0, '应当渲染了一页');
  const html = pages[pages.length - 1].html;
  const order = [...html.matchAll(/data-sell="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ['g3', 'g2', 'g1'],
    '出售界面必须**倒序**展示（新的在前），实测 ' + JSON.stringify(order));
  /* 源码口径：确实是「反转」而不是「按 key 排序」 */
  assert.ok(fn.indexOf('State.myGears().slice().reverse()') > 0,
    'openGearSell 应当对 equip 列表做 slice().reverse()（先进先出的数组 → 倒序）');
  T.abandon('endless');
  void S;
});

test('需求119：武器与技能页面「选中」后仍显示等级而不是名称', () => {
  const src = readSrc('js', 'classic-ui.js');
  assert.ok(!/selected\?esc\(it\.name\)/.test(src), '格子说明不该再在选中时换成武器/技能名字');
  assert.match(src, /item-caption">'\+\(has\?levelLabel\(has\.level\)/,
    '格子说明应当始终是等级（levelLabel）');
});
