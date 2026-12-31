  function normalizeSave(raw) {
    const next = Object.assign(clone(GData.NEW_PLAYER), raw);
    const now = nowMs();
    normalizeSavedProgress(next, raw, now);
    normalizeSavedRank(next, raw);
    normalizeSavedInventory(next, raw, now);
    normalizeSavedStages(next, raw);
    normalizeSavedMentors(next);
    normalizeSavedVillage(next, raw, ALTAR_BUFFS.length);
    normalizeSavedSocial(next, raw);
    normalizeSavedDaily(next, raw);
    normalizeSavedTower(next, raw);
    clampPermanentStats(next);
    return stripModernBlackContent(next);
  }

  function normalizeSavedProgress(next, raw, now) {
    next.level = Math.max(1, Math.min(MAX_PLAYER_LEVEL, integer(next.level, GData.NEW_PLAYER.level, 1)));
    for (const key of ['power', 'agility', 'speed', 'maxHp']) {
      next[key] = integer(next[key], GData.NEW_PLAYER[key], 1);
    }
    const legacyFreePoints = Math.min(100000, Math.max(0, integer(raw.freePoints, 0)));
    if (legacyFreePoints > 0) allocateRandomPointsTo(next, legacyFreePoints);
    delete next.freePoints;
    delete next.pointUndo;
    for (const key of ['exp', 'energy', 'goldPoint', 'goldCup', 'cupDebt', 'dailyWins', 'allWins', 'dailyFails', 'allFails', 'reborn', 'joinRankCount', 'lotteryFree', 'woodRecord', 'woodCount', 'woodDamage']) {
      next[key] = integer(next[key], GData.NEW_PLAYER[key]);
    }
    next.levelFrozen = raw.levelFrozen === true || Number(raw.levelFrozen) === 1 ? 1 : 0;
    next.woodBest = normalizeWoodBest(raw.woodBest);
    next.chestPending = normalizeChestPending(raw.chestPending);
    next.levelChests = Math.min(MAX_PLAYER_LEVEL - 70, Math.max(0, integer(raw.levelChests, 0)));
    next.blackCardsWeek = (() => {
      const src = object(raw.blackCardsWeek) ? raw.blackCardsWeek : {};
      return {
        week: typeof src.week === 'string' ? src.week : '',
        count: Math.max(0, Math.min(3, integer(src.count, 0))),
      };
    })();
    // 联机版无尽塔累计奖励账：只做形状清洗；额度按周增长由 TowerRewards.capForWeek 计算，
    // 服务端 `claimEndlessTower` 是唯一写入口，客户端读档不能按本机时钟把服务端账抹掉。
    next.towerWeek = (() => {
      const tr = (typeof window !== 'undefined' && window.TowerRewards) || null;
      if (tr && typeof tr.normalizeWeek === 'function') return tr.normalizeWeek(raw.towerWeek);
      const src = object(raw.towerWeek) ? raw.towerWeek : {};
      const week = typeof src.week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(src.week) ? src.week : '';
      // TowerRewards 未加载时只清洗形状，不能把累计值夹回一周额度。
      return { week, tickets: Math.max(0, integer(src.tickets, 0)), runs: [] };
    })();
    next.blackTowerLayer = Math.max(0, integer(raw.blackTowerLayer, 0));
    next.blackBox100 = raw.blackBox100 === true;
// 体力上限由等级直接决定（满级 90 级 = 200），再叠上超级松鼠的增量；旧档的旧曲线超额值在这里被收回。
    {
      const v = object(raw.vip) ? raw.vip : {};
// 体力上限的 +60 只在「读档时 VIP 仍在有效期」才给；capApplied 另有含义
// （特权 5 的装备格子是首次开通永久生效，所以不能拿它来判断体力）
      const vipOn = Number(v.until) > now;
      next.maxEnergy = energyCapForLevel(next.level) + (vipOn ? VIP_ENERGY_BONUS : 0);
    }
    next.energy = Math.min(ENERGY_HARD_CAP, next.energy);
  }

  function normalizeSavedRank(next, raw) {
    next.integral = next.integral == null ? null : integer(next.integral, 0);
    next.rankCupClaimWeek = typeof raw.rankCupClaimWeek === 'string' ? raw.rankCupClaimWeek : '';
    next.arenaCupToday = Math.max(0, integer(next.arenaCupToday, 0, 0));
    next.arenaCupDate = validLocalDate(next.arenaCupDate) ? next.arenaCupDate : '';
    // ≤1.0.93 客户端的席位只读这两个字段；必须由 arenaCupToday 覆盖，不能沿用旧的“当日全部金杯进账”。
    next.goldCupToday = next.arenaCupToday;
    next.goldCupDate = next.arenaCupDate;

    next.rankPurchases = normalizePurchases(raw.rankPurchases);
    next.rankPurchaseTotals = normalizePurchases(raw.rankPurchaseTotals);
    next.rankMonthPurchases = normalizePurchases(raw.rankMonthPurchases);
    next.rankPurchaseMonth = typeof raw.rankPurchaseMonth === 'string' ? raw.rankPurchaseMonth : '';
    // 永久属性货的累计额度账：`rankStatUsed` 是四件商品合计已兑换次数，
    // `rankStatMigrated` 保证月度旧账只搬一次（服务端读档不会重置它）。
    next.rankStatUsed = Math.max(0, integer(raw.rankStatUsed, 0));
    next.rankStatMigrated = raw.rankStatMigrated === true;
    // 一次性迁移标记：把改版前按周账里的狂战件数搬进月度账（只做一次）。
    next.rankBerserkMigrated = raw.rankBerserkMigrated === true;
    // 一次性迁移标记：魔法袋从每月限兑改回每周限兑（只做一次）。
    next.rankBagWeeklyMigrated = raw.rankBagWeeklyMigrated === true;
    // 旧存档最多 12 个汉字，保留原样；新昵称在注册时已按 7 个字收口。
    {
      const rawName = typeof next.name === 'string' ? next.name.trim() : '';
      const rules = typeof window !== 'undefined' && window.NicknameRules;
      next.name = rawName
        ? (rules && typeof rules.truncate === 'function' ? (rules.truncate(rawName, 36) || '小松鼠') : rawName.slice(0, 20))
        : '小松鼠';
    }
  }

  function normalizeSavedInventory(next, raw, now) {
    next.lastEnergyTs = Number(next.lastEnergyTs) > 0 ? Math.min(now, integer(next.lastEnergyTs, now, 1)) : now;
    next.upgradeFails = (() => {
      const src = object(raw.upgradeFails) ? raw.upgradeFails : {};
      const out = {};
      for (const key of Object.keys(src)) {
        if (!/^[ws]\d+$/.test(key)) continue;
        const v = integer(src[key], 0);
        if (v > 0) out[key] = Math.min(999, v);
      }
      return out;
    })();
    next.trueUpgrades = (object(raw.trueUpgrades) && raw.trueUpgrades.date === localDate())
      ? { date: raw.trueUpgrades.date, count: Math.max(0, integer(raw.trueUpgrades.count, 0)) }
      : { date: localDate(), count: 0 };
    next.earnHistory = (Array.isArray(raw.earnHistory) ? raw.earnHistory : [])
      .filter((d) => object(d) && validLocalDate(d.date))
      .slice(-EARN_DAYS)
      .map((d) => ({ date: d.date, exp: Math.max(0, integer(d.exp, 0)), gold: Math.max(0, integer(d.gold, 0)) }));
    next.weapons = normalizeItems(next.weapons, weaponsMap);
    next.skills = normalizeItems(next.skills, skillsMap);
    for (const key of ['props', 'propsStates']) {
      const source = object(next[key]) ? next[key] : {};
      next[key] = {};
      for (const id of Object.keys(source)) {
        if (CURRENCY_PROP_IDS.includes(Number(id))) continue;
        const count = Math.min(PROP_HARD_CAP, integer(source[id], 0));
        if (propMap.getValue(id) && count > 0) next[key][id] = count;
      }
    }
    next.gears = normalizeGears(next.gears, next.level);
    // 旧档可能已领过 5 级教程装备，不能重复发放。
    if (raw.starterGearGiven === true) next.starterGearGiven = true;
    else if (raw.starterGearGiven === false) next.starterGearGiven = false;
    else next.starterGearGiven = Number(next.level) > 5
      || (Array.isArray(next.gears) && next.gears.length > 0)
      || !!(raw.tutorial && raw.tutorial.gearsGift === true);
  }

  function normalizeSavedStages(next, raw) {
    next.stages = object(next.stages) ? next.stages : {};
    normalizeWSChoices(next);
    const savedRuns = object(next.stageRuns) ? next.stageRuns : {};
    next.stageRuns = {};
    for (const id of Object.keys(savedRuns)) {
      const run = savedRuns[id];
      if (!npcOf(Number(id), 1) || !object(run)) continue;
      next.stageRuns[id] = { npcIndex: Math.min(3, integer(run.npcIndex, 1, 1)), revives: Math.min(2, integer(run.revives, 0)), needsRevive: run.needsRevive === true, masterOnly: run.masterOnly === true, masterFree: run.masterFree === true };
      if (Number.isFinite(Number(run.carryHp))) next.stageRuns[id].carryHp = Math.max(0, Math.min(1, Number(run.carryHp)));
      // 徒弟战败后留给师父的那一场：对手剩余血量比例（见 stagePrenticeLost）。
      if (run.foeCarryHp != null && Number.isFinite(Number(run.foeCarryHp))) next.stageRuns[id].foeCarryHp = Math.max(0, Math.min(1, Number(run.foeCarryHp)));
    }
    // `stages` 必须像 `stageRuns` 一样重建一个新对象：直接原地改会让
    // `runOnSave` 的 before/after 共用同一份 `stages`，diff 认为没变 → 服务端已通关、
    const savedStages = object(next.stages) ? next.stages : {};
    next.stages = {};
    for (const id of Object.keys(savedStages)) {
      const progress = savedStages[id];
      if (!npcOf(Number(id), 1) || !object(progress)) continue;
      if (!next.stageRuns[id] && (progress.keep === true || (!object(raw.stageRuns) && progress.passed !== true && Number(progress.npcIndex) > 1))) {
        next.stageRuns[id] = { npcIndex: Math.min(3, integer(progress.npcIndex, 1, 1)), revives: Math.min(2, integer(progress.revives, 0)), needsRevive: progress.revive === true };
      }
      next.stages[id] = { npcIndex: Math.min(3, integer(progress.npcIndex, 1, 1)), passed: progress.passed === true };
      if (next.stages[id].passed) next.stages[id].npcIndex = 3;
    }
    next.wears = object(next.wears) ? next.wears : {};
  }

  function normalizeSavedMentors(next) {
    let recruitEnergyRefund = 0;
// 师徒：旧存档只有 {name, level}，补齐属性/武器技能/日贡字段
    next.master = object(next.master) && typeof next.master.name === 'string' ? {
      name: next.master.name.slice(0, 20),
      level: integer(next.master.level, 1, 1),
      power: Number.isFinite(Number(next.master.power)) ? Number(next.master.power) : null,
      agility: Number.isFinite(Number(next.master.agility)) ? Number(next.master.agility) : null,
      speed: Number.isFinite(Number(next.master.speed)) ? Number(next.master.speed) : null,
      hp: Number.isFinite(Number(next.master.hp)) ? Number(next.master.hp) : null,
      weapons: Array.isArray(next.master.weapons) ? next.master.weapons.slice(0, 20) : [],
      skills: Array.isArray(next.master.skills) ? next.master.skills.slice(0, 20) : [],
      // 真人师父 / 人机师父的来源标记必须保留：注销、出师、逐出都按它清理。
      accountId: Math.max(0, integer(next.master.accountId, 0)),
      tag: String(next.master.tag || '').slice(0, 12),
      bot: next.master.bot === true,
    } : null;
    // 没有师父就不能保留「师父驾到」：无主技能在读档时统一清掉。
    if (!next.master) {
      next.skills = next.skills.filter((entry) => Number(String(entry).split(':')[0]) !== MASTER_SKILL_ID);
    }
    next.prentices = (Array.isArray(next.prentices) ? next.prentices : [])
      .filter((p) => object(p) && typeof p.name === 'string')
      .slice(0, 3)
      .map((p) => ({
        name: p.name.slice(0, 20),
        level: integer(p.level, 1, 1),
        exp: integer(p.exp, 0),
        power: integer(p.power, 0, 0), agility: integer(p.agility, 0, 0),
        speed: integer(p.speed, 0, 0), hp: integer(p.hp, 0, 0),
        weapons: Array.isArray(p.weapons) ? p.weapons.slice(0, 20) : [],
        skills: Array.isArray(p.skills) ? p.skills.slice(0, 20) : [],
        // 收徒时存下的装备快照：关卡「徒弟先上阵」要用它给徒弟穿装备。
        gears: normalizeFoeGears(p.gears),

        accountId: Math.max(0, integer(p.accountId, 0)),
        realId: Math.max(0, integer(p.realId, 0)),
        tag: String(p.tag || '').slice(0, 12),
        bot: p.bot === true,
        since: validLocalDate(p.since) ? p.since : localDate(),
        joinedAt: Number(p.joinedAt) > 0 ? Number(p.joinedAt) : localDateTime(validLocalDate(p.since) ? p.since : localDate(), 0, 0),
        lastExpDate: typeof p.lastExpDate === 'string' ? p.lastExpDate : '',
        tributeClaimedDate: validLocalDate(p.tributeClaimedDate) ? p.tributeClaimedDate : '',
      }));
    if (object(next.recruitChallenge) && next.recruitChallenge.fee === 10 && typeof next.recruitChallenge.token === 'string') {
      next.goldPoint += 10;
      recruitEnergyRefund = Math.max(0, Number(next.recruitChallenge.energyFee) || 0);
    }
    next.recruitChallenge = null;
    if (recruitEnergyRefund) next.energy = Math.min(next.maxEnergy || ENERGY_HARD_CAP, next.energy + recruitEnergyRefund);
    next.masterKickDate = typeof next.masterKickDate === 'string' ? next.masterKickDate : '';
  }

  function normalizeSavedSocial(next, raw) {
    next.battles = normalizeBattleHistory(next.battles).map(compactOnlineBattle);
    // WebView 每次启动都是新的数据目录，localStorage 不跨次启动保留，于是每次打开游戏
    // 落进存档就跟着 save/progress.json 走，换机器同步也一致（红点不会再重复亮）。
    // 形状只做浅校验：非负整数、不超过当前时间（未来时间会让红点再也不亮）。
    next.msgSeenAt = Math.min(Date.now(), integer(next.msgSeenAt, 0, 0));
// 好友：只保留名字合法的条目，等级夹在 1~满级；500 是防滥用安全线（原版无上限，见 FRIEND_LIMIT）

    const friendNames = new Set();
    next.friends = (Array.isArray(raw.friends) ? raw.friends : []).filter((f) => object(f) && typeof f.name === 'string' && f.name.trim())
      .filter((f) => {
        const name = String(f.name).trim().slice(0, 20);
        if (!name || friendNames.has(name)) return false;
        friendNames.add(name);
        return true;
      })
      .slice(0, FRIEND_LIMIT).map((f) => ({
        name: String(f.name).trim().slice(0, 20),
        accountId: Math.max(0, integer(f.accountId != null ? f.accountId : f.remoteId, 0)),
        remoteId: Math.max(0, integer(f.remoteId != null ? f.remoteId : f.accountId, 0)),
        snapshotId: typeof f.snapshotId === 'string' ? f.snapshotId.slice(0, 80) : '',
        level: Math.max(1, Math.min(MAX_PLAYER_LEVEL, integer(f.level, 1, 1))),
        power: integer(f.power, GData.NEW_PLAYER.power, 1),
        agility: integer(f.agility, GData.NEW_PLAYER.agility, 1),
        speed: integer(f.speed, GData.NEW_PLAYER.speed, 1),
        hp: integer(f.hp, GData.NEW_PLAYER.maxHp, 1),
        note: typeof f.note === 'string' ? f.note.slice(0, 12) : '',
        since: validLocalDate(f.since) ? f.since : localDate(),
      }));
    next.dailyClaimDate = typeof next.dailyClaimDate === 'string' ? next.dailyClaimDate : '';

    next.loginStreak = Math.max(0, integer(next.loginStreak, 0, 0));

    next.friendMessages = {};
    if (object(raw.friendMessages)) {
      for (const name of Object.keys(raw.friendMessages).slice(0, FRIEND_LIMIT)) {
        const list = Array.isArray(raw.friendMessages[name]) ? raw.friendMessages[name] : [];
        const clean = list.filter((m) => object(m) && typeof m.text === 'string' && m.text.trim())
          .slice(-50)
          .map((m) => ({
            text: String(m.text).trim().slice(0, 80),
            at: Math.max(0, Math.min(Date.now(), integer(m.at, 0, 0))),
          }));
        if (clean.length) next.friendMessages[String(name).trim().slice(0, 20)] = clean;
      }
    }
  }

  function normalizeSavedDaily(next, raw) {
    next.quests = object(raw.quests) && Array.isArray(raw.quests.list) && typeof raw.quests.date === 'string' ? clone(raw.quests) : null;
    next.dailyCounters = object(raw.dailyCounters) && typeof raw.dailyCounters.date === 'string' ? clone(raw.dailyCounters) : null;
    next.dailyStatsDate = typeof next.dailyStatsDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(next.dailyStatsDate) ? next.dailyStatsDate : '';

    next.challengeDaily = object(raw.challengeDaily) && validLocalDate(raw.challengeDaily.date)
      ? { date: raw.challengeDaily.date, counts: normalizeChallengeCounts(raw.challengeDaily.counts) }
      : null;
    next.shopPurchaseDate = typeof next.shopPurchaseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(next.shopPurchaseDate) ? next.shopPurchaseDate : '';
    next.shopPurchases = {};
    if (object(raw.shopPurchases)) for (const id of Object.keys(raw.shopPurchases)) {
      if (propMap.getValue(id)) next.shopPurchases[id] = integer(raw.shopPurchases[id], 0);
    }
// 本机偏好（音乐音量/静音、分辨率、全面屏）也写进存档：换浏览器或换机器同步后设置还在。
    next.settings = normalizeSettings(raw.settings);
  }
