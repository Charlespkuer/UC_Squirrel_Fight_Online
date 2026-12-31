  function statPoints(source, key) {
    const s = object(source) ? source : S;
    const raw = Math.max(0, Number(s && s[STAT_FIELDS[key]]) || 0);
    return key === 'hp' ? raw / HP_PER_STAT : raw;
  }

  function statShares(source) {
    const s = object(source) ? source : S;
    let total = 0;
    const raw = {};
    for (const key of SHARE_KEYS) {
      raw[key] = Math.max(0, Number(s && s[STAT_FIELDS[key]]) || 0);
      total += raw[key];
    }
    const out = {};
    for (const key of SHARE_KEYS) out[key] = total > 0 ? raw[key] / total : 1 / SHARE_KEYS.length;
    return out;
  }

  function forcedStat(source) {
    const shares = statShares(source);
    const low = SHARE_KEYS.filter((key) => shares[key] < STAT_SHARE_MIN - 1e-9);
    if (!low.length) return null;
    return low.reduce((a, b) => (shares[b] < shares[a] ? b : a));
  }

  function lowestStat(source) {
    const vals = {};
    for (const key of STAT_KEYS) vals[key] = statPoints(source, key);
    return STAT_KEYS.reduce((a, b) => (vals[b] < vals[a] ? b : a));
  }

  function grantPoint(target) {
    if (!S || !STAT_KEYS.includes(target)) return false;
    if (Math.floor(statCapRoom()) < 1) return false; // 离线版 651 硬上限；联机版 Infinity
    S[STAT_FIELDS[target]] += STAT_GAIN[target];
    return true;
  }

  // 记下「今天」自己赚到多少经验与金松果，徒弟日供按昨天这条流水结算。
  // 经验只有 gainExp 一个入口、金松果统一走 addGold()，所以两个钩子就能覆盖全部真实收益；
  const EARN_DAYS = 7;
  function trackEarn(kind, n) {
    n = Math.round(Number(n) || 0);
    if (!S || n <= 0) return;
    if (!Array.isArray(S.earnHistory)) S.earnHistory = [];
    const date = localDate();
    let row = S.earnHistory.find((d) => object(d) && d.date === date);
    if (!row) {
      row = { date, exp: 0, gold: 0 };
      S.earnHistory.push(row);
      S.earnHistory = S.earnHistory.slice(-EARN_DAYS);
    }
    row[kind] = Math.max(0, integer(row[kind], 0) + n);
  }

  function earnOn(date) {
    const row = (Array.isArray(S.earnHistory) ? S.earnHistory : []).find((d) => object(d) && d.date === date);
    return { exp: row ? Math.max(0, integer(row.exp, 0)) : 0, gold: row ? Math.max(0, integer(row.gold, 0)) : 0 };
  }

  function ensureYesterdayEarnings() {
    if (!S) return { seeded: false };
    const y = yesterdayDate(), t = localDate();
    const mine = earnOn(t);
    if (!(mine.exp > 0 || mine.gold > 0)) return { seeded: false };
    const prev = (Array.isArray(S.earnHistory) ? S.earnHistory : []).find((d) => object(d) && d.date === y);
    const cur = prev ? { exp: Math.max(0, integer(prev.exp, 0)), gold: Math.max(0, integer(prev.gold, 0)) } : null;
    if (cur && (cur.exp > 0 || cur.gold > 0)) return { seeded: false };
    if (!Array.isArray(S.earnHistory)) S.earnHistory = [];
    if (prev) { prev.exp = mine.exp; prev.gold = mine.gold; }
    else S.earnHistory.push({ date: y, exp: mine.exp, gold: mine.gold });
    S.earnHistory = S.earnHistory.slice(-EARN_DAYS);
    return { seeded: true, date: y, exp: mine.exp, gold: mine.gold };
  }

  function addGold(n, opts) {
    n = Math.round(Number(n) || 0);
    if (!S || !n) return 0;
    S.goldPoint += n;
    if (n > 0 && !(opts && opts.count === false)) trackEarn('gold', n);
    return n;
  }

  // 竞技场席位「今日金杯」：只数当天竞技场冠军的进账（原版 `checkArena` 的 `goalCount`）。
  // 天梯 / 周奖励 / 邮件金杯只走 `addGoldCup`，不进这个数，否则会和今日冠军次数对不上。
  // 跨天在读取/进账时按本地日期归零；字段随存档走，服务端与离线共用。
  function arenaCupToday() {
    if (!S) return 0;
    return S.arenaCupDate === localDate() ? Math.max(0, integer(S.arenaCupToday, 0, 0)) : 0;
  }
  function addGoldCup(n) {
    const amount = Math.floor(Number(n) || 0);
    if (!S || !(amount > 0)) return 0;
    const debt = Math.max(0, integer(S.cupDebt, 0));
    const repaid = Math.min(debt, amount);
    S.cupDebt = debt - repaid;
    S.goldCup = Math.max(0, Number(S.goldCup) || 0) + amount - repaid;
    return amount;
  }
  function awardArenaCup(n) {
    const amount = addGoldCup(n);
    if (!amount) return 0;
    const date = localDate();
    if (S.arenaCupDate !== date) { S.arenaCupDate = date; S.arenaCupToday = 0; }
    S.arenaCupToday = Math.max(0, integer(S.arenaCupToday, 0) + amount);
    // 旧客户端席位显示用的镜像字段；主口径仍是 arenaCupToday / arenaCupDate。
    S.goldCupDate = S.arenaCupDate;
    S.goldCupToday = S.arenaCupToday;
    return amount;
  }

  // 等级提升循环：gainExp 与「转生果解冻」共用，逐级发奖并返回每级增量。
  // 等级冻结（levelFrozen）时经验照常入账，但不消耗经验升级。
  function applyLevelUps() {
    const ups = [];
    if (!S || S.levelFrozen) return ups;
    while (S.level < MAX_PLAYER_LEVEL && S.exp >= GData.nextExp(S.level)) {
      S.exp -= GData.nextExp(S.level);
      S.level++;

      if (S.level >= SUPPORT_PROMPT_LEVEL) S.supportPrompt = true;
      // 1~90 级统一成长：每级 2 点随机 + 1 点系统分配（合计 3 属性）+ 5 生命。
      // 代价是金宝箱单箱上限从 16 点压到 12 点 —— 20×12 = 240，正好等于
      const growth = { power: 0, agility: 0, speed: 0, hp: 5 };
      for (let point = 0; point < FREE_POINT_RANDOM; point++) {
        const attr = ['power', 'agility', 'speed', 'hp'][Math.floor(Math.random() * 4)];
        growth[attr] += attr === 'hp' ? 5 : 1;
      }
      const { power: pw, agility: ag, speed: sp, hp } = growth;
      S.power += pw; S.agility += ag; S.speed += sp; S.maxHp += hp;

      let autoPoint = null;
      const forced = forcedStat();
      const pointRoom = Math.floor(statCapRoom());
      if (pointRoom >= 1) {
        const target = forced || STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
        if (grantPoint(target)) autoPoint = target;
      }
      // pointRoom < 1：已经顶到 651 硬上限（正常升级不会出现，只有调试/旧档超额时才会），
      // 这一点不再发放，避免属性越过上限。
      // 71~90 级：每级 1 个金宝箱；`levelChests` 是账号累计上限 20，旧转生档也不会重复发。
      const chestCap = MAX_PLAYER_LEVEL - 70;
      const chest = S.level > 70 && integer(S.levelChests, 0) < chestCap ? 1 : 0;
      if (chest) {
        S.props[90] = (S.props[90] || 0) + chest;
        S.levelChests = integer(S.levelChests, 0) + chest;
      }
// 体力上限按等级重算（2~3 级每级 +3、4~20 每级 +2、21~90 每级 +1，满级 200）
      S.maxEnergy = Math.max(S.maxEnergy, energyCapForLevel(S.level));
      const choices = GData.WS_LEVELS.includes(S.level) ? wsChoices(3) : [];
      if (choices.length) S.wsPicks.push(choices);
      // 联机版旧版固定等级静默发属性书：直接进背包，不写 gifts / attributeBook，
      // 升级弹窗不展示；离线版 ATTRIBUTE_BOOK_LEVELS 为空，不会走到这里。
      const book = GData.ATTRIBUTE_BOOK_LEVELS.includes(S.level);
      if (book) S.props[37] = Math.min(PROP_HARD_CAP, (S.props[37] || 0) + 1);
      // （见 docs/奖励与经济.md 的 D 段）。联机版按「只能少不能多」整条去掉：
      if (!ONLINE_RULES && S.level === 5 && !S.reborn) addGold(50);
      // 静默进背包，不写进 gifts —— 升级弹窗只展示属性/三选一，不展示这瓶药。
      if (ONLINE_RULES) {
        const potion = levelStaminaPotion(S.level);
        if (potion) S.props[2] = Math.min(PROP_HARD_CAP, (S.props[2] || 0) + potion);
      }
      const gifts = ONLINE_RULES ? [] : (GData.levelGift ? GData.levelGift(S.level) : []).map((g) => {
        const item = propMap.getValue(g.id);
        S.props[g.id] = (S.props[g.id] || 0) + g.count;
        return { id: g.id, count: g.count, name: item ? item.name : '道具' };
      });
      ups.push({
        level: S.level, power: pw, agility: ag, speed: sp, hp,
        reward: null,
        rewardId: null,
        rewardKind: null,
        wsChoice: choices.length,
        attributeBook: false,
        silentBook: book,
        chest,
        autoPoint,
        autoPointName: autoPoint ? STAT_NAMES[autoPoint] : null,
        gifts,
      });
    }
    return ups;
  }

  // 解冻前给玩家看的「预计升到几级」：只读，不改存档。
  function levelUpPreview() {
    if (!S) return { level: 1, levels: 0, exp: 0, need: GData.nextExp(1), frozen: false };
    const current = Math.max(1, Math.min(MAX_PLAYER_LEVEL, integer(S.level, 1, 1)));
    const totalExp = Math.max(0, integer(S.exp, 0));
    let level = current, exp = totalExp;
    while (level < MAX_PLAYER_LEVEL && exp >= GData.nextExp(level)) {
      exp -= GData.nextExp(level);
      level++;
    }
    return {
      level, levels: level - current, exp: totalExp, need: GData.nextExp(current),
      frozen: S.levelFrozen === 1,
    };
  }

  function levelFrozen() { return !!(S && S.levelFrozen); }

  function gainExp(amount, opts) {
    amount = Number(amount);
    if (!Number.isFinite(amount) || amount <= 0) return [];
    const gained = Math.round(amount);
    S.exp += gained;
    if (!(opts && opts.noTrack)) trackEarn('exp', gained);
    const ups = applyLevelUps();
    save();
    return ups;
  }

  function consumeEnergy(n) {
    n = Number(n);
    if (!Number.isSafeInteger(n) || n < 0) return false;
    tickEnergy();
    if (debugOn('infiniteEnergy')) return true;
    if (S.energy < n) return false;
    S.energy -= n;
    bumpDaily('energy', n, true);
    save();
    return true;
  }
