'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求9.0：无尽塔首页在「战后待选牌」状态下必须能渲染（openEndless 里不能有裸 mode）', () => {
  const c = setup();
  const T = c.Tower;
  const src = readSrc('js', 'tower-ui.js');
  const bodyOf = (head) => {
    const at = src.indexOf(head);
    assert.ok(at >= 0, '源码里应当有 ' + head);
    let k = src.indexOf('{', at), depth = 0, e = k;
    while (e < src.length) {
      const ch = src[e];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) break; }
      e++;
    }
    return src.slice(at, e + 1);
  };
  /* 曾经的事故：把 choiceCard 的 mode 参数写成裸 mode，而 openEndless() 作用域里没有 mode
   * → run.choices 一有值就 ReferenceError → 整屏渲染不出来，战斗结束回来卡在主界面、
   * 而且本局还没结束（再进无尽提示「本局尚未结束」）。 */
  const openEndless = bodyOf('function openEndless(');
  /* 去掉注释与**字符串字面量**再查：这条查的是「裸 mode 这个标识符」，
   * 而 `'story-mode'`（剧情/挑战模式开关的 action 名）只是字符串内容，不算引用。 */
  const code = openEndless.replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  assert.ok(!/\bmode\b/.test(code),
    'openEndless() 里不该出现裸 mode（它没有这个参数）：' + (code.match(/.{0,40}\bmode\b.{0,40}/) || [''])[0]);
  assert.match(openEndless, /choiceCard\(c, i, 'endless'\)/, '无尽首页的选牌口径应当写死 endless');
  /* openTower 里若有选牌，也必须用自己作用域里真实存在的 mode */
  const openTower = bodyOf('function openTower(');
  if (/choiceCard\(/.test(openTower)) {
    assert.ok(/function openTower\([^)]*\bmode\b/.test(openTower) || /choiceCard\([^)]*'tower'/.test(openTower),
      'openTower 里用 choiceCard 时必须传真实存在的 mode 或字面量 tower');
  }

  /* 运行时再确认一次：造出「战后待选牌」的状态，无尽首页能渲染出来 */
  c.State.newGame('endless-choice');
  const st = c.State.state(); st.level = 70; st.props[23] = 99999;
  for (let i = 1; i <= 36; i++) st.stages[i] = { npcIndex: 3, passed: true };
  T._debugSetLayer(9);
  try { if (T._debugRun('endless')) T.abandon('endless'); } catch (e) { /* 忽略 */ }
  assert.ok(T.startEndlessRun().ok);
  T._debugSetEndlessLayer(6);
  const run = T._debugRun('endless');
  run.permanent = []; run.limited = []; run.idx = 2; run.phase = null; run.choices = null;
  /* 打到本层第 3 场：战利品结算会给 run.choices（也就是界面要渲染选牌的那一刻） */
  const nx = T.nextBattle('endless');
  assert.ok(nx.ok, '应当能开战：' + nx.msg);
  const me = c.State.genAI(70, '', { levelJitter: 0 });
  me.maxHp = me.hp; nx.adjustMe(me);
  T.reportBattle('endless', nx.token, true, Math.round(me.hp * 0.8), Math.round(me.maxHp));
  const after = T._debugRun('endless');
  assert.ok(after && after.choices && after.choices.length, '第 3 场胜利后应当有待选牌');
  assert.equal(T.endlessInfo().run.choices.length, after.choices.length, 'endlessInfo 也要把它带出来');
});

test('需求9.5：铸币（原名「重新挑战币」）改名彻底 + 无尽塔右上角标出本场数量', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower;
  const ui = readSrc('js', 'tower-ui.js');
  const data = readSrc('js', 'tower-data.js');
  const core = readSrc('js', 'tower.js');

  // 1) 面向玩家的**字符串字面量**里不该再出现旧名字（注释里保留「原名…」的说明不算）
  const literal = /(['"`])(?:(?!\1)[^\n])*?(重新挑战币|重挑币)(?:(?!\1)[^\n])*?\1/;
  for (const [name, src] of [['tower-ui.js', ui], ['tower-data.js', data], ['tower.js', core]]) {
    assert.ok(!literal.test(src), name + ' 里还有带旧名字的文案');
  }

  // 2) 新名字要出现在该出现的地方：HUD / 商店货架 / 商店购买提示 / 增益文案
  assert.match(ui, /name: '铸币'/, '无尽塔右上角应当有「铸币」这一项');
  assert.match(ui, /本场拥有 ' \+ tokens \+ ' 枚铸币/, 'HUD 悬停要写明本场拥有多少枚');
  assert.ok(ui.indexOf('<b>铸币</b>') > 0, '商店左下角货架应当叫「铸币」');
  assert.match(data, /desc: '立即获得 1 枚铸币'/, 'E09 文案要用铸币');
  assert.match(data, /desc: '立即获得 3 枚铸币'/, 'E10 文案要用铸币');

  // 3) HUD 里的数量 = 本场手上的铸币（失败回滚 / 退出折券都用它）
  const run = T._debugRun('endless');
  run.retryToken = 4;
  assert.equal(T.endlessInfo().run.retryToken, 4, 'endlessInfo 要能读出铸币数量');
  assert.equal(T.endlessInfo().run.ticketsOnExit, T.endlessInfo().run.ticketsIfSettle + 4,
    '退出时铸币 1:1 折券仍要算进总额');
  // 商店售价与购买路径也还在（只是名字换了）
  assert.equal(TD.SHOP.retryPrice, 50, '铸币售价应当 50 试炼币');
  assert.equal(TD.BUFF_BY_ID.E09.mods.instantRetry, 1, '「重整旗鼓」给 1 枚铸币');
  assert.equal(TD.BUFF_BY_ID.E10.mods.instantRetry, 3, '「背水一战」给 3 枚铸币');
});

test('需求97：无尽塔 10 层起战斗给跳过键（策略与接线）', () => {
  const c = setup();
  const T = c.Tower;
  /* ① 策略：只有无尽塔、且到 10 层才允许跳过播放（2026-11 用户口径：由 20 层下调到 10 层） */
  assert.equal(T.skipPlaybackAllowed('endless', 9), false, '9 层还不给跳过');
  assert.equal(T.skipPlaybackAllowed('endless', 10), true, '10 层起给跳过');
  assert.equal(T.skipPlaybackAllowed('endless', 45), true, '更深层照给');
  assert.equal(T.skipPlaybackAllowed('tower', 30), false, '挑战塔不给（那里一场就是一层）');
  /* 「不传 / 传 null」= 走「读当前对局层数」的分支（setup 里当前是 10 层 → 给）。
   * 先压回第 1 层验证保守口径，再抬回 10。 */
  T._debugSetEndlessLayer(1);
  assert.equal(T.skipPlaybackAllowed('endless', null), false, 'null 时读当前对局层（第 1 层）→ 不给');
  assert.equal(T.skipPlaybackAllowed('endless', 'abc'), false, '脏值也不该放行');
  assert.equal(T.skipPlaybackAllowed('endless'), false, '不传层数时读当前对局的层（这里第 1 层）');
  T._debugSetEndlessLayer(10);
  assert.equal(T.skipPlaybackAllowed('endless'), true, '不传层数时应当读当前层（10）');
  assert.equal(T.skipPlaybackAllowed('endless', T._debugRun('endless').layer), true, '显式传当前层也一致');
  assert.equal(c.TowerData.ENDLESS_SKIP_LAYER, 10, '起始层常量应当是 10');
  assert.equal(c.TowerData.ENDLESS_DEEP_LAYER, 30, '敌人深度曲线仍是 30 层起（两件事不要混用）');

  /* ② 双键布局原本对着 js/battle.js 的 `Battle._cornerLayout` 断言；现代战斗已退役
   * （2026-11-10 移到 reference/retired/），经典战斗的键位改由显示层回归与实机观察守。
   * 这里只保留「经典战斗真的有倍速键」这一条源码口径。 */
  const fightSrc = readSrc('js', 'ssfight', 'ui-fight.js');
  assert.match(fightSrc, /function addSpeedKey\(/, '经典战斗要有倍速键');
  /* ③ 接线：tower-ui 必须用这个策略决定 allowSkip（跳过键与倍速键共存） */
  const uiSrc = readSrc('js', 'tower-ui.js');
  assert.match(uiSrc, /const skipAllowed = Tower\.skipPlaybackAllowed\(mode, layerNow\)/,
    'tower-ui 应当用 Tower.skipPlaybackAllowed 决定是否给跳过键');
  assert.match(uiSrc, /allowSkip: skipAllowed, speedToggle: true/,
    '两座塔都要保留倍速键，无尽塔 20 层起同时允许跳过');
});

test('需求134：新增传奇·限次 2「假如我直接赢」—— 开战即判胜，且不随重复获得降权', () => {
  const c = setup();
  const TD = c.TowerData, T = c.Tower, S = c.State;
  const b = TD.BUFF_BY_ID.E17;
  assert.ok(b, '应当有「假如我直接赢」（E17）');
  assert.equal(b.name, '假如我直接赢');
  assert.equal(b.rarity, 3, '用户口径：传奇');
  assert.equal(b.kind, 'limited');
  assert.equal(b.uses, 2, '用户口径：限次 2（第十九批由 3 下调）');
  assert.equal(b.mods.openKill, 1, '效果键是 openKill');
  for (const t of ['endless', 'battle', 'limited', 'nextBattle', 'shop']) {
    assert.ok(TD.hasTag(b, t), 'E17 应当带标签 ' + t + '：' + JSON.stringify(b.tags));
  }
  assert.ok(!TD.hasTag(b, 'tower'), '无尽塔专属（挑战塔不放这条机制）');
  /* 用户口径：**不设重复获得时降权** —— 不写 repeatWeight / weightDivBy。
   * （没写 pityWeight 也没关系：保底池缺省权重就是 1，见 tower.js 的 pityWeightOf。） */
  assert.equal(b.mods.repeatWeight, undefined, '不能有 repeatWeight');
  assert.equal(b.mods.weightDivBy, undefined, '不能有 weightDivBy');
  assert.ok(TD.endlessPool.some((x) => x.id === 'E17'), '进无尽场间池');
  assert.ok(TD.shopPool.some((x) => x.id === 'E17'), '试炼商店能卖');
  assert.ok(TD.mintPool.some((x) => x.id === 'E17'), '铸币商店也能卖');

  /* 真实路径：拿牌 → nextBattle → adjustMe（Main.startBattle 就是这么做的）→ Sim.simulate */
  const run0 = T._debugRun('endless');
  run0.permanent = []; run0.limited = []; run0.choices = null; run0.phase = null;
  assert.ok(T.addBuff(run0, 'E17').ok, '应当拿得到');
  const nx = T.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应当能开战：' + ((nx && nx.msg) || ''));
  const me = S.genAI(70, '', { levelJitter: 0 });
  me.maxHp = me.hp;
  nx.adjustMe(me);
  assert.equal(me.mods.openKill, 1, '本场修正里必须带上 openKill');
  const res = c.Sim.simulate(me, nx.foe);
  assert.equal(res.winner, 0, '应当直接判我方胜');
  assert.equal(res.rounds.length, 1, '只结算一条「开局清零」事件：' + res.rounds.length);
  assert.equal(res.rounds[0].noteText, '假如我直接赢', '回放飘字');
  assert.ok(res.rounds[0].dmg >= 1, '飘字要有实际伤害数值：' + res.rounds[0].dmg);
  assert.equal(res.rounds[res.rounds.length - 1].hpAfter[1], 0, '敌方生命应当归零');

  /* 限次 2：前两场都带 openKill，第三场就没了 */
  let openKillBattles = 0;
  for (let i = 0; i < 3; i++) {
    const r = T._debugRun('endless');
    if (!r) break;
    if (r.choices) r.choices = null;
    if (r.phase) break;
    const n = i === 0 ? nx : T.nextBattle('endless');
    if (!n || n.ok === false) break;
    const m2 = S.genAI(70, '', { levelJitter: 0 });
    m2.maxHp = m2.hp;
    n.adjustMe(m2);
    if (m2.mods.openKill) openKillBattles++;
    T.reportBattle('endless', n.token, true, 1, null);
  }
  assert.equal(openKillBattles, 2, '限次 2 → 前两场都是秒杀场，第三场不该再有 openKill');
  assert.equal((T._debugRun('endless').limited || []).some((x) => x.id === 'E17'), false, '限次用完即走');

  /* 不降权：就算同时持有 2 份（模拟）权重也不变；对照组终焉烙印（C49）会按 0.88^(n−1) 衰减 */
  const run = T._debugRun('endless');
  run.limited = [{ id: 'E17', stacks: 1, uses: 2, on: true, uid: 1, at: 1 },
    { id: 'E17', stacks: 1, uses: 2, on: true, uid: 2, at: 2 }];
  assert.equal(T.buffWeightOf(run, 'E17'), 1, '持有 2 份时权重仍是 1（不降权）');
  run.limited = [{ id: 'C49', stacks: 1, uses: 1000, on: true, uid: 1, at: 1 },
    { id: 'C49', stacks: 1, uses: 1000, on: true, uid: 2, at: 2 },
    { id: 'C49', stacks: 1, uses: 1000, on: true, uid: 3, at: 3 }];
  assert.ok(T.buffWeightOf(run, 'C49') < 1, '对照：终焉烙印（C49）持有 3 份会降权：' + T.buffWeightOf(run, 'C49'));

  /* 调试台总览要能写出这条效果（buffEffectLines） */
  run.limited = [{ id: 'E17', stacks: 1, uses: 2, on: true, uid: 9, at: 9 }];
  const rep = T.debugBuffReport('endless');
  assert.ok(rep && rep.ok, '增益总览应当读得到');
  assert.ok(rep.effects.some((row) => /假如我直接赢/.test(row[0])), '效果清单里要有它：' + JSON.stringify(rep.effects));
});
