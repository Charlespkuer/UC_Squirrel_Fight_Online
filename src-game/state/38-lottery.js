  // 原版由服务端 `lottery.do` 开奖，客户端只播动画。联机版把奖池搬到
  // `GData.LOTTERY_PRIZES`，扣费与开奖都在 `State`（服务端执行）：
  function lotteryDay() { return ONLINE ? serverDayKey(nowMs()) : localDate(); }
  function syncLotteryDay(date) {
    if (!S) return;
    const today = date || lotteryDay();
    if (S.lotteryDate === today) return;
    S.lotteryDate = today;
    S.lotteryFree = 1;
  }
  function lotteryDraw(count) {
    if (!S) return { ok: false, msg: '还没有存档' };
    const day = lotteryDay();
    syncLotteryDay(day);
    const table = GData.lotteryPrizesForDate ? GData.lotteryPrizesForDate(day) : (GData.LOTTERY_PRIZES || []);
    if (!table.length) return { ok: false, msg: '抽奖奖池未配置' };
    const rawN = Math.max(1, Math.min(10, Math.floor(Number(count) || 1)));
    // 价格由服务端 server/config.js 决定，启动时覆盖 GData.LOTTERY_PRICE；
    // 按免费 → 抽奖卷 → 金松果顺序逐次扣费，资源不足时只开已扣得起的次数。
    const n = rawN;
    const TICKET = 50;
    const price = Math.max(1, Math.floor(Number(GData.LOTTERY_PRICE) || 25));
    const draws = [];
    const ups = [];
    for (let i = 0; i < n; i++) {
      let pay = '';
      if (Number(S.lotteryFree) > 0) { S.lotteryFree = Math.max(0, Number(S.lotteryFree) - 1); pay = 'free'; }
      else if (Number(S.props[TICKET]) > 0) {
        S.props[TICKET] = Number(S.props[TICKET]) - 1;
        if (S.props[TICKET] <= 0) delete S.props[TICKET];
        pay = 'ticket';
      } else if (Number(S.goldPoint) >= price) { S.goldPoint -= price; pay = 'gold'; }
      else break;

      const selected = Math.floor(Math.random() * table.length);
      const prize = table[selected] || table[0];
      let label = String(prize.label || '奖池物品');
      let icon = Number(prize.id) || 0;
      let superPill = false;
      let gainedUps = [];
      if (prize.pills) {
        superPill = Math.random() < Number(prize.superChance || 0);
        const pool = superPill ? (GData.SUPER_PILLS || []) : (GData.NORMAL_PILLS || []);
        const pid = pool[Math.floor(Math.random() * pool.length)] || 7;
        S.props[pid] = (Number(S.props[pid]) || 0) + prize.pills;
        const item = propMap.getValue(pid);
        label = (item ? item.name : String(pid)) + ' ×' + prize.pills + (superPill ? '（高级！）' : '');
        icon = pid;
      } else if (prize.exp) {
        const before = ups.length;
        const out = gainExp(prize.exp);
        for (const u of out) ups.push(u);
        gainedUps = ups.slice(before);
        label = '经验 +' + prize.exp;
        icon = 15;
      } else if (prize.gold) {
        addGold(prize.gold);
        label = '金松果 +' + prize.gold;
        icon = 8;
      } else if (prize.count) {
        const id = Number(prize.id);
        S.props[id] = (Number(S.props[id]) || 0) + Number(prize.count);
        const item = propMap.getValue(id);
        label = (item ? item.name : String(id)) + ' ×' + prize.count;
        icon = id;
      }
      bumpDaily('lottery', 1, true);
      draws.push({ selected, label, icon, pay, superPill, ups: gainedUps });
    }
    if (!draws.length) {
      return { ok: false, msg: '金松果不足' + price + '且没有抽奖卷，今天的免费机会也用完了。', free: Number(S.lotteryFree) || 0, price };
    }
    save();
    return {
      ok: true, draws, count: draws.length, free: Number(S.lotteryFree) || 0, price, lotteryDay: day,
      tickets: Number(S.props[TICKET]) || 0, gold: Number(S.goldPoint) || 0,
      ups, msg: draws.length === 1 ? draws[0].label : '连抽 ' + draws.length + ' 次',
    };
  }
