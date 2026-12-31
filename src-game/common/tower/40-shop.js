  function grantShopEnterCoins(run) {
    const enterStacks = stacksOf(run, 'C59');
    if (!(enterStacks > 0)) return 0;
    const enterCoins = Math.max(0, Math.round(Number(D().BUFF_BY_ID.C59.mods.shopEnterCoins) || 100) * enterStacks);
    if (enterCoins > 0) {
      run.coins = Math.max(0, Number(run.coins) || 0) + enterCoins;
      noteRunIncome(run, 'trialCoinsEarned', enterCoins);
    }
    return enterCoins;
  }

  // 开一次商店。
  // 休整商店（openRestShop）/ 立即开店都是独立入口，它们会先把 E04 的份数吃掉。
  // 另外 openRestShop 也必须把 activeShopCredit 传进来 —— 它和「打完这场再开的店」
  function makeShop(run, e01Pct) {
    // 所有开店入口均需排除整百层三连战。
    if (D().layerNoShop(run && run.layer)) return null;
    // 兜底：上一家「合并折扣店」如果没走 closeShop 就被顶掉（极少数路径，例如同场又开了
    if (run.shop && run.shop.combinedCoupon === true && run.shop.mint !== true) {
      run.shopDiscount = Math.max(0, Math.floor(Number(run.shopDiscount) || 0) - 1);
      if (run.shopDiscount <= 0) run.shopDiscountPct = 0;
    }
    const enterCoins = grantShopEnterCoins(run);
    const stacks = Math.max(0, Math.floor(Number(run.shopDiscount) || 0));
    const instantPct = Math.max(0, Number(run.shopDiscountPct) || 0);
    const own = Math.max(0, Number(e01Pct) || 0);
    // 这一份即时折扣券的比例：优先用它自身记着的 `shopDiscountPct`，
    // 旧档 / 手改档没有这个字段时才退回「当前生效的那张券」或数据表的 −30%。
    const pendingInstantPct = stacks > 0
      ? Math.max(instantPct, own || instantPct || D().SHOP_DISCOUNT_E04)
      : 0;

    const merged = own > 0 && stacks > 0;
    let discountPct = 0;
    if (merged) discountPct = Math.max(D().SHOP_DISCOUNT_BOTH, instantPct, own);
    else if (own > 0) discountPct = own;
    else if (stacks > 0) discountPct = pendingInstantPct;
    const discount = discountPct > 0;
    if (merged) {
      // 合并成立 → 不在这里吃掉 E04：把它的份数与比例都留着，
      // （否则这段高于 −30% 的折扣会漏给下一家店）。
    } else if (own > 0) {

    } else if (stacks > 0) {
      run.shopDiscount = stacks - 1;
      if (run.shopDiscount <= 0) run.shopDiscountPct = 0;
    }

    const slots = rollShopSlots(run);
    const shop = { layer: run.layer, slots: slots, retrySold: false, rerollFree: true,
      discount, discountPct, rerollCount: 0, rerollPaid: 0,

      combinedCoupon: merged || undefined,
      enterCoins: enterCoins || undefined };
    applyShopHalf(run, slots, shop);
    return shop;
  }

  function buffStaticWeightOf(b) {
    return Math.max(0, Number(b && b.shopWeight) || 1);
  }

  function buffDynamicPenaltyOf(run, b) {
    if (!run || !b || !b.mods) return 1;
    let m = 1;
    const rw = Number(b.mods.repeatWeight);
    if (rw > 0 && rw < 1) {
      const owned = b.kind === 'instant'
        ? instantOwnedCount(run, b.id)
        : Math.max(0, obtainedCountOf(run, b.id) - 1);
      if (owned > 0) m *= Math.pow(rw, owned);
    }
    const divBy = b.mods.weightDivBy;
    if (divBy === 'enchanted' || divBy === 'enchantedBy' || divBy === 'owned') {
      const rows = run.permanent || [];
      const n = divBy === 'enchanted'
        ? rows.filter((row) => rowFreeOf(row)).length
        : divBy === 'enchantedBy'
          ? rows.filter((row) => rowEnchantsOf(row).indexOf(b.id) >= 0).length
          : obtainedCountOf(run, b.id);

      const decay = Number(b.mods.weightDecay);
      if (decay > 0 && decay < 1) m *= Math.pow(decay, n);
      else {

        const div = n + Math.max(0, Number(b.mods.weightDivOffset) || 0);
        if (div > 1) m /= div;
      }
    }
    return m;
  }

  function buffWeightOf(run, b) {
    return buffStaticWeightOf(b) * buffDynamicPenaltyOf(run, b);
  }

  function rollableTierWeights(weights, fallback) {
    const total = (weights || []).reduce((a, b) => a + b, 0);
    return total > 0 ? weights : (fallback || weights);
  }

  function legendPityNeed() {
    const n = Math.floor(Number((D().LEGEND_PITY || {}).slots));
    return Number.isFinite(n) && n >= 1 ? n : 120;
  }

  function legendPityOf(run) { return Math.max(0, Math.floor(Number(run && run.legendPity) || 0)); }

  function legendPityReady(run, candidates) {
    if (!(candidates || []).some((b) => b.rarity === 3)) return false;
    return legendPityOf(run) >= legendPityNeed();
  }

  function pickByPityWeight(list, run) {
    const pool = (list || []).filter((b) => pityWeightOf(b, run) > 0);
    if (!pool.length) return pickByShopWeight(list, run);
    let total = 0;
    for (const b of pool) total += pityWeightOf(b, run);
    let roll = Math.random() * total;
    for (const b of pool) { roll -= pityWeightOf(b, run); if (roll < 0) return b; }
    return pool[pool.length - 1];
  }

  function pityWeightOf(b, run) {
    const v = Number(b && b.mods && b.mods.pityWeight);
    const base = Number.isFinite(v) && v > 0 ? v : (b && b.mods && b.mods.pityWeight === 0 ? 0 : 1);
    if (base <= 0) return 0;
    return run ? base * buffDynamicPenaltyOf(run, b) : base;
  }

  // 记一笔：掷到传奇清零，否则 +1；传奇池为空时不累加。
  function notePityRoll(run, buff, hasLegendCandidate) {
    if (!run) return;
    if (buff && buff.rarity === 3) { run.legendPity = 0; return; }
    if (!hasLegendCandidate) return;
    run.legendPity = legendPityOf(run) + 1;
  }

  function rollOneCandidate(run, candidates, baseTier) {
    const pity = legendPityReady(run, candidates);
    let want;
    if (pity) want = 3;
    else {
      const tierW = rollableTierWeights(dynamicTierWeights(baseTier, run, candidates), baseTier);
      want = rollRarity(tierW);
    }
    let list = candidates.filter((b) => b.rarity === want);
    if (!list.length) list = candidates;
    const buff = pity ? pickByPityWeight(list, run) : pickByShopWeight(list, run);
    notePityRoll(run, buff, candidates.some((b) => b.rarity === 3));
    return { buff, pity };
  }

  function pickByShopWeight(list, run, extraOf) {
    if (!list || !list.length) return null;
    if (list.length === 1) return list[0];
    const weightOf = (b) => {
      const extra = extraOf ? Math.max(0, Number(extraOf(b)) || 0) : 1;
      return buffWeightOf(run, b) * extra;
    };
    let total = 0;
    for (const b of list) total += weightOf(b);
    if (!(total > 0)) return list[Math.floor(Math.random() * list.length)];
    let roll = Math.random() * total;
    for (const b of list) { roll -= weightOf(b); if (roll < 0) return b; }
    return list[list.length - 1];
  }

  function rollShopSlots(run, paid) {
    const pool = D().shopPool || D().endlessPool, slots = [], taken = new Set();

    const baseTier = D().rawTierWeights(D().rerollTilt(paid || 0, run), run);

    const shelf = Math.max(1, Math.floor(Number(D().endlessShopSlots(run && run.layer)) || D().SHOP.slots || 5));
    let pitySlot = -1;
    for (let i = 0; i < shelf; i++) {
      const candidates = pool.filter((b) => !taken.has(b.id) && ownable(run, b) && poolFilter(run, b));
      if (!candidates.length) break;

      const got = rollOneCandidate(run, candidates, baseTier);
      const buff = got.buff;
      if (!buff) break;
      if (got.pity) pitySlot = slots.length;
      taken.add(buff.id);
      slots.push({ id: buff.id, sold: false, price: D().rollShopPrice(D().shopBuyPrice(buff)) });
    }
    const isLimited = (bid) => { const b = D().BUFF_BY_ID[bid]; return !!b && b.kind === 'limited' && b.id !== 'N08'; };
    if (slots.length && !slots.some((sl) => isLimited(sl.id))) {
      const cand = pool.filter((b) => b.kind === 'limited' && b.id !== 'N08' && !taken.has(b.id) && ownable(run, b) && poolFilter(run, b));
      const at = (pitySlot >= 0 && slots.length - 1 === pitySlot) ? pitySlot - 1 : slots.length - 1;
      if (cand.length && at >= 0) {
        const buff = pickByShopWeight(cand, run);
        taken.delete(slots[at].id);
        slots[at] = { id: buff.id, sold: false, price: D().rollShopPrice(D().shopBuyPrice(buff)) };
        taken.add(buff.id);
      }
    }

    if (pool.some((b) => b.rarity === 3 && ownable(run, b) && poolFilter(run, b))) {
      let pity = 0;
      for (const s of slots) {
        const b = D().BUFF_BY_ID[s.id];
        if (b && b.rarity === 3) pity = 0; else pity++;
      }
      run.legendPity = pity;
    }
    return slots;
  }

  function claimShopEnterCoins() {
    const run = endless().run;
    if (!run || !run.shop) return 0;
    const gain = Math.max(0, Math.round(Number(run.shop.enterCoins) || 0));
    if (gain > 0) { run.shop.enterCoins = 0; save(); }
    return gain;
  }

  function shopState() {
    const run = endless().run;
    if (!run || !run.shop) return null;

    if (D().layerNoShop(run.layer)) return null;
    // 两类商店共用一份快照，界面按 mint 区分。
    const mint = !!run.shop.mint;
    return { coins: run.coins, layer: run.shop.layer, mint: mint,

      rest: !!run.shop.rest, postBattle: !!run.shop.postBattle, boundary: !!run.shop.boundary,

      byBuff: !!run.shop.byBuff,
      enterCoins: Math.max(0, Math.round(Number(run.shop.enterCoins) || 0)),
      rerollFree: !!run.shop.rerollFree,
      rerollCount: Number(run.shop.rerollCount) || 0,
      rerollNextPrice: D().rerollPriceAt(Number(run.shop.rerollCount) || 0),
      rerollCapped: D().rerollPriceCapped(Number(run.shop.rerollCount) || 0),
      rerollLastPaid: Number(run.shop.rerollPaid) || 0,
      retrySold: !!run.shop.retrySold, retryPrice: D().SHOP.retryPrice,
      retryToken: Math.max(0, Number(run.retryToken) || 0),
      rerollPrice: D().SHOP.rerollPrice,

      swapAllowed: mint ? swapAllowedOf(run) : false,
      swapUsed: mint ? (run.shop.swapped === true) : false,

      swapOpen: mint ? (run.shop.swapOpen === true) : false,
      swapCandidates: mint ? sellListOf('endless').length : 0,
      mintPrices: D().MINT_SHOP.price.slice(),

      halfCount: run.shop.slots.filter((s) => s && s.half).length,
      halfPerPage: Math.max(0, Math.floor(Number(run.shop.halfPerPage) || 0)),
      slots: run.shop.slots.map((s) => {
        if (s.swap) {
          return { id: 'MINT_SWAP', swap: true, sold: !!s.sold, name: '等价交换',
            desc: '选择自己的一件永久 / 限次增益，换回一件新的；不消耗铸币。',
            rarity: 0, kind: 'service', price: 0, listPrice: 0, half: false,
            ops: false, ownedStacks: 0, canStack: false };
        }
        const b = D().BUFF_BY_ID[s.id];

        const listPrice = mint ? D().mintPrice(b) : Math.max(0, Math.round(Number(s.price) || 0));
        return { id: s.id, sold: s.sold, name: b.name, desc: D().shopDescOf(b, 'endless'), rarity: b.rarity, kind: b.kind,
          price: mint ? (s.half ? Math.floor(listPrice / 2) : listPrice) : shopPriceOf(b, s),

          half: !!s.half, listPrice: listPrice,
          ops: D().hasTag(b, 'ops'),
          ownedStacks: stacksOf(run, s.id), canStack: D().hasTag(b, 'stackable') }; }) };
  }

  function limitedRerollPaid() {
    const m = (D().BUFF_BY_ID.C58 && D().BUFF_BY_ID.C58.mods) || {};
    const raw = m.limitedDefaultRerollPaid != null ? m.limitedDefaultRerollPaid : 10;
    return Math.max(0, Number(raw) || 0);
  }

  function limitedGrantWeights(run) {
    const pool = D().endlessPool.filter((b) => b.kind === 'limited' && ownable(run, b) && poolFilter(run, b));
    if (!pool.length) return [];
    const rar = (b) => Math.max(0, Math.min(3, Math.floor(Number(b && b.rarity) || 0)));
    const baseTier = D().rawTierWeights(D().rerollTilt(limitedRerollPaid()), run);
    const tier = dynamicTierWeights(baseTier, run, pool);
    const sum = [0, 0, 0, 0];
    for (const b of pool) sum[rar(b)] += Math.max(0, buffWeightOf(run, b));
    return pool.map((b) => {
      const r = rar(b);
      const mw = Math.max(0, buffWeightOf(run, b));
      return { buff: b, weight: sum[r] > 0 ? Math.max(0, Number(tier[r]) || 0) * (mw / sum[r]) : 0 };
    });
  }

  function limitedGrantWeightOf(run, b) {
    if (!b) return 0;
    const hit = limitedGrantWeights(run).find((x) => x.buff.id === b.id);
    return hit ? hit.weight : 0;
  }

  function grantRandomLimited(run) {
    const list = limitedGrantWeights(run);
    if (!list.length) return null;
    const total = list.reduce((a, x) => a + Math.max(0, x.weight), 0);
    let pick = list[list.length - 1].buff;
    if (total > 0) {
      let roll = Math.random() * total;
      for (const x of list) { roll -= Math.max(0, x.weight); if (roll < 0) { pick = x.buff; break; } }
    } else {
      pick = list[Math.floor(Math.random() * list.length)].buff;
    }
    const got = addBuff(run, pick.id);
    return got && got.ok ? pick.id : null;
  }
