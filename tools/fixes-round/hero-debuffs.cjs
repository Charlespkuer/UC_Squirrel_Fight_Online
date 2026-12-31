'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求91：三侠削弱只「贯穿本层」—— 换层必须清掉（不再跨层保留或叠加）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  /* 数据口径：三条削弱都写着「本层」 */
  assert.equal(Object.keys(TD.HERO_DEBUFF).length, 3, '三位大侠各一条削弱');
  assert.match(String(TD.HERO_DEBUFF.xm.desc), /本层/, '熊猫的「压制」写明本层无法使用：' + TD.HERO_DEBUFF.xm.desc);
  assert.match(String(TD.HERO_DEBUFF.tl.desc), /上限/, '螳螂的重伤压上限：' + TD.HERO_DEBUFF.tl.desc);

  S.newGame('dbg' + Math.random());
  const st = S.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  /* 给玩家一把武器 + 一个技能：熊猫的「压制」是从玩家武技里抽一个来锁的，
   * 池子空了那条削弱就落不下来（测试里先把池子填上，三条削弱才都可能出现）。 */
  st.weapons = ['1:10']; st.skills = ['2:10'];
  T._debugSetLayer(9); T.startEndlessRun(); T._debugSetEndlessLayer(3);
  const mkMe = () => ({ name: 'p', level: 70, power: 1000, agility: 1000, speed: 1000, maxHp: 99999, hp: 99999,
    baseStats: { power: 1000, agility: 1000, speed: 1000 },
    /* 武器要写成 {id, level} 对象、技能写成 'id:level' 字符串 —— adjustMe 的「压制」是按对象字段过滤的，
     * 传字符串的话 Number(w.id) 是 NaN，锁不掉任何东西（测试会假绿）。 */
    weapons: (S.state().weapons || []).map((raw) => ({ id: Number(String(raw).split(':')[0]),
      level: Number(String(raw).split(':')[1]) || 1 })),
    skills: (S.state().skills || []).slice(),
    wears: [], effects: {}, masterLevel: 0 });
  const open = () => {
    const r = T._debugRun('endless');
    r.choices = null; r.phase = null; r.env = []; r.noEnvRoll = true;
    return T.nextBattle('endless');
  };
  const weaker = (a, b) => (a.maxHp < b.maxHp) || (a.power < b.power) || (a.agility < b.agility) ||
    (a.speed < b.speed) ||
    ((a.weapons || []).length + (a.skills || []).length) < ((b.weapons || []).length + (b.skills || []).length);

  /* ① 第 1 场一定是三侠之一：让它真放出大招 → 落一条削弱 */
  const nx1 = open();
  assert.equal(nx1.entry.kind, 'hero', '每层第 1 场是三侠：' + JSON.stringify(nx1.entry));
  const def1 = TD.HERO_DEBUFF[nx1.entry.anim];
  assert.ok(def1, '三侠要有削弱定义：' + nx1.entry.anim);
  /* 报告里的那一发大招必须**真的打中了**（dmg > 0）才会留下削弱 —— 见需求94。 */
  T.reportBattle('endless', nx1.token, true, 1000, 2000, { rounds: [{ attacker: 1, ultName: def1.ult, dmg: 800 }] });
  const run = T._debugRun('endless');
  assert.equal(run.debuffs.length, 1, '大招放出来后应当落一条削弱：' + JSON.stringify(run.debuffs));
  assert.equal(run.debuffs[0].from, nx1.entry.anim, '要标清是谁给的');
  assert.equal(run.debuffs[0].layer, 3, '要记下是哪一层吃的：' + run.debuffs[0].layer);
  const saved = run.debuffs.slice();

  /* ② 同一层里一直生效，并且真的在压制玩家（上限 / 属性 / 锁武技三选一） */
  const nx2 = open();
  assert.equal((nx2.debuffs || []).length, 1, '本层第二场仍然带着这条削弱');
  const meWith = mkMe(); nx2.adjustMe(meWith);
  const runW = T._debugRun('endless'); runW.debuffs = [];
  const meWithout = mkMe(); nx2.adjustMe(meWithout);
  runW.debuffs = saved.slice();          // 注意给副本：直接用 saved 会让后面新落的削弱也写进这份快照
  assert.ok(weaker(meWith, meWithout), '带削弱时应当明显更弱（上限 ' + meWith.maxHp + '/' + meWithout.maxHp +
    ' 力 ' + meWith.power + '/' + meWithout.power + ' 武技 ' +
    ((meWith.weapons || []).length + (meWith.skills || []).length) + '/' +
    ((meWithout.weapons || []).length + (meWithout.skills || []).length) + '）');
  /* 这一场也要结算掉，否则战斗令牌挂着、后面取不到下一场 */
  T.reportBattle('endless', nx2.token, true, 1000, 2000);

  /* ③ 把本层打完 → 换层 → 削弱必须清空（这就是用户报的 bug） */
  for (let i = 0; i < 8; i++) {
    const r = T._debugRun('endless');
    if (!r || r.layer !== 3) break;
    if (r.choices) { r.choices = null; continue; }
    if (r.phase === 'checkpoint') { T.continueEndless(); continue; }
    if (r.phase === 'shop') {
      T.closeShop();
      if (T._debugRun('endless') && T._debugRun('endless').phase === 'checkpoint') T.continueEndless();
      continue;
    }
    if (r.phase === 'sacrifice') { T.sacrificePerm('C01'); continue; }
    const nx = T.nextBattle('endless');
    if (!nx || nx.ok === false) break;
    const d = nx.entry && nx.entry.kind === 'hero' ? TD.HERO_DEBUFF[nx.entry.anim] : null;
    T.reportBattle('endless', nx.token, true, 1000, 2000, d ? { rounds: [{ ultName: d.ult, dmg: 800 }] } : undefined);
  }
  const after = T._debugRun('endless');
  assert.ok(after, '对局应当还在（第 4 层）');
  assert.equal(after.layer, 4, '本层打完应当换到第 4 层：' + after.layer);
  assert.equal(after.debuffs.length, 0, '换层之后三侠削弱必须清空：' + JSON.stringify(after.debuffs));

  /* ④ 新层的第一场不带任何旧削弱（而把旧条目硬塞回去仍然会生效 → 证明清空就是那个开关） */
  const nx4 = open();
  assert.equal((nx4.debuffs || []).length, 0, '新层的战斗不该再带旧削弱');
  const meClean = mkMe(); nx4.adjustMe(meClean);
  const run4 = T._debugRun('endless'); run4.debuffs = saved.slice();
  const meStale = mkMe(); nx4.adjustMe(meStale);
  run4.debuffs = [];
  assert.ok(weaker(meStale, meClean), '把旧条目塞回去仍然会压制玩家（说明清空确实解除了它）');
  T.reportBattle('endless', nx4.token, true, 1000, 2000);   // 结算掉这一场，免得令牌挂着

  /* ⑤ 同一层重开（E15 时间回廊）**不清**：那是「贯穿本层」的同一层 */
  assert.ok(T.debugGrantBuff('E15').ok, '拿一张时间回廊');
  T._debugRun('endless').debuffs = saved.slice();
  const nx5 = open();
  const rw5 = T.reportBattle('endless', nx5.token, true, 1000, 2000, { rounds: [] });
  assert.ok(rw5.layerRestart, '这一场应当触发「本层重开」：' + JSON.stringify(rw5.layerRestart));
  const restarted = T._debugRun('endless');
  assert.equal(restarted.layer, 4, '重开的是同一层，层号不变');
  assert.equal(restarted.idx, 0, '重开回到本层第 1 场');
  assert.equal(restarted.debuffs.length, 1, '同一层重开不该清掉削弱（贯穿本层）：' + JSON.stringify(restarted.debuffs));

  /* ⑥ 界面文案与实现口径一致 + advanceLayer 真的清了（源码口径，防止又被删掉） */
  const uiSrc = readSrc('js', 'tower-ui.js');
  assert.ok(/本层已被削弱/.test(uiSrc), '界面写的是「本层已被削弱」');
  const towerSrc = readSrc('js', 'tower.js');
  const at = towerSrc.indexOf('function advanceLayer(run, mode) {');
  assert.ok(at > 0, '找不到 advanceLayer');
  const body = towerSrc.slice(at, towerSrc.indexOf('\n  }', at));
  assert.ok(/run\.debuffs = \[\];/.test(body), 'advanceLayer 里必须清空 run.debuffs：' + body.slice(0, 200));
  const rat = towerSrc.indexOf('function restartLayer(run) {');
  const rbody = towerSrc.slice(rat, towerSrc.indexOf('\n  }', rat));
  assert.ok(!/run\.debuffs/.test(rbody), 'restartLayer（同层重开）不该清削弱：' + rbody.slice(0, 160));
});

test('需求94：三侠削弱按「大招实际命中次数」累加，数值浮动且各有本层上限', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  /* 玩家手上给两件武技：熊猫的「压制」要从这里抽两件来锁 */
  const st0 = S.state(); st0.weapons = ['1:10']; st0.skills = ['2:10'];

  /** 把这一层铺成 n 场同一位大侠（大招每场只放一次 → 每场最多命中 1 次）。 */
  const prep = (anim, n) => {
    const r = T._debugRun('endless');
    r.layer = 7; r.idx = 0;
    r.plan = Array.from({ length: n || 10 }, () => ({ kind: 'hero', anim: anim }));
    r.debuffs = []; r.choices = null; r.phase = null; r.env = []; r.noEnvRoll = true;
    return r;
  };
  const ult = (anim, extra) => Object.assign({ attacker: 1, ultName: TD.HERO_DEBUFF[anim].ult, dmg: 900 }, extra || {});
  const hit = (anim, rounds) => {
    const r0 = T._debugRun('endless');
    r0.choices = null; r0.phase = null; r0.env = []; r0.noEnvRoll = true;
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能开战：' + ((nx && nx.msg) || ''));
    assert.equal(nx.entry.anim, anim, '这一场应当对上 ' + anim + '：' + JSON.stringify(nx.entry));
    /* 不传 rounds 就是「这一场大招打中了」（默认给一条带伤害的大招事件） */
    return T.reportBattle('endless', nx.token, true, 1000, 2000, { rounds: rounds || [ult(anim)] });
  };
  const mine = (anim) => T._debugRun('endless').debuffs.filter((d) => d.from === anim);

  /* ① 数据：浮动区间与上限都挂在 HERO_DEBUFF 上 */
  assert.equal(JSON.stringify(TD.HERO_DEBUFF.tl.pctRange), JSON.stringify([0.03, 0.06]), '螳螂每次 3%~6%');
  assert.equal(TD.HERO_DEBUFF.tl.capPct, 0.15, '螳螂本层上限 15%');
  assert.equal(JSON.stringify(TD.HERO_DEBUFF.xh.pctRange), JSON.stringify([0.05, 0.10]), '仙鹤每次 5%~10%');
  assert.equal(TD.HERO_DEBUFF.xh.maxTimes, 3, '仙鹤本层最多 3 次');
  assert.equal(TD.HERO_DEBUFF.xm.maxTimes, 2, '熊猫本层最多锁 2 个');
  for (const k of ['tl', 'xh', 'xm']) {
    assert.match(TD.HERO_DEBUFF[k].desc, /大招命中/, '描述要写清是「大招命中」才生效：' + TD.HERO_DEBUFF[k].desc);
  }

  /* ② 只算**真的打到玩家**的那几次：闪避 / 弹反 / 装死 / 没造成伤害（护盾全吸、格挡到 0）都不算 */
  prep('tl');
  const dodged = hit('tl', [ult('tl', { dodge: true, dmg: 0 })]);
  assert.equal(mine('tl').length, 0, '被闪避的那次不算：' + JSON.stringify(mine('tl')));
  assert.ok(!dodged.debuff, '也不该给界面返回削弱');
  prep('tl');
  hit('tl', [ult('tl', { jueDui: true, reboundHurt: 300, dmg: 0 })]);
  assert.equal(mine('tl').length, 0, '被弹反（绝对防御反伤）的那次不算');
  prep('tl');
  hit('tl', [ult('tl', { fakeDie: true, dmg: 0 })]);
  assert.equal(mine('tl').length, 0, '被装死混过去的那次不算');
  prep('tl');
  hit('tl', [{ attacker: 1, ultName: '疾风镰刀舞' }]);            // 没写 dmg
  assert.equal(mine('tl').length, 0, '没有造成伤害（护盾全吸收 / 格挡到 0）的那次不算');
  prep('tl');
  hit('tl', [ult('tl', { dmg: 0 })]);
  assert.equal(mine('tl').length, 0, 'dmg = 0 同样不算');
  prep('tl');
  const one = hit('tl', [ult('tl')]);
  assert.ok(one.debuff, '真的打中了就该落一条：' + JSON.stringify(one.debuff));
  assert.equal(mine('tl').length, 1, '打中一次落一条');
  assert.equal(one.debuff.from, 'tl', '要标清来源');
  assert.equal(one.debuff.layer, 7, '要记下是哪一层吃的');

  /* ③ 螳螂：每次 3%~6% 浮动，**累计不超过 15%**（打满之后不再加） */
  prep('tl');
  for (let i = 0; i < 8; i++) hit('tl');
  const tl = mine('tl');
  assert.ok(tl.length >= 3 && tl.length <= 5, '3%~6% 一次、上限 15% → 条数应当在 3~5 之间：' + tl.length);
  for (let i = 0; i < tl.length; i++) {
    const d = tl[i];
    assert.equal(d.kind, 'maxHp', '螳螂削的是生命上限');
    assert.ok(d.pct >= 0.01 - 1e-9 && d.pct <= 0.06 + 1e-9,
      '每次命中不超过 6%（最后一条可能是「补足上限」的小额）：' + d.pct);
    if (i < tl.length - 1) {
      assert.ok(d.pct >= 0.03 - 1e-9, '除最后那条补足之外，每次命中都应当在 3%~6%：' + d.pct);
    }
  }
  assert.ok(new Set(tl.map((d) => d.pct.toFixed(6))).size > 1, '数值应当有浮动：' + JSON.stringify(tl.map((d) => d.pct)));
  const total = 1 - tl.reduce((a, d) => a * (1 - d.pct), 1);
  assert.ok(total <= 0.15 + 1e-9, '累计削减不得超过 15%：' + (total * 100).toFixed(2) + '%');
  assert.ok(total > 0.14, '打满 8 次之后应当已经吃满上限附近：' + (total * 100).toFixed(2) + '%');

  /* ④ 仙鹤：本层最多 3 次，每次随机一项属性 −5%~10% */
  prep('xh');
  for (let i = 0; i < 8; i++) hit('xh');
  const xh = mine('xh');
  assert.equal(xh.length, 3, '仙鹤本层最多 3 次：' + xh.length);
  for (const d of xh) {
    assert.equal(d.kind, 'stat');
    assert.ok(['power', 'agility', 'speed'].indexOf(d.stat) >= 0, '要落在某一项属性上：' + d.stat);
    assert.ok(d.pct >= 0.05 - 1e-9 && d.pct <= 0.10 + 1e-9, '每次 5%~10%：' + d.pct);
  }

  /* ⑤ 熊猫：本层最多锁 2 个，且不会重复锁同一件 */
  prep('xm');
  for (let i = 0; i < 8; i++) hit('xm');
  const xm = mine('xm');
  assert.equal(xm.length, 2, '熊猫本层最多锁 2 个：' + xm.length);
  const keys = xm.map((d) => d.what + ':' + d.id);
  assert.equal(new Set(keys).size, keys.length, '不能锁同一件两次：' + JSON.stringify(keys));
  /* 锁是真的生效：进下一场时那两件会从武技列表里消失 */
  {
    const r0 = T._debugRun('endless');
    r0.choices = null; r0.phase = null; r0.env = []; r0.noEnvRoll = true;
    const nx = T.nextBattle('endless');
    const mkMe = () => ({ name: 'p', level: 70, power: 1000, agility: 1000, speed: 1000, maxHp: 99999, hp: 99999,
      baseStats: { power: 1000, agility: 1000, speed: 1000 },
      weapons: [{ id: 1, level: 10 }], skills: ['2:10'], wears: [], effects: {}, masterLevel: 0 });
    const locked = mkMe(); nx.adjustMe(locked);
    const run = T._debugRun('endless'); const kept = run.debuffs; run.debuffs = [];
    const free = mkMe(); nx.adjustMe(free);
    run.debuffs = kept;
    const count = (m) => (m.weapons || []).length + (m.skills || []).length;
    assert.equal(count(free) - count(locked), 2, '应当正好被锁掉 2 件：' + count(free) + ' → ' + count(locked));
    T.reportBattle('endless', nx.token, true, 1000, 2000);
  }

  /* ⑥ 换层照旧清空（需求91 的口径不变） */
  assert.ok(mine('xm').length === 2, '换层前还在');
  T._debugSetEndlessLayer(8);
  assert.equal(T._debugRun('endless').debuffs.length, 0, '换层之后清空');
});
