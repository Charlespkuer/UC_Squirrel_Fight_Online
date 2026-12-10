// tower-rewards.js — 联机版无尽塔的累计奖励账本（浏览器与服务端共用）
(function () {
  'use strict';

  const WEEK_CAP = 10;
  const START_WEEK = '2026-11-23';
  const CAP_RAISE_WEEK = '2026-12-14';
  const WEEK_CAP_RAISED = 20;
  const POINTS_PER_TICKET = 1000;
  const MINT_BONUS_THRESHOLD = 10;
  const MAX_RUNS = 32;
  // 结算数据合理性：塔内对局只在本机，服务端拿不到过程，只能挡住明显不可能的组合。
  // 真实铸币上限约「每 10 层 1 枚 + 每 5 层最多 1 家商店」；这里给到每 2 层 1 枚再留 4 枚缓冲，
  // 宁可放过也不误伤正常长局。层数上限同样只是防脏数据的硬边界。
  const MAX_LAYER = 100000;
  const MINT_GRACE = 4;
  const WEEK_MS = 7 * 86400000;

  function int(value, fallback) {
    const n = Math.floor(Number(value));
    return Number.isFinite(n) ? n : (Number(fallback) || 0);
  }

  function weekKeyOf(value) {
    const s = String(value == null ? '' : value);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  }

  function weeksBetween(from, to) {
    const a = Date.parse(String(from) + 'T00:00:00Z');
    const b = Date.parse(String(to) + 'T00:00:00Z');
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
    return Math.max(0, Math.round((b - a) / WEEK_MS));
  }

  function capForWeek(value) {
    const key = weekKeyOf(value);
    if (!key || key < START_WEEK) return WEEK_CAP;
    if (key < CAP_RAISE_WEEK) return WEEK_CAP * (weeksBetween(START_WEEK, key) + 1);
    const before = WEEK_CAP * weeksBetween(START_WEEK, CAP_RAISE_WEEK);
    return before + WEEK_CAP_RAISED * (weeksBetween(CAP_RAISE_WEEK, key) + 1);
  }

  function emptyWeek(week) {
    return { week: weekKeyOf(week), tickets: 0, score: 0, scoreClaims: 0, runs: [] };
  }

  function normalizeRun(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const id = String(raw.id == null ? '' : raw.id).slice(0, 64);
    if (!id) return null;
    return {
      id,
      layer: Math.max(0, int(raw.layer)),
      mint: Math.max(0, int(raw.mint)),
      score: Math.max(0, int(raw.score)),
      scoreBefore: raw.scoreBefore == null ? null : Math.max(0, int(raw.scoreBefore)),
      scoreTotal: raw.scoreTotal == null ? null : Math.max(0, int(raw.scoreTotal)),
      scoreTickets: Math.max(0, int(raw.scoreTickets)),
      claimable: raw.claimable == null ? Math.max(0, int(raw.raw)) : Math.max(0, int(raw.claimable)),
      layerTickets: Math.max(0, int(raw.layerTickets)),
      raw: Math.max(0, int(raw.raw)),
      tickets: Math.max(0, int(raw.tickets)),
      capped: raw.capped === true,
      at: Math.max(0, int(raw.at)),
    };
  }

  // 只清洗形状与迁移旧账；积分和已兑积分次数都跨周保留，额度在结算时按当前周计算。
  function normalizeWeek(raw) {
    const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    const week = weekKeyOf(src.week);
    const runs = (Array.isArray(src.runs) ? src.runs : [])
      .map(normalizeRun).filter(Boolean).slice(-MAX_RUNS);
    const tickets = week && week >= START_WEEK
      ? Math.min(capForWeek(week), Math.max(0, int(src.tickets)))
      : 0;
    return {
      week, tickets, runs,
      score: Math.max(0, int(src.score)),
      scoreClaims: Math.max(0, int(src.scoreClaims)),
    };
  }

  // 累计积分 → 当前应得；score 可以跨局累计，不足 1000 的零头不清零。
  function compute(score, mint) {
    const totalScore = Math.max(0, Math.min(1000000000, int(score)));
    const mintCount = Math.max(0, Math.min(1000000000, int(mint)));
    const scoreTickets = Math.floor(totalScore / POINTS_PER_TICKET);
    const mintBonus = mintCount > MINT_BONUS_THRESHOLD ? 1 : 0;
    return { score: totalScore, mintCount, scoreTickets, mintBonus, raw: scoreTickets + mintBonus };
  }

  function mintLimitOf(layer) {
    return MINT_GRACE + Math.floor(Math.max(0, int(layer)) / 2);
  }

  function plausible(layer, mint) {
    const bestLayer = int(layer);
    const mintCount = int(mint);
    return bestLayer >= 0 && bestLayer <= MAX_LAYER
      && mintCount >= 0 && mintCount <= mintLimitOf(bestLayer);
  }

  const STAT_SCORE_BASE = 5000;
  const STAT_SCORE_PER_LAYER = 500;
  const STAT_COIN_BASE = 2000;
  const STAT_COIN_PER_LAYER = 200;
  function scoreLimitOf(layer) {
    return STAT_SCORE_BASE + Math.max(0, int(layer)) * STAT_SCORE_PER_LAYER;
  }
  function coinSpendLimitOf(layer) {
    return STAT_COIN_BASE + Math.max(0, int(layer)) * STAT_COIN_PER_LAYER;
  }

  function settle(input) {
    const o = input || {};
    const week = weekKeyOf(o.week);
    const store = normalizeWeek(o.box);
    const cap = capForWeek(week);
    const id = String(o.runId == null ? '' : o.runId).slice(0, 64);
    const summary = () => ({
      week: week || store.week,
      weekCap: cap,
      scoreTotal: store.score,
      scoreRemainder: store.score % POINTS_PER_TICKET,
      scoreClaims: store.scoreClaims,
    });

    if (id) {
      const prev = store.runs.find((r) => r.id === id);
      if (prev) {
        const scoreTickets = prev.scoreBefore == null ? (prev.layerTickets || Math.floor(prev.layer / 10)) : prev.scoreTickets;
        return {
          box: store,
          result: Object.assign(summary(), {
            ok: true, duplicate: true, runId: id,
            layer: prev.layer, mint: prev.mint, score: prev.score,
            scoreBefore: prev.scoreBefore, scoreTotal: prev.scoreTotal,
            layerTickets: prev.layerTickets || scoreTickets,
            scoreTickets,
            mintBonus: prev.mint > MINT_BONUS_THRESHOLD ? 1 : 0,
            raw: prev.raw,
            claimable: prev.claimable,
            granted: Math.max(0, int(prev.tickets)),
            capped: prev.capped || prev.raw > prev.tickets,
            weekUsed: store.tickets,
            weekLeft: Math.max(0, cap - store.tickets),
          }),
        };
      }
    }

    const left = Math.max(0, cap - store.tickets);
    const bestLayer = Math.max(0, Math.min(1000000000, int(o.layer)));
    const mint = Math.max(0, Math.min(1000000000, int(o.mint)));
    const hasScore = o.score != null;
    const beforeScore = store.score;
    if (hasScore) store.score = Math.min(1000000000, store.score + Math.max(0, int(o.score)));
    const calc = hasScore ? compute(store.score, mint) : compute(0, mint);
    const scoreTickets = hasScore ? calc.scoreTickets - Math.floor(beforeScore / POINTS_PER_TICKET) : Math.floor(bestLayer / 10);
    const claimable = hasScore
      ? Math.max(0, calc.scoreTickets - store.scoreClaims) + calc.mintBonus
      : scoreTickets + calc.mintBonus;
    const granted = Math.min(claimable, left);
    if (hasScore) store.scoreClaims += Math.min(Math.max(0, calc.scoreTickets - store.scoreClaims), granted);
    store.tickets += granted;
    if (week) store.week = week;
    const raw = scoreTickets + calc.mintBonus;

    if (id) {
      store.runs.push({
        id, layer: bestLayer, mint: calc.mintCount,
        score: hasScore ? Math.max(0, int(o.score)) : 0,
        scoreBefore: hasScore ? beforeScore : null, scoreTotal: hasScore ? store.score : null,
        scoreTickets, layerTickets: scoreTickets, raw, claimable, tickets: granted,
        capped: granted < claimable, at: Date.now(),
      });
      if (store.runs.length > MAX_RUNS) store.runs.splice(0, store.runs.length - MAX_RUNS);
    }

    return {
      box: store,
      result: Object.assign(summary(), {
        ok: true, duplicate: false, runId: id,
        layer: bestLayer, mint: calc.mintCount,
        score: hasScore ? Math.max(0, int(o.score)) : null,
        scoreBefore: hasScore ? beforeScore : null,
        layerTickets: scoreTickets,
        scoreTickets,
        mintBonus: calc.mintBonus,
        raw,
        claimable,
        granted,
        capped: granted < claimable,
        weekUsed: store.tickets,
        weekLeft: Math.max(0, cap - store.tickets),
      }),
    };
  }

  window.TowerRewards = Object.freeze({
    WEEK_CAP,
    START_WEEK,
    CAP_RAISE_WEEK,
    WEEK_CAP_RAISED,
    POINTS_PER_TICKET,
    MINT_BONUS_THRESHOLD,
    MAX_RUNS,
    MAX_LAYER,
    MINT_GRACE,
    capForWeek,
    compute,
    mintLimitOf,
    plausible,
    scoreLimitOf,
    coinSpendLimitOf,
    normalizeWeek,
    emptyWeek,
    settle,
  });
})();
