  function dynamicTierWeights(baseTier, run, list) {
    const base = Array.isArray(baseTier) && baseTier.length ? baseTier : D().RARITY_WEIGHTS;
    const sum = [0, 0, 0, 0], n = [0, 0, 0, 0];
    for (const b of list || []) {
      const r = Math.max(0, Math.min(3, Math.floor(Number(b && b.rarity) || 0)));
      const m = buffDynamicPenaltyOf(run, b);
      sum[r] += Math.max(0, Number(m) || 0); n[r] += 1;
    }
    return base.map((v, r) => (n[r] > 0 ? Math.max(0, Number(v) || 0) * (sum[r] / n[r]) : 0));
  }

  function buyShopSlot(index, replaceId, opts) {
    const run = endless().run;
    if (!run || !run.shop) return { ok: false };
    if (run.pendingPick) return { ok: false, msg: '请先完成上一次购买的选择。' };
    const guard = trialShopGuard(run);
    if (guard) return guard;
    const slot = run.shop.slots[index];
    if (!slot || slot.sold) return { ok: false };
    const buff = D().BUFF_BY_ID[slot.id];
    const permanentFull = occupiesPermSlot(buff) && permUsed(run) >= permSlots(run) &&
      !(run.permanent || []).some((b) => b.id === buff.id);
    if (permanentFull && !replaceId) {
      return { ok: false, needsReplace: true, buff, msg: '永久增益已满 5 个，请选择要替换掉的增益。' };
    }
    const price = shopPriceOf(buff, slot);
    if (!freeCoinSpend() && run.coins < price) return { ok: false, msg: '试炼币不足。' };
    if (!freeCoinSpend()) { run.coins -= price; run.coinsSpent = (run.coinsSpent || 0) + price; }
    slot.sold = true;
    const res = addBuff(run, slot.id, replaceId, opts);
    if (!res || !res.ok) {
      if (!freeCoinSpend()) { run.coins += price; run.coinsSpent = Math.max(0, (Number(run.coinsSpent) || 0) - price); }
      slot.sold = false;
      save();
      return { ok: false, msg: (res && res.msg) || '这件增益现在买不了。' };
    }

    const c36After = stacksOf(run, 'C36');
    const spend = addShopSpend(run, price, { assumeOwned: c36After > 0 });
    const pts = scoreBuffAcquire(run, buff);
    // 买走这一页的传奇后立刻清空保底计数：这一页已经兑现了保底，
    // 不能让页面末尾「传奇之后的空格」继续带到下一页。
    if (buff && buff.rarity === 3) run.legendPity = 0;
    save();
    return { ok: true, buff, price, instant: !!res.instant, score: pts,
      msg: res.msg, heroResult: res, pendingPick: res.pendingPick || null, shopSpend: spend || undefined };
  }

  function buyMintSlot(index, replaceId, opts) {
    const run = endless().run;
    if (run && run.pendingPick) return { ok: false, msg: '请先完成上一次购买的选择。' };
    if (!run || !run.shop || !run.shop.mint) return { ok: false, msg: '现在不在铸币商店里。' };
    const slot = run.shop.slots[index];
    if (!slot || slot.sold) return { ok: false, msg: '这件已经卖掉了。' };

    if (slot.swap) {
      if (!sellListOf('endless').length) {
        return { ok: false, msg: '现在没有可以拿去交换的永久 / 限次增益。' };
      }
      slot.sold = true;
      run.shop.swapOpen = true;
      save();
      return { ok: true, swap: true, price: 0, left: Math.max(0, Number(run.retryToken) || 0) };
    }
    const buff = D().BUFF_BY_ID[slot.id];
    if (!buff) return { ok: false, msg: '没有这件增益。' };
    const base = D().mintPrice(buff);

    const price = slot.half ? Math.floor(base / 2) : base;
    const tokens = Math.max(0, Math.floor(Number(run.retryToken) || 0));
    if (!freeCoinSpend() && tokens < price) return { ok: false, msg: '铸币不足（需要 ' + price + ' 枚，现有 ' + tokens + ' 枚）。' };
    const permanentFull = occupiesPermSlot(buff) && permUsed(run) >= permSlots(run) &&
      !(run.permanent || []).some((b) => b.id === buff.id);
    if (permanentFull && !replaceId) {
      return { ok: false, needsReplace: true, buff, msg: '永久增益已满，请选择要替换掉的增益。' };
    }
    if (!freeCoinSpend()) run.retryToken = tokens - price;
    slot.sold = true;
    const res = addBuff(run, slot.id, replaceId, opts);
    if (!res || !res.ok) {
      run.retryToken = tokens;
      slot.sold = false;
      save();
      return { ok: false, msg: (res && res.msg) || '这件增益现在买不了。' };
    }
    const pts = scoreBuffAcquire(run, buff);

    closeMintShop(run);
    save();
    return { ok: true, buff, price, left: run.retryToken, instant: !!res.instant,
      msg: res.msg, heroResult: res, score: pts, pendingPick: res.pendingPick || null };
  }
