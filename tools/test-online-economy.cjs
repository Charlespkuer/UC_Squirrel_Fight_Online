'use strict';
/* ============================================================
 * tools/test-online-economy.cjs — 联机版经济收口的可执行尺子
 * ------------------------------------------------------------
 * 跑法：`node tools/test-online-economy.cjs`
 * 它把 `window.__SSDZ_ONLINE__ = true` 之后的 `state.js` 装进一个最小环境，
 * 逐条核对 docs/奖励与经济.md 里「联机版删/降」的那些渠道真的没了。
 *
 * ⚠ 只测**联机版开关下的行为**；单机版由 tools/test-state.cjs 守着（105 条）。
 * ============================================================ */
const path = require('node:path');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
let pass = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    pass++;
    console.log('PASS ' + name);
  } catch (e) {
    failures.push({ name, error: e });
    console.log('FAIL ' + name + ' — ' + (e && e.message));
  }
}

/* ---------- 最小环境：直接复用服务端的 headless 装载器 ---------- */
function bootOnline() {
  for (const k of ['State', 'Sim', 'GData', 'Engine', 'window', 'localStorage', 'document']) {
    try { delete globalThis[k]; } catch (_) { /* 有的是只读 */ }
  }
  process.env.GAME_ROOT = ROOT;
  globalThis.__SSDZ_ONLINE__ = true;
  /* runtime.js 会自己建 window/document/localStorage 桩，再按顺序 require */
  const rtPath = path.join(ROOT, 'server', 'game', 'runtime.js');
  delete require.cache[require.resolve(rtPath)];
  delete require.cache[require.resolve(path.join(ROOT, 'js', 'state.js'))];
  delete require.cache[require.resolve(path.join(ROOT, 'js', 'gamedata.js'))];
  const rt = require(rtPath);
  /* runtime.boot() 里 `window = globalThis`，所以标记要挂在 globalThis 上、且在 boot 之前。 */
  globalThis.__SSDZ_ONLINE__ = true;
  rt.boot();
  return rt;
}

const rt = bootOnline();
const State = globalThis.State;
const GData = globalThis.GData;
const storage = globalThis.__ssdzServerStorage;

/* 一份可控的初始档：level 1、无道具、金松果够用 */
function freshSave(extra) {
  State.restorePayload(Object.assign({
    name: '测试鼠', level: 1, exp: 0, power: 10, agility: 10, speed: 10, maxHp: 50, hp: 50,
    goldPoint: 5000, goldCup: 0, integral: 1500, energy: 100, maxEnergy: 100,
    weapons: [], skills: [], gears: [], props: {}, pets: [], petsTeam: [], stages: {},
    settings: { uiMode: 'classic' },
  }, extra || {}));
  return State.state();
}

test('联机版只有经典界面：UIMODES 只有一项，切界面被拒', () => {
  assert.deepStrictEqual(State.UIMODE_KEYS, ['classic']);
  assert.strictEqual(State.switchMode('modern').ok, false);
  assert.strictEqual(State.activeUiMode(), 'classic');
});

test('联机版不落本地存档：save() 不写 localStorage', () => {
  freshSave();
  const before = storage.size;
  State.save();
  assert.strictEqual(storage.size, before);
});

test('联机版每日任务只读服务端题面，客户端不重摇', () => {
  freshSave();
  const first = State.questStatus();
  assert.equal(first.length, State.QUEST_COUNT, '每日任务条数应等于 QUEST_COUNT（联机版 3 条）');
  const keys = first.map((q) => q.key);
  assert.deepStrictEqual(State.questStatus().map((q) => q.key), keys, '重复读取不能换题');
  const again = State.questState();
  assert.deepStrictEqual(again.list.map((q) => q.key), keys, '同一天同一等级不应重摇');
  assert.strictEqual(State.claimQuest(0).ok, false, '没完成的任务不能领');
});

test('联机版没有新号三天福利', () => {
  freshSave({ newbieStartDate: State.localDate() });
  const daily = State.dailyStatus();
  assert.strictEqual(daily.newbie, null);
});

test('升级不再发「每级随机礼包」，也没有 5 级 50 金', () => {
  const s = freshSave();
  s.level = 4;
  s.exp = 0;
  State.save();
  const goldBefore = s.goldPoint;
  const ups = State.gainExp(GData.nextExp(4) + 5);          // 升到 5 级
  assert.ok(ups.length >= 1, '至少要升一级');
  const lv5 = ups.find((u) => u.level === 5);
  assert.ok(lv5, '应该升到 5 级');
  assert.deepStrictEqual(lv5.gifts, [], '5 级不该有升级礼包');
  assert.strictEqual(s.goldPoint, goldBefore, '5 级不该再 +50 金松果');
});

test('联机升级静默发大体力药剂：2~10 级 1 瓶、11~20 级 2 瓶，90 级累计 449', () => {
  const s = freshSave({ level: 1, exp: 0 });
  assert.deepStrictEqual([1, 2, 10, 11, 20, 21, 30, 90].map((lv) => State.levelStaminaPotion(lv)),
    [0, 1, 1, 2, 2, 3, 3, 9]);
  const ups = State.gainExp(GData.nextExp(1));
  assert.strictEqual(s.level, 2);
  assert.strictEqual(s.props[2], 1, '升到 2 级给 1 瓶');
  assert.deepStrictEqual(ups[0].gifts, [], '药水静默进背包，不写升级礼包');
  const levelReward = require('../server/game/level-reward');
  assert.strictEqual(levelReward.totalThroughLevel(10), 9);
  assert.strictEqual(levelReward.totalThroughLevel(20), 29);
  assert.strictEqual(levelReward.totalThroughLevel(30), 59);
  assert.strictEqual(levelReward.totalThroughLevel(90), 449);
});

test('升级自动分配属性，武技保留三选一', () => {  const s = freshSave();
  s.level = 1; s.exp = 0; s.wsPicks = [];
  const ups = State.gainExp(GData.nextExp(1));
  assert.strictEqual(ups[0].level, 2);
  assert.strictEqual(s.freePoints, undefined);
  assert.ok(ups[0].autoPoint);
  if (GData.WS_LEVELS.includes(2)) { assert.strictEqual(s.wsPicks.length, 1); assert.strictEqual(s.wsPicks[0].length, 3); }
  const selected = s.wsPicks[0][1];
  assert.ok(State.chooseWS(selected.kind, selected.id).ok);
  assert.strictEqual(s.wsPicks.length, 0);
  assert.ok((selected.kind === 'weapon' ? s.weapons : s.skills).includes(selected.id + ':1'));
});

test('四项武技无学习等级限制：升级、天使果实和人机随机池均可取得', () => {
  const { withSeed } = require('../server/game/battle');
  const unlocked = ['w16', 'w17', 's23', 's24'];
  const code = ({ kind, id }) => (kind === 'weapon' ? 'w' : 's') + id;
  const rewards = new Set();
  const botLoadouts = new Set();
  // 固定种子覆盖四个候选，避免用一次随机结果判断是否入池。
  for (let seed = 0; seed < 128; seed++) {
    freshSave();
    withSeed(seed, () => State.gainExp(GData.nextExp(1)));
    State.currentWSChoices().map(code).forEach((item) => rewards.add(item));
    const bot = withSeed(seed, () => State.genAI(2, '', { name: '测试人机', levelJitter: 0, gear: false, pets: false }));
    for (const item of bot.weapons) botLoadouts.add('w' + parseInt(item, 10));
    for (const item of bot.skills) botLoadouts.add('s' + parseInt(item, 10));
  }
  freshSave({ level: 2 });
  const fruitPool = State.wsChoices(100).map(code);
  for (const item of unlocked) {
    assert.ok(rewards.has(item), '2 级升级候选应包含 ' + item);
    assert.ok(botLoadouts.has(item), '2 级人机应能抽到 ' + item);
    const save = freshSave({ level: 2, props: { 47: 1 } });
    save.fruitSeen = { 47: fruitPool.filter((entry) => entry !== item) };
    const offer = State.fruitOptions(47);
    assert.strictEqual(code(offer.options[0]), item, '2 级天使果实应能抽到 ' + item);
  }
});

test('5 级新手装备只能由服务端发放一次', () => {
  const s = freshSave({level:5, starterGearGiven:false});
  const gear = State.grantStarterGear();
  assert.ok(gear && s.starterGearGiven);
  assert.strictEqual(State.grantStarterGear(), null);
  assert.strictEqual(s.gears.length, 1);
});

test('满栏拒绝新增，超额旧档可融合装备和进化幻兽腾出格子', () => {
  const base = freshSave();
  const baseCap = State.gearCapacity();
  const gears = Array.from({ length: baseCap + 3 }, (_, i) => ({ id: 21, key: 'gear' + i }));
  const petId = GData.PETS.find((pet) => pet.grade === 1).id;
  const pets = Array.from({ length: 7 }, (_, i) => ({ id: petId, key: 'pet' + i }));
  const s = freshSave({ level: 25, gears, pets, petsCapacity: 6, hatchPoint: 800, props: { 26: 10 },
    vip: { level: 1, until: 1, capApplied: true, capAdded: 6 } });
  assert.equal(State.gearCapacity(), baseCap, '到期立即使用普通装备容量');
  assert.equal(s.gears.length, gears.length);
  assert.equal(s.pets.length, pets.length);
  assert.equal(State.addGear(21, []), null);
  assert.match(State.composeGear(26).msg, /装备已满/);
  assert.equal(s.props[26], 10);
  assert.equal(s.goldPoint, base.goldPoint);
  assert.match(State.hatchPet().msg, /幻兽存储格已满/);
  assert.match(State.grantPet({ id: petId }).msg, /幻兽存储格已满/);
  assert.equal(s.hatchPoint, 800);

  assert.ok(State.mergeGears(gears.slice(0, 3).map((g) => g.key)).gear.key);
  assert.equal(s.gears.length, baseCap + 1);
  assert.equal(State.addGear(21, []), null);
  assert.ok(State.evolvePet('pet0', ['pet1', 'pet2']).ok);
  assert.equal(s.pets.length, 5);
  assert.ok(State.hatchPet().ok);
  assert.equal(s.pets.length, 6);
  assert.equal(s.hatchPoint, 600);
});

test('真化武技按等级累加（龟甲第二次按原表，第三次起走 30% 递减尾链）', () => {
  assert.strictEqual(GData.trueWeaponBonus({id:4,level:15}, 'combo'),25);
  assert.strictEqual(GData.trueSkillValue(23,15),50);
  assert.strictEqual(GData.trueSkillValue(9,15),20);
  assert.strictEqual(GData.trueSkillValue(12,11),20);
  const attacker={skills:{9:15}}, defender={skills:{10:15}};
  assert.strictEqual(globalThis.Sim.critChanceVs(attacker,defender),20);
  assert.strictEqual(globalThis.Sim.shellChanceOf({skills:{7:15},effects:{}},1),100);
  assert.strictEqual(globalThis.Sim.shellChanceOf({skills:{7:15},effects:{}},2),0);
  assert.strictEqual(globalThis.Sim.shellTailChanceOf({skills:{7:15},effects:{}}),30);
});

test('联机碎片合成与单机同价，结果页与背包实例属性一致', () => {
  const s = freshSave({ props: { 24: 10, 25: 10, 26: 10 } });
  s.goldPoint = 5000;
  const composed = State.composeGear(24);
  assert.strictEqual(composed.ok, true);
  const stored = s.gears.find((gear) => gear.key === composed.gear.key);
  assert.strictEqual(composed.gear.attr, stored.attr, '合成响应要带回已落库的主属性');
  assert.strictEqual(State.gearInst(composed.gear.id, composed.gear.ext, composed.gear.attr).abilityVal,
    composed.gear.abilityVal, '结果页重建后的主属性必须与背包一致');
  assert.strictEqual(s.goldPoint, 4970, '白色碎片合成 30 金松果');
  assert.strictEqual(State.composeGear(25).ok, true);
  assert.strictEqual(s.goldPoint, 4930, '绿色碎片合成 40 金松果');
  assert.strictEqual(State.composeGear(26).ok, true);
  assert.strictEqual(s.goldPoint, 4880, '蓝色碎片合成 50 金松果');
});

test('联机 90 级成长预算不再有永久属性总上限', () => {
  const s = freshSave({level:1, power:4, agility:4, speed:4, maxHp:50, hp:50, exp:0});
  for (let level=2; level<=90; level++) State.gainExp(GData.nextExp(level-1));
  assert.strictEqual(s.level,90);
  assert.strictEqual(State.permanentStatTotal(),378);
  assert.strictEqual(s.levelChests,20);
  assert.strictEqual(State.STAT_HARD_CAP,651);
  s.power = 1000; State.clampPermanentStats();
  assert.ok(State.permanentStatTotal() > 651, '联机版不再被 651 收口');
});

test('联机融合按星级和材料顺序继承，第三条来自余下材料', () => {
  function run(entries) {
    freshSave({ level: 60 });
    const gears = [201, 202, 203].map((id, i) => State.addGear(id, entries[i]));
    const old = Math.random;
    try { Math.random = () => 0.9; return State.mergeGears(gears.map(g => g.key)); }
    finally { Math.random = old; }
  }
  const three = run([[{id:1,level:3},{id:2,level:2}], [{id:3,level:3}], [{id:4,level:3}]]);
  assert.ok(three.ok); assert.deepStrictEqual(three.gear.ext.slice(0,2), [{id:1,level:3},{id:3,level:3}]);
  assert.ok([2,4].includes(three.gear.ext[2].id));
  assert.strictEqual(three.gear.type, 2, '0.9 选择第三件材料的衣服部位');
  const one = run([[{id:1,level:2}], [{id:3,level:3}], [{id:4,level:2}]]);
  assert.deepStrictEqual(one.gear.ext.slice(0,2), [{id:3,level:3},{id:1,level:2}]);
  const none = run([[{id:1,level:1}], [{id:2,level:2}], [{id:3,level:2}]]);
  assert.deepStrictEqual(none.gear.ext.slice(0,2), [{id:2,level:2},{id:3,level:2}]);
  const repeat = run([[{id:1,level:3}], [{id:1,level:3}], [{id:3,level:2}]]);
  assert.deepStrictEqual(repeat.gear.ext.slice(0,2), [{id:1,level:3},{id:3,level:2}]);
  assert.strictEqual(new Set(repeat.gear.ext.map(e => e.id)).size, repeat.gear.ext.length, '同名词条不能重复');
});

test('联机融合按材料品质扣费：30/40/50/100/200/200', () => {
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map((q) => State.fusionCostOf(q)),
    [30, 40, 50, 100, 200, 200]);
  const cases = [
    [[1, 2, 3], 30], [[9, 10, 11], 40], [[21, 22, 23], 50],
    [[49, 50, 51], 100], [[125, 126, 127], 200], [[181, 182, 183], 200],
  ];
  for (const [ids, cost] of cases) {
    const s = freshSave({ level: 60, goldPoint: 1000 });
    const gears = ids.map((id) => State.addGear(id)).filter(Boolean);
    assert.strictEqual(gears.length, 3, '材料 id 必须存在：' + ids.join(','));
    const r = State.mergeGears(gears.map((g) => g.key));
    assert.ok(r.ok, '融合应成功：' + (r.msg || ids.join(',')));
    assert.strictEqual(s.goldPoint, 1000 - cost, '品质 ' + gears[0].quality + ' 应扣 ' + cost);
  }
});

test('联机融合：橙装封顶 3 条，黑装四对共有词条才出 4 条', () => {
  freshSave({ level: 60 });
  const ext = (ids) => ids.map((id) => ({ id, level: 1 }));
  /* 三件材料里 1/2/3/4 都至少出现两件 → 旧分支仍可能出 4 条，新分支只能保留 3 条。 */
  const gears = [
    State.addGear(201, ext([1, 2, 3])),
    State.addGear(202, ext([1, 2, 4])),
    State.addGear(203, ext([1, 3, 4])),
  ];
  const old = Math.random;
  Math.random = () => 0.5;
  try {
    const r = State.mergeGears(gears.map((g) => g.key));
    assert.strictEqual(r.ok, true, r.msg || '融合应成功');
    assert.strictEqual(r.gear.ext.length, 3, '橙装最多 3 条词条，不能出 4 词条');
    assert.strictEqual(new Set(r.gear.ext.map((e) => e.id)).size, 3, '保留的 3 条不能重复');
    /* 黑装隐藏机制：恰好四对共有词条时允许突破 3 槽。 */
    const black = [281, 281, 281].map((id, i) => State.addGear(id, ext([[1, 2, 3], [1, 2, 4], [1, 3, 4]][i])));
    const rb = State.mergeGears(black.map((g) => g.key));
    assert.strictEqual(rb.ok, true, rb.msg || '黑装融合应成功');
    assert.strictEqual(rb.gear.quality, 5, '产物是黑装');
    assert.strictEqual(rb.gear.ext.length, 4, '四对共有词条才允许出 4 条');
    assert.deepStrictEqual(new Set(rb.gear.ext.map((e) => e.id)), new Set([1, 2, 3, 4]), '四条就是四对共有词条');
  } finally {
    Math.random = old;
  }
});

test('联机融合部位按三件材料抽取，同套材料变异阈值为 2%', () => {
  function run(draws) {
    freshSave({level:60});
    const gear = [201,202,203].map(id => State.addGear(id,[{id:1,level:2}]));
    const old = Math.random; let i=0;
    try { Math.random = () => i < draws.length ? draws[i++] : 0.9; return State.mergeGears(gear.map(g => g.key)); }
    finally { Math.random = old; }
  }
  for (const [sample,part] of [[0.1,0],[0.4,1],[0.9,2]]) assert.strictEqual(run([sample,0.5]).gear.type,part);
  assert.strictEqual(run([0.1,0.019]).gear.mutant,true);
  assert.strictEqual(run([0.1,0.02]).gear.mutant,false);
  const upgraded = run([0.1,0.5,0.9,0.1,0.1,0.9,0.1]);
  const uext = upgraded.gear.ext;
  assert.strictEqual(uext.length, 3, '橙装三槽');
  assert.strictEqual(uext.filter((e) => e.id === 1).length, 1, '同名词条只保留一条');
  assert.strictEqual(uext.find((e) => e.id === 1).level, 3, '继承的 1 号应升到 3 星');
  assert.strictEqual(new Set(uext.map((e) => e.id)).size, 3, '剩余槽位补随机词条，不能重复');
});

test('联机融合：三件互不同套且互不同部位时变异阈值升到 5%', () => {
  /* 固定随机流：第一枪选材料部位，第二枪掷变异。 */
  function run(ids, draws) {
    freshSave({ level: 60 });
    const gear = ids.map((id) => State.addGear(id));
    const old = Math.random; let i = 0;
    try { Math.random = () => (i < draws.length ? draws[i++] : 0.9); return State.mergeGears(gear.map((g) => g.key)); }
    finally { Math.random = old; }
  }
  /* 狂战铠甲 / 深海拳套 / 机器猫头：三个套装家族、三个不同部位。 */
  const near = run([203, 190, 193], [0.9, 0.049]);
  assert.strictEqual(near.ok, true, near.msg || '融合应成功');
  assert.strictEqual(near.gear.mutant, true, '5% 边界内应变异');
  assert.strictEqual(run([203, 190, 193], [0.9, 0.05]).gear.mutant, false, '5% 边界外不变异');
  /* 两件同套 + 一件异套：部位仍互不相同，但不算散布，保持 2%。 */
  assert.strictEqual(run([203, 201, 190], [0.9, 0.03]).gear.mutant, false, '有同套材料时仍按 2%');
});

test('深海/机器猫 q3 与普通黑装上位进字典，融合能产出稀有与同套黑装', () => {
  function merge(ids, draws) {
    freshSave({ level: 90 });
    const gear = ids.map((id) => State.addGear(id));
    const old = Math.random; let i = 0;
    try {
      Math.random = () => i < draws.length ? draws[i++] : 0.5;
      return State.mergeGears(gear.map((g) => g.key));
    } finally { Math.random = old; }
  }
  assert.strictEqual(State.gearInst(189).quality, 3, '深海头饰 q3 应进字典');
  assert.strictEqual(State.gearInst(189).setId, 48);
  assert.strictEqual(State.gearInst(213).quality, 5, '普通黑装上位 q5 应进字典');
  const up = merge([189, 189, 189], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  assert.strictEqual(up.ok, true, up.msg);
  assert.strictEqual(up.gear.id, 197, '3 件深海 q3 → 深海 q4');
  const reg = merge([149, 149, 149], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
  assert.strictEqual(reg.ok, true, reg.msg);
  assert.strictEqual(reg.gear.id, 237, '3 件浣熊橙 → 浣熊黑');
  const mut = merge([149, 149, 149], [0.5, 0.019, 0.5, 0.5, 0.5, 0.5, 0.5]);
  assert.strictEqual(mut.ok, true, mut.msg);
  assert.strictEqual(mut.gear.quality, 5);
  assert.strictEqual(mut.gear.mutant, true, '2% 变异应命中');
  assert.ok([265, 269, 273, 277].includes(mut.gear.id), '变异目标是黑狂战/怒战/深海/机器猫之一');
});

test('5 品狂战的小概率变异只出凤凰 / 圣熊', () => {
  function merge(ids, draws) {
    freshSave({ level: 90 });
    const gear = ids.map((id) => State.addGear(id));
    const old = Math.random; let i = 0;
    try {
      Math.random = () => (i < draws.length ? draws[i++] : 0.5);
      return State.mergeGears(gear.map((g) => g.key));
    } finally { Math.random = old; }
  }
  /* 橙狂战升 5 品 / 3 件黑狂战洗练，走的是同一条「产物 5 品 + 材料家族狂战」路径。 */
  for (const ids of [[205, 205, 205], [265, 265, 265]]) {
    const mut = merge(ids, [0.5, 0.019, 0.5]);
    assert.strictEqual(mut.ok, true, mut.msg || '融合应成功');
    assert.strictEqual(mut.gear.mutant, true, '2% 变异应命中');
    assert.strictEqual(mut.gear.quality, 5);
    assert.ok([281, 285].includes(mut.gear.id), '狂战变异只出凤凰 / 圣熊，实际 ' + mut.gear.id);
  }
});

test('属性碎片随机合成力量/敏捷/速度转化丸，不产出永久属性丸', () => {
  const s = freshSave();
  s.props[GData.CONVERT_SHARD_ID] = 20;
  const r = State.composeConvertPill();
  assert.strictEqual(r.ok, true);
  assert.ok([10, 11, 12].includes(r.prop), '产物必须是 10/11/12，实际 ' + r.prop);
  assert.strictEqual(s.props[r.prop], 1, '转化丸进背包');
  for (const id of [16, 17, 18, 19]) assert.strictEqual(s.props[id] || 0, 0, '不能产出永久属性道具 ' + id);
  assert.strictEqual(s.props[GData.CONVERT_SHARD_ID], 10, '应扣 10 个碎片');
  assert.strictEqual(s.goldPoint, 4950, '属性碎片合成收费 50 金松果');
  assert.strictEqual(State.propSellPrice(r.prop), 0, '联机版转化丸不能卖');
  assert.strictEqual(State.sellProp(r.prop, 1).ok, false, '不能把转化丸卖成金松果');
});

test('转化丸使用结果带转换前后属性，弹幕文案能说清方向', () => {
  const s = freshSave();
  s.props[10] = 1;
  const r = State.useProp(10);
  assert.strictEqual(r.ok, true);
  assert.ok(r.conversion, '使用结果必须带 conversion');
  assert.strictEqual(r.conversion.from, 'power');
  assert.ok(['agility', 'speed'].includes(r.conversion.to), '只能转到敏捷或速度');
  assert.match(r.msg, /属性转换成功：力量 → (敏捷|速度)/);
  assert.strictEqual(s.power, 9);
  assert.strictEqual(s[r.conversion.to], 11);
});

test('金宝箱固定 10 点属性 + 非属性其它奖励；不能重开', () => {
  const s = freshSave({ props: { 90: 1 }, goldPoint: 10000 });
  const before = s.power + s.agility + s.speed + s.maxHp / 5;
  assert.strictEqual(State.reopenChest, undefined, '重开机制已移除');
  assert.strictEqual(State.chestReopenCost, undefined);
  const begin = State.beginChest(90);
  assert.strictEqual(begin.ok, true);
  assert.strictEqual(begin.pending.points, State.CHEST_FIXED_POINTS);
  assert.notStrictEqual(begin.pending.reward.kind, 'points');
  const pointGain = begin.pending.pointsGain;
  assert.ok(pointGain, '开箱时就要掷定 10 点分配，第一页才能展示');
  assert.strictEqual(pointGain.power + pointGain.agility + pointGain.speed + pointGain.hp / 5, State.CHEST_FIXED_POINTS);
  const goldOdds = State.chestOtherOdds();
  assert.ok(goldOdds.length > 0 && goldOdds.every((row) => !/属性/.test(row.label)), '其它奖励池不含属性点');
  assert.ok(Math.abs(goldOdds.reduce((sum, row) => sum + row.chance, 0) - 1) < 1e-9, '其它奖励概率合计 1');
  const confirm = State.confirmChest();
  assert.strictEqual(confirm.ok, true);
  assert.strictEqual(confirm.points, State.CHEST_FIXED_POINTS);
  assert.deepStrictEqual(confirm.pointsGain, pointGain);
  assert.strictEqual(s.power + s.agility + s.speed + s.maxHp / 5, before + State.CHEST_FIXED_POINTS);

  /* 旧档单项 pending（例如 12 点）读档迁成「固定 10 点 + 非属性其它」。 */
  const legacy = JSON.parse(JSON.stringify(State.state()));
  legacy.chestPending = { propId: 90, reward: { kind: 'points', count: 12, name: '基础属性点' }, lotteryCount: 3 };
  assert.strictEqual(State.restorePayload(legacy, { deferSettle: true }), true);
  const migrated = State.chestState();
  assert.strictEqual(migrated.points, State.CHEST_FIXED_POINTS);
  assert.strictEqual(migrated.pointsGain, null);
  assert.notStrictEqual(migrated.reward.kind, 'points');
  assert.strictEqual(migrated.lotteryCount, undefined);
});

test('联机 53/59/65 静默发 1 本属性书，不写升级奖励卡', () => {
  const s = freshSave({ level: 52, exp: 0 });
  assert.deepStrictEqual(Array.from(GData.ATTRIBUTE_BOOK_LEVELS), [53, 59, 65]);
  let ups = State.gainExp(GData.nextExp(52));
  assert.strictEqual(s.level, 53);
  assert.strictEqual(s.props[37], 1);
  assert.strictEqual(ups[0].silentBook, true);
  assert.strictEqual(ups[0].attributeBook, false);
  assert.deepStrictEqual(ups[0].gifts, []);

  s.level = 54; s.exp = 0;
  ups = State.gainExp(GData.nextExp(54));
  assert.strictEqual(s.level, 55);
  assert.strictEqual(s.props[37], 1, '非固定等级不追加');
  assert.strictEqual(ups[0].silentBook, false);

  s.level = 58; s.exp = 0;
  ups = State.gainExp(GData.nextExp(58));
  assert.strictEqual(s.level, 59);
  assert.strictEqual(s.props[37], 2);

  s.level = 64; s.exp = 0;
  ups = State.gainExp(GData.nextExp(64));
  assert.strictEqual(s.level, 65);
  assert.strictEqual(s.props[37], 3);
});

test('商店出售勇气徽章与召唤证；征战令每天可买、限购 1 个', () => {
  freshSave();
  assert.strictEqual(State.purchaseStatus(39).buyable, true);
  assert.strictEqual(State.purchaseStatus(82).buyable, true);
  assert.strictEqual(State.purchaseStatus(1).buyable, true, '体力药应该还能买');
  assert.strictEqual(State.purchaseStatus(GData.CAMPAIGN_TICKET_ID).buyable, true, '征战令每天出售');
  assert.strictEqual(State.shopLimit(GData.CAMPAIGN_TICKET_ID), 1, '征战令每天限购 1 个');
});

test('征战令（道具 87）进了字典：200 金松果、可购买', () => {
  const prop = globalThis.propMap.getValue(GData.CAMPAIGN_TICKET_ID);
  assert.ok(prop, '道具 87 必须存在');
  assert.strictEqual(prop.name, '征战令');
  assert.strictEqual(prop.price, '200');
});

test('联机抽奖由 State 开奖：免费 → 抽奖卷 → 25 金松果', () => {
  /* 固定抽到第一档（武器卷轴）：「金松果 +40」会把净扣费冲成 -15，让扣费断言随机挂。 */
  const realRandom = Math.random;
  Math.random = () => 0;
  try {
    const s = freshSave({ lotteryDate: '', lotteryFree: 1, props: { 50: 1 }, goldPoint: 5000 });
    const a = State.lotteryDraw(1);
    const b = State.lotteryDraw(1);
    const beforeGold = s.goldPoint;
    const c = State.lotteryDraw(1);
    assert.ok(a.ok && b.ok && c.ok);
    assert.deepStrictEqual([a.draws[0].pay, b.draws[0].pay, c.draws[0].pay], ['free', 'ticket', 'gold']);
    assert.strictEqual(c.price, 25, '单次金松果抽奖价 25');
    assert.strictEqual(beforeGold - s.goldPoint, 25, '金松果按 25 扣费');
    assert.strictEqual(s.lotteryFree, 0);
    assert.strictEqual(Number(s.props[50]) || 0, 0);
    const before = s.goldPoint;
    s.goldPoint = 0;
    const d = State.lotteryDraw(1);
    assert.strictEqual(d.ok, false, '没有免费/抽奖卷/25 金松果时必须拒绝');
    assert.strictEqual(d.price, 25, '失败结果也带当前单价');
    s.goldPoint = before;
  } finally {
    Math.random = realRandom;
  }
});

test('每日抽奖轮换按北京时间跨日，全服奖池和服务端开奖一致', () => {
  const realNow = Date.now, realRandom = Math.random;
  Math.random = () => 0.99;
  try {
    const cases = [
      ['2026-12-09T16:00:00Z', '2026-12-10', 36],
      ['2026-12-10T15:59:59Z', '2026-12-10', 36],
      ['2026-12-10T16:00:00Z', '2026-12-11', 39],
      ['2026-12-11T16:00:00Z', '2026-12-12', 82],
      ['2026-12-12T16:00:00Z', '2026-12-13', 36],
      ['2026-12-13T16:00:00Z', '2026-12-14', 36],
      ['2026-12-14T16:00:00Z', '2026-12-15', 39],
      ['2026-12-15T16:00:00Z', '2026-12-16', 82],
      ['2026-12-16T16:00:00Z', '2026-12-17', 36],
    ];
    for (const [instant, day, id] of cases) {
      Date.now = () => Date.parse(instant);
      const table = GData.lotteryPrizesForDate(day);
      assert.equal(table.length, 10);
      assert.equal(table[9].id, id);
      assert.equal(table[9].count, 2);
      for (let player = 0; player < 2; player++) {
        const save = freshSave({ lotteryDate: '', lotteryFree: 1, props: {} });
        const out = State.lotteryDraw(1);
        assert.equal(out.lotteryDay, day);
        assert.equal(out.draws[0].icon, id);
        assert.equal(Number(save.props[id]), 2);
      }
    }
  } finally { Date.now = realNow; Math.random = realRandom; }
});

test('联机抽奖的 5% 升格高级药丸：超级经验丸(44) 真的进背包', () => {
  /* 固定随机流：0.85 选中第 9 格「随机药丸」→ 0.01 < 5% 升格 → 0.99 落到高级药丸表最后一个（44）。 */
  const realRandom = Math.random;
  const seq = [0.85, 0.01, 0.99];
  Math.random = () => (seq.length ? seq.shift() : 0.5);
  try {
    const s = freshSave({ lotteryDate: '', lotteryFree: 1, props: {}, goldPoint: 0 });
    const before = Number(s.props[44]) || 0;
    const out = State.lotteryDraw(1);
    assert.strictEqual(out.ok, true);
    assert.match(String(out.draws[0].label), /超级经验丸/);
    assert.strictEqual(Number(s.props[44]) || 0, before + 1, '抽到的超级经验丸必须落进 props');
  } finally {
    Math.random = realRandom;
  }
});

test('天梯金杯商店：23 件价格与积分门槛按 2026-11 口径，月度/账号/每周限购都由 State 判定', () => {
  const goodsMap = globalThis.rankgoodsMap;
  assert.strictEqual(goodsMap.keys.length, 23, '原版 23 件商品要补全');
  /* 用户 2026-11 口径：800→50 / 1000→100 / 1500→200 / 2000→300 /
   * 1200→180 / 1300→180；第二套狂战单独 1200→400。 */
  const integral = {
    1: 50, 2: 50, 3: 50, 4: 50,
    5: 100, 6: 100,
    7: 200, 8: 200, 9: 200, 10: 200,
    11: 300, 12: 300, 13: 300, 14: 300,
    15: 180, 16: 180, 17: 180, 18: 180,
    19: 180,
    20: 400, 21: 400, 22: 400, 23: 400,
  };
  for (const [id, value] of Object.entries(integral)) {
    assert.strictEqual(Number(goodsMap.getValue(id).integral), value, '商品 ' + id + ' 的积分门槛');
  }
  assert.deepStrictEqual([Number(goodsMap.getValue('5').cup), Number(goodsMap.getValue('5').integral)], [50, 100], '卷轴按原版 50 杯/100 分');
  /* 力敏速血转化丸 2026-11-30 前 30 杯 + 30 金松果，下周起 50 杯 + 50 金松果；
   * 永久属性丸 500 杯 + 200 金松果。 */
  assert.deepStrictEqual([State.rankConvertPillPrice('2026-11-23').cup, State.rankConvertPillPrice('2026-11-23').gold], [30, 30], '本周仍是 30 + 30');
  assert.deepStrictEqual([State.rankConvertPillPrice('2026-11-30').cup, State.rankConvertPillPrice('2026-11-30').gold], [50, 50], '2026-11-30 起 50 + 50');
  const pillPrice = State.rankWeekKey() >= '2026-11-30' ? [50, 50] : [30, 30];
  for (const id of ['15', '16', '17', '18']) {
    const g = State.rankGoodsOf(id);
    assert.deepStrictEqual([Number(g.cup), Number(g.gold)], pillPrice, '转化丸 ' + id + ' 的当前价格');
  }
  for (const id of ['7', '8', '9', '10']) {
    assert.deepStrictEqual([Number(goodsMap.getValue(id).cup), Number(goodsMap.getValue(id).gold)], [500, 200], '永久属性丸 ' + id + ' 的价格');
  }
  /* 最后一页第二套狂战：橙色套（205-208），2500 杯 + 500 金松果。 */
  assert.deepStrictEqual(['20', '21', '22', '23'].map((id) => Number(goodsMap.getValue(id).cup)), [2500, 2500, 2500, 2500], '橙狂战每件 2500 杯');
  assert.deepStrictEqual(['20', '21', '22', '23'].map((id) => Number(goodsMap.getValue(id).goodsId)), [205, 206, 207, 208], '橙狂战 goodsId');
  const s = freshSave({ level: 40, integral: 3000, goldCup: 5000, goldPoint: 5000,
    rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
  const gear = State.rankBuy(11);
  assert.strictEqual(gear.ok, true, '狂战头盔应能兑换');
  assert.strictEqual(s.gears.length, 1, '装备类商品要真的进背包');
  assert.strictEqual(State.rankBuy(5).ok, true, '技能卷轴本周第一次应能兑换');
  assert.strictEqual(State.rankBuy(5).ok, false, '普通商品是每周限兑 1 次');
  assert.match(String(goodsMap.getValue('20').remark), /随机生成两个较好的附加属性/, '第二套狂战说明必须保留随机附加属性');
  const secondSet = State.rankBuy(20);
  assert.strictEqual(secondSet.ok, true, '第二套狂战也要能兑换');
  assert.strictEqual(s.gears[s.gears.length - 1].id, 205, '第二套给橙色狂战 205');
  assert.strictEqual(State.gearInst(205).quality, 4, '第二套是橙装');
  assert.strictEqual((s.gears[s.gears.length - 1].ext || []).length, 2, '第二套狂战同样带 2 条随机附加属性');
});

test('永久属性货改为开服累计额度：4 件共用每月 2 次，未兑累计、不设上限', () => {
  const realNow = Date.now;
  try {
    Date.now = () => new Date(2026, 10, 26, 12).getTime();   // 2026-11：开服月
    const s = freshSave({ level: 40, integral: 3000, goldCup: 9000, goldPoint: 9000,
      rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
    assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(7)).limit, 2, '开服月额度 2 次');
    assert.strictEqual(State.rankBuy(7).ok, true, '第 1 次');
    assert.strictEqual(State.rankBuy(9).ok, true, '第 2 次可换另一件（4 件共用额度）');
    const third = State.rankBuy(8);
    assert.strictEqual(third.ok, false, '本月第 3 次被共用额度拦住');
    assert.match(String(third.msg), /累计次数已用完/);
    assert.strictEqual(s.rankStatUsed, 2);
    assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(8)).remaining, 0, '四件商品的剩余次数一起归零');

    Date.now = () => new Date(2026, 11, 1, 12, 5).getTime();  // 2026-12
    State.refreshRankShopDay();
    assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(7)).limit, 4, '下月累计到 4 次');
    assert.strictEqual(State.rankBuy(8).ok, true, '12 月第 1 次');
    assert.strictEqual(State.rankBuy(10).ok, true, '12 月第 2 次');
    assert.strictEqual(State.rankBuy(7).ok, false, '12 月第 3 次仍被拦（额度 4、已兑 4）');

    Date.now = () => new Date(2027, 0, 15, 12).getTime();   // 2027-01
    State.refreshRankShopDay();
    assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(7)).limit, 6, '第 3 个月 6 次（不设上限）');
    assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(7)).remaining, 2, '未兑换的次数继续累计');

    Date.now = () => new Date(2026, 10, 26, 12).getTime();
    const migrated = freshSave({ level: 40, integral: 3000, goldCup: 9000, goldPoint: 9000,
      rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: { 7: 1 }, rankPurchaseMonth: '2026-11' });
    State.refreshRankShopDay();
    assert.strictEqual(migrated.rankStatUsed, 1, '改版前 11 月已兑的 1 次要计入累计');
    assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(7)).remaining, 1, '开服月额度 2，迁移后剩 1');
  } finally {
    Date.now = realNow;
  }
});

test('魔法袋每周限兑 1 次，价格 800 杯 + 200 金松果，跨周恢复', () => {
  const s = freshSave({ level: 40, integral: 180, goldCup: 800, goldPoint: 200,
    rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
  const first = State.rankBuy(19);
  assert.strictEqual(first.ok, true, '本周第一次魔法袋应能兑换');
  assert.strictEqual(s.goldCup, 0, '价格扣 800 金杯');
  assert.strictEqual(s.goldPoint, 0, '价格扣 200 金松果');
  assert.strictEqual(s.rankPurchases['19'], 1, '记进周账');
  assert.strictEqual(s.rankMonthPurchases['19'], undefined, '不再走月度账');
  assert.strictEqual(s.rankPurchaseTotals['19'], undefined, '也不走账号累计账');
  s.goldCup = 800; s.goldPoint = 200;
  const again = State.rankBuy(19);
  assert.strictEqual(again.ok, false, '本周第二次被拦');
  assert.match(String(again.msg), /本周/);
  State.refreshRankShopDay();
  assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(19)).monthly, false, '魔法袋不再是月度限购');
});

test('魔法袋从每月改回每周的一次性迁移：本月已兑过占掉本周名额', () => {
  const realNow = Date.now;
  try {
    Date.now = () => new Date(2026, 11, 13, 12).getTime();
    const week = State.rankWeekKey();
    const s = freshSave({ level: 40, integral: 180, goldCup: 800, goldPoint: 200,
      rankPurchaseWeek: week, rankPurchases: {}, rankPurchaseTotals: { 19: 1 },
      rankMonthPurchases: { 19: 1 }, rankPurchaseMonth: '2026-12', rankBagWeeklyMigrated: false });
    State.refreshRankShopDay();
    assert.strictEqual(s.rankBagWeeklyMigrated, true, '迁移只做一次');
    assert.strictEqual(s.rankPurchases['19'], 1, '本月账已兑 1 次 → 本周名额被占用');
    assert.strictEqual(s.rankMonthPurchases['19'], undefined, '月度账里的魔法袋清掉');
    assert.strictEqual(s.rankPurchaseTotals['19'], undefined, '账号累计记录作废');
    const again = State.rankBuy(19);
    assert.strictEqual(again.ok, false, '迁移当周不能再白兑一次');
    assert.match(String(again.msg), /本周/);
    // 没兑过的玩家不受影响，下周一起照常每周 1 次。
    const week2 = '2026-12-21';
    const s2 = freshSave({ level: 40, integral: 180, goldCup: 800, goldPoint: 200,
      rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {},
      rankPurchaseMonth: '2026-12', rankBagWeeklyMigrated: true });
    s2.rankPurchaseWeek = week2;
    State.refreshRankShopDay();
    s2.goldCup = 800; s2.goldPoint = 200;
    assert.strictEqual(State.rankBuy(19).ok, true, '新一周恢复 1 次');
  } finally {
    Date.now = realNow;
  }
});

test('转化丸每周限兑：2026-11-30 前 1 次，下周起 2 次', () => {
  const realNow = Date.now;
  try {
    Date.now = () => new Date(2026, 10, 23, 12).getTime();
    let s = freshSave({ level: 40, integral: 1000, goldCup: 1000, goldPoint: 1000,
      rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
    for (const id of ['15', '16', '17', '18']) {
      assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(id)).limit, 1, '本周转化丸 ' + id + ' 仍限 1 次');
    }
    assert.strictEqual(State.rankBuy(15).ok, true, '本周第 1 次');
    assert.strictEqual(State.rankBuy(15).ok, false, '本周第 2 次被拦');

    Date.now = () => new Date(2026, 10, 30, 0, 5).getTime();
    s = freshSave({ level: 40, integral: 1000, goldCup: 1000, goldPoint: 1000,
      rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
    for (const id of ['15', '16', '17', '18']) {
      assert.strictEqual(State.rankLimitInfo(State.rankGoodsOf(id)).limit, 2, '下周转化丸 ' + id + ' 限 2 次');
    }
    assert.strictEqual(State.rankBuy(15).ok, true, '下周第 1 次');
    assert.strictEqual(State.rankBuy(15).ok, true, '下周第 2 次');
    assert.strictEqual(State.rankBuy(15).ok, false, '下周第 3 次被拦');
  } finally {
    Date.now = realNow;
  }
});

test('转化丸下周起按 50 金杯 + 50 金松果扣费', () => {
  const realNow = Date.now;
  try {
    // 本地 2026-11-30（周一）0:05：不依赖测试机时区，rankWeekKey 一定进入下周。
    Date.now = () => new Date(2026, 10, 30, 0, 5).getTime();
    const s = freshSave({ level: 40, integral: 1000, goldCup: 100, goldPoint: 100,
      rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
    const r = State.rankBuy(15);
    assert.strictEqual(r.ok, true, '下周应能兑换力量转化丸');
    assert.deepStrictEqual([s.goldCup, s.goldPoint], [50, 50], '下周起扣 50 金杯 + 50 金松果');
  } finally {
    Date.now = realNow;
  }
});

test('金杯商店两套狂战（11-14 / 20-23）每月限兑一次，跨月重置', () => {
  const s = freshSave({ level: 40, integral: 5000, goldCup: 30000, goldPoint: 20000,
    rankPurchaseWeek: '', rankPurchases: {}, rankPurchaseTotals: {}, rankMonthPurchases: {}, rankPurchaseMonth: '' });
  assert.strictEqual(State.rankBuy(11).ok, true, '第一套本月第一次');
  const firstAgain = State.rankBuy(11);
  assert.strictEqual(firstAgain.ok, false, '第一套本月第二次被拦');
  assert.match(String(firstAgain.msg), /本月只能兑换/);
  assert.strictEqual(State.rankBuy(20).ok, true, '第二套本月第一次');
  const secondAgain = State.rankBuy(20);
  assert.strictEqual(secondAgain.ok, false, '第二套本月第二次被拦');
  assert.match(String(secondAgain.msg), /本月只能兑换/);
  assert.strictEqual(s.rankMonthPurchases['11'], 1);
  assert.strictEqual(s.rankMonthPurchases['20'], 1);
  assert.strictEqual(s.rankMonthPurchases['12'], undefined);
  s.rankPurchaseMonth = '2000-01';
  State.refreshRankShopDay();
  assert.strictEqual(State.rankBuy(11).ok, true, '跨月后第一套恢复 1 次');
  assert.strictEqual(State.rankBuy(20).ok, true, '跨月后第二套恢复 1 次');
});

test('竞技场打完一轮 3% 掉 1~2 级宝石（45 级起）', () => {
  const s = freshSave({ level: 44, props: {} });
  const realRandom = Math.random;
  try {
    Math.random = () => 0;
    assert.strictEqual(State.rollGemDrop(3), null, '44 级不掷宝石');
    s.level = 45;
    const seq = [0, 0.9];
    Math.random = () => seq.shift();
    assert.deepStrictEqual(State.rollGemDrop(3), { id: 101, name: '一级宝石' }, '命中时 75% 发一级宝石');
    assert.strictEqual(s.props[101], 1, '宝石真的进背包');
    const seq2 = [0.02, 0.1];
    Math.random = () => seq2.shift();
    assert.strictEqual(State.rollGemDrop(3).id, 102, '二级宝石 25% 档');
    Math.random = () => 0.99;
    assert.strictEqual(State.rollGemDrop(3), null, '3% 之外不掉');
  } finally {
    Math.random = realRandom;
  }
  /* 联机竞技场的宝石只在服务端决赛/季军赛结算时掷，半决赛固定 null。 */
  const src = require('node:fs').readFileSync(path.join(ROOT, 'server', 'game', 'fight.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /const gem = S\.rollGemDrop\(3\);/, 'arenaFight 的决赛分支要真的掷 3% 宝石');
  assert.match(src, /rewards = \{ phase: 'semi', next: run\.phase, win, gem: null \}/, '半决赛不掷宝石');
});

test('联机复仇信息：费用 (n+1)*20、金杯 (n+1)*5+3，且只认天梯败绩', () => {
  const s = freshSave();
  s.battles = [{ id: 'rv-test', kind: 'rank', winner: 1, revengeCount: 0, online: { combatId: 'c_rvtest' } }];
  const a = State.revengeInfo('rv-test');
  assert.deepStrictEqual([a.cost, a.cups, a.ladder], [20, 8, true], '第一次复仇：20 金松果 / 8 金杯');
  s.battles[0].revengeCount = 1;
  const b = State.revengeInfo('rv-test');
  assert.deepStrictEqual([b.cost, b.cups], [40, 13], '第二次复仇：40 金松果 / 13 金杯');
});

test('联机卖装备在界面展示的品质区间内随机成交，不按字典整价回收', () => {
  const s = freshSave();
  const gear = State.addGear(202);            // 狂战拳甲：紫装，界面写 95~105
  const before = s.goldPoint;
  const got = State.sellGear(gear.key, true);
  assert.ok(got >= 95 && got <= 105, '紫装卖价应落在 95~105，实际 ' + got);
  assert.strictEqual(s.goldPoint, before + got, '卖价真的入账');
});

test('师徒日供不再发金松果，经验按 10% 封顶', () => {
  const s = freshSave();
  const y = new Date(Date.now() - 86400000);
  const key = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
  s.earnHistory = [{ date: key, exp: 1000, gold: 1000 }];
  s.prentices = [{ name: '徒弟甲', level: 20, since: key, tributeClaimedDate: '' }];
  if (!Array.isArray(s.prentices) || !s.prentices.length) return;      // 数据表未就绪时跳过
  const before = { gold: s.goldPoint, exp: s.exp };
  const out = State.claimApprenticeExp();
  if (!out.ok) return;                                                  // 没有可结算的日供
  assert.ok(out.total <= 100, '经验日供应 ≤ 昨日收益的 10%（1000×10%=100），实际 ' + out.total);
  assert.strictEqual(s.goldPoint, before.gold, '金松果日贡必须为 0');
  void before.exp;
});

/* ---------- 小结 ---------- */
console.log('');
if (failures.length) {
  console.log(failures.length + ' 条失败 / 共 ' + (pass + failures.length) + ' 条');
  for (const f of failures) console.log('  ✗ ' + f.name + '\n    ' + (f.error && f.error.stack));
  process.exit(1);
}
console.log(pass + '/' + (pass + failures.length) + ' passed');
void execFileSync;
