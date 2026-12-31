'use strict';

const { test, assert, readSrc, setup, PLAYER, foeOf } = require('./helpers.cjs');

test('需求3：元素术鼠 只放真实存在的技能，且来点松果同回合只触发一次', () => {
  const c = setup();
  const el = c.TowerData.SQUIRREL_BY_ID.elemental;
  for (const s of el.skills) {
    assert.ok(c.TowerData.BUFFS && true);
    // 技能必须真是存在的技能（原版字典里 20/22 是空 id）
    assert.ok(String(s.id) === '12' || String(s.id) === '17', '元素术鼠 只该带真实实现的技能，实测 ' + s.id);
  }
  assert.ok(Array.isArray(el.castable) && el.castable.length >= 1, '元素术鼠 应当声明 castable');

  const foe = foeOf(c, 'elemental', 'squirrel');
  assert.equal((foe.skills || []).map((s) => Number(s.id)).join(','), el.skills.map((s) => s.id).join(','),
    '敌人身上的技能应当与数据一致：' + JSON.stringify(foe.skills));

  // 实战：200 场里，松果不能背靠背触发；技能 12 要真的出现
  c.__seed(4242);
  let backToBack = 0, snack = 0, fist = 0;
  for (let i = 0; i < 200; i++) {
    const sim = c.Sim.simulate(PLAYER(), JSON.parse(JSON.stringify(foe)));
    const mine = sim.rounds.filter((x) => x.attacker === 1);
    let last = -2;
    for (let k = 0; k < mine.length; k++) {
      if (mine[k].id === 17) { if (k === last + 1) backToBack++; last = k; snack++; }
      if (mine[k].id === 12) fist++;
    }
  }
  assert.equal(backToBack, 0, '同回合内不该连续触发松果（实测 ' + backToBack + ' 次）');
  assert.ok(snack > 0, '松果应当偶尔出现');
  /* 2026-10 用户口径：二次及以后权重改为 1，不再限制「每场最多一次」；
   * 仍必须满足「同回合不背靠背」。 */
  assert.ok(fist > 0, '野球拳（12）应当真的放出来（实测 ' + fist + ' 次）');
});

test('需求5：x10 层只有最后一个敌人穿狂战套', () => {
  const c = setup();
  c.Tower._debugSetEndlessLayer(10);
  const run = c.Tower._debugRun('endless');
  /* 第 10 层是**普通**的 x0 层（三侠 ×3 + 首领 + 守关，5 场）——
   * 「觐见魔王」三连战只在**整百层**（100 / 200 / 300…）触发（用户口径）。 */
  const seen = [];
  const choiceBefore = [];      // 记录「第几场之前」给了场间多选一
  /* 环境里的「幻影回响」会在战后按概率追加一场 —— 这条测试只数「本层计划内的 3 场」（x0 层现在是觐见魔王三连战），
   * 所以直接关掉环境抽取（比每轮清 env 更可靠：reportBattle 里还会再摇一次）。 */
  run.noEnvRoll = true; run.env = [];
  for (let g = 0; g < 12; g++) {
    const r = c.Tower._debugRun('endless');
    r.env = [];
    if (r.layer !== 10) break;
    if (r.choices) {
      choiceBefore.push(r.idx + 1);              // 下一场就是「第 idx+1 场」
      /* 永久格子满了时 pickChoice 会返回 needsReplace 且**不消耗** choices ——
       * 必须补一个替换目标，否则循环会原地打转（表现为「本层只打了 N 场」，实测偶发）。
       * 替换目标要挑**占位**的那一个：换掉被虚空铭文附魔（不占位）的会被拒绝，
       * 于是循环空转、12 次预算被耗尽 —— 这就是那条偶发失败的真正原因。 */
      const p = c.Tower.pickChoice('endless', 0, null);
      if (p && !p.ok && p.needsReplace) {
        const free = r.slotFreeIds || [];
        const owned = (r.permanent || []).find((b) => free.indexOf(b.id) < 0) || (r.permanent || [])[0];
        c.Tower.pickChoice('endless', 0, owned ? owned.id : null);
      }
      continue;
    }
    if (r.phase) break;
    const nx = c.Tower.nextBattle('endless');
    if (!nx || nx.ok === false) break;
    seen.push({ name: nx.foe.name, elite: nx.elite, wears: (nx.foe.wears || []).map((w) => w.id) });
    const a = c.Tower._debugRun('endless');
    c.Tower.reportBattle('endless', a.attempt, true, 1, null);
    /* reportBattle 里的 rollEnvAfterBattle 可能又摇出「幻影回响」，
     * 对下一场来说环境仍然是「干净」的 —— 再清一次。 */
    const after = c.Tower._debugRun('endless');
    if (after) after.env = [];
  }
  assert.equal(seen.length, 5, '应当打完 5 场，实测 ' + seen.length);
  /* 修 bug 回归：三选一的触发点原来写成 `won === 3 || (won === 4 && len === 5)`，
   * `won === 3` 没看 len —— 5 场层会在打完第 4 场后挂上 choices，
   * 下一轮直接结算层完成，**第 5 场的塔顶 boss 被整个跳过**。
   * 10~50 层保持原结构：第 4 场随机 boss，第 5 场塔顶狂战松鼠。 */
  assert.equal(seen[4].name.indexOf('狂战松鼠'), 0, '第 5 场必须是塔顶 boss，实测 ' + seen[4].name);
  assert.equal(seen[4].elite, true, '塔顶 boss 应当是精英');
  const berserk = [201, 202, 203, 204];
  for (let i = 0; i < 4; i++) {
    const hit = seen[i].wears.filter((id) => berserk.includes(id));
    assert.equal(hit.length, 0, '第 ' + (i + 1) + ' 场（' + seen[i].name + '）不该穿狂战套：' + JSON.stringify(seen[i].wears));
  }
  const lastHit = seen[4].wears.filter((id) => berserk.includes(id));
  assert.equal(lastHit.length, 4, '最后一场应当整套狂战：' + JSON.stringify(seen[4].wears));
  assert.deepEqual(choiceBefore, [4, 5],
    '第 10 层应当在第 4 场前与第 5 场前各给一次多选一，实测 ' + JSON.stringify(choiceBefore));
});

test('需求19：投掷宗师只掌握投掷类武器', () => {
  const c = setup();
  const TD = c.TowerData;
  const t = TD.SQUIRREL_BY_ID.thrower;
  assert.ok(t, '应当有投掷宗师');
  assert.ok(t.weapons.length >= 1, '应当带武器');
  for (const w of t.weapons) {
    const base = c.GameDict ? null : null;
    const kind = (c.weaponsMap && c.weaponsMap.getValue(w.id) || {}).type;
    assert.equal(kind, '投掷', '武器 id' + w.id + ' 应当是投掷类，实测 ' + kind);
  }
  // 实战里也只用到这两件
  const run = c.Tower._debugRun('endless');
  run.plan = [{ kind: 'squirrel', id: 'thrower' }, { kind: 'hero', anim: 'tl' }];
  run.idx = 0; run.env = [];
  const nx = c.Tower.nextBattle('endless');
  const ids = nx.foe.weapons.map((w) => w.id);
  for (const id of ids) {
    const kind = (c.weaponsMap && c.weaponsMap.getValue(id) || {}).type;
    assert.equal(kind, '投掷', '实战带的武器 id' + id + ' 也必须是投掷类');
  }
});

test('需求39：反击不可被闪避，也不消耗先机预判', () => {
  const c = setup();
  const Sim = c.Sim, TD = c.TowerData;
  assert.equal(TD.BUFF_BY_ID.C38.mods.firstDodge, 1, '先机预判改为首次攻击必闪');
  assert.equal(TD.BUFF_BY_ID.C38.mods.firstDodgeFreeTurn, 1, '先机预判保留立即行动');
  assert.equal(TD.BUFF_BY_ID.C56.mods.firstHitZero, 1, '风影身法改为首次受伤归零');
  const mk = (o) => Object.assign({ name: 'X', level: 50, power: 100, agility: 50, speed: 50,
    hp: 6000, maxHp: 6000, weapons: [], skills: [], effects: {},
    baseStats: { power: 100, agility: 50, speed: 50 } }, o);
  /* 场景：我方带「先机预判」且必中；敌方先手、威力压到 1（它的反击算出来是 0 伤害，
   * 不会触发首次闪避），于是我方的必闪只能被敌方**主动普攻**消耗。 */
  let seen = 0;
  for (let t = 0; t < 60; t++) {
    const hero = mk({ name: '我方', speed: 100, agility: 1, power: 200, hp: 30000, maxHp: 30000,
      mods: { firstDodge: 1, firstDodgeFreeTurn: 1, mustHitAll: 1 } });
    const foe = mk({ name: '敌方', speed: 200, agility: 1, power: 1, hp: 30000000, maxHp: 30000000 });
    foe.baseStats.power = 1;
    const res = Sim.simulate(hero, foe);
    const dodged = (res.rounds || []).filter((r) => r.firstDodge);
    assert.equal(dodged.length, 1, '整场应当恰好必闪一次，实测 ' + dodged.length);
    /* 语义：被标记必闪的那一回合，**敌方那次攻击**没有造成伤害。
     * 不能直接断言 `!dodged[0].dmg` —— 触发必闪的那一回合可能是我方行动（反击已完成必闪），
     * 那一回合我方造成的伤害照旧存在。 */
    assert.ok(dodged[0].firstDodge === true, '该回合应当带必闪标记');
    assert.ok(dodged[0].firstDodgeFreeTurn === true, '先机预判还要给我方一次额外行动');
    assert.ok(!dodged.some((r) => r.firstDodge && r.attacker === 1 && r.dmg > 0),
      '被闪避的敌方攻击不该同时有伤害');
    seen++;
  }
  assert.equal(seen, 60, '样本应当跑满');
  /* 反向确认：**反击不能**被先机预判 / 风影身法吃掉（用户 2026-10-29 口径：
   * 「我不希望反击可以被闪避」）。源码上反击走 noDodge / noReflect 的专用分支。 */
  const src = readSrc('js', 'sim.js');
  assert.ok(!/if \(counter\.firstDodge\) \{/.test(src),
    '反击不再把先机预判的必闪标记带进主回合');
  assert.ok(/applyDamage\(def, att, raw, counter, \{ noDodge: true, noReflect: true/.test(src),
    '反击要显式禁用闪避判定与反伤回弹');
});
