'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求108：同名永久增益「逐条」身份 —— uid 与附魔只作用于被点的那一条', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('uid' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.slotFreeIds = []; run.pickBuffIds = [];
  run.permSlotIds = []; run.permSlots = 0;

  /* ① 三份同名（C13 不可叠层）→ 三栏、各有独立 uid */
  for (let i = 1; i <= 3; i++) T.addBuff(T._debugRun('endless'), 'C13');
  const rows = T._debugRun('endless').permanent;
  assert.equal(rows.length, 3, '三栏并排');
  const uids = rows.map((b) => b.uid);
  assert.equal(new Set(uids).size, 3, 'uid 必须互不相同：' + JSON.stringify(uids));
  assert.equal(rows.every((b) => b.stacks === 1), true, '每栏各 1 层（层数不共享）');

  /* ② 附魔**之前**：同名三栏各占一个候选（逐条身份的直接体现） */
  const candsBefore = T.pickCandidates('permBuff');
  assert.equal(candsBefore.length, 3, '三条栏位各占一个候选：' + JSON.stringify(candsBefore.map((x) => x.uid)));
  assert.equal(candsBefore.filter((x) => x.slotFree).length, 0, '都还没附魔');
  /* ③ 只附魔中间那一条 → 只有它 slotFree，另外两条不受影响 */
  run.pendingPick = { kind: 'permBuff', buffId: 'C37' };
  const res = T.applyPickBuff('permBuff', rows[1].uid);
  assert.ok(res.ok, '附魔应当成功：' + JSON.stringify(res));
  assert.equal(res.uid, rows[1].uid, '落地的应当是这一条');
  const after = T._debugRun('endless').permanent;
  assert.equal(JSON.stringify(after.map((b) => !!b.slotFree)), JSON.stringify([false, true, false]),
    '只有被点的那一条被标为附魔：' + JSON.stringify(after.map((b) => !!b.slotFree)));
  /* 面板与候选也逐条区分（用户口径：不能因为一条被附魔，另一条同名也显示已附魔） */
  assert.equal(JSON.stringify(T.ownedBuffs('endless').filter((b) => b.id === 'C13').map((b) => !!b.slotFree)),
    JSON.stringify([false, true, false]), 'ownedBuffs 逐条');
  /* 附魔之后按用户口径（需求110）：同名件里只留**已附魔的那一条**在候选里 */
  const cands = T.pickCandidates('permBuff').filter((x) => x.id === 'C13');
  assert.equal(cands.length, 1, '同名件里只剩已附魔的那一条可选：' + JSON.stringify(cands.map((x) => x.uid)));
  assert.equal(cands[0].uid, rows[1].uid, '留下的正是被点的那一条');
  assert.equal(cands[0].slotFree, true, '带「已附魔」标记');
  /* 镜像仍然给出「有哪些 id 被附魔过」（旧读法 / 统计用） */
  assert.equal(JSON.stringify(T._debugRun('endless').slotFreeIds), JSON.stringify(['C13']));
  /* ③ 槽位：3 条里 1 条免占位 → 占 2 格 */
  assert.equal(T.permUsedOf ? T.permUsedOf(run) : -1, 2, '逐条算占用：3 条 - 1 条附魔 = 2');
  /* ④ 存档往返：uid 与逐条标记都要活下来 */
  const before = JSON.stringify(T._debugRun('endless').permanent.map((b) => ({ uid: b.uid, free: !!b.slotFree })));
  T._debugRun('endless');                                // 触发一次归一化
  const again = JSON.stringify(T._debugRun('endless').permanent.map((b) => ({ uid: b.uid, free: !!b.slotFree })));
  assert.equal(again, before, '归一化不能丢掉 uid / slotFree：' + again);
});

test('需求110：虚空铭文不能给「已有同名被附魔」的未附魔件附魔（限制同名多栏刷免占位）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  S.newGame('ench' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T.startEndlessRun();
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.slotFreeIds = []; run.pickBuffIds = [];
  run.permSlotIds = []; run.permSlots = 0;
  /* 三份同名 C13（不可叠层 → 三栏并排）+ 两份别的，保证候选池不空 */
  for (let i = 1; i <= 3; i++) T.addBuff(T._debugRun('endless'), 'C13');
  T.addBuff(T._debugRun('endless'), 'C02');
  T.addBuff(T._debugRun('endless'), 'C21');
  const c13 = () => T._debugRun('endless').permanent.filter((b) => b.id === 'C13');
  const uids = c13().map((b) => b.uid);
  assert.equal(uids.length, 3, '三份同名 C13');
  const cands = () => T.pickCandidates('permBuff');

  /* ① 还没附魔时：同名三条都可以进候选（随机三选一，可能只抽到其中两条） */
  const before = cands();
  assert.ok(before.some((x) => x.id === 'C13'), '未附魔时同名件应当在候选里');
  assert.equal(before.filter((x) => x.slotFree).length, 0, '还没有「已附魔」的候选');

  /* ② 附魔中间那一条 */
  run.pendingPick = { kind: 'permBuff', buffId: 'C37' };
  const ok = T.applyPickBuff('permBuff', uids[1]);
  assert.ok(ok.ok, '附魔应当成功：' + JSON.stringify(ok));
  assert.equal(JSON.stringify(c13().map((b) => !!b.slotFree)), JSON.stringify([false, true, false]),
    '只有这一条被标记：' + JSON.stringify(c13().map((b) => !!b.slotFree)));

  /* ③ 候选里：同名**未附魔**的两条必须消失；已附魔的那条仍在（再选无收益） */
  const after = cands();
  assert.equal(after.filter((x) => x.id === 'C13').length, 1,
    '同名件里只能剩一条（已附魔的那条）在候选里：' + JSON.stringify(after.map((x) => x.id + '#' + x.uid)));
  assert.equal(after.filter((x) => x.id === 'C13')[0].uid, uids[1], '留下的必须是已附魔的那一条');
  assert.equal(after.filter((x) => x.id === 'C13')[0].slotFree, true, '它带着「已附魔」标记');
  assert.equal(after.some((x) => x.id === 'C13' && x.uid !== uids[1]), false, '未附魔的同名件不该出现');
  /* 其它增益不受影响 */
  assert.ok(after.some((x) => x.id === 'C02' || x.id === 'C21'), '别的增益照常进候选');

  /* ④ 绕过界面直接调用：给未附魔的同名件附魔必须被拒（防御性） */
  for (const uid of [uids[0], uids[2]]) {
    run.pendingPick = { kind: 'permBuff', buffId: 'C37' };
    const bad = T.applyPickBuff('permBuff', uid);
    assert.equal(bad.ok, false, 'uid=' + uid + ' 不该能附魔：' + JSON.stringify(bad));
    assert.match(bad.msg, /只能附魔一条/, '提示要写清原因：' + bad.msg);
    assert.equal(c13().every((b) => (b.uid === uids[1] ? b.slotFree === true : !b.slotFree)), true,
      '失败的调用不能留下半截标记');
  }
  /* ⑤ 再选一次已附魔的那条仍然允许（用户口径：仍会选取附魔过的 A），但只是空操作 */
  run.pendingPick = { kind: 'permBuff', buffId: 'C37' };
  const again = T.applyPickBuff('permBuff', uids[1]);
  assert.ok(again.ok, '已附魔的那条仍可选：' + JSON.stringify(again));
  assert.equal(T.permUsedOf(run), 4, '占用不变：5 条里 1 条免占位 = 4');
  /* ⑥ 换一个 id 附带魔不受影响（限制只作用于同名） */
  const c02 = T._debugRun('endless').permanent.find((b) => b.id === 'C02');
  run.pendingPick = { kind: 'permBuff', buffId: 'C37' };
  assert.ok(T.applyPickBuff('permBuff', c02.uid).ok, '别的增益仍然能附魔');
  assert.equal(T.permUsedOf(run), 3, '两条免占位 → 占 3 格');
});

test('需求124：同名件的「虚空铭文附魔（不占位）」逐条判定，新拿到的同名件不沾附魔', () => {
  const c = setup();
  const T = c.Tower;
  const live = () => T._debugRun('endless');
  const c25 = () => live().permanent.filter((b) => b.id === 'C25');
  {
    const run = live();
    run.permanent = []; run.limited = []; run.slotFreeIds = []; run.pickGot = {}; run.pickBuffIds = [];
  }
  T.addBuff(live(), 'C25'); T.addBuff(live(), 'C25');
  let rows = c25();
  assert.equal(rows.length, 2, '两本战利品账本应当各占一栏：' + rows.length);
  assert.ok(rows[0].uid > 0 && rows[1].uid > 0 && rows[0].uid !== rows[1].uid, '两条要有各自不同的 uid');
  const uidA = rows[0].uid, uidB = rows[1].uid;
  /* 模拟虚空铭文三选一：只给**被点的那一条**（uid）附魔 */
  live().pendingPick = { kind: 'permBuff', buffId: 'C37' };
  const res = T.applyPickBuff('permBuff', uidA);
  assert.ok(res.ok, '附魔应当成功：' + JSON.stringify(res));
  assert.equal(res.uid, uidA, '被标记的必须是被点的那一条');
  rows = c25();
  assert.equal(rows.find((b) => b.uid === uidA).slotFree, true, '被点的那一条才是已附魔');
  assert.ok(!rows.find((b) => b.uid === uidB).slotFree, '同名的另一条**不能**跟着变成已附魔（用户报的 bug）');
  const owned = T.ownedBuffs('endless').filter((b) => b.id === 'C25');
  assert.equal(owned.filter((b) => b.slotFree).length, 1, '面板里只有一条显示「不占位」');
  assert.equal(owned.find((b) => b.uid === uidB).slotFree, false, '面板逐条判定 slotFree');
  /* 镜像 slotFreeIds 只是「被附魔行的 id 去重」，不是「同名全部已附魔」 */
  assert.equal(live().slotFreeIds.join(','), 'C25', '镜像按 id 去重');
  /* 再拿一本 → 新的一条绝不能是已附魔 */
  T.addBuff(live(), 'C25');
  rows = c25();
  assert.equal(rows.length, 3, '第三本应当另开一栏：' + rows.length);
  const fresh = rows.find((b) => b.uid !== uidA && b.uid !== uidB);
  assert.ok(fresh && !fresh.slotFree, '新拿到的同名件不该显示成已附魔：' + JSON.stringify(fresh));
  /* 同名件里最多只有一条能进附魔候选（enchantEligible） */
  const c25Cands = T.pickCandidatesOf('permBuff').filter((x) => x.id === 'C25');
  assert.ok(c25Cands.every((x) => x.uid === uidA), '同名未附魔的那两条不该再进附魔候选');
  /* 界面层：orderPermanent 只按行自己的 slotFree，不再按 id 兜底 */
  const ui = readSrc('js', 'tower-ui.js');
  const ordSeg = ui.slice(ui.indexOf('  function orderPermanent('), ui.indexOf('  function carryBar('));
  assert.ok(!/free\.indexOf\(b\.id\)/.test(ordSeg), 'orderPermanent 不该再按 id 兜底：' + ordSeg);
  /* 送掉被附魔的那一条 → 附魔记录要一起清掉，**之后**再拿到同名件也不能沾上附魔。 */
  T.debugLoseBuff(uidA);
  assert.equal(live().slotFreeIds.indexOf('C25'), -1,
    '失去被附魔的那一条后镜像要清掉：' + JSON.stringify(live().slotFreeIds));
  T.addBuff(live(), 'C25');
  const after = c25();
  const newest = after.reduce((best, b) => (b.uid === uidA || b.uid === uidB ? best : (best && best.uid > b.uid ? best : b)), null);
  assert.ok(newest && !newest.slotFree, '再拿到的同名件不该被残留的 id 登记标成已附魔：' + JSON.stringify(newest));
});

test('需求135：无尽塔增益介绍补全 —— 每条都写明「最多叠几层 / 唯一 / 无限」', () => {
  const c = setup();
  const TD = c.TowerData;
  const note = (id) => TD.stackNote(TD.BUFF_BY_ID[id]);
  const desc = (id) => TD.descOf(TD.BUFF_BY_ID[id], 'endless');

  /* ① 数据层：口径与 stackCap 一致 */
  assert.equal(note('C26'), '可无限叠加', 'C26 蛮力：可无限叠加');
  assert.equal(note('C27') && note('C28') && note('C29'), '可无限叠加', 'C27~C29 也是无限叠加');
  assert.equal(note('C03'), '最多叠 3 层', 'C03 猎侠者：stackable 无 maxStacks → 同栏 3 层');
  assert.equal(note('C14'), '最多叠 2 层，拿满后本局不再出现', 'C14 涅槃：maxStacks 2 + noRestack');
  assert.equal(note('C50'), '最多叠 2 层，拿满后本局不再出现', 'C50 抉择扩充：2 层 + noRestack');
  assert.equal(note('C59'), '最多叠 2 层，拿满后本局不再出现', 'C59 门庭若市：2 层 + noRestack');
  assert.equal(note('C54'), '最多叠 2 层', 'C54 越战越勇：2 层');
  assert.equal(note('C04'), '同名唯一，只有 1 层', 'C04 生命源泉：unique');
  assert.equal(note('C36'), '同名最多 1 份，一局只可能拿到一次', 'C36 挥金如土：oncePerRun');
  assert.equal(note('C55'), '同名唯一，只有 1 层', 'C55 后发制人：noRestack 且 cap=1');
  assert.equal(note('C58'), '同名唯一，只有 1 层', 'C58 豪掷千金：noRestack 且 cap=1');
  assert.equal(note('C01'), '不叠层：每份占一个新栏位', 'C01 这类普通永久件：同名多份 = 多栏位');
  assert.equal(note('C21'), '', 'C21 暴击精通：不显示叠层说明');
  assert.equal(note('C64'), '可无限叠加', 'C64 巨力重拳：普通品质无限叠层暴伤');
  assert.equal(note('C49'), '可无限叠加', 'C49 终焉烙印：无限叠加（份数越多越难再出）');
  assert.equal(note('C52'), '可无限叠加', 'C52 涌泉烙印：无限叠加');
  assert.equal(note('C39'), '可无限叠加', 'C39 力量烙印：烙印系列按 unlimitedStacks 无限叠层（损毁是逐份摇的，不是「用尽才再获得」）');
  assert.equal(note('E05'), '同名唯一，用尽后才可能再获得', '限次类：用完才可能再获得');
  assert.equal(note('E16'), '同名唯一，用尽后才可能再获得', 'E16 也一样');
  assert.equal(note('E14'), '可重复获得，效果可累积', 'E14 讨价还价：可重复获得');
  assert.equal(note('N01'), '', '挑战塔专属（不在无尽体系里）不加叠层说明');

  /* ② 展示层：descOf 每条无尽增益都带叠层说明，且不再出现双括号
   *（即时类不做叠层，只有可重复获得的才补一句；剧情固定件不写随机叠层说明）。 */
  const list = TD.BUFFS.filter((b) => TD.hasTag(b, 'endless') && !TD.hasTag(b, 'hidden')
    && !TD.hasTag(b, 'story'));
  assert.ok(list.length > 65, '无尽增益数量应当 > 65：' + list.length);
  for (const b of list) {
    const d = TD.descOf(b, 'endless');
    if (b.kind !== 'instant' && !TD.hasTag(b, 'quietStack')) {
      assert.ok(d.includes('（') && /（[^（）]*）$/.test(d), b.id + ' 的介绍末尾应当有叠层说明：' + d);
    }
    assert.ok(!/（[^（）]*（/.test(d), b.id + ' 不该出现嵌套括号：' + d);
  }
  assert.equal(desc('C21'), '暴击率 +15%', 'C21 卡面不写叠层');
  assert.equal(desc('C26'), '攻击 +20%（可无限叠加）', 'C26 卡面');
  assert.equal(desc('C50'), '战斗获得的选择项 +1（最多叠 2 层，拿满后本局不再出现）', 'C50 卡面');
  assert.match(desc('C51'), /同名唯一，只有 1 层/, 'C51 天命所归：unique');

  /* ③ 旧文案里手写的层数已经搬进 stackNote（不重复、不脱节） */
  assert.ok(!/可叠 \d 层|最多 \d 层|不可叠加/.test(TD.BUFF_BY_ID.C50.desc + TD.BUFF_BY_ID.C51.desc +
    TD.BUFF_BY_ID.C54.desc + TD.BUFF_BY_ID.C59.desc), '这 4 条的层数说明应当由 stackNote 统一补，不再手写');
});
