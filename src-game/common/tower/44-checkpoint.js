  function settleEndless() {
    const e = endless(), run = e.run;
    if (!run || run.phase !== 'checkpoint') return { ok: false };
    const out = { ok: true, score: run.score, layer: run.layer };
    out.summary = buildEndlessSummary(run, 'lose', 'checkpoint');
    settleRunTickets(run, out);
    settleScore(run, out);
    finishEndlessSummary(out);
    e.run = null;
    save();
    return out;
  }

  // 整百层最终战胜利后主动离场；沿用同一发奖 API，只在真正结束本局时入包。
  function settleEndlessVictory() {
    const e = endless(), run = e.run;

    if (!canSettleEndlessVictory(run) || (storyEnabled() && (run.story || run.pendingStory)) ||
        mirrorPickupPending(run)) return { ok: false };
    const out = { ok: true, win: true, score: run.score, layer: run.layer };
    out.summary = buildEndlessSummary(run, 'win', 'victory');
    settleRunTickets(run, out);
    settleScore(run, out);
    finishEndlessSummary(out);
    e.run = null;
    save();
    return out;
  }

  // 结算商店（每 5 层）关掉之后的去向：20/30… 层先放弃一个永久增益，否则推进到下一层。
  // 判据必须用「可放弃的候选」而不是 permanent.length：C32/C33/C63 带 hidden，
  // 不会进候选，只按长度判断会写进一个永远选不完的 sacrifice 阶段。
  function advancePastBoundaryShop(run) {
    if (needPermSacrifice(run.layer) && sacrificeCandidates(run).length) {
      run.phase = 'sacrifice';

      noteSacrificeStory(run);
      save();
      return { ok: true, phase: 'sacrifice', layer: run.layer };
    }
    run.phase = null;
    advanceLayer(run, 'endless');
    save();
    return { ok: true, layer: run.layer };
  }

  function continueFromShop() {
    const run = endless().run;
    if (!run || run.phase !== 'shop') return { ok: false };
    run.shop = null;
    return advancePastBoundaryShop(run);
  }

  // 轮内第 20 层开始才需交增益，第 110 层仍算轮内第 10 层。
  function needPermSacrifice(layer) {
    const n = Math.max(0, Math.floor(Number(layer) || 0));
    return D().cycleLayer(n) >= 20 && n % 10 === 0 && D().sacrificeAllowed(n);
  }

  function sacrificeCandidates(run) {
    return (run.permanent || [])
      .map((b) => ({ id: b.id, uid: b.uid, slotFree: rowFreeOf(b), stacks: Math.max(1, Math.floor(Number(b.stacks) || 1)),
        buff: D().BUFF_BY_ID[b.id] }))
      .filter((x) => x.buff && !D().hasTag(x.buff, 'hidden'));
  }

  function sacrificePerm(ref) {
    const run = endless().run;
    if (!run || run.phase !== 'sacrifice') return { ok: false, msg: '现在不是放弃永久增益的时机。' };
    const hit = findRowRef(run, ref);
    const row = hit && hit.list === run.permanent ? hit.row : null;
    if (!row) return { ok: false, msg: '只能放弃你已有的永久增益。' };
    const id = row.id;
    const pick = { id: id, buff: D().BUFF_BY_ID[id] };
    if (!pick.buff) return { ok: false, msg: '只能放弃你已有的永久增益。' };

    row.stacks = Math.max(0, Math.floor(Number(row.stacks) || 1) - 1);
    if (row.stacks <= 0) {

      run.permanent = run.permanent.filter((b) => b !== row);
    }

    syncSlotFree(run);

    const mods = pick.buff.mods || {};
    if (mods.permSlot) run.permSlots = Math.max(0, (Number(run.permSlots) || 0) - mods.permSlot);

    if (id === 'C32' || id === 'C33') { dropPickBoost(run, id); run.pickBuffIds = (run.pickBuffIds || []).filter((x) => x !== id); }
    const log = { id: id, name: pick.buff.name, stacks: row.stacks };
    run.lastSacrifice = { id: id, name: pick.buff.name, layer: run.layer };
    run.phase = null;
    advanceLayer(run, 'endless');

    noteSacrificeDoneStory(run);
    const lost = applyBrokenMarkLoss(run);
    save();
    return { ok: true, sacrificed: log, lostMark: lost, layer: run.layer };
  }

  // 旧档 / 只有隐藏永久增益时 phase 可能已经是 sacrifice 但没有候选：
  // 直接推进到下一层，避免界面每次重画都再弹一次空弹窗。
  function skipEmptySacrifice() {
    const run = endless().run;
    if (!run || run.phase !== 'sacrifice') return { ok: false };
    if (sacrificeCandidates(run).length) return { ok: false, msg: '还有可放弃的永久增益。' };
    run.phase = null;
    advanceLayer(run, 'endless');
    save();
    return { ok: true, layer: run.layer };
  }

  function applyBrokenMarkLoss(run) {

    if (run && run.mode === 'tower') return null;
    // 掉落规则按轮内层号判断，跨百层后重新计数。
    if (!D().canBrandLoss(run && run.layer)) return null;
    const layer = Math.max(0, Math.floor(Number(run && run.layer) || 0));
    const lost = loseRandomBrokenMark(run);
    if (!lost) return null;
    run.lostMarks = (run.lostMarks || []).concat([{ layer: layer, label: lost.label }]).slice(-20);
    // 第一次被塔夺走烙印：挂上 `layer31` 那一段（并让提示窗停留久一点）。
    // 顺序是「先提示、后剧情」—— pendingStory 不会顶掉提示窗，界面在提示点掉之后再播。
    noteFirstMarkLostStory(run);
    return lost;
  }

  function settleFromShop() {
    const run = endless().run;
    if (!run || run.phase !== 'shop') return { ok: false };

    if (run.shop && run.shop.mint && run.shop.boundary !== true) {
      return { ok: false, msg: '铸币商店不能结算离场。' };
    }
    run.phase = 'checkpoint';
    return settleEndless();
  }

  function continueEndless() {
    const run = endless().run;
    if (!run || run.phase !== 'checkpoint') return { ok: false };
    run.phase = null;
    advanceLayer(run, 'endless');
    save();
    return { ok: true, layer: run.layer };
  }

  function abandon(mode) {
    if (mode === 'tower') {
      const run = tower().run;
      if (!run || run.attempt) return { ok: false };
      const layer = run.layer;
      tower().run = null;
      tower().retry = null;
      save();
      return { ok: true, layer };
    }
    const run = endless().run;
    if (!run || run.attempt) return { ok: false };
    const out = { ok: true, score: run.score, layer: run.layer };
    out.summary = buildEndlessSummary(run, 'lose', 'abandon');
    settleScore(run, out);
    settleRunTickets(run, out);
    finishEndlessSummary(out);
    endless().run = null;
    save();
    return out;
  }
