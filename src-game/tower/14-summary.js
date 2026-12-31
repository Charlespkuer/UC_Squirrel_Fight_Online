  // 单机版通过 >=100 层的额外奖励门槛；联机版已取消这项额外奖励。
  function endlessBonusMinLayer() {
    return 100;
  }

  function buildEndlessSummary(run, outcome, reason) {
    if (!run) return null;
    const stats = run.runStats || createRunStats(run, false), pv = previewSettleTickets(run);
    const complete = stats.complete === true;
    const buffs = Object.keys(stats.buffs).map((id) => {
      const def = D().BUFF_BY_ID[id];
      return def ? { id, name: def.name, rarity: def.rarity, kind: def.kind,
        count: Math.max(0, Math.floor(Number(stats.buffs[id]) || 0)) } : null;
    }).filter((b) => b && b.count > 0);
    const metric = (key) => complete ? Math.max(0, Math.floor(Number(stats[key]) || 0)) : null;
    return { version: 1, id: stats.id, outcome: outcome === 'win' && canSettleEndlessVictory(run) ? 'win' : 'lose',
      reason: reason || 'abandon', settled: false, complete, ruleset: isHeroRun(run) ? 'hero' : 'default',
      incompleteFields: complete ? [] : ['enemiesDefeated', 'layersCleared', 'trialCoinsEarned', 'mintEarned', 'buffs', 'achievements'],
      score: Math.max(0, Math.floor(Number(run.score) || 0)), layer: pv.layer,
      coinsSpent: run.coinsSpentComplete === true ? Math.max(0, Math.floor(Number(run.coinsSpent) || 0)) : null,
      bestLayer: Math.max(0, Math.floor(Number(run.bestLayer) || 0)),
      enemiesDefeated: metric('enemiesDefeated'), layersCleared: metric('layersCleared'),
      trialCoinsEarned: metric('trialCoinsEarned'), mintEarned: metric('mintEarned'),
      trialCoinsLeft: pv.coins, mintLeft: pv.mint, tickets: pv.total, layerTickets: pv.layerTickets,
      bonusTickets: pv.bonusTickets,
      mintConverted: pv.mintConverted, mintForfeited: pv.mintForfeited, mintTicketCap: pv.mintCap,
      rawTickets: pv.rawTickets, weekTickets: pv.weekTickets, weekCap: pv.weekCap,
      weekLeft: pv.weekLeft, ticketsCapped: pv.capped === true,
      freeDraws: 0,
      uiMode: S().settings && S().settings.uiMode === 'modern' ? 'modern' : 'classic',
      buffs, buffCount: buffs.reduce((sum, b) => sum + b.count, 0),
      achievements: cloneRun(stats.achievements) };
  }

  // 联机版：服务端结算 / 补发成功后，把「已领到」的结果补进本机保存的上局战报。
  // 只认同一局（id 必须一致），避免把别的战报或预览改掉。
  function updateLastSummary(id, patch) {
    const summary = endless().lastSummary;
    if (!summary || String(summary.id) !== String(id)) return false;
    if (!patch || typeof patch !== 'object') return false;
    Object.assign(summary, patch);
    save();
    return true;
  }

  function checkpointInfo() {
    const run = endless().run;
    if (!run) return null;
    const s = D().endlessSegment(run.layer);
    const coins = Math.max(0, Math.floor(Number(run.coins) || 0));
    const tokens = Math.max(0, Math.floor(Number(run.retryToken) || 0));
    if (ONLINE) {

      const pv = previewSettleTickets(run);
      const step = Math.max(1, Number(window.TowerRewards && window.TowerRewards.LAYERS_PER_TICKET) || 10);
      return { layer: run.layer, score: run.score, coins, retryToken: tokens,
        ticketsNow: pv.total, ticketsNowTotal: pv.total,
        ticketsNext: Math.min(pv.rawTickets + 1, pv.weekLeft),
        nextCheckpoint: (Math.floor(pv.bestLayer / step) + 1) * step,
        online: true, bestLayer: pv.bestLayer, layerTickets: pv.layerTickets,
        mintBonus: pv.bonusTickets, rawTickets: pv.rawTickets, total: pv.total,
        capped: pv.capped, weekTickets: pv.weekTickets, weekCap: pv.weekCap, weekLeft: pv.weekLeft };
    }
    const now = D().endlessTickets(run.layer);
    return { layer: run.layer, score: run.score, coins, retryToken: tokens,
      ticketsNow: now,

      ticketsNowTotal: now + tokens,
      ticketsNext: D().endlessTickets((s + 1) * 5),
      nextCheckpoint: (s + 1) * 5 };
  }

  function endlessInfo() {
    const e = endless();

    const victoryBonus = !ONLINE && e.run && Math.max(0, Math.floor(Number(e.run.bestLayer) || 0)) >= endlessBonusMinLayer()
      ? Math.max(0, Math.floor(Number(D().ENDLESS_X00_BONUS_TICKETS) || 0)) : 0;
    const onlineWeek = ONLINE ? onlineWeekState() : null;
    const runTickets = (ONLINE && e.run) ? previewSettleTickets(e.run) : null;

    const plan = describePlan(e.run);
    const marks = e.run && e.run.lostMarks;
    const lastMark = marks && marks[marks.length - 1];
    const allBest = Math.max(e.best, e.heroBest);
    const allWeekBest = Math.max(e.weekBest, e.heroWeekBest);
    const allBestLayer = Math.max(e.bestLayer, e.heroBestLayer);
    return { best: e.best, weekBest: e.weekBest, bestLayer: e.bestLayer, heroBest: e.heroBest, heroWeekBest: e.heroWeekBest, heroBestLayer: e.heroBestLayer,
      allBest, allWeekBest, allBestLayer,
      weekTickets: onlineWeek ? onlineWeek.used : 0,
      weekCap: onlineWeek ? onlineWeek.cap : 0,
      weekLeft: onlineWeek ? onlineWeek.left : 0,
      lastSummary: e.lastSummary ? cloneRun(e.lastSummary) : null,
      tickets: S().props[TICKET_PROP] || 0,
      run: e.run ? { ruleset: isHeroRun(e.run) ? 'hero' : 'default', hero: isHeroRun(e.run) ? cloneRun(e.run.hero) : null, layer: e.run.layer, score: e.run.score, coins: e.run.coins, carry: e.run.carry,
        // 待播剧情 id（没有就是 null）—— 界面据此决定要不要进剧情展示模式。
        story: e.run.story || null,
        pendingStoryId: e.run.pendingStory || null,
        pendingStoryHold: e.run.pendingStoryHold === true,
        lostMarkLabel: lastMark && lastMark.label || '',

        lastCoinsGained: Math.max(0, Math.floor(Number(e.run.lastCoinsGained) || 0)),

        lastMintGained: Math.max(0, Math.floor(Number(e.run.lastMintGained) || 0)),
        lastCoinBreak: e.run.lastCoinBreak ? Object.assign({}, e.run.lastCoinBreak,
          { boosts: (e.run.lastCoinBreak.boosts || []).map((b) => Object.assign({}, b)) }) : null,

        coinBase: D().coinBattleBase(e.run.layer),
        coinBand: D().coinBattleTierLabel(e.run.layer),
        battleNo: e.run.idx + 1, battleCount: e.run.plan.length, phase: e.run.phase,

        mirrorPending: mirrorPickupPending(e.run),
        mirrorTaken: Math.floor(Number(e.run.mirrorTaken) || 0) === Math.floor(Number(e.run.layer) || 0),
        mirrorStacks: mirrorStacks(e.run),
        mirrorSnapshot: cleanMirrorSnapshot(e.run.mirrorSnapshot),
      debuffs: (e.run.debuffs || []).slice(),
        choices: e.run.choices ? e.run.choices.slice() : null,

        choicesKind: e.run.choicesKind || null,
        choiceQueue: (e.run.choiceQueue || []).map((q) => ({ choices: (q.choices || []).slice(), kind: q.kind })),

        pendingRetry: e.run.pendingRetry ? Object.assign({}, e.run.pendingRetry) : null,

        blade: bladeInfoOf(e.run),
        bladeSacrificePending: e.run.bladeSacrificePending === true,
        bladeEventPending: e.run.bladeEventPending ? Object.assign({}, e.run.bladeEventPending) : null,
        bladePending: bladePendingOf(e.run),
        next: plan[e.run.idx] ? Object.assign({}, plan[e.run.idx]) : null,
        bestLayer: e.run.bestLayer, segment: D().endlessSegment(e.run.layer),
        plan,

        achievements: (e.run.achievements || []).slice(),
        scoreLog: (e.run.scoreLog || []).slice(-12),
        deathSaves: Math.max(0, Number(e.run.deathSaves) || 0),

        mechs: [],
        restShopUsed: !!e.run.restShopUsed,

        mintShop: !!(e.run.shop && e.run.shop.mint),

        shopByBuff: !!(e.run.shop && e.run.shop.byBuff),
        shopStoryShown: !!(e.run.shop && e.run.shop.storyShown),
        // 这家店摇到的随机商人文案（同一次相遇里必须一直用这一段，见 setShopStoryPick）。
        shopStoryPick: (e.run.shop && e.run.shop.storyPick) || null,

        hasShop: !!e.run.shop,

        shopHalfPending: Math.max(0, Math.floor(Number(e.run.shopHalfPending) || 0)),
        pendingPick: e.run.pendingPick || null,

        env: (e.run.env || []).map((x) => {
          const def = D().ENDLESS_ENV_BY_ID[x.id] || { id: x.id, name: x.id, desc: '' };
          const values = envValues(e.run, x);
          const t = D().envText(def, values);
          return Object.assign({}, def, {
            left: x.left, values: values, text: t.text,
            rangeText: D().envRangeText(def), mech: !!def.mech,
          });
        }),
        permSlots: Math.max(0, Number(e.run.permSlots) || 0),
        slotFreeIds: (e.run.slotFreeIds || []).slice(),
        permUsed: permUsed(e.run),
        lastMaxHp: Math.max(0, Number(e.run.lastMaxHp) || 0),
        lastHp: Math.max(0, Number(e.run.lastHp) || 0),
        curMaxHp: currentMaxHp(e.run),
        curHp: currentHp(e.run).hp,
        hpAbs: hpAbsOf(e.run),
        fragileBase: Object.assign({ power: 0, agility: 0, speed: 0 }, e.run.fragileBase || {}),
        fragileBurned: Object.assign({ power: 0, agility: 0, speed: 0 }, e.run.fragileBurned || {}),
        enemyMaxHpDown: Math.max(0, Math.min(ENEMY_MAXHP_DOWN_CAP, Number(e.run.enemyMaxHpDown) || 0)),
        enemyPowerDown: Math.max(0, Number(e.run.enemyPowerDown) || 0),
        shopSpend: Math.max(0, Number(e.run.shopSpend) || 0),
        spendGain: Object.assign({ power: 0, agility: 0, speed: 0, hp: 0 }, e.run.spendGain || {}),
        permCap: permSlots(e.run),
        finished: e.run.finished || null,
        victoryReady: canSettleEndlessVictory(e.run),
        // 联机奖励受服务端累计额度限制，retryToken 沿用旧档字段名。
        retryToken: Math.max(0, Math.floor(Number(e.run.retryToken) || 0)),
        ticketsIfSettle: ONLINE ? runTickets.total : (D().endlessTickets(e.run.layer) + victoryBonus),
        ticketsOnExit: ONLINE ? runTickets.total : (D().endlessTickets(e.run.layer) + victoryBonus
          + Math.max(0, Math.floor(Number(e.run.retryToken) || 0))),
        ticketsRaw: ONLINE ? runTickets.rawTickets : 0,
        ticketsCapped: ONLINE ? runTickets.capped === true : false,
        layerTickets: ONLINE ? runTickets.layerTickets : D().endlessTickets(e.run.layer),
        mintBonusTickets: ONLINE ? runTickets.bonusTickets : 0,

        scale: D().endlessScaleParts(e.run.layer),
        shopSlots: D().endlessShopSlots(e.run.layer),
        choiceCut: D().choiceCut(e.run.layer),
        choicesPerBattle: choiceSlotsOf(e.run),
        noShop: !!D().layerNoShop(e.run.layer) } : null };
  }
