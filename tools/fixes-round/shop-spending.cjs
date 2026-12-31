'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求92：商店出售 / 交换列表按「获得先后倒序」排（最新在最上），虚空铭文附魔的沉到最后', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('sell' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T._debugSetLayer(9); T.startEndlessRun(); T._debugSetEndlessLayer(9);
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.slotFreeIds = []; run.acqSeq = 0;
  const ids = () => T.sellListOf('endless').map((b) => b.id).join(',');

  /* ① 倒序：**最新拿到的排最上**（打开商店就能直接卖掉它，不用往下拖）；叠层不改变位置；
   *    跨永久/限次混排（不再「永久一坨、限次一坨」） */
  assert.ok(T.debugGrantBuff('C02').ok, '拿一条永久');
  assert.ok(T.debugGrantBuff('N01').ok, '拿一条限次');
  assert.ok(T.debugGrantBuff('C02').ok, '再拿一次同一条 → **并排第二个栏位**（2026-10 起不再同栏叠层）');
  assert.ok(T.debugGrantBuff('C05').ok, '拿一条新的永久');
  const c02rows = run.permanent.filter((b) => b.id === 'C02');
  assert.equal(c02rows.length, 2, '两份 C02 应当是两栏：' + JSON.stringify(c02rows));
  assert.deepEqual(c02rows.map((b) => b.stacks), [1, 1], '每栏各 1 层（不再同栏叠 2 层）');
  assert.equal(ids(), 'C05,C02,N01,C02', '获得先后倒序（最新在最上）：' + ids());
  assert.equal(T.sellListOf('endless')[0].id, 'C05', '最新拿到的必须排在第一行');
  /* 获得顺序号：每个栏位各自一个号，按拿到的时间递增 */
  assert.equal(c02rows[0].at, 1, '第一条的号');
  assert.equal(run.limited.find((b) => b.id === 'N01').at, 2, '第二条的号');
  assert.equal(c02rows[1].at, 3, '第二个 C02 栏位的号');
  assert.equal(run.permanent.find((b) => b.id === 'C05').at, 4, '第四条（后拿的永久）的号更大');

  /* ② 附魔（不占位）的**沉到最后** —— 拿最新那条来附魔，能同时验证两条规则（它从第 1 行掉到最后一行） */
  run.slotFreeIds = ['C05'];
  assert.equal(ids(), 'C02,N01,C02,C05', '附魔的沉到最后：' + ids());
  assert.equal(T.sellListOf('endless')[3].slotFree, true, 'ownedBuffs 要暴露 slotFree');
  run.slotFreeIds = [];

  /* ③ 走真实附魔路径（C37 虚空铭文 → 选一个永久增益附魔）也是同一套排序 */
  assert.ok(T.debugGrantBuff('C37').ok, '拿一张虚空铭文');
  assert.equal(run.pendingPick && run.pendingPick.kind, 'permBuff', '应当进入「选一个永久增益附魔」的待选取');
  const cands = T.pickCandidates('permBuff');
  assert.ok(cands && cands.length, '应当有候选：' + JSON.stringify(cands));
  const pickId = cands[0].id;
  assert.ok(T.applyPickBuff('permBuff', pickId).ok, '附魔 ' + pickId);
  const list3 = T.sellListOf('endless');
  assert.equal(list3[list3.length - 1].id, pickId, '真实路径附魔过的那条也要沉到最后：' + ids());
  assert.equal(run.slotFreeIds.indexOf(pickId) >= 0, true, 'slotFreeIds 要记上');

  /* ④ sortForSell 是纯函数：不改原数组，且同号时保持原顺序（稳定） */
  const raw = T.ownedBuffs('endless').filter((b) => b.kind !== 'instant');
  const rawIds = raw.map((b) => b.id).join(',');
  T.sortForSell(raw);
  assert.equal(raw.map((b) => b.id).join(','), rawIds, 'sortForSell 不该改原数组');
  assert.equal(T.sortForSell([{ id: 'A', at: 0 }, { id: 'B', at: 0 }]).map((b) => b.id).join(','), 'A,B',
    '没有号（老档）时保持原顺序');

  /* ⑤ 老档（没有 at）：先按「永久表在前、限次表在后」补号，再倒序展示；
   *    之后新拿到的那条永远排在第一行 */
  const c2 = setup();
  c2.State.newGame('sell-old');
  const st2 = c2.State.state(); st2.level = 70; st2.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st2.stages[i] = { npcIndex: 3, passed: true };
  c2.Tower._debugSetLayer(9); c2.Tower.startEndlessRun(); c2.Tower._debugSetEndlessLayer(9);
  const run2 = c2.Tower._debugRun('endless');
  run2.permanent = [{ id: 'C02', stacks: 1 }, { id: 'C05', stacks: 1 }];
  run2.limited = [{ id: 'N01', stacks: 1, uses: 10, on: true }];
  run2.slotFreeIds = []; run2.acqSeq = 0;              // 老档：一条号都没有
  assert.equal(c2.Tower.sellListOf('endless').map((b) => b.id).join(','), 'N01,C05,C02',
    '老档补号（永久在前、限次在后）后按倒序展示');
  assert.equal(run2.permanent.map((b) => b.at).join(','), '1,2', '永久表补号 1、2');
  assert.equal(run2.limited[0].at, 3, '限次表接着补 3');
  c2.Tower.debugGrantBuff('C11');
  assert.equal(c2.Tower.sellListOf('endless').map((b) => b.id).join(','), 'C11,N01,C05,C02',
    '补号之后新拿到的排在最上');

  /* ⑥ 界面接线：两个商店的「挑自己增益」列表都走 Tower.sellListOf */
  const uiSrc = readSrc('js', 'tower-ui.js');
  const uses = (uiSrc.match(/Tower\.sellListOf\(/g) || []).length;
  assert.equal(uses, 2, '试炼商店的出售列表与铸币商店的交换列表都要用它：' + uses);
  assert.ok(!/Tower\.ownedBuffs\('endless'\)\.filter\(\(b\) => b\.kind !== 'instant'\)/.test(uiSrc),
    '不该再有「拿原始顺序」的老写法');
  /* 【第八十一批 用户口径】那行排序说明文字**已按要求删掉**（排序行为不变，只是不再解释）。
   * ⚠ 先剥注释：函数上方那段注释里就写着「最新拿到的在最上」，不剥会假红（这坑踩过不止一次）。 */
  const uiBare = uiSrc.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/按<b>获得的先后<\/b>排列/.test(uiBare) && !/最新拿到的在最上/.test(uiBare),
    '出售区不该再写排序说明（用户口径：去掉那段文字）');
  assert.ok(/slot-free-hint/.test(uiSrc), '附魔的那几条要有提示标记');
});

test('需求104：消费类增益「每栏各记一份」——多个挥金如土 / 豪掷千金都要按份数触发', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const openRun = () => {
    S.newGame('spend' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const run = T._debugRun('endless');
    run.limited = []; run.slotFreeIds = []; run.coins = 100000; run.phase = 'shop';
    return run;
  };
  const buy = (run, id, price) => {
    run.shop = { layer: run.layer, retrySold: false, rerollFree: true, rerollCount: 0, rerollPaid: 0,
      slots: [{ id: id, sold: false, price: price }] };
    return T.buyShopSlot(0);
  };
  const gainedCount = (run) => {
    const g = run.spendGain || { power: 0, agility: 0, speed: 0, hp: 0 };
    return g.power + g.agility + g.speed + g.hp / 5;
  };

  /* ① C36 挥金如土：每份**各自**记进度 → 花 100 币，N 份就提 20N 次（每份都在 5 币档内） */
  for (const copies of [1, 2, 3]) {
    const run = openRun();
    run.permanent = Array.from({ length: copies }, () => ({ id: 'C36', stacks: 1, spend: 0, procs: 0 }));
    buy(run, 'C02', 100);
    assert.equal(gainedCount(run), 20 * copies, copies + ' 份应当提 ' + (20 * copies) + ' 次');
    assert.equal(run.shopSpendProcs, 20 * copies, '镜像字段要等于各栏求和');
    assert.equal(JSON.stringify(run.permanent.filter((b) => b.id === 'C36').map((b) => b.procs)),
      JSON.stringify(Array.from({ length: copies }, () => 20)), '每栏各自记 20 次（不提前跳档）');
  }
  /* ② 买 C36 自己那笔消费也要算（买完 1 份 → 100 币 → 20 次） */
  {
    const run = openRun();
    run.permanent = [];
    buy(run, 'C36', 100);
    assert.equal(gainedCount(run), 20, '买下挥金如土本身的 100 币也要算进去');
    assert.equal(run.permanent[0].procs, 20, '记在新栏位上');
  }
  /* ③ C58 豪掷千金：每份各自攒 `shopSpendLimited`（2026-10 第十四批：100 → 120）币 →
   * 各自给一个随机限次增益。
   * 注意「限次池可能被抽干」（grantRandomLimited 返回 null 就停手，余额留着），
   * 所以断言用**恒等式**：已给个数 × 步长 + 各栏余额 === 300 × 份数。 */
  const c58Granted = [];
  for (const copies of [1, 2, 3]) {
    const run = openRun();
    run.permanent = Array.from({ length: copies }, () => ({ id: 'C58', stacks: 1, limitedSpend: 0 }));
    /* 「给了几个」取**返回值里的 limited 列表**（权威口径）：
     * 不能用 run.limited 的行数增量（同名限次件会被并进同一栏、层数 +1），
     * 也不能数 buffLog（流水有长度上限，会被截断）—— 这两个坑都踩过。 */
    const r58 = buy(run, 'C02', 300);
    const got = (r58 && r58.shopSpend && r58.shopSpend.limited ? r58.shopSpend.limited.length : 0);
    const left = run.permanent.filter((b) => b.id === 'C58')
      .reduce((n, b) => n + (Number(b.limitedSpend) || 0), 0);
    const c58Step = Math.max(1, Number(TD.BUFF_BY_ID.C58.mods.shopSpendLimited) || 120);
    assert.equal(got * c58Step + left, 300 * copies,
      copies + ' 份：已给 ' + got + ' 个 ×' + c58Step + ' + 余额 ' + left + ' ≠ ' + (300 * copies));
    assert.ok(got >= copies, copies + ' 份至少应当各触发一次，实测 ' + got);
    c58Granted.push(got);
  }
  assert.ok(c58Granted[2] > c58Granted[0],
    '多份必须比单份给得多（单份 ' + c58Granted[0] + ' 个 vs 三份 ' + c58Granted[2] + ' 个）—— 这正是原来漏掉的')
  /* ④ 进度必须**挺过存档归一化**（cleanBuffs 的白名单不能把它抹掉） */
  {
    const run = openRun();
    run.permanent = [{ id: 'C58', stacks: 1, limitedSpend: 0 }];
    buy(run, 'C02', 60);
    const row = T._debugRun('endless').permanent.find((b) => b.id === 'C58');
    assert.equal(row.limitedSpend, 60, '60 币进度应当留在栏位上：' + JSON.stringify(row));
  }

  /* ⑤ 审计：没有再出现「速率/步长类多份不缩放」的漏网之鱼 */
  assert.equal(TD.BUFF_BY_ID.C36.mods.shopSpendTiers.join(','), '5,10,15', 'C36 分段 5/10/15 不变');
  /* 2026-10（第五十九批用户口径）：豪掷千金回调到 100 —— 每消费 100 试炼币给 1 个随机限次增益。 */
  assert.equal(TD.BUFF_BY_ID.C58.mods.shopSpendLimited, 100, 'C58 步长 = 100');
});

test('需求117：厚积薄发（C35）的份数计算与显示保留一位小数', () => {
  const c = setup();
  const T = c.Tower;
  const run = T._debugRun('endless');
  run.limited = []; run.slotFreeIds = [];
  /* C35 自己 + 4 个被虚空铭文附魔的件 → 1 + 4×0.2 = 1.8 个 */
  run.permanent = [{ id: 'C35', stacks: 1, slotFree: false },
    { id: 'C22', stacks: 1, slotFree: true }, { id: 'C19', stacks: 1, slotFree: true },
    { id: 'C05', stacks: 1, slotFree: true }, { id: 'C16', stacks: 1, slotFree: true }];
  const info = T.ownedBuffs('endless').find((b) => b.id === 'C35');
  assert.match(info.progress, /1\.8 个永久增益/, '份数要保留一位小数：' + info.progress);
  assert.match(info.progress, /\+18%/, '1.8 × 10% = +18%：' + info.progress);
  assert.ok(!/\d\.\d{4,}/.test(info.progress), '不该出现浮点长尾：' + info.progress);
  const line = T.debugBuffReport('endless').effects.find(([k]) => k === '攻击');
  assert.ok(line, '效果清单要有攻击');
  assert.equal(line[1], '+18%', '实际效果与显示同一口径：' + line[1]);
  /* 3 个附魔件 → 1 + 0.6 = 1.6 */
  run.permanent = [{ id: 'C35', stacks: 1, slotFree: false },
    { id: 'C22', stacks: 1, slotFree: true }, { id: 'C19', stacks: 1, slotFree: true },
    { id: 'C05', stacks: 1, slotFree: true }];
  assert.match(T.ownedBuffs('endless').find((b) => b.id === 'C35').progress, /1\.6 个永久增益/,
    '3 个附魔件 = 1.6 个');
  /* 两条 C35 在背包里：每条只数自己（1 份），合计 +20%；以前互相把对方也数进去，
   * 每条 2 份 → 合计 +40%（用户 2026-10 报的「4 倍厚积薄发」）。 */
  run.permanent = [{ id: 'C35', stacks: 1 }, { id: 'C35', stacks: 1 }];
  assert.equal(T.debugBuffReport('endless').effects.find(([k]) => k === '攻击')[1], '+20%',
    '两条厚积薄发应各算 1 份，合计 +20%');
});

test('需求125：同名多栏的成长与卖出逐条结算（战利品账本不再共用一个累计）', () => {
  const c = setup();
  const T = c.Tower;
  const live = () => T._debugRun('endless');
  const c25 = () => live().permanent.filter((b) => b.id === 'C25');
  {
    const run = live();
    run.permanent = []; run.limited = []; run.slotFreeIds = []; run.sellBonus = 0;
    /* sellBuff 要求「正在逛试炼商店」：给一个非 mint 的店铺对象即可。 */
    run.shop = { slots: [] };
  }
  T.addBuff(live(), 'C25'); T.addBuff(live(), 'C25');
  const rows = c25();
  assert.equal(rows.length, 2, '两本账本各占一栏');
  const uidA = rows[0].uid, uidB = rows[1].uid;
  /* 两本各自的累计（模拟在不同时间拿到、各自成长） */
  rows[0].grow = { sellBonus: 30 };
  rows[1].grow = { sellBonus: 10 };
  live().sellBonus = 40;
  const owned = T.ownedBuffs('endless').filter((b) => b.id === 'C25');
  const pA = owned.find((b) => b.uid === uidA).sellPrice;
  const pB = owned.find((b) => b.uid === uidB).sellPrice;
  assert.equal(pA - pB, 20, '两本卖价应当按各自累计区分：' + pA + ' vs ' + pB);
  assert.match(owned.find((b) => b.uid === uidA).progress, /\+30/, '第一本显示自己的 +30');
  assert.match(owned.find((b) => b.uid === uidB).progress, /\+10/, '第二本显示自己的 +10');
  /* 卖第二本 → 只扣它自己的 10，第一本不受影响 */
  const sold = T.sellBuff(uidB);
  assert.ok(sold.ok, '按 uid 卖出应当成功：' + JSON.stringify(sold));
  assert.equal(live().sellBonus, 30, '只剩第一本的 +30：' + live().sellBonus);
  const left = c25();
  assert.equal(left.length, 1, '第一本仍在');
  assert.equal(left[0].grow && left[0].grow.sellBonus, 30, '第一本自己的账本不受影响');
  /* 再卖第一本 → 归零 */
  assert.ok(T.sellBuff(uidA).ok, '第一本也要能按 uid 卖');
  assert.equal(live().sellBonus, 0, '两本都卖光后累计归零');
});
