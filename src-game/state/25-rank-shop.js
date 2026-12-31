  // 原版 `rankgoodsMap` 的 23 件商品；价格（积分/金杯/金松果）与 `timesLimit` 都在这里判，
  // 限购分四类：每周 / 每月（狂战）/ 账号累计（仅离线）/ 开服以来累计额度（永久属性货）。
  // 魔法袋（goods 19）自 2026-12-13 起改为每周限兑 1 次，按自身 `timesLimit` 走周账。
  // 这里做成 `State.rankBuy` 是为了让服务端动作和单机界面共用同一套判定；
  const RANK_ACCOUNT_LIMIT_GOODS = Object.freeze(ONLINE ? [] : [7, 8, 9, 10, 19]);

  const BERSERK_MONTHLY_GOODS = Object.freeze([11, 12, 13, 14, 20, 21, 22, 23]);
  const RANK_MONTHLY_LIMIT_GOODS = Object.freeze(ONLINE ? BERSERK_MONTHLY_GOODS.slice() : []);
  const RANK_CONVERT_PILL_GOODS = Object.freeze([15, 16, 17, 18]);
  // 联机版永久属性货（力/敏/速/血）共用一份额度：从开服月起每月 2 次，
  // 未兑换的次数累计、不设上限；新号也从开服月补足，所有人的累计上限一致。
  const RANK_STAT_GOODS = Object.freeze([7, 8, 9, 10]);
  const RANK_STAT_OPEN_MONTH = '2026-11';
  const RANK_STAT_PER_MONTH = 2;
  // 2026-11-30（下周一）起，力/敏/速/血转化丸从 30 杯 + 30 松果涨到 50 + 50。
  const RANK_CONVERT_PILL_PRICE_FROM = '2026-11-30';
  function rankConvertPillPrice(weekKey) {
    return String(weekKey || '') >= RANK_CONVERT_PILL_PRICE_FROM
      ? { cup: 50, gold: 50 }
      : { cup: 30, gold: 30 };
  }
  // 同日（2026-11-30）起，四种转化丸的每周限兑从 1 次提高到 2 次；之前的周仍按 1 次结算。
  const RANK_CONVERT_PILL_WEEKLY_FROM = '2026-11-30';
  function rankConvertPillWeeklyLimit(weekKey) {
    return String(weekKey || '') >= RANK_CONVERT_PILL_WEEKLY_FROM ? 2 : 1;
  }
  function applyRankGoodsPrice(item) {
    if (!item || !item.source || !RANK_CONVERT_PILL_GOODS.includes(Number(item.id))) return item;
    const price = rankConvertPillPrice(rankWeekKey());
    item.source[4] = String(price.cup);
    item.source[5] = String(price.gold);
    item.cup = String(price.cup);
    item.gold = String(price.gold);
    return item;
  }
  function rankWeekKey() {
    if (liveServerClock()) return serverWeekKey(nowMs());
    const d = new Date(Date.now());
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return dateKey(d);
  }
  // 月度 key 必须用真实日历月，不能用 localDate()：后者有 12 点换日，
  function rankMonthKey() {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit',
      }).formatToParts(new Date(nowMs()));
      const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
      return get('year') + '-' + get('month');
    } catch (_) {
      const d = new Date(nowMs() + 8 * 3600000);
      return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    }
  }
  // 永久属性货的总额度只由「开服月 → 当前月」决定，与注册时间无关：
  // 晚注册的号拿到的累计次数与开服玩家相同，差额只体现在各自已兑换的次数上。
  function rankStatQuota() {
    const now = rankMonthKey().split('-').map(Number);
    const open = RANK_STAT_OPEN_MONTH.split('-').map(Number);
    const months = now[0] && now[1] ? (now[0] * 12 + now[1]) - (open[0] * 12 + open[1]) + 1 : 1;
    return Math.max(1, months) * RANK_STAT_PER_MONTH;
  }
  function refreshRankShopDay() {
    if (!S) return;
    let dirty = false;
    const week = rankWeekKey();
    const month = rankMonthKey();
    if (!object(S.rankPurchaseTotals) || Array.isArray(S.rankPurchaseTotals)) { S.rankPurchaseTotals = {}; dirty = true; }
    if (!object(S.rankPurchases) || Array.isArray(S.rankPurchases)) { S.rankPurchases = {}; dirty = true; }
    if (!object(S.rankMonthPurchases) || Array.isArray(S.rankMonthPurchases)) { S.rankMonthPurchases = {}; dirty = true; }
    // 永久属性货改为累计额度后的一次性迁移：月度账里只剩「最后一次重置后」的次数，
    // 只有记录月份 >= 开服月才计入累计；之后月度账只给狂战用。
    if (ONLINE && S.rankStatMigrated !== true) {
      const savedMonth = String(S.rankPurchaseMonth || '');
      let used = 0;
      if (savedMonth >= RANK_STAT_OPEN_MONTH) {
        for (const id of RANK_STAT_GOODS) used += Math.max(0, Math.floor(Number(S.rankMonthPurchases[id]) || 0));
      }
      S.rankStatUsed = Math.max(0, used);
      S.rankStatMigrated = true;
      dirty = true;
    }
    if (ONLINE) {

      if (!S.rankPurchaseMonth) {
        for (const id of RANK_MONTHLY_LIMIT_GOODS) {
          const weekly = Math.max(0, Math.floor(Number(S.rankPurchases[id]) || 0));
          const lifetime = Math.max(0, Math.floor(Number(S.rankPurchaseTotals[id]) || 0));
          const old = Math.max(weekly, lifetime ? 1 : 0);
          if (old > 0) S.rankMonthPurchases[id] = Math.min(1, old);
          delete S.rankPurchaseTotals[id];
        }
        S.rankPurchaseMonth = month;
        dirty = true;
      } else if (S.rankPurchaseMonth !== month) {
        S.rankMonthPurchases = {};
        S.rankPurchaseMonth = month;
        dirty = true;
      }
    } else {

      for (const id of RANK_ACCOUNT_LIMIT_GOODS) {
        const old = Math.max(0, Math.floor(Number(S.rankPurchases[id]) || 0));
        if (old > 0) S.rankPurchaseTotals[id] = Math.max(old, Math.floor(Number(S.rankPurchaseTotals[id]) || 0));
      }
    }
    // 两套狂战改为每月限兑后的一次性迁移：老玩家的 `rankPurchaseMonth` 已经有值
    // （永久属性丸月度账先上线），不会走上面的首次迁移；这里把本周已经买过的狂战件数
    if (ONLINE && !S.rankBerserkMigrated) {
      // 只有「本周周一已经在本月」时才把周账搬进本月账；跨月的那一周可能含上个月的购买，
      // 不能算到本月（宁可不拦，也不要误拦）。
      const weekStart = String(S.rankPurchaseWeek || '');
      if (!weekStart || weekStart >= (month + '-01')) {
        for (const id of BERSERK_MONTHLY_GOODS) {
          const weekly = Math.max(0, Math.floor(Number(S.rankPurchases[id]) || 0));
          if (weekly > 0) S.rankMonthPurchases[id] = Math.max(Math.floor(Number(S.rankMonthPurchases[id]) || 0), weekly);
        }
      }
      S.rankBerserkMigrated = true;
      dirty = true;
    }

    const oldBag = Math.max(0, Math.floor(Number(S.rankPurchases[19]) || 0));
    if (ONLINE) {
      // 19 号魔法袋从「每月 1 次」改回「每周 1 次」：本月账里已兑过的，直接占掉本周
      // 周账，避免改版当周白送一次；没有月份的老账号累计记录一并作废。
      if (!S.rankBagWeeklyMigrated) {
        if (Math.floor(Number(S.rankMonthPurchases[19]) || 0) > 0 && S.rankPurchaseWeek === week) {
          S.rankPurchases[19] = 1;
          dirty = true;
        }
        delete S.rankMonthPurchases[19];
        dirty = true;
        S.rankBagWeeklyMigrated = true;
      }
      if (S.rankPurchaseTotals[19] !== undefined) { delete S.rankPurchaseTotals[19]; dirty = true; }
    } else if (oldBag > 0) {
      S.rankPurchaseTotals[19] = Math.max(oldBag, Math.floor(Number(S.rankPurchaseTotals[19]) || 0));
      dirty = true;
    }
    if (S.rankPurchaseWeek !== week || !object(S.rankPurchases) || Array.isArray(S.rankPurchases)) {
      S.rankPurchases = {};
      S.rankPurchaseWeek = week;
      if (S.rankPurchaseDay !== undefined) delete S.rankPurchaseDay;
      dirty = true;
    }
    if (dirty) save();
  }
  function rankGoodsOf(goodsId) {
    const map = typeof rankgoodsMap !== 'undefined' ? rankgoodsMap : null;
    const item = map && map.getValue ? (map.getValue(String(goodsId)) || map.getValue(Number(goodsId))) : null;
    return applyRankGoodsPrice(item);
  }
  function rankLimitInfo(item) {
    const id = String(item && item.id);
    const stat = ONLINE && RANK_STAT_GOODS.includes(Number(item && item.id));
    const account = RANK_ACCOUNT_LIMIT_GOODS.includes(Number(item && item.id));
    const monthly = RANK_MONTHLY_LIMIT_GOODS.includes(Number(item && item.id));
    const convertPill = RANK_CONVERT_PILL_GOODS.includes(Number(item && item.id));
    const baseLimit = Math.max(0, Math.floor(Number(item && item.timesLimit) || 0));
    const limit = stat ? rankStatQuota() : convertPill ? rankConvertPillWeeklyLimit(rankWeekKey()) : baseLimit;
    const bag = stat ? null : monthly ? (S.rankMonthPurchases || {}) : account ? (S.rankPurchaseTotals || {}) : (S.rankPurchases || {});
    const bought = stat
      ? Math.max(0, Math.floor(Number(S.rankStatUsed) || 0))
      : Math.max(0, Math.floor(Number(bag[id]) || 0));
    return { stat, account, monthly, limit, bought, remaining: limit > 0 ? Math.max(0, limit - bought) : Infinity,
      month: monthly ? String(S.rankPurchaseMonth || '') : '' };
  }
  function rankBuy(goodsId) {
    if (!S) return { ok: false, msg: '还没有存档' };
    if (Number(S.level) < 30) return { ok: false, msg: '天梯商店需要达到30级。' };
    refreshRankShopDay();
    const item = rankGoodsOf(goodsId);
    if (!item) return { ok: false, msg: '没有这件商品' };
    const needCup = Math.max(0, Number(item.cup) || 0);
    const needGold = Math.max(0, Number(item.gold) || 0);
    const needIntegral = Math.max(0, Number(item.integral) || 0);
    const lim = rankLimitInfo(item);
    if (Number(S.integral) < needIntegral) return { ok: false, msg: '天梯积分尚未达到兑换要求。' };
    if (Number(S.goldCup) < needCup || Number(S.goldPoint) < needGold) return { ok: false, msg: '金杯或金松果不足。' };
    if (lim.limit > 0 && lim.bought >= lim.limit) {
      return { ok: false, msg: lim.stat
        ? '力/敏/速/血永久兑换的累计次数已用完（共 ' + lim.limit + ' 次），下个月 1 号 0 点再增加 ' + RANK_STAT_PER_MONTH + ' 次。'
        : lim.monthly
          ? '该奖励本月只能兑换 ' + lim.limit + ' 次，下个月 1 号 0 点重置。'
          : lim.account
            ? '该奖励每个账号累计只能兑换 ' + lim.limit + ' 次，已经兑换完了。'
            : '该奖励本周的兑换次数已用完，下周一重置后可再兑换。' };
    }
    const count = Math.max(1, Math.floor(Number(item.count) || 1));
    const gearId = Number(item.goodsId);
    const isGear = String(item.type) === '2';
    if (isGear) {
      if (S.gears.length >= gearCapacity()) return { ok: false, msg: '装备已满（' + S.gears.length + '/' + gearCapacity() + '），先卖掉或融合几件' };
      if (!insertGear(gearId, randomExt(2))) return { ok: false, msg: '装备数据异常，兑换失败。' };
    } else {
      if (!propMap.getValue(gearId)) return { ok: false, msg: '道具数据异常，兑换失败。' };
      const full = propCapacityError(gearId, count);
      if (full) return { ok: false, msg: full };
      S.props[gearId] = (Number(S.props[gearId]) || 0) + count;
    }
    S.goldCup = Math.max(0, Number(S.goldCup) || 0) - needCup;
    S.goldPoint = Math.max(0, Number(S.goldPoint) || 0) - needGold;
    if (lim.stat) S.rankStatUsed = lim.bought + 1;
    else {
      const bag = lim.monthly ? S.rankMonthPurchases : lim.account ? S.rankPurchaseTotals : S.rankPurchases;
      bag[String(item.id)] = Math.max(0, Math.floor(Number(bag[String(item.id)]) || 0)) + 1;
    }
    save();
    return {
      ok: true, msg: '兑换成功：' + item.name,
      item: { id: String(item.id), name: String(item.name), type: String(item.type), goodsId: gearId },
      goldCup: S.goldCup, goldPoint: S.goldPoint, integral: S.integral,
      bought: lim.bought + 1, limit: lim.limit, stat: lim.stat, account: lim.account, monthly: lim.monthly, month: lim.month,
    };
  }
