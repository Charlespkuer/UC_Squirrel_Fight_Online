  function towerFail(run) {
    const layer = run.layer, pot = run.pot;
    run.failedAt = run.idx;
    if (run.idx === 3 || (run.idx === 4 && run.plan.length === 5)) {
      run.limited = [];
      run.choices = rollChoices('tower', run);
    }
    tower().retry = { layer, date: State.localDate() };
    save();
    return { ok: true, win: false, layer, potGold: pot, retry: true,
      battleNo: run.idx + 1, battleCount: run.plan.length, choices: run.choices };
  }

  function giveUp(mode) {
    if (mode !== 'tower') return abandon(mode);
    const run = tower().run;
    if (!run || run.attempt) return { ok: false };
    const consolation = Math.floor(run.pot * D().TOWER_FAIL_CONSOLATION);

    if (!ONLINE && consolation > 0) State.addGold(consolation);
    const out = { ok: true, layer: run.layer, potGold: run.pot, consolation: ONLINE ? 0 : consolation };
    tower().run = null;
    tower().retry = null;
    save();
    return out;
  }

  function endlessFail(run) {
    if (canRetry(run)) {
      // 把「还没选重新挑战 / 放弃本局」落进存档：界面在退出重进后会按这个标记
      run.pendingRetry = { layer: run.layer, idx: run.idx, battleNo: run.idx + 1,
        battleCount: run.plan.length, score: Math.max(0, Number(run.score) || 0) };
      save();
      return { ok: true, win: false, retryable: true, layer: run.layer, battleNo: run.idx + 1,
        battleCount: run.plan.length, retryLeft: Number(run.retryToken) || 0, settled: false,
        pendingRetry: Object.assign({}, run.pendingRetry) };
    }
    const out = { ok: true, win: false, layer: run.layer, score: run.score, bestLayer: run.bestLayer };
    return doFail(run, out);
  }

  function doFail(run, out) {
    const e = endless();
    out = out || { ok: true, win: false, layer: run.layer, score: run.score, bestLayer: run.bestLayer };
    out.win = false;
    out.summary = buildEndlessSummary(run, 'lose', 'defeat');
    settleRunTickets(run, out);
    out.shield = false;
    out.settled = true;
    settleScore(run, out);

    const today = State.localDate();
    if (!ONLINE && run.bestLayer >= D().ENDLESS_CONSOLATION_LAYER && e.shieldDate !== today) {
      e.shieldDate = today;
      S().lotteryFree = (S().lotteryFree || 0) + 1;
      out.shield = true;
    }
    finishEndlessSummary(out);
    e.run = null;
    save();
    return out;
  }

  function previewSettleTickets(run) {
    const layer = Math.max(1, Math.floor(Number(run && run.layer) || 1));
    const coins = Math.max(0, Math.floor(Number(run && run.coins) || 0));

    if (ONLINE) {
      const bestLayer = Math.max(0, Math.floor(Number(run && run.bestLayer) || 0));
      const mint = Math.max(0, Math.floor(Number(run && run.retryToken) || 0));
      const tr = (typeof window !== 'undefined' && window.TowerRewards) || null;
      const week = onlineWeekState();
      const score = Math.max(0, Math.floor(Number(run && run.score) || 0));
      const calc = tr && typeof tr.settle === 'function'
        ? tr.settle({ box: S().towerWeek, week: week.week, layer: bestLayer, mint, score }).result
        : { scoreTickets: 0, mintBonus: 0, raw: 0, claimable: 0, granted: 0, capped: false };
      const total = calc.granted;
      return {
        layer, bestLayer,
        layerTickets: calc.scoreTickets, scoreTickets: calc.scoreTickets,
        scoreBefore: calc.scoreBefore, scoreTotal: calc.scoreTotal,
        mint, mintCap: 0, mintConverted: 0, mintForfeited: 0,
        coins,
        bonusTickets: calc.mintBonus,
        rawTickets: calc.claimable,
        total,
        capped: calc.capped,
        week: week.week, weekTickets: week.used, weekCap: week.cap, weekLeft: week.left,
        online: true,
      };
    }
    const layerTickets = Math.max(0, Math.floor(Number(D().endlessTickets(run && run.layer)) || 0));
    const mint = Math.max(0, Math.floor(Number(run && run.retryToken) || 0));
    // 铸币 → 抽奖卷有上限（默认 10）：超出部分不再转化，随本局作废。
    const cap = Math.max(0, Math.floor(Number(D().TICKET_FROM_MINT_CAP) || 0));
    const mintConverted = Math.min(cap, mint);
    const passedLayer = Math.max(0, Math.floor(Number(run && run.bestLayer) || 0));

    const bonusTickets = passedLayer >= endlessBonusMinLayer()
      ? Math.max(0, Math.floor(Number(D().ENDLESS_X00_BONUS_TICKETS) || 0)) : 0;
    return {
      layer: Math.max(1, Math.floor(Number(run && run.layer) || 1)),
      bestLayer: passedLayer,
      layerTickets: layerTickets,
      mint: mint,
      mintCap: cap,
      mintConverted: mintConverted,
      mintForfeited: Math.max(0, mint - mintConverted),
      coins: Math.max(0, Math.floor(Number(run && run.coins) || 0)),
      bonusTickets: bonusTickets,
      total: layerTickets + mintConverted + bonusTickets,
    };
  }

  function settleRunTickets(run, out) {
    out = out || {};

    const pv = previewSettleTickets(run);
    const layerTickets = pv.layerTickets, coins = pv.coins, mintCap = pv.mintCap;
    const retryTokens = pv.mint, retryConverted = pv.mintConverted, retryForfeited = pv.mintForfeited;
    const gain = ONLINE ? 0 : pv.total;
    if (!ONLINE && gain > 0) S().props[TICKET_PROP] = (S().props[TICKET_PROP] || 0) + gain;
    run.coins = 0;
    run.retryToken = 0;
    run.retrySnap = null;
    // 联机版也把「本局应得」报给界面（仅预览；真正入包由服务端 claimEndlessTower 完成）。
    out.layerTickets = layerTickets;
    out.bonusTickets = pv.bonusTickets;
    out.retryLeft = retryTokens;
    out.forfeitCoins = coins;
    out.tickets = ONLINE ? pv.total : gain;
    out.ticketsTotal = S().props[TICKET_PROP] || 0;
    out.retryConverted = retryConverted;
    out.retryForfeited = retryForfeited;
    out.mintTicketCap = mintCap;
    out.rawTickets = pv.rawTickets;
    out.weekTickets = pv.weekTickets;
    out.weekCap = pv.weekCap;
    out.weekLeft = pv.weekLeft;
    out.ticketsCapped = pv.capped === true;
    out.online = ONLINE;
    if (!ONLINE && retryConverted > 0) {
      out.retryMsg = retryConverted + ' 枚铸币已 1:1 兑换为 ' + retryConverted + ' 张抽奖卷'
        + (retryForfeited > 0 ? ('（兑换上限 ' + mintCap + ' 枚，超出 ' + retryForfeited + ' 枚不再转化）') : '');
    }
    return out;
  }

  function declineRetry() {
    const e = endless(), run = e.run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    const out = { ok: true, win: false, layer: run.layer, score: run.score, bestLayer: run.bestLayer };
    return doFail(run, out);
  }
