  function validLocalDate(date) { return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date); }
  function localDateTime(date, hour, minute) { const [y,m,d] = date.split('-').map(Number); return new Date(y,m-1,d,hour,minute).getTime(); }

  function yesterdayDate() {
    const [y, m, d] = localDate().split('-').map(Number);
    const date = new Date(y, m - 1, d); date.setDate(date.getDate() - 1);
    return dateKey(date);
  }

  const TRIBUTE_EXP_MIN = 0.05, TRIBUTE_EXP_MAX = 0.15;
  const TRIBUTE_GOLD_MIN = 0.05, TRIBUTE_GOLD_MAX = 0.25;
  const TRIBUTE_LEVEL_SUM_FULL = 270;
  // 与 `GData.APPRENTICE_TRIBUTE_*_CAP` 同源；服务端结算也读这份上限。
  // 最小依赖测试会单独加载 state.js，没有 GData 时退回同一组默认值。
  const tributeCapOf = (key, fallback) => Math.max(0, Math.floor(Number(
    (typeof GData !== 'undefined' && GData && GData[key]) || fallback
  )));
  const TRIBUTE_DAILY_EXP_CAP = tributeCapOf('APPRENTICE_TRIBUTE_EXP_CAP', 800);
  const TRIBUTE_DAILY_GOLD_CAP = tributeCapOf('APPRENTICE_TRIBUTE_GOLD_CAP', 300);
  const TRIBUTE_TOTAL_EXP_CAP = tributeCapOf('APPRENTICE_TRIBUTE_TOTAL_EXP_CAP', 1000);
  const TRIBUTE_TOTAL_GOLD_CAP = tributeCapOf('APPRENTICE_TRIBUTE_TOTAL_GOLD_CAP', 400);
  function dailyEconomyV2(date) {
    const day = String(date || localDate());
    return typeof GData !== 'undefined' && GData.dailyEconomyV2
      ? GData.dailyEconomyV2(day) : day >= '2026-12-15';
  }
  function tributeTotalCaps(date) {
    if (typeof GData !== 'undefined' && GData.apprenticeTributeTotalCaps) {
      return GData.apprenticeTributeTotalCaps(date || localDate());
    }
    return dailyEconomyV2(date) ? { exp: 1000, gold: 400 } : { exp: 1500, gold: 600 };
  }
  function apprenticeLevelSum(list) {
    return (Array.isArray(list) ? list : []).reduce((sum, p) => sum + Math.max(1, integer(p && p.level, 1)), 0);
  }

  function tributeLerp(sum, min, max) {
    const lo = Number(min) || 0, hi = Number(max) || 0;
    const span = (hi - lo) / TRIBUTE_LEVEL_SUM_FULL;
    const raw = lo + Math.max(0, integer(sum, 0)) * span;
    return Math.min(hi, Math.max(lo, raw));
  }

  function apprenticeTributeExpRatio(sum) { return tributeLerp(sum, TRIBUTE_EXP_MIN, TRIBUTE_EXP_MAX); }

  function apprenticeTributeGoldRatio(sum) { return tributeLerp(sum, TRIBUTE_GOLD_MIN, TRIBUTE_GOLD_MAX); }

  function apprenticeTributeRatio(sum) { return apprenticeTributeExpRatio(sum); }

  function apprenticeTributeTable(list) {
    const rows = Array.isArray(list) ? list : [];
    const date = yesterdayDate();
    const mine = earnOn(date);
    const sum = apprenticeLevelSum(rows);

    const expRatio = apprenticeTributeExpRatio(sum);
    const goldRatio = apprenticeTributeGoldRatio(sum);
    const ratio = expRatio;                                   // 兼容字段：旧界面读它显示「系数」
    const totalExp = Math.floor(mine.exp * expRatio), totalGold = Math.floor(mine.gold * goldRatio);
    const totalCaps = tributeTotalCaps();
    const weightSum = sum || 1;
    const shares = [];
    let acc = 0, prevExp = 0, prevGold = 0, paidExp = 0, paidGold = 0;
    rows.forEach((p, i) => {
      acc += Math.max(1, integer(p && p.level, 1)) / weightSum;
      const last = i === rows.length - 1;
      const cumExp = last ? totalExp : Math.round(totalExp * acc);
      const cumGold = last ? totalGold : Math.round(totalGold * acc);
      const exp = Math.min(TRIBUTE_DAILY_EXP_CAP, totalCaps.exp - paidExp, Math.max(0, cumExp - prevExp));
      const gold = Math.min(TRIBUTE_DAILY_GOLD_CAP, totalCaps.gold - paidGold, Math.max(0, cumGold - prevGold));
      shares.push({ exp, gold });
      paidExp += exp; paidGold += gold;
      prevExp = cumExp; prevGold = cumGold;
    });
    const cappedExp = shares.reduce((sum, s) => sum + s.exp, 0);
    const cappedGold = shares.reduce((sum, s) => sum + s.gold, 0);
    return { date, mine, ratio, expRatio, goldRatio, totalExp: cappedExp, totalGold: cappedGold, shares };
  }
  function apprenticeDailyStatus(apprentice) {
    const p = object(apprentice) ? apprentice : null, today = localDate();
    const table = apprenticeTributeTable(S.prentices || []);
    const blank = { date: table.date, exp: 0, gold: 0, ratio: table.ratio,
      expRatio: table.expRatio, goldRatio: table.goldRatio, weight: 0, mine: table.mine,
      claimable: false, claimed: false, newApprentice: false };
    if (!p) return blank;
    if (!validLocalDate(p.since)) { p.since = today; p.joinedAt = Date.now(); save(); }
    const claimed = p.lastExpDate === today || p.tributeClaimedDate === table.date;
    if (p.since > table.date) return Object.assign({}, blank, { claimed, newApprentice: true });
    const sum = apprenticeLevelSum(S.prentices || []) || 1;
    const weight = Math.max(1, integer(p.level, 1)) / sum;
    const idx = (S.prentices || []).indexOf(p);
    const share = idx >= 0 ? table.shares[idx] : { exp: 0, gold: 0 };
    return { date: table.date, exp: share.exp, gold: share.gold, ratio: table.ratio,
      expRatio: table.expRatio, goldRatio: table.goldRatio, weight, mine: table.mine,
      claimable: !claimed && (share.exp > 0 || share.gold > 0), claimed, newApprentice: false };
  }
  function apprenticeDailyExp(apprentice) { return apprenticeDailyStatus(apprentice).exp; }
  function apprenticeDailyGold(apprentice) { return apprenticeDailyStatus(apprentice).gold; }

  function apprenticeDailyTotal() {
    const out = { exp: 0, gold: 0 };
    for (const p of S.prentices || []) {
      const daily = apprenticeDailyStatus(p);
      if (!daily.claimable) continue;
      out.exp += daily.exp; out.gold += daily.gold;
    }
    return out;
  }
  function claimApprenticeExp() {
    const today = localDate();
    let totalExp = 0, totalGold = 0, count = 0;
    for (const p of S.prentices || []) {
      const daily = apprenticeDailyStatus(p);
      if (!daily.claimable) continue;
      p.lastExpDate = today; p.tributeClaimedDate = daily.date;
      totalExp += daily.exp; totalGold += daily.gold; count++;
    }
    if (!count) return { ok: false, msg: '暂无可领取的昨日日供，新收徒需等待次日结算。' };

    if (ONLINE) {
      const cap = Math.round(Math.max(0, earnOn(yesterdayDate()).exp) * 0.10);
      totalExp = Math.min(totalExp, cap);
      totalGold = 0;
    }
    const ups = totalExp > 0 ? gainExp(totalExp, { noTrack: true }) : [];
    if (totalGold > 0) addGold(totalGold, { count: false });
    save();
    const parts = [];
    if (totalExp > 0) parts.push('经验 +' + totalExp);
    if (totalGold > 0) parts.push('金松果 +' + totalGold);
    return { ok: true, total: totalExp, gold: totalGold, count, ups,
      msg: count + ' 个徒弟昨日日供：' + (parts.join('　') || '无') };
  }
  let recruitSequence=0;
  function beginRecruitChallenge(candidate) {
    if (!object(candidate)||!candidate.name) return {ok:false,msg:'请选择收徒对象'};
    if (S.recruitChallenge) return {ok:false,msg:'收徒挑战尚未结束'};
    if (S.prentices.length>=apprenticeCap(S.level)) return {ok:false,msg:'收徒名额已满'};
    if (S.prentices.some(p=>p.name===String(candidate.name).slice(0,20))) return {ok:false,msg:'已经收过这个徒弟了'};
    if (S.goldPoint<10) return {ok:false,msg:'收徒挑战需要10金松果'};
    if (Number(S.energy) < 10) return {ok:false,msg:'体力不足10点，无法进行收徒挑战'};
    const token='recruit_'+Date.now()+'_'+(++recruitSequence);
    S.goldPoint-=10;
    // 原版 `getStudent` 先 `hasEnoughEnergy()` 再打 `fightType=2`；服务端那场战斗
    S.energy=Math.max(0,Number(S.energy)-10);
    S.recruitChallenge={token,fee:10,energyFee:10,candidate:clone(candidate)};save();
    return {ok:true,token,foe:clone(object(candidate.master)&&candidate.master.name?candidate.master:candidate)};
  }
  function cancelRecruitChallenge(token) {
    if (!S.recruitChallenge||S.recruitChallenge.token!==token)return false;
    S.goldPoint+=S.recruitChallenge.fee;
    S.energy=Math.min(Number(S.maxEnergy)||ENERGY_HARD_CAP,Number(S.energy||0)+(Number(S.recruitChallenge.energyFee)||0));
    S.recruitChallenge=null;save();return true;
  }
  function finishRecruitChallenge(token,win) {
    const run=S.recruitChallenge;if(!run||run.token!==token)return {ok:false};
    S.recruitChallenge=null;
    const added=win?addPrentice(run.candidate):null;
    tickPropStates({ kind: 'practice' });const exp=win?20:0,ups=gainExp(exp);save();
    return {ok:true,win,exp,gold:0,ups,recruited:added&&added.ok?added.apprentice:null,
      msg:win?(added.ok?'收【'+run.candidate.name+'】为徒！':added.msg):'收徒挑战失败，提升实力后再来。'};
  }

  function canKickToday() {
    return (S.masterKickDate || '') !== localDate();
  }
  function kickPrentice(name) {
    if (!canKickToday()) return { ok: false, msg: '今天已经踢过一个徒弟了，明天再来' };
    const i = S.prentices.findIndex((p) => p.name === name);
    if (i < 0) return { ok: false, msg: '没有这个徒弟' };
    S.prentices.splice(i, 1);
    S.masterKickDate = localDate();
    save();
    return { ok: true, msg: '已让【' + name + '】离开师门' };
  }
