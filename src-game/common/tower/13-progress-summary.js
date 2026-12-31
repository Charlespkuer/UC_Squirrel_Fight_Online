  // 本局结算账本随 run 保存，也随已有战前快照一起回滚；不从余额倒算收入。
  function createRunStats(run, complete) {
    const stats = { version: 1, id: String(run.salt || ('legacy:' + Date.now())), complete: complete === true,
      enemiesDefeated: 0, layersCleared: 0, trialCoinsEarned: 0, mintEarned: 0,
      buffs: {}, achievements: [], victoryLayer: 0 };
    if (complete) return stats;

    const owned = {}, logged = {};
    const atLeast = (id, n) => {
      if (D().BUFF_BY_ID[id]) stats.buffs[id] = Math.max(Number(stats.buffs[id]) || 0, Math.max(0, Number(n) || 0));
    };
    for (const row of (run.permanent || []).concat(run.limited || [], run.buffs || [])) {
      if (row && D().BUFF_BY_ID[row.id]) owned[row.id] = (owned[row.id] || 0) + Math.max(1, Math.floor(Number(row.stacks) || 1));
    }
    for (const row of run.buffLog || []) {
      if (row && ['get', 'stack', 'instant'].includes(row.event)) logged[row.id] = (logged[row.id] || 0) + 1;
    }
    for (const id of Object.keys(owned)) atLeast(id, owned[id]);
    for (const id of Object.keys(logged)) atLeast(id, logged[id]);
    for (const row of run.instantIds || []) if (row) atLeast(row.id, row.count);
    for (const key of ['fragileGot', 'pickGot']) {
      for (const id of Object.keys(run[key] || {})) atLeast(id, run[key][id]);
    }
    for (const id of (run.permSlotIds || []).concat(run.pickBuffIds || [])) atLeast(id, 1);
    stats.achievements = cloneRun(run.achievements || []);
    return stats;
  }

  function ensureRunStats(run) {
    if (!run.runStats || run.runStats.version !== 1 || !run.runStats.buffs ||
        !Array.isArray(run.runStats.achievements)) run.runStats = createRunStats(run, false);
    return run.runStats;
  }

  function noteRunIncome(run, currency, amount) {
    if (!run || run.mode !== 'endless') return;
    const n = Math.max(0, Number(amount) || 0);
    if (!n) return;
    const stats = ensureRunStats(run);
    stats[currency] = Math.max(0, Number(stats[currency]) || 0) + n;
  }

  function canSettleEndlessVictory(run) {
    run = run || endless().run;
    if (!run || run.attempt || run.phase !== 'mirror' || Number(run.layer) % 100 !== 0 ||
        !isX00Plan(run.plan) || Number(run.idx) < run.plan.length - 1) return false;
    const last = run.plan[run.plan.length - 1];
    return !!(last && last.x00 && last.audience === 'king' && run.finished &&
      Number(run.finished.layer) === Number(run.layer) && Number(run.finished.count) === run.plan.length && run.runStats &&
      Number(run.runStats.victoryLayer) === Number(run.layer));
  }

  function previewEndlessSummary(outcome) {
    const run = endless().run;
    return buildEndlessSummary(run, outcome, outcome === 'win' && canSettleEndlessVictory(run) ? 'victory' : 'abandon');
  }

  function finishEndlessSummary(out) {
    out.summary.settled = true;
    out.summary.endedAt = Date.now();
    out.summary.freeDraws = out.shield ? 1 : 0;
    // 返回给界面的对象与持久快照隔离，界面绘制不能改坏存档。
    endless().lastSummary = cloneRun(out.summary);
  }
