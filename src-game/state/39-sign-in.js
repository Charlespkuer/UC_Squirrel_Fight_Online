  function claimDaily() {
    const daily = dailyStatus();
    if (daily.claimed) return { ok: false, msg: '今天的奖励已经领取，明天再来吧！', date: daily.date };
    const extra = daily.extra || dailyGiftExtra(daily.date);
    addGold(daily.gold);
    S.props[extra.id] = (S.props[extra.id] || 0) + extra.count;
    const ticket = Math.max(0, Number(daily.ticket) || 0);
    if (ticket) {
      const ticketId = (GData && GData.CAMPAIGN_TICKET_ID) || 87;
      S.props[ticketId] = (S.props[ticketId] || 0) + ticket;
    }
    const newbie = daily.newbie || null;
    if (newbie) {
      addGold(newbie.gold);
      S.props[newbie.propId] = (S.props[newbie.propId] || 0) + newbie.count;
    }
    S.loginStreak = daily.streak;
    S.dailyClaimDate = daily.date;
    save();
    const ticketMsg = ticket ? '，征战令 +' + ticket : '';
    const newbieMsg = newbie
      ? '，新手福利：大体力药剂 +' + newbie.count + '、金松果 +' + newbie.gold
      : '';
    return { ok: true, msg: '连续登录 ' + daily.streak + ' 天：金松果 +' + daily.gold + '，' + extra.name + ' +' + extra.count + ticketMsg + newbieMsg,
      gold: daily.gold + (newbie ? newbie.gold : 0), extra, ticket, newbie,
      challengeBooks: extra.id === 23 ? extra.count : 0, streak: daily.streak, date: daily.date };
  }
