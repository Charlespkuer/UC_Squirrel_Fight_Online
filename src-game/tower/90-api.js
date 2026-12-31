  function debugSetEndlessLayer(n) {
    const layer = Math.max(1, Math.floor(Number(n) || 1));
    const e = endless();
    if (!e.run) { const r = startEndlessRun(); if (!r.ok) return r; }
    e.run.layer = layer;
    // 必须和 advanceLayer 用同一组参数（salt + squirrelsOnly=true）重建，
    // 否则第 4 场的 boss 会和界面预告的不是同一只。
    e.run.plan = buildPlan(layer, e.run.salt, true);
    e.run.idx = 0;
    e.run.choices = null;
    e.run.phase = null;
    e.run.finished = null;

    e.run.debuffs = [];
    // 调试换层时只清本局待播状态，保留存档的剧情计数。
    clearRunStory('endless');
    e.run.x00stage = 0;

    e.run.x00PreNo = 0;

    delete e.run.patrolStoryAt;
    // 调试挪层：旧的剑事件 / 献祭窗不能跟着跳到新层；到了 51/61… 则按正常规则重新排。
    delete e.run.bladeEventPending;
    delete e.run.bladeSacrificePending;
    maybeQueueBladeEvent(e.run);

    autoPlayStory(e.run);
    save();
    return { ok: true, layer };
  }
  window.Tower = {
    unlocked, endlessUnlocked, ENDLESS_UNLOCK_LEVEL, towerInfo, endlessInfo, preview, planInfo, ownedBuffs, bossPool, debugGrantBuff, debugLoseBuff, pickCandidates, applyPickBuff,

    setRunStory, clearRunStory, clearRunStoryHold, clearRunStoryPending, storySeen, markStorySeen, storyEnabled, setStoryEnabled,
    markShopStoryShown, setShopStoryPick,

    nextEntryStoryOf: () => nextEntryStory(endless().run),
    x00BeforeFirstOf: () => x00BeforeFirst(endless().run),

    autoPlayStory: (mode) => (mode === 'tower' ? null : autoPlayStory(endless().run)),

    storyPendingForBattle: (mode) => storyPendingForBattle(mode),

    takeMirrorReward, enterMirrorWorld, mirrorStacks: () => mirrorStacks(endless().run),
    mirrorPending: () => mirrorPickupPending(endless().run),

    canHaveEnvOf: (layer) => D().canHaveEnv(layer),
    canBrandLossOf: (layer) => D().canBrandLoss(layer),
    layerModsOnOf: (layer) => D().layerModsOn(layer),

    isBrandBuff, unbrokenBrandCount, breakAllBrands,

    activeInscriptionId,

    patrolTollCandidates, payPatrolToll, finishPatrolToll, patrolTollRows,

    buildFoeOf: (mode, layer, entry, salt, isLast) => buildFoe(mode, layer, entry, salt, isLast),
    isEliteEntryOf: (entry, layer, isLast) => isEliteEntry(entry, layer, isLast),

    isPureOpsBuffOf: (def) => isPureOpsBuff(def),

    deferPendingPick: () => parkStalePendingPick(),
    hasPickTargetsOf: (run, kind) => hasPickTargets(run || endless().run, kind),
    resolveDeferredPicksOf: (run) => resolveDeferredPicks(run),
    applyPatrolTollToFoeOf: (run, foe) => applyPatrolTollToFoe(run, foe),
    addShopSpendOf: (run, amount) => addShopSpend(run, amount),
    // 只读（界面/回归）：水晶铭文附魔后的消费门槛（100 → 75/张，见 enchCost）。
    // 界面必须用它显示，才能和 addShopSpend 的实际结算一致。
    enchCostOf: (value, enchMul) => enchCost(value, enchMul),

    sortForSell, sellListOf,
    heroEventInfo: () => { const ev = heroEventFor(endless().run); return ev ? cloneRun(ev) : null; }, resolveHeroEvent, setHeroAppearance,

    heroRunActive: () => isHeroRun(endless().run),
    // 闪避上限（与 Sim.rules.dodgeCap 同源）：面板显示与回归用。
    dodgeCapPct,
    coinTrainHero, heroBladeOf: (run) => heroBladeOf(run || endless().run),
    // 渴血之剑：界面 / 回归共用的只读快照与三个动作。
    bladeInfoOf: (run) => bladeInfoOf(run || endless().run),
    bladeSacrificeCandidates: (run) => bladeSacrificeCandidates(run || endless().run),
    sacrificeBlade, resolveBladeEvent,
    bladePendingOf: (run) => bladePendingOf(run || endless().run),
    startTowerRun, startEndlessRun, nextBattle, reportBattle, interruptBattle, abandon,
    towerBlackCards, settleBlackTowerRewards, endlessBlackCardLayer,
    // 界面无参调用时默认预览当前无尽塔对局。
    previewSettleTickets: (run) => previewSettleTickets(run || endless().run),
    // 联机版：服务端领奖 / 补发成功后回写本机保存的上局战报（只认同一局 id）。
    updateLastSummary,
    pickChoice, toggleLimited, toggleAllLimited, addBuff, applyInstant, openRestShop,
    shopState, buyShopSlot, buyRetryToken, buyShopHeal, rerollShop, sellBuff, closeShop, giveUp, claimShopEnterCoins,

    buyMintSlot, swapMintBuff, rerollMintShop, leaveMintShop,
    mintRollOf: (run, layer) => rollMintShop(run || endless().run, layer == null ? (run || endless().run || {}).layer : layer),
    mintSlotsOf: (run) => rollMintSlots(run || endless().run),
    mintSwapAllowedOf: (run) => swapAllowedOf(run || endless().run),
    mintSwapTargetOf: (run, id) => {
      const r = run || endless().run;
      const b = D().BUFF_BY_ID[id];
      return (r && b) ? rollSwapTarget(r, b) : null;
    },
    canRetry, retryBattle, declineRetry, isTowerBattleBuff, takeAchievementToasts,

    rollShopSlotsOf: (run, paid) => rollShopSlots(run || endless().run, paid),
    // 传入指定层号时，环境推进应以该层为准。
    rollEnvOf: (arg) => {
      const run = (arg && typeof arg === 'object') ? arg : { layer: Number(arg) || 1 };
      if (!Array.isArray(run.env)) run.env = [];
      rollEnvAfterBattle(run);
      return run.env;
    },

    poolFilterOf: (run, buff) => poolFilter(run || endless().run, buff),

    ownableOf: (run, buff) => ownable(run || endless().run, buff),
    // 只读（测试/文档）：这件永久增益「叠满后能不能另开一个背包栏位继续叠」。
    permanentRestackableOf: (buff) => permanentRestackable(buff),

    permUsedOf: (run) => permUsed(run || endless().run),
    permSlotsOf: (run) => permSlots(run || endless().run),
    stacksOf: (run, id) => stacksOf(run || endless().run, id),

    reviveInfoOf: (run) => reviveInfoOf(run || endless().run),

    buffWeightOf: (run, idOrBuff) => {
      const r = run || endless().run;
      const b = (idOrBuff && typeof idOrBuff === 'object') ? idOrBuff : D().BUFF_BY_ID[idOrBuff];
      return buffWeightOf(r, b);
    },

    buffDynamicPenaltyOf: (run, idOrBuff) => {
      const r = run || endless().run;
      const b = (idOrBuff && typeof idOrBuff === 'object') ? idOrBuff : D().BUFF_BY_ID[idOrBuff];
      return buffDynamicPenaltyOf(r, b);
    },

    limitedRerollPaidOf: () => limitedRerollPaid(),
    limitedGrantWeightsOf: (run) => limitedGrantWeights(run || endless().run)
      .map((x) => ({ id: x.buff.id, weight: x.weight })),
    limitedGrantWeightOf: (run, id) => limitedGrantWeightOf(run || endless().run, D().BUFF_BY_ID[id]),

    dynamicTierWeightsOf: (run, pool, baseTier) => {
      const r = run || (endless().run || tower().run || {});
      return dynamicTierWeights(baseTier || D().rawTierWeights(1, r), r, pool || D().endlessPool);
    },

    shopHalfPendingOf: (run) => Math.max(0, Math.floor(Number((run || endless().run || {}).shopHalfPending) || 0)),

    layerRestartPendingOf: (run) => hasActiveLayerRestart(run || endless().run),

    _debugNotePityRoll: (run, buff, hasLegendCandidate) => {
      const r = run || endless().run;
      notePityRoll(r, buff, hasLegendCandidate !== false);
      return legendPityOf(r);
    },
    // 调试/测试：直接摇一页试炼商店货架 / 一组战斗奖励选项（走真实抽取路径，含传奇保底）。
    _debugRollShopSlots: (run, paid) => rollShopSlots(run || endless().run, paid || 0),
    _debugRollChoices: (mode, run) => rollChoices(mode || 'endless', run || endless().run),
    // 调试/测试：走真实的「豪掷千金随机限次增益」抽取路径，返回抽到的 id（池空则 null）。
    _debugGrantRandomLimited: (run) => grantRandomLimited(run || endless().run),

    _debugFragileRollOf: (run, ref, pct) => {
      const r = run || endless().run;
      const hit = findRowRef(r, ref);
      if (!hit) return null;
      const broke = fragileRoll(r, hit.row, Math.max(0, Number(pct) || 0));
      return { id: hit.row.id, uid: hit.row.uid, seed: hit.row.fragileSeed, broke: broke };
    },

    rowGrowOf: (run, ref) => {
      const hit = findRowRef(run || endless().run, ref);
      return hit ? cleanGrowObj(hit.row.grow) : null;
    },

    rowRefOf: (run, ref) => {
      const hit = findRowRef(run || endless().run, ref);
      return hit ? { id: hit.row.id, uid: hit.row.uid, key: Number(hit.row.uid) > 0 ? String(hit.row.uid) : String(hit.row.id) } : null;
    },

    fragileFinalMulOf: (run) => fragileFinalMul(run || endless().run),

    legendPityOf: (run) => legendPityOf(run || endless().run),
    legendPityNeed,
    // 只读（测试/UI）：这一场战斗能不能显示「跳过」键（无尽塔 30 层起）。
    skipPlaybackAllowed: (mode, layer) => skipPlaybackAllowed(
      mode, layer == null ? ((mode === 'endless' ? endless().run : tower().run) || {}).layer : layer),

    obtainedCountOf: (run, id) => obtainedCountOf(run || endless().run, id),
    // 只读：当前战斗奖励的选项目数（基础 3 + 抉择扩充层数，上限 6）。
    choiceSlotsOf: (run, mode) => choiceSlotsOf(run || endless().run, mode),

    pickCandidatesOf: (kind) => pickCandidates(kind),

    _debugSetNoEnv: (on) => {
      const e = endless();
      if (!e.run) return { ok: false };
      e.run.noEnvRoll = on !== false;
      if (e.run.noEnvRoll) e.run.env = [];
      return { ok: true, noEnvRoll: e.run.noEnvRoll };
    },
    // 调试/测试：把 E01（战后开店）/ E15（重开本层）从场间选择里排除（模块级开关，不进存档）。
    _debugSetNoFlowBuffs: (on) => { noFlowBuffs = on !== false; return { ok: true, noFlowBuffs: noFlowBuffs }; },
    _debugNoFlowBuffs: () => noFlowBuffs,

    _debugSetNoMintShop: (on) => { noMintShop = on !== false; return { ok: true, noMintShop: noMintShop }; },
    _debugNoMintShop: () => noMintShop,
    needPermSacrifice: (layer) => needPermSacrifice(layer),
    sacrificeCandidatesOf: (run) => sacrificeCandidates(run || endless().run),

    sacrificePerm: (id) => sacrificePerm(id),
    skipEmptySacrifice: () => skipEmptySacrifice(),

    takeRunToasts: () => {
      const run = endless().run;
      if (!run || !Array.isArray(run.pendingToasts) || !run.pendingToasts.length) return [];
      // 只把字符串交给过程飘字；旧档/漏网混进来的成就对象转到成就队列，
      // 否则 `runToast()` 会把它 String() 成「[object Object]」。
      const out = [], legacy = [];
      for (const item of run.pendingToasts) {
        if (item && typeof item === 'object') legacy.push(item);
        else out.push(item);
      }
      run.pendingToasts = [];
      if (legacy.length) {
        run.pendingAchievements = (Array.isArray(run.pendingAchievements) ? run.pendingAchievements : (run.pendingAchievements = []))
          .concat(legacy).slice(-12);
      }
      return out;
    },
    brokenMarksOf: (run) => (run || endless().run || {}).brokenMarks || [],

    rarityBoostOf: (run) => D().rarityBoostOf(run || endless().run),

    instantOwnedCountOf: (run, id) => instantOwnedCount(run || endless().run, id),

    globalMulOf: (run) => globalMul(run || endless().run),
    checkpointInfo, settleEndless, settleEndlessVictory, canSettleEndlessVictory, previewEndlessSummary,
    continueEndless, continueFromShop, settleFromShop,

    debugBuffReport(mode) {
      const m = mode === 'endless' ? 'endless' : 'tower';
      const run = (m === 'endless' ? endless() : tower()).run;
      if (!run) return { ok: false, msg: '当前没有' + (m === 'endless' ? '无尽塔' : '挑战塔') + '对局。' };
      const seen = new Set();
      const collected = [];
      const add = (id, tag, detail) => {
        if (!id) return;
        const def = D().BUFF_BY_ID[id];
        if (!def) return;
        const key = id + '|' + tag;
        if (seen.has(key)) return;
        seen.add(key);
        collected.push({ id, name: def.name, rarity: def.rarity, kind: def.kind, tag, detail: detail || '' });
      };
      for (const b of run.permanent || []) add(b.id, b.stacks > 1 ? '永久 ×' + b.stacks : '永久');
      for (const b of run.limited || []) {
        const def = D().BUFF_BY_ID[b.id] || {};
        const fragile = def.mods && def.mods.fragileBreakPct;
        add(b.id, b.on === false ? '限次（已关闭）' : (fragile ? '限次 · 易碎' : '限次 剩' + b.uses + ' 场'),
          b.stacks > 1 ? '叠 ×' + b.stacks : '');
      }
      for (const id of run.permSlotIds || []) add(id, '槽位扩容（已生效）');
      for (const id of run.pickBuffIds || []) add(id, '选取型（已生效）');

      for (const e of run.buffLog || []) {
        add(e.id, { get: '已获得', stack: '已叠加', instant: '已立即生效', expire: '已用尽消失', break: '已损毁', lose: '已失去' }[e.event] || e.event, e.detail || '');
      }
      return {
        ok: true, mode: m, layer: run.layer,
        collected,
        history: (run.buffLog || []).slice(),
        effects: buffEffectLines(run, {}),
        fragile: { base: run.fragileBase || null, burned: run.fragileBurned || null },
        slots: { used: permUsed(run), cap: permSlots(run) },
      };
    },
    _debugSetLayer(n) { tower().maxLayer = Math.max(0, Math.floor(Number(n) || 0)); save(); },
    // 调试/探针用：endlessInfo/towerInfo 返回的是子集，看不到 killPower、sellBonus、
    // limited 的 uses 这些运行态字段。诊断叠层/限次问题时需要拿到原始 run。
    _debugRun(mode) { return (mode === 'endless' ? endless() : tower()).run; },
    _debugSetStatPeak(field, value) {
      const run = endless().run;
      if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
      run.statPeaks = Object.assign({}, run.statPeaks || {});
      run.statPeaks[field] = Math.max(0, Number(value) || 0);
      save();
      return { ok: true, peaks: run.statPeaks };
    },

    _debugAdvanceLayer: () => {
      const e = endless();
      if (!e.run) return { ok: false };
      advanceLayer(e.run, 'endless');
      save();
      return { ok: true, layer: e.run.layer, toasts: (e.run.pendingToasts || []).slice() };
    },
    // 调试台专属：立刻开一家铸币商店（跳过概率与层区间判定）。
    // 走的是正式开店路径（掷货架 / 兑现讨价还价对折 / 发 C59 进门币 / 剥掉一家旧店），
    // 唯一区别是 `debug:true` → 不记「本组已刷过」，这一组自然刷出的机会照旧留着。
    _debugSpawnMintShop: () => {
      const e = endless();
      if (!e.run) return { ok: false, msg: '当前没有无尽塔对局（先开始一局）。' };
      const layer = Math.max(1, Math.floor(Number(e.run.layer) || 1));
      openMintShop(e.run, layer, { debug: true });
      save();
      return { ok: true, layer, slots: (e.run.shop && e.run.shop.slots.length) || 0 };
    },
    // 调试开店复用正式货架与折扣规则，按战后临时商店处理。
    _debugSpawnShop: () => {
      const e = endless();
      if (!e.run) return { ok: false, msg: '当前没有无尽塔对局（先开始一局）。' };
      const layer = Math.max(1, Math.floor(Number(e.run.layer) || 1));
      e.run.shop = makeShop(e.run, 0);
      // 整百层不开店：makeShop 返回 null，这里要判空（否则直接抛异常）。
      if (!e.run.shop) return { ok: false, msg: '第 ' + layer + ' 层是整百层（觐见魔王），这一层不开商店。', layer, slots: 0 };
      e.run.shop.postBattle = true;
      e.run.phase = 'shop';
      save();
      return { ok: true, layer, slots: (e.run.shop && e.run.shop.slots.length) || 0 };
    },
    _debugSetEndlessLayer(n) { return debugSetEndlessLayer(n); },

    _debugResetStory: () => debugResetStory(),

    _debugShiftEndlessLayer(delta) {
      const e = endless();
      const d = Math.round(Number(delta) || 0);
      if (!e.run) return debugSetEndlessLayer(1);
      return debugSetEndlessLayer(Math.max(1, (Math.floor(Number(e.run.layer) || 1)) + d));
    },

    _debugGrantCoins: (n) => {
      const e = endless();
      if (!e.run) return { ok: false, msg: '当前没有无尽塔对局（先开始一局）。' };
      const amount = Math.max(1, Math.min(1000000, Math.round(Number(n) || 0)));
      e.run.coins = Math.max(0, Number(e.run.coins) || 0) + amount;
      noteRunIncome(e.run, 'trialCoinsEarned', amount);
      save();
      return { ok: true, amount, total: e.run.coins, layer: e.run.layer };
    },
    // 调试台专属：直接发铸币（内部字段就是 `run.retryToken`；试炼商店 50 币换 1 枚那种）。
    _debugGrantMint: (n) => {
      const e = endless();
      if (!e.run) return { ok: false, msg: '当前没有无尽塔对局（先开始一局）。' };
      const amount = Math.max(1, Math.min(100000, Math.round(Number(n) || 0)));
      e.run.retryToken = Math.max(0, Number(e.run.retryToken) || 0) + amount;
      noteRunIncome(e.run, 'mintEarned', amount);
      save();
      return { ok: true, amount, total: e.run.retryToken, layer: e.run.layer };
    },
  };
