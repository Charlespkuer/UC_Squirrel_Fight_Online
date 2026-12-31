  function dateKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // 联机客户端的「今天 / 本周」必须按服务端时区算：设备时区不同时，服务端已按
  // Asia/Shanghai 记账，客户端再用本机日期判断就会把已领的祭坛 / 每日礼包重新点亮。
  let serverDayFormatter = null;
  function serverDayKey(ms) {
    try {
      if (!serverDayFormatter) serverDayFormatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
      });
      const parts = serverDayFormatter.formatToParts(new Date(ms));
      const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
      const y = get('year'), m = get('month'), d = get('day');
      if (y && m && d) return y + '-' + m + '-' + d;
    } catch (e) {}
    const d = new Date(ms + 8 * 3600000);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function serverWeekKey(ms) {
    const day = serverDayKey(ms).split('-').map(Number);
    const weekday = new Date(Date.UTC(day[0], day[1] - 1, day[2])).getUTCDay();
    const monday = new Date(Date.UTC(day[0], day[1] - 1, day[2] - (weekday + 6) % 7));
    return monday.toISOString().slice(0, 10);
  }
  function liveServerClock() {
    return ONLINE && !SERVER && typeof window !== 'undefined' && typeof window.__ssdzServerNow === 'function';
  }

  function shortDay() { return !!(window.Debug && window.Debug.enabled && window.Debug.enabled('shortDay')); }
  // 打开「12 小时一天」时，12:00 起换成「第二天」的日期键，于是每日礼包、免费抽奖、
  // 格式仍是 YYYY-MM-DD（存档校验 validLocalDate、earnOn 按日期查表都依赖它）。
  function localDate() {
    if (liveServerClock()) return serverDayKey(nowMs());
    const now = new Date(Date.now());
    if (shortDay() && now.getHours() >= 12) {
      const next = new Date(now.getTime());
      next.setDate(next.getDate() + 1);
      return dateKey(next);
    }
    return dateKey(now);
  }
  function syncDailyStats() {
    const date = localDate();
    if (S.dailyStatsDate === date) return;
    if (S.dailyStatsDate) {
      S.dailyWins = 0;
      S.dailyFails = 0;
      S.joinRankCount = 0;
    }
    S.dailyStatsDate = date;
    if (object(S.challengeDaily) && S.challengeDaily.date !== date) S.challengeDaily = null;
    if (S.quests && S.quests.date !== date) S.quests = null;
    if (S.dailyCounters && S.dailyCounters.date !== date) S.dailyCounters = null;
    save();
  }
  // 叠加无上限 —— 只压当天被反复刷的那一关，别的关卡不受牵连。
  function challengeDaily() {
    const date = localDate();
    const cur = object(S.challengeDaily) ? S.challengeDaily : null;
    if (!cur || cur.date !== date) return { date, counts: {} };
    return { date, counts: normalizeChallengeCounts(cur.counts) };
  }
  function challengeDailyCount(stageId) {
    const id = Math.floor(Number(stageId));
    if (!(id >= 1 && id <= GData.STAGE_TYPES.length * 6)) return 0;
    return challengeDaily().counts[id] || 0;
  }

  function noteChallengeClear(stageId) {
    const id = Math.floor(Number(stageId));
    if (!(id >= 1 && id <= GData.STAGE_TYPES.length * 6)) return 0;
    const cur = challengeDaily();
    cur.counts[id] = (cur.counts[id] || 0) + 1;
    S.challengeDaily = { date: cur.date, counts: cur.counts };
    save();
    return S.challengeDaily.counts[id];
  }

  const DAILY_GIFT_EXTRAS = Object.freeze([
    { id: 23, name: '挑战书' }, { id: 36, name: '英雄帖' }, { id: 39, name: '勇气徽章' },
    { id: 82, name: '召唤证' }, { id: 41, name: '超级大力丸' }, { id: 42, name: '超级敏捷丸' }, { id: 43, name: '超级速度丸' },
  ]);

  function dailyGiftExtra(date) {
    const src = validLocalDate(date) ? String(date) : localDate();
    const [y, m, d] = src.split('-').map(Number);
    const day = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    const n = DAILY_GIFT_EXTRAS.length;
    const idx = ((day % n) + n) % n;
    return Object.assign({ count: 1, index: idx, date: src }, DAILY_GIFT_EXTRAS[idx]);
  }
  // 征战令发放口径按领取日切：2026-11-23 起周五/周六/周日各 +1，之前仍是连续第 3/6/9 天。
  const TICKET_WEEKEND_FROM = '2026-11-23';
  function weekdayOf(date) {
    const [y, m, d] = String(date).split('-').map(Number);
    return new Date(y, m - 1, d).getDay();
  }
  function dailyTicket(date, streak) {
    if (date < TICKET_WEEKEND_FROM) return streak % 3 === 0 ? 1 : 0;
    const day = weekdayOf(date);
    return day === 5 || day === 0 || day === 6 ? 1 : 0;
  }
  function dailyStatus() {
    const date = localDate();
    const claimed = S.dailyClaimDate === date;
    const days = Math.max(0, integer(S.loginStreak, 0, 0));
    // 连续天数：今天已领 → 记的天数；昨天领过 → 今天续上；否则从 1 重新算。
    const streak = claimed ? Math.max(1, days)
      : (S.dailyClaimDate === yesterdayDate() ? Math.max(1, days) + 1 : 1);
    const extra = dailyGiftExtra(date);
    // 走独立的 ticket 字段，不占每日礼包的 7 种附加道具轮换。
    const ticket = dailyTicket(date, streak);
    return { date, claimed, streak, gold: dailyEconomyV2(date)
      ? Math.min(300, 200 + (streak - 1) * 10) : Math.min(200, 100 + (streak - 1) * 10), extra, ticket,
      newbie: newbieGift(date),
      // 兼容旧界面/旧调用：只有轮到挑战书时才是 1。
      challengeBooks: extra.id === 23 ? extra.count : 0 };
  }

  function newbieGift(date) {
    if (ONLINE) return null;
    const src = validLocalDate(date) ? String(date) : localDate();
    const start = validLocalDate(S.newbieStartDate) ? String(S.newbieStartDate) : '';
    if (!start) return null;
    const toDay = (s) => {
      const [y, m, d] = String(s).split('-').map(Number);
      return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    };
    const day = toDay(src) - toDay(start) + 1;
    if (day < 1 || day > 3) return null;
    return { day, gold: 150, propId: 2, count: 3, name: '新手福利' };
  }
