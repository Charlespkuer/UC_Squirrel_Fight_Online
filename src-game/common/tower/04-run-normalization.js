  // 深校验一份读档出来的 run：坏档直接作废（不收费、不掉层）。
  function normalizeRun(run, mode) {
    const layer = Math.floor(Number(run.layer));
    if (!Number.isFinite(layer) || layer < 1 || !Array.isArray(run.plan) || !run.plan.length) return null;
    delete run.__normVer;
    delete run.postBattleShop;
    run.mode = mode;
    run.layer = layer;
    run.idx = Math.min(run.plan.length - 1, savedCount(run.idx));
    run.carry = Math.max(0.01, clamp01(run.carry == null ? 1 : run.carry));
    if (mode === 'endless' && run.ruleset === 'hero') {
      if (!normalizeHeroRun(run)) return null;
    } else run.ruleset = 'default';

    // 两种旧档布局共用这一次映射。新 T04 与旧 T04 含义不同，不能对已迁移的行再次查表。
    const data = D();
    const legacy = run.buffVer !== data.BUFF_VER;
    const savedBuff = (id) => {
      if (typeof id !== 'string') return null;
      const key = (legacy && data.LEGACY_BUFF_IDS[id]) || id;
      const def = data.BUFF_BY_ID[key];
      return def && def.id === key ? def : null;
    };
    normalizeBuffRows(run, savedBuff);
    normalizeBattleChoices(run, savedBuff);
    run.buffVer = data.BUFF_VER;
    normalizeLayerProgress(run);

    if (mode === 'tower') run.pot = savedCount(run.pot);
    else {
      normalizeEndlessProgress(run);
      normalizeFragileMarks(run);
      normalizeRunShop(run);
      // 待选目标依赖整理后的增益栏、勇者装备和商店，必须最后检查。
      parkStalePendingPick(run);
      ensureRunStats(run);
    }
    return run;
  }

  function savedCount(value) {
    const n = Math.floor(Number(value));
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  }

  function normalizeHeroRun(run) {
    run.hero = window.TowerHero && TowerHero.normalize(run.hero);
    if (!run.hero) return false;
    const seenMentor = !!(run.hero.events && run.hero.events.mentor);
    run.heroMentorMintDone = run.heroMentorMintDone === true || seenMentor;
    run.heroMentorPending = run.heroMentorPending === true && !seenMentor;
    run.eventRegen = (Array.isArray(run.eventRegen) ? run.eventRegen : [])
      .map((e) => ({
        id: String((e && e.id) || 'event'),
        pct: clamp01(e && e.pct),
        left: savedCount(e && e.left),
      }))
      .filter((e) => e.pct > 0 && e.left > 0);
    return true;
  }

  function normalizeLayerProgress(run) {
    run.mechs = [];
    run.enemyPowerDown = Math.max(0, Math.min(0.8, Number(run.enemyPowerDown) || 0));
    run.storyQueue = (Array.isArray(run.storyQueue) ? run.storyQueue : [])
      .map((id) => String(id || '')).filter(Boolean).slice(-4);
    if (run.pillSlots) delete run.pillSlots;
    run.enemyMaxHpDown = Math.max(0, Math.min(ENEMY_MAXHP_DOWN_CAP, Number(run.enemyMaxHpDown) || 0));
    run.legendPity = savedCount(run.legendPity);
    run.patrolMeetNo = savedCount(run.patrolMeetNo);
    const patrolStoryAt = Math.floor(Number(run.patrolStoryAt) || 0);
    if (patrolStoryAt > 0) run.patrolStoryAt = patrolStoryAt;
    else delete run.patrolStoryAt;
    run.patrolDoneBlock = savedCount(run.patrolDoneBlock);
    run.patrolDoneWins = savedCount(run.patrolDoneWins);
    const mirrorTaken = Math.floor(Number(run.mirrorTaken) || 0);
    if (mirrorTaken > 0) run.mirrorTaken = mirrorTaken;
    else delete run.mirrorTaken;
    const cleanMirror = cleanMirrorSnapshot(run.mirrorSnapshot);
    if (cleanMirror) run.mirrorSnapshot = cleanMirror;
    else delete run.mirrorSnapshot;
    run.x00PreNo = Math.max(0, Math.min(2, Math.floor(Number(run.x00PreNo) || 0)));
    run.x00stage = Math.max(0, Math.min(4, Math.floor(Number(run.x00stage) || 0)));
    run.skippedBattles = Math.min(run.plan.length, savedCount(run.skippedBattles));
  }

  function normalizeBattleChoices(run, savedBuff) {
    const cleanChoiceList = (list) => (Array.isArray(list) ? list.map((c) => {
      const def = savedBuff(typeof c === 'string' ? c : (c && c.id));
      return def ? { type: 'buff', id: def.id } : null;
    }).filter(Boolean).slice(0, 8) : []);
    run.choices = cleanChoiceList(run.choices);
    run.choiceQueue = (Array.isArray(run.choiceQueue) ? run.choiceQueue : [])
      .map((q) => ({ choices: cleanChoiceList(q && q.choices),
        kind: (q && q.kind === 'patrolLegendary') ? 'patrolLegendary' : 'normal' }))
      .filter((q) => q.choices.length);
    if (!run.choices.length) { run.choices = null; run.choicesKind = null; }
    else run.choicesKind = run.choicesKind === 'patrolLegendary' ? 'patrolLegendary' : 'normal';
    if (!run.choices) advanceChoiceQueue(run);
    const pendingRetry = run.pendingRetry;
    if (pendingRetry && typeof pendingRetry === 'object'
        && Number(pendingRetry.layer) === run.layer && Number(pendingRetry.idx) === run.idx) {
      run.pendingRetry = { layer: run.layer, idx: run.idx, battleNo: run.idx + 1,
        battleCount: run.plan.length, score: Math.max(0, Number(run.score) || 0) };
    } else delete run.pendingRetry;
    run.battleSerial = savedCount(run.battleSerial);
    const battleSeed = Math.floor(Number(run.battleChoiceSeed));
    if (Number.isFinite(battleSeed) && battleSeed > 0) run.battleChoiceSeed = battleSeed >>> 0;
    else delete run.battleChoiceSeed;
  }

  function cleanBuffRow(b, def) {
    // 新 C21 每次独占一栏，旧档已叠加的暴击率仍要留到本局结束。
    const cap = def.id === 'C21' ? Math.max(3, D().stackCap(def)) : D().stackCap(def);
    const row = { id: def.id, stacks: Math.max(1, Math.min(cap, savedCount(b.stacks))) };
    for (const key of ['at', 'uid', 'fragileSeed']) {
      const n = savedCount(b[key]);
      if (n) row[key] = n;
    }
    if (b.spend != null) row.spend = Math.max(0, Number(b.spend) || 0);
    if (b.procs != null) row.procs = savedCount(b.procs);
    if (b.limitedSpend != null) row.limitedSpend = Math.max(0, Number(b.limitedSpend) || 0);
    const grow = cleanGrowObj(b.grow);
    if (grow) row.grow = grow;
    if (b.slotFree === true) row.slotFree = true;
    const ench = rowEnchantsOf(b).filter(Boolean);
    if (ench.length) row.enchants = Array.from(new Set(ench.map(String)));
    const mul = rowEnchMulOf(b);
    if (mul !== 1) row.enchMul = mul;
    return row;
  }

  function normalizeBuffRows(run, savedBuff) {
    const data = D();
    const list = (v) => Array.isArray(v) ? v : [];
    const legacyPerm = !Array.isArray(run.permanent);
    const legacyLim = !Array.isArray(run.limited);
    const permanent = legacyPerm ? list(run.buffs).concat(list(run.layerBuffs)) : run.permanent;
    const limited = legacyLim ? list(run.battleBuffs).concat(list(run.layerBuffs)) : run.limited;
    run.permanent = permanent.map((b) => {
      const def = savedBuff(b && b.id);
      if (!def || data.isBladeId(def.id) || (legacyPerm && def.kind !== 'permanent')) return null;
      return cleanBuffRow(b, def);
    }).filter(Boolean);
    run.limited = limited.map((b) => {
      const def = savedBuff(b && b.id);
      if (!def || def.kind !== 'limited' || data.isBladeId(def.id)) return null;
      const uses = legacyLim && b.uses == null ? savedCount(def.uses) || 1 : savedCount(b.uses);
      if (!uses) return null;
      const row = cleanBuffRow(b, def);
      row.uses = uses;
      row.on = b.on !== false;
      return row;
    }).filter(Boolean);
    normalizeBlade(run, limited.find(data.isBladeBuff) || permanent.find(data.isBladeBuff));
    if (run.mode === 'tower') {
      for (const row of run.limited) { row.uses = 1; row.on = true; }
    }
    if (!Array.isArray(run.buffs)) run.buffs = [];
    normalizeBuffIdentity(run);
    normalizeBuffSlots(run);
    migrateSpendProgress(run);
    if (!run.growByRow) migrateRowGrowth(run);
  }

  function normalizeBlade(run, blade) {
    run.bladeEventDone = savedCount(run.bladeEventDone);
    if (!blade) {
      delete run.bladeSacrificePending;
      delete run.bladeEventPending;
      return;
    }
    // 剑只有一把，保留活性、献祭等专有状态。王者与涸血的 -1 代表永续。
    const def = D().BUFF_BY_ID[blade.id];
    blade.id = def.id;
    blade.stacks = Math.max(1, Math.min(D().BLADE.maxStacks, savedCount(blade.stacks)));
    blade.uses = def.uses < 0 ? -1 : savedCount(blade.uses) || def.uses;
    blade.on = blade.on !== false;
    blade.idleBattles = savedCount(blade.idleBattles);
    blade.forced = blade.forced === true;
    blade.suppressStreak = Math.min(2, savedCount(blade.suppressStreak));
    run.limited.push(blade);
    if (run.bladeSacrificePending !== true) delete run.bladeSacrificePending;
    const evt = run.bladeEventPending;
    if (evt && Number(evt.layer) === run.layer) run.bladeEventPending = { layer: run.layer, id: 'bladeEvent' };
    else delete run.bladeEventPending;
  }

  function normalizeBuffIdentity(run) {
    // 先为已有编号留位。前一条缺编号时，不能抢走后面同名栏的 uid 或获得顺序。
    const rows = run.permanent.concat(run.limited);
    run.rowUidSeq = savedCount(run.rowUidSeq);
    run.acqSeq = savedCount(run.acqSeq);
    for (const row of rows) {
      run.rowUidSeq = Math.max(run.rowUidSeq, savedCount(row.uid));
      run.acqSeq = Math.max(run.acqSeq, savedCount(row.at));
    }
    const seen = new Set();
    for (const row of rows) {
      const uid = savedCount(row.uid);
      row.uid = !uid || seen.has(uid) ? nextUid(run) : uid;
      seen.add(row.uid);
      if (run.mode === 'endless') row.at = savedCount(row.at) || nextAcqSeq(run);
    }
  }

  function normalizeBuffSlots(run) {
    const cleanIds = (v) => (Array.isArray(v) ? v.filter((id) => typeof id === 'string' && id) : []);
    run.permSlotIds = cleanIds(run.permSlotIds);
    const slotFromIds = run.permSlotIds.reduce((sum, id) => {
      const def = D().BUFF_BY_ID[id];
      return sum + Math.max(0, Number(def && def.mods && def.mods.permSlot) || 0);
    }, 0);
    run.permSlots = Math.max(slotFromIds, Math.max(0, Number(run.permSlots) || 0));
    run.pickBuffIds = cleanIds(run.pickBuffIds);
    // 旧档按 id 记录免占位，迁到首个同名栏即可。不能按数组长度截断含免占位的列表。
    for (const id of cleanIds(run.slotFreeIds)) {
      const rows = run.permanent.filter(b => b.id === id);
      if (rows.length && !rows.some(rowFreeOf)) rows[0].slotFree = true;
    }
    syncSlotFree(run);
    repairPermanentSlots(run, run.permanent);
  }

  function migrateSpendProgress(run) {
    if (run.pickGot && typeof run.pickGot === 'object') {
      const cleanGot = {};
      for (const k of Object.keys(run.pickGot)) {
        const v = savedCount(run.pickGot[k]);
        if (v > 0) cleanGot[k] = v;
      }
      run.pickGot = cleanGot;
    }
    const legacy = Math.max(0, Number(run.shopSpend) || 0);
    const legacyProcs = savedCount(run.shopSpendProcs);
    const legacy58 = Math.max(0, Number(run.shopSpendLimited) || 0);
    const row36 = (run.permanent || []).find((b) => b && b.id === 'C36');
    const row58 = (run.permanent || []).find((b) => b && b.id === 'C58');
    if (row36) {
      if (row36.spend == null && row36.procs == null && (legacy > 0 || legacyProcs > 0)) {
        row36.spend = legacy; row36.procs = legacyProcs;
      }
      row36.spend = Math.max(0, Number(row36.spend) || 0);
      row36.procs = savedCount(row36.procs);
    }
    if (row58) {
      if (row58.limitedSpend == null && legacy58 > 0) row58.limitedSpend = legacy58;
      row58.limitedSpend = Math.max(0, Number(row58.limitedSpend) || 0);
    }
    syncSpendMirrors(run);
  }

  function migrateRowGrowth(run) {
    // 旧档只有整局合计，分配给首个同名栏，移除这条时才能精确扣回。
    const rows = run.permanent.concat(run.limited);
    const assign = (id, key) => growAdd(rows.find(row => row.id === id), key, run[key]);
    assign('C06', 'killPower');
    assign('C07', 'winMaxHp');
    assign('C11', 'winHpFlat');
    assign('C12', 'winStatPower');
    assign('C12', 'winStatAgility');
    assign('C12', 'winStatSpeed');
    assign('C25', 'sellBonus');
    assign('C48', 'winTakenMul');
    run.growByRow = 1;
  }

  function normalizeFragileMarks(run) {
    run.fragileBase = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBase || {});
    run.fragileBurned = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBurned || {});
    if (!run.fragileAliveFull) {
      for (const k of ['power', 'agility', 'speed']) {
        run.fragileBase[k] = Math.max(0, Number(run.fragileBase[k]) || 0) / 2;
      }
      run.fragileAliveFull = 1;
    }
    run.fragileGot = Object.assign({}, run.fragileGot || {});
    run.fragileCoinBase = savedCount(run.fragileCoinBase);
    run.fragileCoinBurned = Array.isArray(run.fragileCoinBurned)
      ? run.fragileCoinBurned.map((v) => Math.max(0, Number(v) || 0)).filter((v) => v > 0) : [];
    run.fragileHealBurned = Array.isArray(run.fragileHealBurned)
      ? run.fragileHealBurned.map((v) => Math.max(0, Number(v) || 0)).filter((v) => v > 0) : [];
    // C52 的治疗层数与 C49 共用过计数器，只能拆分一次。
    if (run.fragileHealBase === undefined) {
      const c52 = (run.limited || []).reduce((n, b) => n + (b && b.id === 'C52' ? Math.max(0, Math.floor(Number(b.stacks) || 1)) : 0), 0);
      run.fragileHealBase = c52;
      if (c52 > 0) run.fragileMulBase = Math.max(0, Math.floor(Number(run.fragileMulBase) || 0) - c52);
    }
    run.fragileHealBase = savedCount(run.fragileHealBase);
    run.brokenMarks = Array.isArray(run.brokenMarks)
      ? run.brokenMarks.filter((m) => m && typeof m.kind === 'string')
        .map((m) => ({
          kind: m.kind,
          legacy: m.legacy === true,
          stat: typeof m.stat === 'string' ? m.stat : undefined,
          pct: Math.max(0, Number(m.pct) || 0),
          alive: Math.max(0, Number(m.alive) || 0),
          burned: Math.max(0, Number(m.burned) || 0),
        })) : [];
    run.fragileMulBase = savedCount(run.fragileMulBase);
    run.fragileMulBurned = savedCount(run.fragileMulBurned);
    if (run.fragileMulBurned > 0 &&
        !run.brokenMarks.some((m) => m.kind === 'final')) {
      run.brokenMarks.push({ kind: 'final', alive: 0.25, burned: 0.5, legacy: true });
    }
    for (const k of ['power', 'agility', 'speed']) {
      run.fragileBase[k] = Math.max(0, Number(run.fragileBase[k]) || 0);
      run.fragileBurned[k] = Math.max(0, Number(run.fragileBurned[k]) || 0);
      if (run.fragileBurned[k] > 0 &&
          !run.brokenMarks.some((m) => m.kind === 'stat' && m.stat === k)) {
        run.brokenMarks.push({ kind: 'stat', stat: k, pct: run.fragileBurned[k], legacy: true });
      }
    }
    if (run.stickyStat) {
      for (const k of ['power', 'agility', 'speed']) {
        const oldv = Math.max(0, Number(run.stickyStat[k]) || 0);
        if (oldv > run.fragileBurned[k]) run.fragileBurned[k] = oldv;
      }
      delete run.stickyStat;
    }
    run.fragileSeeds = Object.assign({}, run.fragileSeeds || {});
  }

  function normalizeRunShop(run) {
    run.mintGroup = Number.isFinite(Number(run.mintGroup)) && Number(run.mintGroup) >= 0
      ? Math.floor(Number(run.mintGroup)) : -1;
    run.shopHalfPending = savedCount(run.shopHalfPending);
    if (run.shop && (typeof run.shop !== 'object' || Array.isArray(run.shop))) run.shop = null;
    if (run.shop && !Array.isArray(run.shop.slots)) run.shop.slots = [];
    if (run.shop) run.shop.halfPerPage = savedCount(run.shop.halfPerPage);
    if (run.shop && run.shop.mint) {
      run.shop.mint = true;
      run.shop.rerollCount = savedCount(run.shop.rerollCount);
      run.shop.rerollFree = (Number(run.shop.rerollCount) || 0) === 0;
      run.shop.swapped = run.shop.swapped === true;
      run.shop.swapOpen = run.shop.swapOpen === true;
      run.shop.layer = Math.max(1, Math.floor(Number(run.shop.layer) || Number(run.layer) || 1));
    }
    if (['shop', 'checkpoint', 'sacrifice', 'patrolToll', 'patrolDiscard', 'mirror'].indexOf(run.phase) < 0) run.phase = null;
  }

  // 只缓存当前内存里的对局。读档和铸币回滚都会换对象，必须重新校验。
  const normalizedRuns = new WeakMap();

  function normalizeRunCached(run, mode) {
    if (!run || typeof run !== 'object') return null;
    if (window.State && window.State.testMode) return normalizeRun(run, mode);
    if (normalizedRuns.get(run) === mode) return run;
    const out = normalizeRun(run, mode);
    if (out) normalizedRuns.set(out, mode);
    return out;
  }
