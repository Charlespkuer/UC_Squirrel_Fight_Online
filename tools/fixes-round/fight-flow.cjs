'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求86：时间回廊（E15）—— 下一场打完后从本层第 1 场重开（夹层）', () => {
  const c0 = setup();
  const TD = c0.TowerData;
  const e15 = TD.BUFF_BY_ID.E15;
  assert.ok(e15, '应当有时间回廊（E15）');
  assert.equal(e15.name, '时间回廊');
  assert.equal(e15.rarity, 3, '传奇稀有度');
  assert.equal(e15.kind, 'limited');
  assert.equal(e15.uses, 1, '限次 1');
  assert.equal(e15.mods.layerRestart, 1);
  for (const t of ['endless', 'battle', 'limited', 'nextBattle']) {
    assert.ok(TD.hasTag(e15, t), 'E15 应当带标签 ' + t + '：' + JSON.stringify(e15.tags));
  }
  assert.ok(!TD.hasTag(e15, 'shop'), '不上商店');
  assert.ok(!TD.hasTag(e15, 'tower'), '不进挑战塔');
  assert.ok(!TD.shopPool.some((b) => b.id === 'E15'), '不该进试炼商店货架');
  assert.ok(!TD.mintPool.some((b) => b.id === 'E15'), '也不该进铸币商店的货架 / 交换池');
  assert.ok(TD.endlessPool.some((b) => b.id === 'E15'), '要能作为战斗奖励 / 场间选择拿到');
  assert.ok(TD.ENDLESS_ONLY_MODS.indexOf('layerRestart') >= 0, 'layerRestart 要登记成无尽专属 mod');

  /** 开一局、摆到第 layer 层、可选先拿一张时间回廊。 */
  const fresh = (layer, grantE15) => {
    const c = setup();
    c.__rand(0.99);                       // 铸币商店 5% / 幻影回响都不触发
    c.Tower._debugSetEndlessLayer(layer);
    const r = c.Tower._debugRun('endless');
    r.env = []; r.choices = null; r.phase = null;
    if (grantE15) assert.ok(c.Tower.debugGrantBuff('E15').ok, '应当拿得到时间回廊');
    return c;
  };
  const winHere = (c) => {
    const r = c.Tower._debugRun('endless');
    if (r.choices) r.choices = null;
    const nx = c.Tower.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能开下一场：' + ((nx && nx.msg) || ''));
    return { nx, rw: c.Tower.reportBattle('endless', nx.token, true, 1500, 2000) };
  };

  /* A. 层中那场：打完从第 1 场重开 */
  {
    const c = fresh(7, true);
    const before = c.Tower._debugRun('endless');
    const names = c.Tower.planInfo('endless').map((p) => p.name).join('→');
    const coins0 = before.coins, score0 = before.score;
    const { rw } = winHere(c);
    const after = c.Tower._debugRun('endless');
    assert.ok(rw.layerRestart, '应当返回 layerRestart');
    assert.equal(rw.layerRestart.layer, 7);
    assert.equal(rw.layerRestart.battleNo, 1, '打完的是本层第 1 场');
    assert.equal(after.layer, 7, '层号不变（不推进）');
    assert.equal(after.idx, 0, '回到本层第 1 场');
    assert.equal(after.choices, null, '层内选择清空');
    assert.equal(after.phase, null, '不进商店 / 结算点');
    assert.equal(c.Tower.planInfo('endless').map((p) => p.name).join('→'), names,
      '敌人与顺序完全不变（层号没变 → 同一批、同一份缩放）');
    assert.equal(after.coins - coins0, TD.coinBattleBase(before.layer), '这一场的试炼币照常入账');
    const dScore = after.score - score0;
    assert.ok(dScore >= TD.SCORE.battle && dScore < TD.SCORE.layer,
      '只多这一场的分数（没有层通关 +' + TD.SCORE.layer + '）：' + dScore);
    assert.ok(!(after.limited || []).some((b) => b.id === 'E15'), '限次 1 → 用掉就没了');
    assert.equal(c.Tower.layerRestartPendingOf(), false);
    const nx2 = c.Tower.nextBattle('endless');
    assert.ok(nx2 && nx2.ok !== false, '重开之后应当能接着打：' + ((nx2 && nx2.msg) || ''));
    assert.equal(nx2.battleNo, 1, '依旧是本层第 1 场');
  }

  /* B. 本层最后一场：照样回到本层开头（不推进层数、不发层通关奖励） */
  {
    const c = fresh(7, true);
    const before = c.Tower._debugRun('endless');
    before.idx = before.plan.length - 1;             // 摆到「最后一场」之前
    /* 第 4 场可能抽到狂战松鼠（算精英，需求130）：那一场照常按**精英倍率**多拿。
     * 这里要验的是「没发层通关的 COINS.layer」，不是「一定只有基础那一点」。 */
    const last = before.plan[before.plan.length - 1];
    const lastIsElite = !!(last && last.kind === 'warlord');       // 第 7 层非 x5，只有狂战松鼠算精英
    const layerBase = TD.coinBattleBase(before.layer);
    const wantCoins = lastIsElite ? Math.round(layerBase * TD.COINS.eliteMul) : layerBase;
    const layer0 = before.layer, coins0 = before.coins, score0 = before.score;
    const { rw } = winHere(c);
    const after = c.Tower._debugRun('endless');
    assert.ok(rw.layerRestart, '最后一场也要重开');
    assert.ok(!rw.layerComplete, '不算层通关');
    assert.equal(after.layer, layer0, '层数不推进（正常通关会 +1）');
    assert.equal(after.idx, 0, '回到第 1 场');
    assert.equal(after.finished, null, '不该留下「本层已通关」的快照');
    assert.ok(after.score - score0 < TD.SCORE.layer, '不发层通关分数：' + (after.score - score0));
    assert.equal(after.coins - coins0, wantCoins, '只发这一场的试炼币（不发 COINS.layer）');
    assert.equal(after.phase, null, '不进结算点 / 商店');
    assert.equal(after.bestLayer, before.bestLayer, '最深层数不因为这个 buff 抬高（没走 layerClear）');
  }

  /* C. 限次 1：第二次打完就正常往前走了 */
  {
    const c = fresh(7, true);
    winHere(c);                                       // 第一次：重开
    assert.equal(c.Tower._debugRun('endless').idx, 0);
    const { rw } = winHere(c);                        // 第二次：正常
    assert.ok(!rw.layerRestart, '限次 1，用掉之后不该再重开');
    assert.equal(c.Tower._debugRun('endless').idx, 1, '第二次是正常往前走一场');
  }

  /* D. 我方状态一律不回退 */
  {
    const c = fresh(7, true);
    assert.ok(c.Tower.debugGrantBuff('C02').ok, '永久增益');
    assert.ok(c.Tower.debugGrantBuff('E14').ok, '即时类（讨价还价的待兑现份数）');
    const r = c.Tower._debugRun('endless');
    r.coins = 321; r.retryToken = 7; r.score = 456;
    winHere(c);
    const after = c.Tower._debugRun('endless');
    assert.ok((after.permanent || []).some((b) => b.id === 'C02'), '永久增益不回退');
    assert.equal(c.Tower.shopHalfPendingOf(), 1, '即时类的登记也不回退');
    assert.equal(after.retryToken, 7, '铸币不回退');
    assert.equal(after.coins, 321 + TD.coinBattleBase(after.layer), '试炼币只加这一场，不倒扣');
    assert.ok(after.score >= 456 + TD.SCORE.battle, '分数只加不减：' + after.score);
    assert.ok(after.hpAbs > 0, '血量按这一场打完的真实值写回（不清零、不回满）');
  }

  /* E. 同场也挂着 E01「立即进货」：两件事都照做（本层重开 + 店照开，店关掉后从第 1 场继续） */
  {
    const c = fresh(7, true);
    assert.ok(c.Tower.debugGrantBuff('E01').ok, '再拿一张立即进货');
    const { rw } = winHere(c);
    assert.ok(rw.layerRestart, '本层应当重开');
    assert.equal(rw.postBattleShop, true, 'E01 的店也要开（限次已经扣掉了）');
    const after = c.Tower._debugRun('endless');
    assert.equal(after.idx, 0, '层内进度回到第 1 场');
    assert.equal(after.phase, 'shop');
    assert.ok(after.shop && after.shop.postBattle === true);
    assert.ok(c.Tower.closeShop().ok, '关掉店');
    assert.equal(c.Tower._debugRun('endless').idx, 0, '关店之后就是从第 1 场继续');
    const nx = c.Tower.nextBattle('endless');
    assert.ok(nx && nx.ok !== false, '应当能直接开第 1 场：' + ((nx && nx.msg) || ''));
    assert.equal(nx.battleNo, 1);
  }

  /* F. 界面接线：必须给玩家一个「本层重开了」的说明 */
  {
    const uiSrc = readSrc('js', 'tower-ui.js');
    assert.ok(/rw\.layerRestart/.test(uiSrc), '界面要处理 layerRestart');
    assert.ok(/时间回廊/.test(uiSrc), '弹窗标题应当是「时间回廊」');
    const at = uiSrc.indexOf('if (rw.layerRestart)');
    assert.ok(at > 0, '找不到 layerRestart 分支');
    const body = uiSrc.slice(at, at + 700);
    assert.ok(/回到本层开头|本层重新开始/.test(body), '要写清「本层重新开始」：' + body.slice(0, 160));
  }

  /* G. 调试开关 _debugSetNoFlowBuffs：关 → 场间选择里能摇到 E01/E15；开 → 一定摇不到
   *（tools 里几个「数场次 / 看商店节奏」的用例都靠它，所以它自己也要有守卫）。 */
  {
    const collect = (flag, want) => {
      const c = setup();
      c.Tower._debugSetNoFlowBuffs(flag);
      c.Tower._debugSetEndlessLayer(1);
      const seen = new Set();
      let guard = 0;
      while (seen.size < want && guard++ < want * 6) {
        const r = c.Tower._debugRun('endless');
        if (!r) break;
        if (r.choices) { for (const ch of r.choices) seen.add(ch.id); r.choices = null; continue; }   // 只看池子，不真的选
        if (r.phase === 'shop') { c.Tower.closeShop(); if (c.Tower._debugRun('endless').phase === 'checkpoint') c.Tower.continueEndless(); continue; }
        if (r.phase === 'checkpoint') { c.Tower.continueEndless(); continue; }
        if (r.phase === 'sacrifice') { c.Tower.sacrificePerm('C01'); continue; }   // 没有永久增益 → 会自己跳过
        /* 渴血之剑的必选窗会拦住 nextBattle：这里只为推进抽池，献掉第一件 / 增强活性即可。 */
        if (r.bladeSacrificePending) {
          const cand = c.Tower.bladeSacrificeCandidates().list[0];
          c.Tower.sacrificeBlade(cand ? cand.ref : null);
          continue;
        }
        if (r.bladeEventPending) { c.Tower.resolveBladeEvent('enhance'); continue; }
        const nx = c.Tower.nextBattle('endless');
        if (!nx || nx.ok === false) break;
        c.Tower.reportBattle('endless', nx.token, true, 1500, 2000);
      }
      return seen;
    };
    const nodes = 120;                                  // 每层 1 个选择节点 → 120 层足够稳定地抽到这两张牌
    const off = collect(false, nodes);
    assert.ok(off.has('E01') || off.has('E15'),
      '关掉开关时 E01 / E15 应当能从场间选择里摇到（这本来就是它们的获取途径）：' +
      ['E01', 'E15'].filter((id) => off.has(id)).join(',') + ' / 抽了 ' + off.size + ' 张');
    const on = collect(true, nodes);
    const leak = ['E01', 'E15', 'E16'].filter((id) => on.has(id));
    assert.equal(leak.length, 0, '打开开关之后这三张牌不该再进选择池：' + leak.join(','));
  }
});

test('需求6：限次 buff 每场都扣（含整层最后一场）', () => {
  const c = setup();
  c.Tower._debugSetEndlessLayer(3);
  const run = c.Tower._debugRun('endless');
  const len = run.plan.length;
  run.limited = [{ id: 'G01', stacks: 1, uses: 10, on: true }];
  run.choices = null; run.phase = null;
  /* 直接写在 run 上（会被 normalizeRun 持久化）——比每轮调 _debugSetNoEnv 可靠，
   * 因为循环里的 continue 分支会跳过那一行。 */
  run.noEnvRoll = true; run.env = [];
  const uses = () => { const b = c.Tower._debugRun('endless').limited.find((x) => x.id === 'G01'); return b ? b.uses : 0; };
  let fought = 0;
  for (let g = 0; g < 10; g++) {
    const r = c.Tower._debugRun('endless');
    if (r.layer !== 3) break;
    r.env = [];   // noEnvRoll 已在上面写成持久开关
    if (r.choices) {
      const p = c.Tower.pickChoice('endless', 0, null);
      if (p && !p.ok && p.needsReplace) {
        const owned = (r.permanent || [])[0];
        c.Tower.pickChoice('endless', 0, owned ? owned.id : null);
      }
      continue;
    }
    if (r.phase) break;
    const nx = c.Tower.nextBattle('endless');
    if (!nx || nx.ok === false) break;
    const a = c.Tower._debugRun('endless');
    const rb = c.Tower.reportBattle('endless', a.attempt, true, 1, null);
    fought++;
    assert.equal(uses(), 10 - fought, '打完第 ' + fought + ' 场后应当剩 ' + (10 - fought) + '，实测 ' + uses());
    /* 幻影回响必须被 noEnvRoll 关掉：它会把 idx 回退一格重复同一场，
     * 让「本层应当打 N 场」的计数偏少（这条断言就是来钉住它的）。 */
    assert.ok(!(rb && rb.repeat), '第 ' + fought + ' 场后不该触发幻影回响：' + JSON.stringify(rb && rb.repeat));
  }
  assert.equal(fought, len, '本层应当打 ' + len + ' 场，实测 ' + fought);
  assert.equal(uses(), 10 - len, '整层打完后应当正好扣掉 ' + len + ' 点');
});
