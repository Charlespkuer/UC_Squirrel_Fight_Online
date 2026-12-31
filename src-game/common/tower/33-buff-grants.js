  // 移除 C32 或 C33 的所有路径必须一起撤销相应强化。
  function dropPickBoost(run, id) {
    if (!run) return false;
    if (id === 'C32') { run.weaponBoost = {}; return true; }
    if (id === 'C33') { run.skillBoost = {}; return true; }
    return false;
  }

  function resetGrowth(run, id, stacks, row) {
    if (!run) return false;
    const n = Math.max(1, Math.floor(Number(stacks) || 1));
    // 逐栏记账后，即使本栏没有成长也不能回退到整局合计。
    const hasLedger = !!(row && row.grow && Object.keys(row.grow).length);
    const perRow = !!row && (hasLedger || (!!run.growByRow && id === 'C25'));
    const rowGrow = (key) => (perRow ? growOf(row, key) : 0);
    if (id === 'C06') {
      if (perRow) subGrow(run, row, 'killPower'); else run.killPower = 0;
    }
    else if (id === 'C07') {
      const v = perRow ? rowGrow('winMaxHp') : Math.max(0, Number(run.winMaxHp) || 0);
      run.hpBonus = Math.max(0, Number(run.hpBonus) || 0) + v;
      if (perRow) subGrow(run, row, 'winMaxHp'); else run.winMaxHp = 0;
    }
    else if (id === 'C11') {
      const flat = perRow ? rowGrow('winHpFlat') : Math.max(0, Number(run.winHpFlat) || 0);
      const base = Math.max(1, Number(run.baseMaxHp) || 0);
      run.hpBonus = Math.max(0, Number(run.hpBonus) || 0) + (base > 0 ? flat / base : 0);
      if (perRow) subGrow(run, row, 'winHpFlat'); else run.winHpFlat = 0;
    }
    else if (id === 'C12') {
      if (perRow) { subGrow(run, row, 'winStatPower'); subGrow(run, row, 'winStatAgility'); subGrow(run, row, 'winStatSpeed'); }
      else { run.winStatPower = 0; run.winStatAgility = 0; run.winStatSpeed = 0; }
    }
    else if (id === 'C32' || id === 'C33') dropPickBoost(run, id);

    else if (id === 'C25') { if (perRow) subGrow(run, row, 'sellBonus'); else run.sellBonus = 0; }
    // 天命所归（C51）：永久件被卖出/替换，稀有度加成也要一起收回（否则「加成还在、增益没了」）。
    else if (id === 'C51') run.rarityBoost = Math.max(0, Math.floor(Number(run.rarityBoost) || 0) - n);
    else if (id === 'C36') {
      if (!perRow) {
        run.spendGain = { power: 0, agility: 0, speed: 0, hp: 0 };
        run.shopSpend = 0; run.shopSpendProcs = 0;
        clearSpendProgress(run, 'C36');
      }
    }
    else {
      const def = D().BUFF_BY_ID[id];
      if (def && def.mods && def.mods.fragileStat) {

        const key = def.mods.fragileStat;
        const pct = Math.max(0, Number(def.mods.fragilePct) || 0);
        run.fragileBase = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBase || {});
        run.fragileBase[key] = Math.max(0, run.fragileBase[key] - pct * n);
        return true;
      }
      // 终乘（C49）/ 治疗（C52）/ 淘金（C53）烙印：主动失去时把未破碎的那一份按层数收回 ——
      // 与「现在还持有几份」无关（否则卖掉再买回来就能绕开层数上限）。
      if (def && def.mods && def.mods.fragileFinalMul) {
        run.fragileMulBase = Math.max(0, Math.floor(Number(run.fragileMulBase) || 0) - n);
        return true;
      }
      if (def && def.mods && def.mods.fragileHealAddAlive !== undefined) {

        run.fragileHealBase = Math.max(0, Math.floor(Number(run.fragileHealBase) || 0) - n);
        return true;
      }
      if (def && def.mods && def.mods.fragileCoinAddAlive !== undefined) {
        run.fragileCoinBase = Math.max(0, Math.floor(Number(run.fragileCoinBase) || 0) - n);
        return true;
      }
      return false;
    }
    return true;
  }

  // 「获得这个增益时」立刻要结算的东西（新增与叠加两条路径都要走）。
  // · 生命上限增益：按字面「回复等量生命」—— 新上限比旧上限多出来的部分补进当前血量
  function applyBuffOnAcquire(run, buff) {
    // 永久增益的稀有度加成在获得时累计到 run.rarityBoost。
    if (buff.mods && buff.mods.rarityBoost) {
      run.rarityBoost = Math.max(0, Math.floor(Number(run.rarityBoost) || 0)) + 1;
    }
    // 永久增益的生命上限加成是粘性的（拿到就折算进 run.hpBonus，卖掉不回落），
    // 否则第 2/3 层会白拿（只有开新栏位那条路才会加）。
    if (buff.kind === 'permanent' && buff.mods && buff.mods.maxHpMul) {
      run.hpBonus = Math.max(0, Number(run.hpBonus) || 0) + Number(buff.mods.maxHpMul);
    }
    // 终乘烙印：每获得一份就 +1 层（没有次数上限，重复获得按层加算）。
    if (buff.mods && buff.mods.fragileFinalMul) {
      run.fragileMulBase = Math.max(0, Math.floor(Number(run.fragileMulBase) || 0)) + 1;
    }
    if (buff.mods && buff.mods.fragileHealAddAlive !== undefined) {
      run.fragileHealBase = Math.max(0, Math.floor(Number(run.fragileHealBase) || 0)) + 1;
    }
    if (buff.mods && buff.mods.fragileStat) {
      const key = buff.mods.fragileStat;
      run.fragileBase = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBase || {});
      run.fragileBurned = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBurned || {});
      run.fragileBase[key] += Math.max(0, Number(buff.mods.fragilePct) || 0);
    }
    if (buff.mods && buff.mods.fragileBreakPct) {
      run.fragileGot = Object.assign({}, run.fragileGot || {});
      run.fragileGot[buff.id] = Math.max(0, Math.floor(Number(run.fragileGot[buff.id]) || 0)) + 1;

      if (buff.mods.fragileCoinAddAlive !== undefined) {
        run.fragileCoinBase = Math.max(0, Math.floor(Number(run.fragileCoinBase) || 0)) + 1;
      }
      run.fragileSeeds = Object.assign({}, run.fragileSeeds || {});

      run.achievements = Array.isArray(run.achievements) ? run.achievements.slice(0, 40) : [];
      run.scoreLog = Array.isArray(run.scoreLog) ? run.scoreLog.slice(-60) : [];
      run.statPeaks = Object.assign({}, run.statPeaks || {});
      run.pendingToasts = Array.isArray(run.pendingToasts) ? run.pendingToasts.slice(0, 12) : [];
      run.deathSaves = Math.max(0, Math.floor(Number(run.deathSaves) || 0));
      run.reviveCount = Math.max(0, Math.floor(Number(run.reviveCount) || 0));
      run.reviveTierPaid = Math.max(0, Number(run.reviveTierPaid) || 0);
    }
    if (buff.mods && buff.mods.shopDiscount) {
      run.shopDiscount = Math.max(0, Math.floor(Number(run.shopDiscount) || 0)) + 1;
      run.shopDiscountPct = Math.max(Number(run.shopDiscountPct) || 0, Number(buff.mods.shopDiscount) || 0);
    }
    if (buff.mods && buff.mods.healOnGainPct) {
      healAbs(run, Number(buff.mods.healOnGainPct) * globalMul(run) * healBonusMul(run), currentMaxHp(run));
    }
  }

  // 出售和交换列表按获得顺序倒排。
  function nextAcqSeq(run) {
    run.acqSeq = Math.max(0, Math.floor(Number(run.acqSeq) || 0)) + 1;
    return run.acqSeq;
  }

  // 同名增益按 uid 分别记录层数与附魔。
  function nextUid(run) {
    run.rowUidSeq = Math.max(0, Math.floor(Number(run.rowUidSeq) || 0)) + 1;
    return run.rowUidSeq;
  }

  function rowFreeOf(row) { return !!(row && row.slotFree === true); }

  // 一条永久增益可以吃多个不同铭文，但同一张铭文不能重复附在同一条上：
  // · 虚空铭文 C37（`pickPermanentFree`）→ 该条不占永久槽位（沿用旧的 slotFree 字段）；
  function rowEnchantsOf(row) { return (row && Array.isArray(row.enchants)) ? row.enchants : []; }

  function rowEnchMulOf(row) { const m = Number(row && row.enchMul); return Number.isFinite(m) && m > 0 ? m : 1; }

  // 某张铭文能不能附在这一条上（同一条上同一张铭文只能附一次）。
  function rowInscriptionFree(row, inscriptionId) {
    if (!row) return false;
    if (!inscriptionId) return true;
    return rowEnchantsOf(row).indexOf(inscriptionId) < 0;
  }

  function markRowInscription(run, row, inscriptionId, mul) {
    if (!run || !row) return null;
    const id = String(inscriptionId || '');
    if (!rowInscriptionFree(row, id)) return null;
    row.enchants = rowEnchantsOf(row).concat([id]);
    const m = Number(mul);
    if (Number.isFinite(m) && m > 0) row.enchMul = rowEnchMulOf(row) * m;
    return row;
  }

  // 把镜像字段同步成「被附魔行的 id 去重」。
  function syncSlotFree(run) {
    if (!run) return;
    const ids = [];
    for (const row of (run.permanent || [])) {
      if (rowFreeOf(row) && ids.indexOf(row.id) < 0) ids.push(row.id);
    }
    run.slotFreeIds = ids;
  }

  function findRow(run, ref) {
    const list = (run && run.permanent) || [];
    const n = Math.floor(Number(ref) || 0);
    if (n > 0) { const byUid = list.find((b) => b && Number(b.uid) === n); if (byUid) return byUid; }
    return list.find((b) => b && b.id === ref) || null;
  }

  function enchantEligible(row, run) {
    if (!row) return false;
    if (rowFreeOf(row)) return true;
    return !(run.permanent || []).some((b) => b && b.id === row.id && rowFreeOf(b));
  }

  // 同一条增益不能重复附加同一种增幅铭文。
  function inscriptionEligible(row, run, inscriptionId) {
    const buff = D().BUFF_BY_ID[inscriptionId];
    const free = !!(buff && buff.mods && buff.mods.pickPermanentFree);
    if (free) return enchantEligible(row, run);
    return rowInscriptionFree(row, inscriptionId);
  }

  function markRowFree(run, row) {
    if (!run || !row) return null;
    row.slotFree = true;
    syncSlotFree(run);
    return row;
  }

  // 铭文附魔的落地：C37 免占位、C60 效果 ×倍率。返回给界面用的摘要。
  // · 增幅铭文：记 `enchants` + 乘倍率，同一张铭文不能重复附在同一条上。
  function applyInscription(run, row, inscriptionId, mul) {
    const buff = D().BUFF_BY_ID[inscriptionId];
    if (buff && buff.mods && buff.mods.pickPermanentFree) {
      markRowFree(run, row);
      return { slotFree: true, enchMul: rowEnchMulOf(row) };
    }
    const m = mul != null ? mul : (buff && buff.mods && buff.mods.pickPermanentMul) || 0;
    if (!markRowInscription(run, row, inscriptionId, m)) return null;
    return { slotFree: rowFreeOf(row), enchMul: rowEnchMulOf(row), enchants: rowEnchantsOf(row).slice() };
  }

  // 加一个 buff。永久类要过 5 格上限（满则返回 needsReplace，由界面选一个替换）。
  function addBuff(run, id, replaceId, opts) {
    const buff = D().BUFF_BY_ID[id];
    if (!buff) return { ok: false, msg: '没有这个增益' };
    if (run.pendingPick && buff.mods && (buff.mods.pickWeaponPct || buff.mods.pickSkillPct ||
        buff.mods.pickPermanentFree || buff.mods.pickPermanentMul || buff.mods.pickBrandBreak || buff.mods.pickLimitedUses)) {
      return { ok: false, msg: '请先完成上一次的选择。' };
    }
    if (D().hasTag(buff, 'hero') && !isHeroRun(run)) return { ok: false, msg: '仅勇者模式可获得。' };
    if (buff.kind === 'instant') {

      if (buff.maxStacks && instantOwnedCount(run, id) >= Math.max(1, Math.floor(buff.maxStacks))) {
        return { ok: false, msg: '【' + buff.name + '】一局只能获得一次。' };
      }
      bumpInstant(run, id);
      const r = applyInstant(run, buff, opts);
      logBuff(run, id, 'instant', { detail: instantDetail(buff) });
      return r;
    }

    if (buff.mods && (buff.mods.pickWeaponPct || buff.mods.pickSkillPct)) {
      if (!D().hasTag(buff, 'repeatable') && (run.pickBuffIds || []).includes(buff.id)) {
        return { ok: false, msg: '这类选取增益一局只能获得一次。' };
      }
      run.pickBuffIds = (run.pickBuffIds || []).concat([buff.id]);
      notePickGot(run, buff.id);
      const pickKindW = buff.mods.pickWeaponPct ? 'weapon' : 'skill';
      logBuff(run, id, 'get', { detail: '选取型（待选目标）' });
      save();

      if (!hasPickTargets(run, pickKindW)) return deferPick(run, buff, pickKindW);
      run.pendingPick = pickKindW === 'weapon'
        ? { kind: 'weapon', buffId: buff.id, pct: buff.mods.pickWeaponPct }
        : { kind: 'skill', buffId: buff.id, pct: buff.mods.pickSkillPct };
      save();
      return { ok: true, pendingPick: run.pendingPick };
    }
    // 铭文不占栏位，具体效果在选定永久增益后应用。
    if (buff.mods && (buff.mods.pickPermanentFree || buff.mods.pickPermanentMul)) {
      if (!D().hasTag(buff, 'repeatable') && (run.pickBuffIds || []).includes(buff.id)) {
        return { ok: false, msg: '这类选取增益一局只能获得一次。' };
      }
      run.pickBuffIds = (run.pickBuffIds || []).concat([buff.id]).filter((v, i, a) => a.indexOf(v) === i);
      notePickGot(run, buff.id);
      logBuff(run, id, 'get', { detail: buff.name + '（待选永久增益）' });
      save();
      // 没有可选目标（一条永久增益都没有）→ 不要挂 pendingPick：挂了界面每次都弹同一个
      if (!hasPickTargets(run, 'permBuff', buff.id)) return deferPick(run, buff, 'permBuff');
      run.pendingPick = { kind: 'permBuff', buffId: buff.id };
      if (buff.mods.pickPermanentMul) run.pendingPick.mul = Number(buff.mods.pickPermanentMul) || 0;
      return { ok: true, pendingPick: run.pendingPick };
    }

    if (buff.mods && (buff.mods.pickBrandBreak || buff.mods.pickLimitedUses)) {
      if (!D().hasTag(buff, 'repeatable') && (run.pickBuffIds || []).includes(buff.id)) {
        return { ok: false, msg: '这类选取增益一局只能获得一次。' };
      }
      run.pickBuffIds = (run.pickBuffIds || []).concat([buff.id]).filter((v, i, a) => a.indexOf(v) === i);
      notePickGot(run, buff.id);
      const pickKind = buff.mods.pickBrandBreak ? 'brandBuff' : 'limitedBuff';
      logBuff(run, id, 'get', { detail: buff.name + '（待选目标）' });
      save();
      // 同上：没有可选的烙印 / 限次增益时不挂 pendingPick（否则弹窗永远关不掉）。
      if (!hasPickTargets(run, pickKind, buff.id)) return deferPick(run, buff, pickKind);
      run.pendingPick = pickKind === 'brandBuff'
        ? { kind: 'brandBuff', buffId: buff.id }
        : { kind: 'limitedBuff', buffId: buff.id, addUses: Math.max(1, Math.floor(Number(buff.mods.pickLimitedUses) || 1)) };
      save();
      return { ok: true, pendingPick: run.pendingPick };
    }

    if (buff.mods && buff.mods.permSlot) {
      if ((run.permSlotIds || []).includes(buff.id)) return { ok: false, msg: '这类扩容增益一局只能获得一次。' };
      run.permSlots = Math.max(0, Number(run.permSlots) || 0) + Number(buff.mods.permSlot);
      run.permSlotIds = (run.permSlotIds || []).concat([buff.id]);
      logBuff(run, id, 'get', { detail: '永久槽位 +' + Number(buff.mods.permSlot) });
      return { ok: true, granted: buff.mods.permSlot };
    }
    const listKey = buff.kind === 'permanent' ? 'permanent' : 'limited';
    const list = run[listKey] || (run[listKey] = []);

    let owned = null;
    for (const b of list) { if (b && b.id === id) owned = b; }

    let restackSlot = false;
    if (owned) {
      // 叠层上限：该增益自己的 maxStacks（可叠层的），否则全局 STACK_MAX。
      const cap = D().stackCap(buff);
      restackSlot = owned.stacks >= cap;
      // 限次类：同名再获得 = 直接把份数加到场次上。
      // 但一买就被这里拒掉「已经叠满了（上限 1 层）」—— 于是「持有时还能刷新」等于白刷。
      const usesOnly = usesStackable(buff);
      if (usesOnly && restackSlot) {
        const addUses = Math.max(1, Math.floor(Number(buff.uses) || 1));
        owned.uses = Math.max(0, Math.floor(Number(owned.uses) || 0)) + addUses;
        owned.on = true;
        applyBuffOnAcquire(run, buff);
        logBuff(run, id, 'stack', { stacks: owned.stacks, detail: '场次 +' + addUses + '（共 ' + owned.uses + '）' });
        save();
        return { ok: true, buff: buff, stacks: owned.stacks, uses: owned.uses, addedUses: addUses };
      }

      if (restackSlot && !permanentRestackable(buff)) {
        return { ok: false, msg: '【' + buff.name + '】已经叠满了（上限 ' + cap + ' 层）。' };
      }
      if (!restackSlot) {
      owned.stacks = Math.min(cap, owned.stacks + 1);

      if (buff.kind === 'limited') { if (run.mode !== 'tower') owned.uses += buff.uses || 1; owned.on = true; }
      applyBuffOnAcquire(run, buff);
      logBuff(run, id, 'stack', { stacks: owned.stacks, detail: '叠到 ×' + owned.stacks });
      return { ok: true, buff, stacks: owned.stacks };
      }

    }
    // 满格判定按加入后的占用：占位类增益会 +1，所以只要 permUsed + 1 > 上限就得替换。

    if (occupiesPermSlot(buff) && permUsed(run) + 1 > permSlots(run)) {
      if (!replaceId) return { ok: false, needsReplace: true, buff, msg: '永久增益已满，先选一个替换掉' };
      // `replaceId` 优先当 uid（精确替换被点的那一条）；否则按 id 取最后一条。
      const rn = Math.floor(Number(replaceId) || 0);
      let at = -1;
      if (rn > 0) at = list.findIndex((b) => b && Number(b.uid) === rn);
      if (at < 0) at = list.findIndex((b) => b && b.id === replaceId);
      if (at < 0) return { ok: false, needsReplace: true, buff, msg: '要替换的增益不存在' };
      const replacedRow = list[at];
      const replacedId = replacedRow.id;
      const replacedStacks = Math.max(1, Math.floor(Number(replacedRow && replacedRow.stacks) || 1));

      if (rowFreeOf(replacedRow)) {
        return { ok: false, needsReplace: true, buff, msg: '【' + replacedId + '】已被虚空铭文附魔、不占槽位，换它腾不出位置' };
      }
      list.splice(at, 1);
      resetGrowth(run, replacedId, replacedStacks, replacedRow);
      // 只移除被替换的那一条：不要去清同名的其它栏位的附魔标记。
      syncSlotFree(run);
      logBuff(run, replacedId, 'lose', { detail: '被【' + buff.name + '】替换掉' });
    }
    applyBuffOnAcquire(run, buff);

    const towerLimitedUses = run.mode === 'tower' ? 1 : (buff.uses || 1);
    list.push(buff.kind === 'limited'
      ? { id, stacks: 1, uses: towerLimitedUses, on: true, at: nextAcqSeq(run), uid: nextUid(run) }
      : { id, stacks: 1, at: nextAcqSeq(run), uid: nextUid(run) });
    // 自检：加入后占用不应超过上限（前面已按「加入后占用」判定过，正常不会触发）。
    if (buff.kind === 'permanent' && permUsed(run) > permSlots(run)
        && typeof console !== 'undefined' && console.warn) {
      console.warn('[tower] 永久增益占用槽位超上限：' + permUsed(run) + '/' + permSlots(run) + '（id=' + id + '）');
    }
    logBuff(run, id, 'get', { detail: restackSlot
      ? '新栏位（原栏位已叠满，继续叠加）'
      : (buff.kind === 'permanent' ? '永久' : (run.mode === 'tower' ? '下一场战斗' : ('限次 ' + towerLimitedUses + ' 场'))) });

    const resumed = resolveDeferredPicks(run);
    if (resumed) save();
    return { ok: true, buff, resumedPick: resumed || undefined };
  }

  function applyInstant(run, buff, opts) {
    if (D().hasTag(buff, 'hero')) return applyHeroGoods(run, buff, opts);

    if (buff.mods && buff.mods.rarityBoost) {
      run.rarityBoost = Math.max(0, Math.floor(Number(run.rarityBoost) || 0)) + 1;
      return { ok: true, msg: '本局稀有度提升已生效（' + run.rarityBoost + ' 层）', rarityBoost: run.rarityBoost };
    }
    const m = buff.mods || {};
    const out = { ok: true, buff, instant: true };
    if (m.instantCoins) {
      run.coins = Math.max(0, (run.coins || 0) + m.instantCoins);
      noteRunIncome(run, 'trialCoinsEarned', m.instantCoins);
      out.coins = m.instantCoins;
    }
    // 即时削弱 —— 累加到本局全局，下一场 buildFoe 起对所有敌人生效。
    // E07/E08 削生命上限（enemyMaxHpDown）、E11「挫锋」削攻击力（enemyPowerDown）。
    if (m.enemyMaxHpDown) {
      run.enemyMaxHpDown = Math.min(ENEMY_MAXHP_DOWN_CAP, Math.max(0, Number(run.enemyMaxHpDown) || 0) + Number(m.enemyMaxHpDown));
      out.enemyMaxHpDown = run.enemyMaxHpDown;
    }
    if (m.enemyPowerDown) {
      run.enemyPowerDown = Math.min(0.8, Math.max(0, Number(run.enemyPowerDown) || 0) + Number(m.enemyPowerDown));
      out.enemyPowerDown = run.enemyPowerDown;
    }
    if (m.instantRetry) {
      run.retryToken = Math.max(0, Number(run.retryToken) || 0) + Number(m.instantRetry);
      noteRunIncome(run, 'mintEarned', m.instantRetry);
      out.retryToken = run.retryToken;
    }

    if (m.shopHalf) {
      const add = Math.max(1, Math.floor(Number(m.shopHalf) || 1));
      run.shopHalfPending = Math.max(0, Math.floor(Number(run.shopHalfPending) || 0)) + add;
      out.shopHalfPending = run.shopHalfPending;
    }

    if (m.breakAllBrands) {
      const r = breakAllBrands(run);
      out.brokenBrands = r.copies;
      out.brokenNames = r.names;
      out.msg = r.copies > 0
        ? '所有烙印立刻破碎：' + r.names.join('、') + '（共 ' + r.copies + ' 份，已升级为全额并永久保留）'
        : '当前没有可破碎的烙印。';
    }
    if (m.shopDiscount) {
      // 即时类（E04 steam大促）走这条分支，不经过 applyBuffOnAcquire ——
      // 所以折扣比例必须在这里也记一份，否则 makeShop 只能退回默认的 5 折。
      run.shopDiscount = Math.max(0, Math.floor(Number(run.shopDiscount) || 0)) + 1;
      run.shopDiscountPct = Math.max(Number(run.shopDiscountPct) || 0, Number(m.shopDiscount) || 0);
      out.discount = m.shopDiscount;
    }
    if (m.openShop) {
// 整百层不开店，makeShop 可能返回 null。
      run.shop = makeShop(run);
      if (run.shop) {
        run.shop.postBattle = true;
        run.phase = 'shop';
        out.shop = true;
      }
    }
    save();
    return out;
  }

  // 限次增益的开关。`ref` 优先当 uid（精确切那一条），否则按 id 取第一条。
  function toggleLimited(ref, on) {
    const run = endless().run;
    if (!run) return { ok: false };
    const n = Math.floor(Number(ref) || 0);
    const list = run.limited || [];
    const b = (n > 0 ? list.find((x) => x && Number(x.uid) === n) : null)
      || list.find((x) => x.id === ref);
    if (!b) return { ok: false };
    if (D().isBladeId(b.id)) {
      if (run.bladeSacrificePending) return { ok: false, msg: '先完成这次献祭，再决定剑的开关。' };
      const want = on === undefined ? b.on === false : !!on;
      if (!want && b.forced === true) return { ok: false, msg: '渴血之剑正在强制苏醒，无法关闭。' };
    }
    b.on = on === undefined ? b.on === false : !!on;
    save();
    return { ok: true, id: b.id, uid: b.uid, on: b.on };
  }

  function toggleAllLimited(on) {
    const run = endless().run;
    if (!run) return { ok: false };
    const rows = (run.limited || []).filter((b) => b && D().BUFF_BY_ID[b.id] && !isBrandBuff(D().BUFF_BY_ID[b.id]));
    const want = on === undefined ? rows.some((b) => b.on === false) : !!on;
    let skipped = 0;
    for (const b of rows) {
      if (D().isBladeId(b.id) && (run.bladeSacrificePending || (!want && b.forced === true))) { skipped++; continue; }
      b.on = want;
    }
    save();
    return { ok: true, on: want, skipped };
  }
