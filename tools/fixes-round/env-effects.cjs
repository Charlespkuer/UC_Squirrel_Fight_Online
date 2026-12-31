'use strict';

const { test, assert, setup, foeOf } = require('./helpers.cjs');

test('需求51：天象之眼应当剥夺敌方吃到的正向环境（但不剥夺我方那一份）', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const mk = () => ({ name: 'p', level: 70, power: 200, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 200, agility: 120, speed: 120 }, weapons: [], skills: [], wears: [], effects: {}, masterLevel: 0 });
  /* 起一局、装指定永久增益、挂上指定环境，返回双方的面板。 */
  const scene = (ids, envs) => {
    S.newGame('envshield' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = []; r.limited = []; r.slotFreeIds = [];
    for (const id of ids) T.addBuff(T._debugRun('endless'), id);
    const rr = T._debugRun('endless');
    rr.env = envs; rr.choices = null; rr.phase = null;
    const nx = T.nextBattle('endless');
    const me = mk(); nx.adjustMe(me);
    return { me: me, foe: nx.foe };
  };
  const DUSK = [{ id: 'dusk', left: 5, values: { bothLifestealPct: 0.15 } }];
  const THORNS = [{ id: 'thorns', left: 5, values: { thornsPct: 0.15 } }];

  /* 前置：C45 同时带 envIgnore 与 envDenyGood —— 「无视环境」只该针对**负面**环境，
   * 否则会把我方自己的正向环境（血色黄昏的吸血）也一起无视掉。 */
  const c45 = TD.BUFF_BY_ID.C45;
  assert.equal(c45.mods.envDenyGood, 1, 'C45 应当带 envDenyGood');
  assert.equal(c45.mods.envIgnore, 1, 'C45 也带 envIgnore（只针对负面环境）');

  /* ① 血色黄昏是**正向**环境（双方吸血）：天象之眼应当剥夺敌方那份、我方保留 */
  const plain = scene([], DUSK);
  assert.equal(plain.me.mods.lifestealPct, 0.15, '无天象时我方该有吸血');
  assert.equal(plain.foe.mods.lifestealPct, 0.15, '无天象时敌方也该有吸血（双方环境）');
  const deny = scene(['C45'], DUSK);
  assert.equal(deny.me.mods.lifestealPct, 0.15,
    '天象之眼**不该剥夺我方**那一份吸血（这是需求点名的 bug）：' + JSON.stringify(deny.me.mods));
  assert.ok(!deny.foe.mods.lifestealPct,
    '天象之眼应当剥夺敌方吃到的正向环境（敌方不该有吸血）：' + JSON.stringify(deny.foe.mods));

  /* ② 负面环境现在一律**无效化**（不再反弹）——
   *    反弹会让荆棘/自愈/贪婪在敌人身上重生，等于没有剥夺。 */
  const bad = scene(['C45'], THORNS);
  assert.ok(!bad.foe.mods.thornsPct, '天象之眼应当把负面环境整个剥夺（不反弹）：' + JSON.stringify(bad.foe.mods));
  assert.ok(!bad.me.mods.thornsPct, '我方也不该吃到这条负面环境');

  /* ③ 「无视环境」（避风斗篷 N10 / 晴空护符 N09）的定位是
   *    **无视负面环境词缀** —— 所以它只屏蔽负面环境，正向环境照常生效。
   *    （这里顺带把这条口径钉住：envIgnore 不该误伤正向环境。） */
  const ignoreBad = scene(['N10'], THORNS);
  assert.ok(!ignoreBad.foe.mods.thornsPct, '避风斗篷下负面环境不该生效');
  assert.ok(!ignoreBad.me.mods.thornsPct, '避风斗篷下我方也不该吃到负面环境');
  const ignoreGood = scene(['N10'], DUSK);
  assert.equal(ignoreGood.me.mods.lifestealPct, 0.15,
    '避风斗篷不该屏蔽正向环境（我方吸血仍在）：' + JSON.stringify(ignoreGood.me.mods));

  /* ④ 没有天象之眼时，正向环境不能被自己弄丢（回归：envEffective 曾把它整条排除） */
  const noShield = scene([], DUSK);
  assert.equal(noShield.me.mods.lifestealPct, 0.15, '没有护盾类增益时我方吸血必须生效');
  T.abandon('endless');
});

test('需求58：天象之眼剥夺全部负面环境 / 虚空铭文可重复拾取', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const openRun = () => {
    S.newGame('r58' + Math.random());
    const st = S.state(); st.level = 70; st.props[23] = 99999;
    for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
    try { T.abandon('endless'); } catch (e) {}
    T.startEndlessRun();
    const r = T._debugRun('endless');
    r.permanent = []; r.limited = []; r.slotFreeIds = []; r.pickBuffIds = [];
    return r;
  };
  const mkMe = () => ({ name: 'p', level: 70, power: 300, agility: 120, speed: 120, maxHp: 5000, hp: 5000,
    baseStats: { power: 300, agility: 120, speed: 120 }, weapons: [{ id: 1, level: 5 }], skills: [],
    wears: [], effects: {}, masterLevel: 0 });
  const present = (v) => v != null && Number(v) !== 0;
  const envTrial = (envId, c45) => {
    openRun();
    if (c45) T.addBuff(T._debugRun('endless'), 'C45');
    const rr = T._debugRun('endless');
    rr.env = [{ id: envId, vals: null }];
    const nx = T.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能取到战斗');
    const me = mkMe();
    nx.adjustMe(me);
    return { foe: nx.foe.mods || {}, me: me.mods || {} };
  };

  /* ① 全部 8 条负面环境都必须被天象之眼**整个剥夺**（不再反弹） */
  const badList = TD.ENDLESS_ENV.filter((e) => e.bad);
  assert.equal(badList.length, 8, '负面环境应当有 8 条，实测 ' + badList.length);
  for (const e of badList) {
    assert.equal(e.noReflect, true, '负面环境 ' + e.id + '（' + e.name + '）应当标记 noReflect');
  }
  const KEYS = { thorns: 'thornsPct', regen: 'regenPct', lifesteal: 'lifestealPct', shell: 'shellPct',
    devour: 'devourPct', sun: 'critBonus', frost: 'speedMul', greed: 'maxHpMul' };
  for (const e of badList) {
    const k = KEYS[e.id];
    const off = envTrial(e.id, false), on = envTrial(e.id, true);
    assert.ok(present(off.foe[k]) || present(off.me[k]),
      e.id + '：没有天象之眼时应当生效（' + k + '）');
    assert.ok(!(present(on.foe[k]) || present(on.me[k])),
      e.id + '：有天象之眼时应当被完全剥夺，实测 敌=' + on.foe[k] + ' 我=' + on.me[k]);
  }
  /* 贪婪裂隙：被剥夺后连「试炼币奖励」也一并取消（否则等于白拿钱） */
  const coinMul = (c45) => {
    openRun();
    if (c45) T.addBuff(T._debugRun('endless'), 'C45');
    const rr = T._debugRun('endless');
    rr.env = [{ id: 'greed', vals: null }];
    const nx = T.nextBattle('endless');
    const me = mkMe();
    nx.adjustMe(me);
    return T._debugRun('endless').envCoinMul;
  };
  assert.ok(coinMul(false) > 1, '没有天象之眼时贪婪裂隙应当给试炼币加成：' + coinMul(false));
  assert.equal(coinMul(true), 1, '有天象之眼时贪婪裂隙的试炼币加成也该取消：' + coinMul(true));

  /* 正向环境（血色黄昏）：我方保留、敌方被剥夺 —— 别把这条修坏 */
  const dOff = envTrial('dusk', false), dOn = envTrial('dusk', true);
  assert.ok(present(dOff.me.lifestealPct) && present(dOff.foe.lifestealPct),
    '无天象时血色黄昏双方都吃：' + JSON.stringify(dOff));
  assert.ok(present(dOn.me.lifestealPct), '有天象时我方仍该吃血色黄昏：' + JSON.stringify(dOn.me));
  assert.ok(!present(dOn.foe.lifestealPct), '有天象时敌方不该吃血色黄昏：' + JSON.stringify(dOn.foe));

  /* ② 虚空铭文（C37）可重复拾取：第二、三次都要能正常落地 */
  const c37 = TD.BUFF_BY_ID.C37;
  assert.equal(TD.hasTag(c37, 'repeatable'), true, 'C37 应当可重复获得');
  openRun();
  T.addBuff(T._debugRun('endless'), 'C29');   // 供附魔的永久增益
  T.addBuff(T._debugRun('endless'), 'C27');
  const picks = [];
  for (let n = 0; n < 2; n++) {
    const res = T.addBuff(T._debugRun('endless'), 'C37');
    assert.ok(res.ok, '第 ' + (n + 1) + ' 次获取虚空铭文应当成功：' + JSON.stringify(res));
    const rr = T._debugRun('endless');
    assert.ok(rr.pendingPick && rr.pendingPick.kind === 'permBuff',
      '第 ' + (n + 1) + ' 次应当挂上待选永久增益：' + JSON.stringify(rr.pendingPick));
    const target = (rr.permanent || []).find((b) => !(rr.slotFreeIds || []).includes(b.id));
    assert.ok(target, '应当还有可附魔的永久增益');
    const pick = T.applyPickBuff('permBuff', target.id);
    assert.ok(pick.ok, '第 ' + (n + 1) + ' 次落地应当成功：' + JSON.stringify(pick));
    picks.push(target.id);
  }
  assert.equal(new Set(picks).size, 2, '两次应当附魔到不同的永久增益：' + picks.join(','));
  const fin = T._debugRun('endless');
  assert.equal((fin.slotFreeIds || []).length, 2, '两个永久增益都应当免占位：' + JSON.stringify(fin.slotFreeIds));
  /* 重复拾取不能再被「一局一次」闸门拒绝 */
  const third = T.addBuff(T._debugRun('endless'), 'C37');
  assert.ok(third.ok, '第三次获取也应当成功（可重复获得）：' + JSON.stringify(third));

  /* ③ 单次型的选取增益（C32/C33 是 unique，一局本就只会出现一次）不受影响 */
  openRun();
  assert.ok(T.addBuff(T._debugRun('endless'), 'C33').ok, '第一次秘技通神应当成功');
  const again = T.addBuff(T._debugRun('endless'), 'C33');
  assert.equal(again.ok, false, '非 repeatable 的选取增益仍应受「一局一次」限制：' + JSON.stringify(again));
  T.abandon('endless');
});

test('需求79：全技能树 boss 不再刷同一招 + castable 必须是 skills 的子集', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State, Sim = c.Sim;

  /* ① 数据一致性：castable 里的每个 id 必须真的在 skills 里 ——
   * 本轮 bug 就是「castable 声明了 skills 里没有的招」，sim 的 skillOrder 过滤后
   * 只剩一个主动技，整套循环塌缩成「幸运一击 ×N」。这条断言能直接拦住同类错误。 */
  const groups = [['squirrel', TD.SQUIRREL_BY_ID], ['trial', TD.TRIAL_BY_ID]];
  for (const [label, pool] of groups) {
    for (const [id, def] of Object.entries(pool || {})) {
      if (!Array.isArray(def.castable)) continue;
      const known = new Set((def.skills || []).map((s) => Number(s.id)));
      for (const cid of def.castable) {
        assert.ok(known.has(Number(cid)),
          label + ' ' + id + ' 的 castable (' + cid + ') 必须是 skills 的子集：skills=' + JSON.stringify([...known]));
      }
      assert.ok(def.castable.length >= 1, label + ' ' + id + ' 的 castable 不该为空');
    }
  }
  /* 苦修（全技能树）：**全部 20 个技能**、等级一律压到 2、循环覆盖全部主动技 */
  const monk = TD.SQUIRREL_BY_ID.monk;
  const ids = monk.skills.map((x) => Number(x.id)).sort((a, b) => a - b);
  assert.equal(ids.join(','), '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,23,24',
    '苦修应当字面意义上拥有全部 20 个技能，实测 ' + JSON.stringify(ids));
  for (const x of monk.skills) assert.ok(x.level <= 2, '技能等级都要很低：' + JSON.stringify(x));
  assert.equal(monk.castable.slice().sort((a, b) => a - b).join(','), '8,12,14,15,17,18,23',
    '循环要覆盖全部主动技，实测 ' + JSON.stringify(monk.castable));

  /* ② 实战：招式要轮着来（全部主动技都出现过）、不连放、技能占出手仍然很高 */
  const buildMonk = (layer) => {
    T._debugSetEndlessLayer(layer);
    const run = T._debugRun('endless');
    run.plan = [{ kind: 'squirrel', id: 'monk' }, { kind: 'hero', anim: 'tl' }];
    run.idx = 0; run.env = []; run.choices = null; run.phase = null;
    const nx = T.nextBattle('endless');
    assert.ok(nx.ok, '应当能造出苦修：' + nx.msg);
    return nx.foe;
  };
  const mkPlayer = (layer) => {
    const d = (TD.endlessDepthMul(layer) || 1) * 0.9;
    const m = S.genAI(70, '', { levelJitter: 0 });
    for (const k of ['power', 'agility', 'speed']) m[k] = Math.round(m[k] * d);
    m.maxHp = Math.round(m.hp * d); m.hp = m.maxHp;
    return m;
  };
  const foe = buildMonk(80);
  assert.equal((foe.castable || []).join(','), '8,12,14,15,17,18,23', '敌人身上要带上 castable：' + JSON.stringify(foe.castable));
  assert.equal((foe.skills || []).length, 20, '敌人身上要带全部 20 个技能：' + (foe.skills || []).length);
  const usedIds = new Set();
  let skillActs = 0, total = 0, backToBack = 0, prevId = null, damage = 0, battles = 0;
  for (let i = 0; i < 150; i++) {
    const res = Sim.simulate(foe, mkPlayer(80));
    battles++;
    prevId = null;                      // 只在同一场战斗内检查「连着放同一招」
    for (const r of (res.rounds || [])) {
      if (r.attacker !== 0) continue;
      damage += Number(r.dmg || 0);
      if (r.action !== 'skill' && r.action !== 'common') continue;
      total++;
      if (r.action === 'skill') {
        skillActs++;
        const sid = Number(r.id);
        usedIds.add(sid);
        if (sid === prevId) backToBack++;
        prevId = sid;
      } else prevId = null;
    }
  }
  const share = skillActs / Math.max(1, total);
  assert.ok(share >= 0.5, '它是技能流 boss，技能出手不该低于 50%，实测 ' + (share * 100).toFixed(1) + '%');
  assert.equal(backToBack, 0, '同一招不能连着放（技能冷却），实测 ' + backToBack + ' 次');
  /* 7 个主动技要真的都轮得到（150 场足够；小宇宙/松果是每场一次，所以看「至少出现过」） */
  for (const want of [8, 12, 14, 15, 17, 18, 23]) {
    assert.ok(usedIds.has(want), '技能 ' + want + ' 应当出现过，实测用过 ' + [...usedIds].join(','));
  }
  assert.ok(total / battles >= 3, '出手次数太少：' + (total / battles).toFixed(1));
  assert.ok(damage / battles > 0, '总伤害应当为正：' + Math.round(damage / battles));

  /* ③ 输出量级：与同层其它松鼠 boss 同档（不超过「最厚的那个」2 倍）——用同一参考玩家粗测 */
  const dps = (id) => {
    const f = foeOf(c, id, 'squirrel', 80);      // 复用测试里既有的造敌助手（会先清掉待结算的战斗）
    let sum = 0, n = 0;
    for (let i = 0; i < 40; i++) {
      const res = Sim.simulate(f, mkPlayer(80));
      let d = 0;
      for (const r of (res.rounds || [])) if (r.attacker === 0) d += Number(r.dmg || 0);
      sum += d; n++;
    }
    return sum / n;
  };
  const peers = ['scout', 'guard', 'frenzy', 'thrower', 'heavy', 'twinblade', 'bulwark']
    .map((id) => dps(id)).filter((v) => v != null);
  const monkDps = dps('monk');
  const maxPeer = Math.max(...peers);
  assert.ok(monkDps <= maxPeer * 2, '苦修的输出不该超过同层最强 boss 的 2 倍：' +
    Math.round(monkDps) + ' vs ' + Math.round(maxPeer));
});
