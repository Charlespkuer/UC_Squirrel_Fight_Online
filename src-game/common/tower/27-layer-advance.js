  function advanceLayer(run, mode) {
    run.layer++;
    run.plan = buildPlan(run.layer, run.salt, true, mode);
    run.idx = 0;
    clearRunChoices(run);
    run.restShopUsed = false;

    run.skippedBattles = 0;

    if (mode === 'endless' && D().isMirrorLayer(run.layer)) {
      run.x00PreNo = 0;
      run.x00stage = 0;
    }
    // 三侠削弱只影响本层，换层时先清除再算回血。
    run.debuffs = [];
    layerStartHeal(run, mode);
    const lost = applyBrokenMarkLoss(run);
    if (lost) run.pendingToasts = (run.pendingToasts || []).concat(['碎掉的烙印失效：' + lost.label]).slice(-12);
    // 手上的残留就地清掉 —— 与「进新的一层」时清三侠削弱同一个道理（给新一轮一个干净的起点）。
    // 注意判据是「轮次切换」而不是「不吃环境」：环境本身从 ENV_START_LAYER（第 5 层）起
    if (mode === 'endless' && run.layer > D().LAYER_CYCLE && D().layerCycle(run.layer) === 1) {
      if (Array.isArray(run.env) && run.env.length) run.env = [];
      if (run.phase === 'sacrifice') run.phase = null;
      run.pendingToasts = (run.pendingToasts || []).concat([
        '第 ' + run.layer + ' 层：新一轮开始 —— 商店件数 / 战斗选项 / 环境词缀 / 每 10 层放弃增益' +
        '都回到与第 1 层相同的节奏；旧构筑已封存，敌人以本轮基准重新成长。']).slice(-12);
    }
    if (mode === 'endless' && D().layerNoShop(run.layer) && run.shop) {
      run.shop = null;
      if (run.phase === 'shop') run.phase = null;
    }

    if (mode === 'endless' && run.layer > 0 && run.layer % D().LAYER_CYCLE === 0) {
      const held = Array.isArray(run.patrolTolls) ? run.patrolTolls.length : 0;
      const line = '第 ' + run.layer + ' 层 · 觐见魔王：两名近卫把门，门后是照着你的样子站起来的那一位' +
        (held ? '（它身上挂着你交出去的 ' + held + ' 件东西）' : '') +
        '。这一层不开商店。';
      run.pendingToasts = (run.pendingToasts || []).concat([line]).slice(-12);
    }
    // 计划与环境就绪后再判断入场剧情。
    if (mode === 'endless') {
      maybeQueueBladeEvent(run);
      autoPlayStory(run);
    }
  }

  // E15 可能在 consumeLimited 中耗尽，必须提前记录开关。
  function hasActiveLayerRestart(run) {
    for (const b of run.limited || []) {
      if (b.on === false || !(b.uses > 0)) continue;
      const m = (D().BUFF_BY_ID[b.id] || {}).mods || {};
      if (m.layerRestart) return true;
    }
    return false;
  }

  // 重开时清掉层内战斗标识，避免与同层之前的战斗重复。
  function restartLayer(run) {
    const layer = Math.max(1, Math.floor(Number(run.layer) || 1));
    // 本 10 层区块的巡视魔王已经击败过 → 重建 plan 时跳过巡逻替换，让它不再刷新。
    // 其余三侠 / 首领位照旧（被巡逻替换掉的那一场会回到原位，层内场数不变）。
    const patrolSkipped = patrolDoneInBlock(run, layer);
    run.plan = buildPlan(layer, run.salt, true, 'endless', { skipPatrol: patrolSkipped });
    run.idx = 0;
    clearRunChoices(run);
    run.finished = null;
    run.restShopUsed = false;
    run.repeatAt = -1;
    return { layer, patrolSkipped };
  }
