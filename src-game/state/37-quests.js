  const QUEST_TYPES = [
    { key: 'win',       name: '赢下 {n} 场对战',          steps: [2, 3, 5] },
    { key: 'fight',     name: '进行 {n} 场战斗',          steps: [4, 6, 8] },
    { key: 'challenge', name: '发起 {n} 次随机挑战',      steps: [2, 3, 5] },
    { key: 'stage',     name: '通关 {n} 次关卡挑战',      steps: [2, 3, 5], minLevel: 10 },
    { key: 'arena',     name: '参加 {n} 次竞技场比赛',    steps: [1, 2, 3], minLevel: 11 },
    { key: 'rank',      name: '参加 {n} 场天梯赛',        steps: [2, 3, 5], minLevel: 30 },
    { key: 'spar',      name: '和好友切磋 {n} 次',        steps: [1, 2, 3] },
    { key: 'lottery',   name: '抽取 {n} 次每日幸运抽奖',  steps: [1, 2] },
    { key: 'merge',     name: '合成或融合 {n} 次装备',    steps: [1, 2, 3], minLevel: 10 },
    { key: 'gem',       name: '合成 {n} 次宝石',          steps: [1], minLevel: 45, weight: 1 / 3 },
    { key: 'upgrade',   name: '升级武器或技能 {n} 次',    steps: [1], minLevel: 2 },
    { key: 'use',       name: '使用 {n} 个道具',          steps: [2, 4, 6] },
    { key: 'buy',       name: '在商店购买 {n} 件道具',    steps: [1, 2, 3] },
    { key: 'pickup',    name: '拾取 {n} 次战斗掉落',      steps: [1, 2, 3] },
    { key: 'energy',    name: '消耗 {n} 点体力',          steps: [10, 20, 30] },
  ];

  const QUEST_COUNT = ONLINE ? 3 : 4;
  const QUEST_KEYS = QUEST_TYPES.map((q) => q.key);
  // 这条任务在 level 级能不能做（没写 minLevel 的就是 1 级就能做）。
  function questAvailableAt(key, level) {
    const type = QUEST_TYPES.find((q) => q.key === key);
    if (!type) return false;
    return (type.minLevel || 1) <= Math.max(1, Number(level) || 1);
  }
  // 现在还有没有「升得动」的武器/技能：既没到自身等级上限，玩家等级也满足该级的等级门槛。
  function hasUpgradableWS(level) {
    if (!S) return false;
    const lv = Math.max(1, Number(level) || S.level);
    for (const kind of ['weapon', 'skill']) {
      const list = kind === 'weapon' ? myWeapons() : mySkills();
      for (const it of list) {
        const info = upgradeInfo(kind, it.id);
        if (info && !info.max && lv >= info.levelLimit) return true;
      }
    }
    return false;
  }
  // 当前等级可完成的每日任务池（按 QUEST_TYPES 的固定顺序，保证同一天同一等级抽题稳定）。
  // 「升级武器或技能」额外要求手上真有升得动的武技：全都顶到等级上限时整条不触发。
  function questPoolFor(level) {
    const lv = Math.max(1, Number(level) || 1);
    const pool = QUEST_TYPES.filter((q) => (q.minLevel || 1) <= lv);
    return hasUpgradableWS(lv) ? pool : pool.filter((q) => q.key !== 'upgrade');
  }

  function emptyCounters(date) {
    const counters = { date };
    for (const key of QUEST_KEYS) counters[key] = 0;
    return counters;
  }
  const QUEST_GOLD = { kind: 'gold', weight: 1.4, range: [10, 30] };
  const QUEST_EXP = { kind: 'exp', weight: 1.4, range: [50, 80] };
  const QUEST_EXTRA_POOL = [
    { id: 21, range: [3, 5], weight: 1.2 },
    { id: 22, range: [3, 5], weight: 1.2 },
    { id: 23, range: [1, 2], weight: 1.0 },
    { id: 1, range: [1, 2], weight: 1.0 },
    { id: 7, range: [1, 1], weight: 0.7, pill: true },
    { id: 45, range: [1, 1], weight: 0.1 },
    { id: 2, range: [1, 1], weight: 0.3 },
    { id: 44, range: [1, 1], weight: 0.06, pill: true },
  ];

  function questSeed(date) {
    let h = 2166136261;
    for (const ch of String(date)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function questRng(seed) {
    let state = seed || 1;
    return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  }
  const questRoll = (rnd, range) => range[0] + Math.floor(rnd() * (range[1] - range[0] + 1));

  function rollQuests() {
    const date = localDate();
    const rnd = questRng(questSeed(date));
    const pool = questPoolFor(S ? S.level : 1).map((q) => ({ key: q.key, weight: Math.max(0, Number(q.weight) || 1) }));
    // 按任务 weight 加权无放回抽取；同一天固定 seed，刷新页面不会换题。
    const picked = [];
    while (picked.length < Math.min(QUEST_COUNT, pool.length)) {
      const total = pool.reduce((sum, item) => sum + item.weight, 0);
      let roll = rnd() * total;
      let pick = pool.length - 1;
      for (let j = 0; j < pool.length; j++) {
        roll -= pool[j].weight;
        if (roll < 0) { pick = j; break; }
      }
      picked.push(pool[pick].key);
      pool.splice(pick, 1);
    }
    return picked.map((key) => {
      const type = QUEST_TYPES.find((q) => q.key === key);
      const tier = Math.floor(rnd() * type.steps.length);
      const bag = [QUEST_GOLD, QUEST_EXP].concat(QUEST_EXTRA_POOL.map((item) => ({
        kind: 'prop', id: item.id, weight: item.weight, range: item.range, pill: item.pill,
      })));
      const rewardCount = rnd() < 0.45 ? 1 : 2;
      const rewards = [];
      for (let i = 0; i < rewardCount && bag.length; i++) {
        const total = bag.reduce((sum, item) => sum + item.weight, 0);
        let roll = rnd() * total, pick = 0;
        for (let j = 0; j < bag.length; j++) { roll -= bag[j].weight; if (roll <= 0) { pick = j; break; } }
        const item = bag.splice(pick, 1)[0];
        rewards.push({
          kind: item.kind, id: item.id,
          count: item.pill ? 1 : questRoll(rnd, item.range),
        });
      }
      return { key, need: type.steps[tier], rewards, claimed: false };
    });
  }
  function questState() {
    const date = localDate();
    const level = S ? S.level : 1;
    const hasList = S.quests && typeof S.quests === 'object' && Array.isArray(S.quests.list) && S.quests.list.length > 0;
    const sameDay = !!(S.quests && S.quests.date === date);
    const staleLevel = hasList && S.quests.list.some((q) => !q || !questAvailableAt(q.key, level)
      || (q.key === 'upgrade' && !hasUpgradableWS()));
    // 4→3 收口后，当天已经落库的旧题面条数不对也要重抽；否则要拖到第二天才变 3 条。
    const wrongCount = hasList && S.quests.list.length !== QUEST_COUNT;
    if (!hasList || !sameDay || staleLevel || wrongCount) {
      const claimedCount = sameDay && hasList ? S.quests.list.filter((q) => q && q.claimed === true).length : 0;
      S.quests = { date, list: rollQuests() };
      S.quests.list.forEach((q, i) => { q.claimed = i < claimedCount; });
      if (!sameDay) S.dailyCounters = emptyCounters(date);
      save();
    }
    if (!S.dailyCounters || S.dailyCounters.date !== date) {
      S.dailyCounters = emptyCounters(date);
      save();
    }
    return S.quests;
  }

  function bumpDaily(key, n, silent) {
    if (!QUEST_KEYS.includes(key)) return 0;
    questState();
    S.dailyCounters[key] = Math.max(0, (Number(S.dailyCounters[key]) || 0) + (Number(n) || 1));
    if (!silent) save();
    return S.dailyCounters[key];
  }

  function bumpBattleDaily(win, kind) {
    bumpDaily('fight', 1, true);
    if (win) bumpDaily('win', 1, true);
    if (kind === 'stage' && win) bumpDaily('stage', 1, true);
    if (kind === 'arena') bumpDaily('arena', 1, true);
    if (kind === 'rank') bumpDaily('rank', 1, true);
    if (kind === 'friend') bumpDaily('spar', 1, true);
    if (kind === 'challenge') bumpDaily('challenge', 1, true);
    // 状态页的「今日胜率 / 战斗场次」仍读这四个旧字段；服务端战斗由 recordBattle
    // 统一记账（客户端在线时 skipRecord，离线仍由页面 settle 自己加）。
    if (SERVER) {
      syncDailyStats();
      if (win) {
        S.dailyWins = Math.max(0, integer(S.dailyWins, 0)) + 1;
        S.allWins = Math.max(0, integer(S.allWins, 0)) + 1;
      } else {
        S.dailyFails = Math.max(0, integer(S.dailyFails, 0)) + 1;
        S.allFails = Math.max(0, integer(S.allFails, 0)) + 1;
      }
    }
  }
  // 2026-12-15 起每条固定含 100 金松果；2026-12-25 起下调为 80；旧档只有 gold/exp/extras，新任务直接存 rewards。
  const DAILY_QUEST_GOLD_80_FROM = '2026-12-25';
  function dailyQuestGoldBonus(date) {
    const day = String(date || '');
    if (day >= DAILY_QUEST_GOLD_80_FROM) return 80;
    return dailyEconomyV2(day) ? 100 : 0;
  }
  function questRewards(q, date) {
    const nameOf = (id) => { const item = propMap.getValue(id); return item ? item.name : '道具'; };
    const out = [];
    if (Array.isArray(q.rewards) && q.rewards.length) {
      for (const r of q.rewards) {
        if (!r) continue;
        if (r.kind === 'gold') out.push({ kind: 'gold', id: 8, name: '金松果', count: Math.max(1, Number(r.count) || 1) });
        else if (r.kind === 'exp') out.push({ kind: 'exp', id: 15, name: '经验', count: Math.max(1, Number(r.count) || 1) });
        else if (r.id) out.push({ kind: 'prop', id: Number(r.id), name: nameOf(r.id), count: Math.max(1, Number(r.count) || 1) });
      }
    } else {
      if (q.gold) out.push({ kind: 'gold', id: 8, name: '金松果', count: q.gold });
      if (q.exp) out.push({ kind: 'exp', id: 15, name: '经验', count: q.exp });
      for (const extra of Array.isArray(q.extras) ? q.extras : []) {
        if (extra && extra.id) out.push({ kind: 'prop', id: Number(extra.id), name: nameOf(extra.id), count: Math.max(1, Number(extra.count) || 1) });
      }
    }
    const gold = out.find(r => r.kind === 'gold');
    const bonus = dailyQuestGoldBonus(date);
    if (bonus > 0) {
      if (gold) gold.count += bonus;
      else out.unshift({ kind: 'gold', id: 8, name: '金松果', count: bonus });
    }
    return out;
  }
  // 把服务端/单机生成的 `quests.list` 映射成页面行。计数缺失按 0 处理。
  function mapQuestRows(quests, counters) {
    counters = counters || {};
    return quests.list.map((q, index) => {
      const type = QUEST_TYPES.find((t) => t.key === q.key) || { name: q.key };
      const progress = Math.min(q.need, Number(counters[q.key]) || 0);
      const rewards = questRewards(q, quests.date || localDate());
      const pick = (kind) => { const r = rewards.find((x) => x.kind === kind); return r ? r.count : 0; };
      return {
        index, key: q.key, need: q.need,
        gold: pick('gold'), exp: pick('exp'),
        extras: rewards.filter((r) => r.kind === 'prop').map((r) => ({ id: r.id, count: r.count })),
        rewards,
        name: String(type.name).replace('{n}', q.need),
        progress, done: progress >= q.need, claimed: q.claimed === true,
        claimable: progress >= q.need && q.claimed !== true,
      };
    });
  }
  // 联机版每日任务由服务端生成并随存档下发；客户端只读，不能自己重摇。
  // 服务端（`__SSDZ_SERVER__`）才走 `questState()`：缺题/换天时生成并落库。
  function questStatus() {
    if (!S) return [];
    if (ONLINE && !SERVER) {
      const q = S.quests;
      if (!q || !Array.isArray(q.list) || !q.list.length) return [];
      return mapQuestRows(q, S.dailyCounters);
    }
    return mapQuestRows(questState(), S.dailyCounters);
  }
  // 页面标题用的日期：联机版用服务端下发的 `quests.date`，别用本机时区猜。
  function questDate() {
    return (S && S.quests && typeof S.quests.date === 'string') ? S.quests.date : localDate();
  }

  function questClaimable() { return questStatus().filter((q) => q.claimable).length; }
  function claimQuest(index) {
    const list = questStatus();
    const row = list[Number(index)];
    if (!row) return { ok: false, msg: '没有这个任务' };
    if (row.claimed) return { ok: false, msg: '这条任务已经领过了' };
    if (!row.done) return { ok: false, msg: '任务还没完成' };
    questState().list[row.index].claimed = true;
    const parts = [];
    const ups = [];
    for (const r of row.rewards) {
      if (r.kind === 'gold') { addGold(r.count); parts.push('金松果 +' + r.count); }
      else if (r.kind === 'exp') { ups.push(...gainExp(r.count)); parts.push('经验 +' + r.count); }
      else { S.props[r.id] = (S.props[r.id] || 0) + r.count; parts.push(r.name + ' +' + r.count); }
    }
    save();
    return { ok: true, msg: '领取成功：' + parts.join('、'), gold: row.gold, exp: row.exp, extras: row.extras, rewards: row.rewards, ups };
  }
