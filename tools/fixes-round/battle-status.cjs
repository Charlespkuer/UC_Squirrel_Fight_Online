'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求9.1：玉石俱焚确实生效 —— 战斗内双方血量上限真的被压低（并且能显示出来）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State, Sim = c.Sim;
  c.State.newGame('c57-live');
  const st = c.State.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T._debugSetLayer(9);
  assert.ok(T.startEndlessRun().ok);
  T._debugSetEndlessLayer(6);
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.choices = null; run.phase = null;
  assert.ok(T.addBuff(run, 'C57').ok, '应当能拿到玉石俱焚');

  /* 走真实路径：nextBattle → adjustMe（Main.startBattle 就是这么做的）→ Sim.simulate */
  const nx = T.nextBattle('endless');
  assert.ok(nx.ok, '应当能开战：' + nx.msg);
  const me = S.genAI(70, '', { levelJitter: 0 });
  me.maxHp = me.hp;
  nx.adjustMe(me);
  assert.equal(Number(me.mods.roundMaxHpMul), 0.9, '本场修正里必须带上 roundMaxHpMul');
  /* 敌人面板只保证有 hp（maxHp 可能没写，sim 内部按 hp 当满血） */
  const before = { me: Math.round(me.maxHp), foe: Math.round(nx.foe.maxHp || nx.foe.hp) };
  const res = Sim.simulate(me, nx.foe);
  const rows = res.rounds.filter((r) => r.noteText === '玉石俱焚');
  assert.ok(rows.length > 0, '整场里应当出现「玉石俱焚」的回合结算');
  assert.ok(res.maxHp[0] < before.me, '我方血量上限真的被压低了：' + before.me + ' → ' + res.maxHp[0]);
  assert.ok(res.maxHp[1] < before.foe, '敌方血量上限也被压低了：' + before.foe + ' → ' + res.maxHp[1]);
  assert.ok(rows[0].maxHp && rows[0].maxHp[0] === Math.floor(before.me * 0.9),
    '第一次结算就该是 floor(初始上限 ×0.9)：' + JSON.stringify(rows[0].maxHp));

  /* 战斗回放要消费这个 payload（否则只看到飘字、看不到上限变化）。
   * 现代战斗 `js/battle.js` 已退役（2026-11-10 移到 reference/retired/），
   * 联机版走经典回放 `js/ssfight/ui-fight.js`：它在每回合读 `r.maxHp` 并同步血条。 */
  const fightSrc = readSrc('js', 'ssfight', 'ui-fight.js');
  assert.match(fightSrc, /Array\.isArray\(r\.maxHp\) && r\.maxHp\.length === 2/,
    '经典回放要消费回合的 maxHp');
  assert.match(fightSrc, /rec\.maxHp\[i\] = next/,
    '上限被压低时要同步给血条');
});

test('需求9.2：玉石俱焚（C57）双塔两套口径 —— 挑战塔「下一场」/ 无尽塔「限次 10 · 剩 N 场」', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const b = TD.BUFF_BY_ID.C57;
  assert.ok(b, '应当有 C57 玉石俱焚');
  assert.equal(b.kind, 'limited', '限次类');
  assert.equal(b.uses, 10, '限次 10 次');
  assert.ok(TD.hasTag(b, 'tower') && TD.hasTag(b, 'endless'), '两座塔都有它');

  /* ---- 1) 两套文案 ---- */
  const towerDesc = TD.descOf(b, 'tower');
  const endlessDesc = TD.descOf(b, 'endless');
  assert.match(towerDesc, /下一场战斗/, '挑战塔口径要写「下一场战斗」：' + towerDesc);
  assert.match(endlessDesc, /限次 10 场/, '无尽塔口径要写「限次 10 场」：' + endlessDesc);
  assert.ok(endlessDesc.indexOf('下一场战斗') < 0, '无尽塔口径不该再说「下一场战斗」：' + endlessDesc);
  assert.equal(TD.descOf(b), towerDesc, '不传 mode 时沿用默认（挑战塔）文案');

  /* ---- 2) 界面判据与角标：抠出真实实现跑一遍 ---- */
  const src = readSrc('js', 'tower-ui.js');
  const grab = (head) => {
    const at = src.indexOf(head);
    assert.ok(at >= 0, '源码里应当有 ' + head);
    let i2 = src.indexOf('{', at), depth = 0, k = i2;
    while (k < src.length) {
      const ch = src[k];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) break; }
      k++;
    }
    return src.slice(at, k + 1);
  };
  const ctx = { TowerData: TD, SCOPE: { limited: '限次' }, RARITY: TD.RARITY_NAME };
  const code = grab('function isTowerNext(b, mode)') + '\n' + grab('function limitBadgeText(b)') + '\n' +
    'out = { t: isTowerNext(def, "tower"), e: isTowerNext(def, "endless"), d: isTowerNext(def),' +
    ' badgeE: limitBadgeText({ id: "C57", uses: 7, stacks: 1 }) };';
  ctx.def = b;
  require('node:vm').runInNewContext(code, ctx);
  assert.equal(ctx.out.t, true, '挑战塔里应当按「下一场」显示');
  assert.equal(ctx.out.e, false, '无尽塔里不该按「下一场」显示');
  assert.equal(ctx.out.d, true, '不传 mode 时保持历史口径（挑战塔）');
  assert.match(ctx.out.badgeE, /剩 7 场/, '无尽塔角标要带上当前剩余次数：' + ctx.out.badgeE);
  assert.ok(ctx.out.badgeE.indexOf('下一场') < 0, '无尽塔角标不该写「下一场」：' + ctx.out.badgeE);
  /* 无尽塔的悬停要用无尽口径的文案 + 剩余场次 */
  assert.match(src, /TowerData\.descOf\(buff, 'endless'\)/, '限次悬停要用无尽口径文案');
  assert.match(src, /剩余 ' \+ b\.uses \+ ' 场/, '悬停要写剩余场次');
  /* 面板/商店/集锦都走 descOf */
  assert.match(src, /TowerData\.descOf\(b, 'endless'\)/, '集锦与商店卡片要用无尽口径');
  const towerSrc = readSrc('js', 'tower.js');
  assert.match(towerSrc, /descOf\(buff, mode\)/, 'ownedBuffs 要按模式取文案');
});

test('需求46：护盾（我方与敌方）—— 模拟结果暴露开局护盾，事件里带剩余护盾', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State, Sim = c.Sim;
  const mk = (o) => Object.assign({ name: 'X', level: 50, power: 140, agility: 100, speed: 100,
    hp: 3000, maxHp: 3000, weapons: [{ id: 1, level: 5 }], skills: [], effects: {},
    baseStats: { power: 140, agility: 100, speed: 100 } }, o);

  /* ① 我方护盾（塔 buff 坚韧壁垒 → shellPct） */
  let me = mk({ name: '我', mods: { shellPct: 0.30 } });
  let foe = mk({ name: '敌', power: 60, hp: 3000, maxHp: 3000 });
  let res = Sim.simulate(me, foe);
  assert.ok(Array.isArray(res.startShell) && res.startShell.length === 2,
    '模拟结果要暴露 startShell（界面一开始就要能画出护盾）');
  assert.equal(res.startShell[0], Math.round(3000 * 0.30), '我方开局护盾 = 上限 × 30%，实测 ' + res.startShell[0]);
  assert.equal(res.startShell[1], 0, '没有护盾来源时敌方为 0');
  /* 每个事件都带两侧剩余护盾，界面才能逐帧更新 */
  const withShell = (res.rounds || []).filter((r) => Array.isArray(r.shellAfter) && r.shellAfter.length === 2);
  assert.equal(withShell.length, (res.rounds || []).length, '每个事件都要带 shellAfter');
  assert.ok((res.rounds || []).some((r) => (r.shellAbsorb || 0) > 0), '护盾应当真的吸收过伤害');
  assert.ok((res.rounds || []).some((r) => r.shellAfter[0] < res.startShell[0]), '被吸收后剩余护盾要减少');

  /* ② 敌方护盾（环境词缀「护盾」→ foe.mods.shellPct） */
  me = mk({ name: '我', power: 400 });
  foe = mk({ name: '敌', power: 30, hp: 3000, maxHp: 3000, mods: { shellPct: 0.25 } });
  res = Sim.simulate(me, foe);
  assert.equal(res.startShell[1], Math.round(3000 * 0.25), '敌方开局护盾 = 上限 × 25%，实测 ' + res.startShell[1]);
  assert.ok((res.rounds || []).some((r) => (r.shellAbsorb || 0) > 0), '敌方护盾也要能吸收伤害');
  assert.ok((res.rounds || []).some((r) => r.shellAfter[1] < res.startShell[1]), '敌方剩余护盾要减少');

  /* ③ 双方都有护盾（血色黄昏之类的双向场景） */
  me = mk({ name: '我', mods: { shellPct: 0.20 } });
  foe = mk({ name: '敌', power: 30, mods: { shellPct: 0.20 } });
  res = Sim.simulate(me, foe);
  assert.ok(res.startShell[0] > 0 && res.startShell[1] > 0, '双方都该有护盾：' + JSON.stringify(res.startShell));

  /* ④ 没有护盾来源时全为 0（不要凭空出现护盾） */
  res = Sim.simulate(mk({ name: '我' }), mk({ name: '敌', power: 30 }));
  assert.equal(res.startShell[0], 0, '没有 shellPct 时我方护盾为 0');
  assert.equal(res.startShell[1], 0, '没有 shellPct 时敌方护盾为 0');
  assert.ok((res.rounds || []).every((r) => !r.shellAbsorb), '没有护盾就不该有吸收记录');

  /* ⑤ 塔 buff「坚韧壁垒」走的是同一条路径（agg.shellPct → mods.shellPct） */
  assert.ok(Object.keys(TD.BUFF_BY_ID).some((id) => (TD.BUFF_BY_ID[id].mods || {}).shellPct),
    '应当存在挂 shellPct 的塔 buff（坚韧壁垒）');
});

test('需求95：本轮修复——C33 独立通道 / 锁技能生效 / 烙印预览口径 / 环境文案 / 选取类清理 / 削敌上限 / 环境封顶层', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State, Sim = c.Sim;
  const src = readSrc('js', 'tower.js');

  /* ① C33 秘技通神：加成走独立通道 skillBoost，不再写 effects（装备词条/武器槽的编号空间） */
  S.setWS('weapon', 6, 5);
  S.setWS('skill', 8, 5);
  assert.ok(T.addBuff(T._debugRun('endless'), 'C33').ok, '应当能拿到秘技通神');
  /* 同一笔领取的候选固定；主动技 8 是否在首轮三张里不影响后续真实选取。 */
  const seen0 = T.pickCandidatesOf('skill').map((x) => x.id);
  assert.ok(seen0.length > 0, '应当有可选取的技能候选：' + seen0.join(','));
  assert.deepEqual(T.pickCandidatesOf('skill').map((x) => x.id), seen0, '重复打开不能重抽候选');
  const picked = T.applyPickBuff('skill', 8);
  assert.ok(picked.ok, '选取应当成功：' + JSON.stringify(picked));
  const nx0 = T.nextBattle('endless');
  const me0 = { power: 100, agility: 100, speed: 100, maxHp: 1000, hp: 1000, weapons: [{ id: 6, level: 5 }],
    skills: [{ id: 8, level: 5 }], baseStats: { power: 100, agility: 100, speed: 100 }, effects: {}, wears: [], masterLevel: 0 };
  nx0.adjustMe(me0);
  assert.ok(me0.skillBoost && me0.skillBoost[8] > 0, 'adjustMe 应当把 C33 的加成写进 me.skillBoost[8]：' + JSON.stringify(me0.skillBoost));
  assert.equal(me0.effects[8] == null && me0.effects[12] == null && me0.effects[16] == null, true,
    '不该再把技能加成写进 effects：' + JSON.stringify(me0.effects));
  assert.equal(Sim.passiveSkillBoost({ effects: { 16: 2 } }, 16), 0, '装备词条不再被当成技能加成');
  assert.equal(Sim.passiveSkillBoost({ skillBoost: { 16: 2 } }, 16), 2, 'skillBoost 才是技能加成的通道');

  /* ② 熊猫「压制」锁技能：me.skills 是对象数组，必须真的删得掉。
   *    注意 nextBattle 在 run.attempt 置位后会拒绝再开一场，所以复用同一个 adjustMe 闭包
   *    （它每次调用时都会重新读 run.debuffs）。 */
  const runL = T._debugRun('endless');
  runL.debuffs = [{ kind: 'lock', what: 'skill', id: 12, from: 'xm', hero: '熊猫大侠', short: '熊猫', color: '#8a5a20', times: 1, layer: runL.layer },
                  { kind: 'lock', what: 'weapon', id: 6, from: 'xm', hero: '熊猫大侠', short: '熊猫', color: '#8a5a20', times: 1, layer: runL.layer }];
  const me1 = { power: 100, agility: 100, speed: 100, maxHp: 1000, hp: 1000,
    weapons: [{ id: 6, level: 5 }, { id: 8, level: 5 }], skills: [{ id: 12, level: 5 }, { id: 18, level: 5 }],
    baseStats: { power: 100, agility: 100, speed: 100 }, effects: {}, wears: [], masterLevel: 0 };
  nx0.adjustMe(me1);
  assert.deepEqual(me1.skills.map((x) => x.id), [18], '被锁的技能应当从 me.skills 里删掉（对象数组口径）');
  assert.deepEqual(me1.weapons.map((x) => x.id), [8], '被锁的武器同样要删掉');
  runL.debuffs = [];

  /* ③ 属性烙印「损毁后」的预览要和 fragileBonus 同口径（C39 是 5% → 8%） */
  S.newGame('r95b'); const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  try { T.abandon('endless'); } catch (e) {}
  T.startEndlessRun();
  const r95 = T._debugRun('endless');
  r95.permanent = []; r95.limited = []; r95.env = []; r95.noEnvRoll = true;
  T.debugGrantBuff('C39');
  const info = T.ownedBuffs('endless').find((b) => b.id === 'C39');
  assert.match(info.progress, /\+5%/, '烙印存在时是存在值 +5%：' + info.progress);
  assert.match(info.progress, /损毁后升为 8%/, '损毁后应显示 8%（与实现一致）：' + info.progress);
  assert.ok(!/12%/.test(info.progress), '不该再显示旧的 12%：' + info.progress);

  /* ④ 环境「反弹」：数据上所有负面环境都带 noReflect（反弹不可达），文案也不该承诺反弹 */
  assert.equal(TD.ENDLESS_ENV.filter((e) => e.bad).every((e) => e.noReflect === true), true,
    '负面环境应当全部标记 noReflect');
  assert.ok(!/反弹/.test(TD.BUFF_BY_ID.N09.desc), '晴空护符文案不该写反弹：' + TD.BUFF_BY_ID.N09.desc);
  assert.ok(!/反弹/.test(TD.BUFF_BY_ID.C45.desc), '天象之眼文案不该写反弹：' + TD.BUFF_BY_ID.C45.desc);

  /* ⑤ 选取型强化被移除时，连带清掉它的加成（统一走 dropPickBoost） */
  S.setWS('weapon', 6, 5);
  S.setWS('skill', 8, 5);
  const run5 = T._debugRun('endless');
  assert.ok(T.addBuff(run5, 'C32').ok, '应当能拿到神兵淬炼');
  const wc = T.pickCandidatesOf('weapon');
  assert.ok(wc.length > 0, '应当有待选武器：' + JSON.stringify(wc));
  assert.ok(T.applyPickBuff('weapon', wc[0].id).ok, '选取武器应当成功');
  assert.ok(Object.keys(T._debugRun('endless').weaponBoost || {}).length > 0, 'weaponBoost 应当已登记');
  T.debugLoseBuff('C32');
  assert.equal(Object.keys(T._debugRun('endless').weaponBoost || {}).length, 0, '失去 C32 后 weaponBoost 应当清空');
  assert.ok(T.addBuff(T._debugRun('endless'), 'C33').ok, '应当能拿到秘技通神');
  const seen5 = T.pickCandidatesOf('skill').map((x) => x.id);
  assert.ok(seen5.length > 0, '应当有可选取的技能候选：' + seen5.join(','));
  assert.deepEqual(T.pickCandidatesOf('skill').map((x) => x.id), seen5, '再次获得后的候选也必须固定');
  assert.ok(T.applyPickBuff('skill', 8).ok, '选取技能应当成功');
  assert.ok(Object.keys(T._debugRun('endless').skillBoost || {}).length > 0, 'skillBoost 应当已登记');
  T.debugLoseBuff('C33');
  assert.equal(Object.keys(T._debugRun('endless').skillBoost || {}).length, 0, '失去 C33 后 skillBoost 应当清空');

  /* ⑥ 削敌生命上限：登记与取值共用 0.6 的上限，不再「存 0.8 用 0.6」 */
  const run6 = T._debugRun('endless');
  run6.enemyMaxHpDown = 0.75;
  T.debugGrantBuff('E07');                     // −10%：0.75 → 夹到上限
  assert.equal(T._debugRun('endless').enemyMaxHpDown, 0.6, '登记时就该夹到 0.6：' + T._debugRun('endless').enemyMaxHpDown);
  assert.ok(!/Math\.min\(0\.8, Number\(run\.enemyMaxHpDown\)/.test(src), '不该再出现存 0.8 的旧口径');

  /* ⑦ 环境触发概率的封顶层：第 15 层到 80%（常量与曲线一致） */
  assert.equal(TD.envChance(4), 0, '5 层前不触发');
  assert.ok(TD.envChance(14) < TD.ENV_CHANCE_CAP, '14 层还没封顶');
  assert.equal(TD.envChance(15), TD.ENV_CHANCE_CAP, '15 层封顶 80%');
  assert.equal(TD.ENV_CHANCE_CAP_LAYER, 15, '封顶层常量应当是 15');
  assert.ok(Math.abs(TD.ENV_CHANCE_START + (TD.ENV_CHANCE_CAP_LAYER - TD.ENV_START_LAYER + 1) * TD.ENV_CHANCE_STEP - TD.ENV_CHANCE_CAP) < 1e-9,
    '起点 + 每层步长 × 层数 应当等于封顶值');
});
