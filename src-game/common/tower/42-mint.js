  // 这一场打完之后要不要刷出铸币商店（只判定，不动任何状态）。
  function rollMintShop(run, layer) {
    const L = Math.max(1, Math.floor(Number(layer) || 1));
    if (!D().mintLayerOk(L)) return false;
    if (Number(run.mintGroup) === D().mintGroupOf(L)) return false;
    return Math.random() < clamp01(D().mintChance(L));
  }

  function mintCandidates(run, rarity, opsOnly, taken) {
    return D().mintPool.filter((b) => b.rarity === rarity
      && (!opsOnly || D().hasTag(b, 'ops'))
      && !(taken && taken.has(b.id))
      && ownable(run, b) && poolFilter(run, b));
  }
  const MINT_SWAP_SLOT = Object.freeze({ id: 'MINT_SWAP', swap: true, sold: false, price: 0, listPrice: 0 });

  function mintSwapSlot() { return Object.assign({}, MINT_SWAP_SLOT); }

  function rollMintSlots(run, opts) {
    const S = D().MINT_SHOP;
    const o = opts || {};
    const slots = [], taken = new Set();
    const opsChance = clamp01(S.opsChance);
    const shelf = Math.max(1, Math.floor(Number(S.shelf) || 5));
    const baseTier = D().mintWeights(run);
    if (o.fixedSwap) slots.push(mintSwapSlot());
    for (let i = slots.length; i < shelf; i++) {

      const allCands = [];
      for (let r = 0; r < 4; r++) allCands.push(...mintCandidates(run, r, false, taken));
      if (!allCands.length) break;
      const tierW = rollableTierWeights(dynamicTierWeights(baseTier, run, allCands), baseTier);
      const want = rollRarity(tierW);
      let rarity = -1, pool = null;
      for (const r of [want, want + 1, want + 2, want + 3, want - 1, want - 2, want - 3]) {
        if (r < 0 || r > 3) continue;
        const list = mintCandidates(run, r, false, taken);
        if (list.length) { rarity = r; pool = list; break; }
      }
      if (rarity < 0) break;

      let target = pool;
      if (rarity !== 3) {
        const wantOps = Math.random() < opsChance;
        const sub = pool.filter((b) => D().hasTag(b, 'ops') === wantOps);
        if (sub.length) target = sub;
      }
      const buff = pickByShopWeight(target, run);
      if (!buff) break;
      taken.add(buff.id);

      slots.push({ id: buff.id, sold: false, price: D().mintPrice(buff) });
    }
    // 刷新后的「等价交换」不再固定首位，而是按概率洗进一个随机格。
    // 只替换已有的普通格，保证货架件数不变；也不会出现两个交换服务。
    if (o.allowSwap && slots.length && !slots.some((s) => s.swap)
        && Math.random() < clamp01(Number(S.swapChance) || 0)) {
      const at = Math.floor(Math.random() * slots.length);
      slots[at] = mintSwapSlot();
    }
    return slots;
  }

  function makeMintShop(run, layer) {

    const slots = rollMintSlots(run, { fixedSwap: true });

    const enterCoins = grantShopEnterCoins(run);
    const shop = {
      mint: true,
      layer: Math.max(1, Math.floor(Number(layer) || Number(run.layer) || 1)),
      slots: slots,
      rerollFree: true,
      rerollCount: 0,
      swapped: false,
      swapOpen: false,
      enterCoins: enterCoins || undefined,
    };

    applyShopHalf(run, slots, shop);
    return shop;
  }

  function openMintShop(run, layer, opts) {
    const o = opts || {};

    if (D().layerNoShop(run && run.layer)) return null;
    if (!o.debug && !o.noGroup) run.mintGroup = D().mintGroupOf(layer);
    run.shop = makeMintShop(run, layer);
    if (o.byBuff) run.shop.byBuff = true;
    if (o.boundary) run.shop.boundary = true;
    run.phase = 'shop';
    return run.shop;
  }

  // 铸币商店里「等价交换」可不可以进行：
  // · 初始进店：第一格固定有等价交换，可以直接交换（兼容旧调用 / 测试）；
  function swapAllowedOf(run) {
    const shop = run && run.shop;
    if (!shop || !shop.mint || shop.swapped === true) return false;
    return shop.swapOpen === true || !(Number(shop.rerollCount) > 0);
  }

  // 收摊：买 / 换完成、或玩家直接走人 —— 这家店立刻消失（不会再来）。
  // 20/30… 层先放弃一个永久增益，否则直接推进到下一层 —— 否则整局会卡在
  function closeMintShop(run) {
    run = run || endless().run;
    if (!run || !run.shop) return false;
    const boundary = run.shop.mint === true && run.shop.boundary === true;
    run.shop = null;
    if (boundary) { advancePastBoundaryShop(run); return true; }
    run.phase = null;
    return true;
  }

  function takeOwnedBuff(run, ref, detail) {
    // `ref` 优先当 uid（精确到那一条），否则按 id 取最后一条。
    const hit = findRowRef(run, ref);
    if (!hit) return null;
    const row = hit.row, list = hit.list;
    const id = row.id;
    const stacks = Math.max(1, Math.floor(Number(row.stacks) || 1));
    const snapshot = Object.assign({}, row);
    list.splice(list.indexOf(row), 1);
    const m = (D().BUFF_BY_ID[id] || {}).mods || {};
    // 扩容类：把名额还回去（addBuff 的「替换」路径不管这一条，会留下幽灵槽位）。
    if (m.permSlot) {
      run.permSlots = Math.max(0, (Number(run.permSlots) || 0) - (Number(m.permSlot) || 0));
      run.permSlotIds = (run.permSlotIds || []).filter((x) => x !== id);
    }

    if (m.pickWeaponPct || m.pickSkillPct || m.pickPermanentFree || m.pickPermanentMul || m.pickBrandBreak || m.pickLimitedUses) {
      run.pickBuffIds = (run.pickBuffIds || []).filter((x) => x !== id);
      dropPickBoost(run, id);
      if (run.pendingPick && run.pendingPick.buffId === id) run.pendingPick = null;
    }
    syncSlotFree(run);
    resetGrowth(run, id, stacks, snapshot);
    logBuff(run, id, 'lose', { detail: detail || '铸币商店交换' });
    return { row: snapshot, stacks: stacks };
  }

  function rollSwapTarget(run, srcBuff) {
    const S = D().MINT_SHOP;
    const isOps = (b) => D().hasTag(b, 'ops');
    const rarity = Math.max(0, Math.min(3, Math.floor(Number(srcBuff && srcBuff.rarity) || 0)));

    const srcId = srcBuff && srcBuff.id;
    const at = (r, ops) => D().mintPool.filter((b) => b.rarity === r && b.id !== srcId
      && (ops === null || isOps(b) === ops) && ownable(run, b) && poolFilter(run, b));
    const wantOps = Math.random() < clamp01(S.swapOpsChance);
    let r = rarity;
    if (wantOps && rarity === 0 && Math.random() < clamp01(S.swapCommonUp)) {
      r = Math.max(0, Math.min(3, Math.floor(Number(S.swapCommonUpRarity) || 1)));
    }
    const tries = wantOps
      ? [[r, true], [rarity, true], [rarity, false], [rarity, null]]
      : [[rarity, false], [rarity, true], [rarity, null]];
    for (const pair of tries) {
      const list = at(pair[0], pair[1]);
      if (list.length) return pickByShopWeight(list, run) || list[0];
    }
    const anyList = D().mintPool.filter((b) => b.id !== srcId && ownable(run, b) && poolFilter(run, b));
    return anyList.length ? (pickByShopWeight(anyList, run) || anyList[0]) : null;
  }

  // 免费交换：拿自己的一件永久 / 限次增益，换一件新的（不花铸币）；做成就收摊。
  // `ref` 优先当 uid（交换指定的那一条），否则按 id 取最后一条。
  function swapMintBuff(ref) {
    const run = endless().run;
    if (!run || !run.shop || !run.shop.mint) return { ok: false, msg: '现在不在铸币商店里。' };
    if (!swapAllowedOf(run)) return { ok: false, msg: '刷新过货架之后就不能再免费交换了。' };
    const hit = findRowRef(run, ref);
    if (!hit) return { ok: false, msg: '这件增益不在本局身上。' };
    const row = hit.row;
    const id = row.id;
    const buff = D().BUFF_BY_ID[id];
    if (!buff) return { ok: false, msg: '没有这件增益。' };
    if (buff.kind === 'instant' || D().hasTag(buff, 'hidden')
        || D().hasTag(buff, 'story') || D().isBladeId(buff.id)) return { ok: false, msg: '只有永久 / 限次增益能拿去交换。' };

    const target = rollSwapTarget(run, buff);
    if (!target) return { ok: false, msg: '现在没有能换给你的增益（池子里的都被你拿满了）。' };
    if (rowFreeOf(row) && occupiesPermSlot(target)
        && permUsed(run) >= permSlots(run)) {
      return { ok: false, msg: '【' + buff.name + '】已被虚空铭文附魔、不占槽位；永久增益栏已满，换它腾不出位置。' };
    }
    const taken = takeOwnedBuff(run, Number(row.uid) > 0 ? Number(row.uid) : id);
    const res = addBuff(run, target.id);
    if (!res || !res.ok) {

      const L = buff.kind === 'permanent' ? (run.permanent || (run.permanent = [])) : (run.limited || (run.limited = []));
      if (taken) L.push(taken.row);
      applyBuffOnAcquire(run, buff);
      if (taken && taken.row && taken.row.slotFree) markRowFree(run, taken.row);
      save();
      return { ok: false, msg: (res && res.msg) || '交换失败。' };
    }
    run.shop.swapped = true;
    const pts = scoreBuffAcquire(run, target);
    closeMintShop(run);
    save();
    return { ok: true, from: id, fromUid: row.uid, fromName: buff.name, fromRarity: buff.rarity,
      buff: target, score: pts, pendingPick: res.pendingPick || null };
  }

  // 免费刷新货架（一次）。刷新之后就不能再用「免费交换」了。
  function rerollMintShop() {
    const run = endless().run;
    if (!run || !run.shop || !run.shop.mint) return { ok: false, msg: '现在不在铸币商店里。' };
    if (!run.shop.rerollFree) return { ok: false, msg: '铸币商店只免费刷新一次。' };
    run.shop.rerollFree = false;
    run.shop.rerollCount = (Number(run.shop.rerollCount) || 0) + 1;

    run.shop.slots = rollMintSlots(run, { allowSwap: true });
    run.shop.swapOpen = false;
    run.shop.swapped = false;

    applyShopHalfCount(run.shop.slots, run.shop.halfPerPage);
    save();
    return { ok: true, slots: run.shop.slots.length };
  }

  function leaveMintShop() {
    const run = endless().run;
    if (!run || !run.shop || !run.shop.mint) return { ok: false, msg: '现在不是铸币商店。' };
    if (run.shop.boundary === true) {
      run.shop = null;
      return advancePastBoundaryShop(run);
    }
    closeMintShop(run);
    save();
    return { ok: true, layer: run.layer };
  }
