  // 挥金如土（C36）第 procs 次属性提升需要花多少试炼币（分段涨价）。
  // 没配 tiers 时退回单一 shopSpendStep（旧档 / 别的增益复用本函数时也安全）。
  function shopSpendStepFor(buff, procs, row) {
    const m = (buff && buff.mods) || {};
    const tiers = Array.isArray(m.shopSpendTiers) ? m.shopSpendTiers.filter((v) => Number(v) > 0) : null;
    const base = (!tiers || !tiers.length)
      ? Math.max(1, Number(m.shopSpendStep) || 20)
      : Math.max(1, Number(tiers[Math.min(tiers.length - 1, Math.floor(Math.max(0, procs) / Math.max(1, Math.floor(Number(m.shopSpendTierSize) || 20))))]) || 1);
    return row ? enchCost(base, rowEnchMulOf(row)) : base;
  }

  // 附魔倍率只用于消费门槛。
  function enchCost(value, enchMul) {
    const base = Math.max(1, Math.round(Number(value) || 0));
    const mul = Number(enchMul) > 0 ? Number(enchMul) : 1;
    if (!(mul > 1)) return base;
    const stacks = Math.max(1, Math.round(Math.log(mul) / Math.log(1.5)));
    return Math.max(1, Math.round(base * Math.pow(0.75, stacks)));
  }

  // 界面 / 存档 / 探针继续读它们即可。

  function clearSpendProgress(run, id) {
    const key = id === 'C58' ? 'limitedSpend' : 'spend';
    for (const row of (run.permanent || [])) {
      if (row && row.id === id) { row[key] = 0; if (id === 'C36') row.procs = 0; }
    }
  }

  // 把各栏进度汇总回镜像字段（界面只读这几个）。
  function syncSpendMirrors(run) {
    const sum = (id, key) => (run.permanent || []).reduce((n, b) =>
      n + (b && b.id === id ? Math.max(0, Number(b[key]) || 0) : 0), 0);
    run.shopSpend = sum('C36', 'spend');
    run.shopSpendProcs = sum('C36', 'procs');
    run.shopSpendLimited = sum('C58', 'limitedSpend');
  }

  function addShopSpend(run, amount, flags) {
    const spend = Math.max(0, Number(amount) || 0);
    if (!(spend > 0)) return null;

    const countC58 = !(flags && flags.excludeC58);

    if (run && run.patrolShopGift && Number(run.patrolShopGift.step) > 0) {
      const gift = run.patrolShopGift;
      run.patrolShopSpend = Math.max(0, Number(run.patrolShopSpend) || 0) + spend;
      run.patrolFoeGain = Object.assign({ power: 0, agility: 0, speed: 0, hp: 0 }, run.patrolFoeGain || {});
      const opts = ['power', 'agility', 'speed', 'hp'];
      let guard = 0;
      while (run.patrolShopSpend >= Math.max(1, Number(gift.step) || 5) && guard++ < 100000) {
        run.patrolShopSpend -= Math.max(1, Number(gift.step) || 5);
        const key = opts[Math.floor(Math.random() * opts.length)];
        run.patrolFoeGain[key] += key === 'hp'
          ? Math.max(0, Number(gift.hp) || 5)
          : Math.max(0, Number(gift.stat) || 1);
      }
    }

    const c36Rows = (run.permanent || []).filter((b) => b && b.id === 'C36');
    const c58Rows = (run.permanent || []).filter((b) => b && b.id === 'C58');
    if (!c36Rows.length && !(countC58 && c58Rows.length) && !(flags && flags.assumeOwned)) return null;
    const gained = [];
    const mm36 = D().BUFF_BY_ID.C36.mods;
    const opts = ['power', 'agility', 'speed', 'hp'];
    const grantOnce = () => {
      const key = opts[Math.floor(Math.random() * opts.length)];
      run.spendGain = Object.assign({ power: 0, agility: 0, speed: 0, hp: 0 }, run.spendGain || {});
      run.spendGain[key] += key === 'hp'
        ? Math.max(0, Number(mm36.shopSpendHp) || 5)
        : Math.max(0, Number(mm36.shopSpendStat) || 1);
      gained.push(key);
    };
    // 兜底：调用方说「算给 C36」但栏位还没建出来（理论上不会）→ 记在镜像字段上。
    if (!c36Rows.length && !c58Rows.length) {
      run.shopSpend = Math.max(0, Number(run.shopSpend) || 0) + spend;
      run.shopSpendProcs = Math.max(0, Math.floor(Number(run.shopSpendProcs) || 0));
      let guard = 0;
      while (run.shopSpend >= shopSpendStepFor(D().BUFF_BY_ID.C36, run.shopSpendProcs) && guard++ < 100000) {
        run.shopSpend -= shopSpendStepFor(D().BUFF_BY_ID.C36, run.shopSpendProcs);
        run.shopSpendProcs += 1;
        grantOnce();
      }
      if (!gained.length) return null;
      return { gained: gained, limited: [], spendGain: Object.assign({}, run.spendGain || {}) };
    }

    for (const row of c36Rows) {
      row.spend = Math.max(0, Number(row.spend) || 0) + spend;
      row.procs = Math.max(0, Math.floor(Number(row.procs) || 0));
      let guard = 0;
      while (row.spend >= shopSpendStepFor(D().BUFF_BY_ID.C36, row.procs, row) && guard++ < 100000) {
        row.spend -= shopSpendStepFor(D().BUFF_BY_ID.C36, row.procs, row);
        row.procs += 1;
        grantOnce();
      }
    }

    const base58 = Math.max(1, Number(D().BUFF_BY_ID.C58.mods.shopSpendLimited) || 100);
    const limited = [];
    if (countC58) for (const row of c58Rows) {
      const step58 = enchCost(base58, rowEnchMulOf(row));
      row.limitedSpend = Math.max(0, Number(row.limitedSpend) || 0) + spend;
      let guard = 0;
      while (row.limitedSpend >= step58 && guard++ < 1000) {
        const id = grantRandomLimited(run);
        if (!id) break;
        row.limitedSpend -= step58;
        limited.push(id);
      }
    }
    syncSpendMirrors(run);
    if (!gained.length && !limited.length) return null;
    return { gained: gained, limited: limited, spendGain: Object.assign({}, run.spendGain || {}) };
  }

  // 两类商店使用不同货币，不能交叉调用。
  function trialShopGuard(run) {
    if (run && run.shop && run.shop.mint) {
      return { ok: false, msg: '这里是铸币商店：请用铸币购买、或者用免费交换。' };
    }
    return null;
  }

  function buyShopHeal() { return buyRetryToken(); }

  function buyRetryToken() {
    const run = endless().run;
    if (!run || !run.shop) return { ok: false, msg: '商店还没开张。' };
    const guard = trialShopGuard(run);
    if (guard) return guard;
    if (run.shop.retrySold) return { ok: false, msg: '这家店已经买过了。' };
    const price = D().SHOP.retryPrice;
    if (!freeCoinSpend() && run.coins < price) return { ok: false, msg: '试炼币不足。' };
    if (!freeCoinSpend()) { run.coins -= price; run.coinsSpent = (run.coinsSpent || 0) + price; }

    const spend = addShopSpend(run, price);
    run.shop.retrySold = true;
    run.retryToken = Math.max(0, Number(run.retryToken) || 0) + 1;
    noteRunIncome(run, 'mintEarned', 1);
    save();
    return { ok: true, left: run.retryToken, price: price, shopSpend: spend };
  }

  function rerollShop() {
    const run = endless().run;
    if (!run || !run.shop) return { ok: false, msg: '商店还没开张。' };
    const guard = trialShopGuard(run);
    if (guard) return guard;
    const shop = run.shop;
    const free = !!shop.rerollFree;
    const raw = D().rerollPriceAt(Number(shop.rerollCount) || 0);
    const price = free ? 0 : shopDiscountApply(run, raw);
    let spend = null;
    if (!free) {
      if (!freeCoinSpend() && run.coins < price) return { ok: false, msg: '试炼币不足（本次刷新需要 ' + price + ' 币）。' };
      if (!freeCoinSpend()) { run.coins -= price; run.coinsSpent = (run.coinsSpent || 0) + price; }
      spend = addShopSpend(run, price, { excludeC58: true });
    }
    shop.rerollFree = false;
    shop.rerollCount = (Number(shop.rerollCount) || 0) + 1;
    shop.rerollPaid = price;
    shop.slots = rollShopSlots(run, price);

    applyShopHalfCount(shop.slots, shop.halfPerPage);
    save();
    // 期望值按这一页真实件数算（第 41 层起货架只有 3 件，不能再按 5 报）。
    return { ok: true, paid: price, expect: D().rerollExpectation(price, run, shop.slots.length),
      nextPrice: D().rerollPriceAt(shop.rerollCount), shopSpend: spend };
  }

  function shopPriceOf(buff, slot) {
    const run = endless().run;
    const base = slot && Number.isFinite(Number(slot.price)) ? Number(slot.price) : D().shopBuyPrice(buff);
    const priced = slot && slot.half ? Math.floor(Math.max(0, base) / 2) : base;
    return shopDiscountApply(run, priced);
  }

  function shopDiscountApply(run, base) {
    const shop = run && run.shop;
    if (!shop || !shop.discount) return base;
    const pct = Math.max(0, Number(shop.discountPct) || 0.5);
    return Math.max(1, Math.round(base * (1 - pct)));
  }

  function sellPriceOf(run, buff, stacks, row) {
    const sellBack = buff.kind === 'limited'
      ? (D().SHOP.sellBackLimited != null ? D().SHOP.sellBackLimited : D().SHOP.sellBack)
      : D().SHOP.sellBack;
    const base = buff.mods && buff.mods.sellValue
      ? Number(buff.mods.sellValue)
      : Math.max(1, Math.round(D().shopPrice(buff) * sellBack));
    const n = Math.max(1, Math.floor(Number(stacks != null ? stacks : stacksOf(run, buff.id)) || 1));

    const bonus = sellBonusOf(run, row);
    const unit = (buff.id === 'C25' && (row ? true : stacksOf(run, 'C25') > 0))
      ? base + Math.max(0, Math.floor(bonus))
      : base;
    return unit * n;
  }

  // 卖出：`ref` 优先当 uid（精确卖那一条），否则按 id 卖最后拿到的那一栏（LIFO）。
  function sellBuff(ref) {
    const run = endless().run;
    if (!run || !run.shop) return { ok: false };
    const guard = trialShopGuard(run);
    if (guard) return guard;
    const hit = findRowRef(run, ref);
    if (!hit) return { ok: false };
    const row = hit.row, list = hit.list, id = row.id;
    const buff = D().BUFF_BY_ID[id];
    if (!buff || buff.kind === 'instant' || D().hasTag(buff, 'hidden')
        || D().hasTag(buff, 'story') || D().isBladeId(buff.id)) return { ok: false };
    const stacks = Math.max(1, Math.floor(Number(row.stacks) || 1));
    const gain = sellPriceOf(run, buff, stacks, row);
    list.splice(list.indexOf(row), 1);
    resetGrowth(run, id, stacks, row);
    syncSlotFree(run);
    run.coins += gain;
    noteRunIncome(run, 'trialCoinsEarned', gain);
    logBuff(run, id, 'lose', { detail: '商店卖出 ' + (stacks > 1 ? ('×' + stacks + ' 层 ') : '') + '+' + gain + ' 试炼币' });
    save();
    return { ok: true, gain, id, uid: row.uid };
  }

  function openRestShop() {
    const run = endless().run;
    if (!run || !run.choices) return { ok: false, msg: '只有休整点（每层第 3 场后）能开休整商店。' };
    if (run.restShopUsed) return { ok: false, msg: '本层的休整商店已经用过了。' };

    if (D().layerNoShop(run.layer)) return { ok: false, msg: '整百层（觐见魔王）不开商店。' };
    run.restShopUsed = true;

    run.shop = makeShop(run, activeShopCredit(run));
    run.shop.rest = true;
    run.phase = 'shop';
    save();
    return { ok: true };
  }

  function closeShop() {

    { const r = endless().run; if (r && r.shop) r.shop.discount = false; }

    { const r = endless().run;
      if (r && r.shop && r.shop.combinedCoupon === true) {
        r.shopDiscount = Math.max(0, Math.floor(Number(r.shopDiscount) || 0) - 1);
        if (r.shopDiscount <= 0) r.shopDiscountPct = 0;
      } }
    const run = endless().run;
    if (!run || run.phase !== 'shop') return { ok: false };

    const shop = run.shop || {};

    if (shop.mint) return leaveMintShop();
    run.phase = (!shop.rest && !shop.postBattle) ? 'checkpoint' : null;
    // 店本身也要收掉：只归位 phase 的话，`shopState()` 仍然拿得到一家店，
    // 界面「离开」按钮就是踩在这个坑上（没关店 → 首页按钮还是「进入试炼商店」→ 出不去）。
    run.shop = null;
    save();
    return { ok: true };
  }

  function applyShopHalfCount(slots, count) {
    let left = Math.max(0, Math.floor(Number(count) || 0));
    if (!left || !Array.isArray(slots) || !slots.length) return 0;
    let marks = 0;
    while (left > 0) {
      const cand = slots.filter((s) => s && !s.half && !s.swap);
      if (!cand.length) break;
      cand[Math.floor(Math.random() * cand.length)].half = true;
      left--; marks++;
    }
    return marks;
  }

  function applyShopHalf(run, slots, shop) {
    const want = Math.max(0, Math.floor(Number(run && run.shopHalfPending) || 0));
    const applied = applyShopHalfCount(slots, want);
    if (shop) shop.halfPerPage = applied;
    if (run) run.shopHalfPending = Math.max(0, want - applied);
    return applied;
  }
