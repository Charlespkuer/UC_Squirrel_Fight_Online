// tower-rewards.js — 联机版无尽塔的累计奖励账本（浏览器与服务端共用）
(function () {
  'use strict';

  // 累计额度从 START_WEEK 这一周开始，每换一周 +WEEK_CAP 张；不按账号注册时间。
  // 改 START_WEEK 等于重划所有账号的累计起点，必须同时清掉存档里 towerWeek.tickets 的旧值。
  const WEEK_CAP = 10;
  const START_WEEK = '2026-11-23';
  const LAYERS_PER_TICKET = 10;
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

  // 本周的累计可获取上限：起始周 10 张，之后每周 +10；空周 / 旧周按一周额度兜底。
  function capForWeek(value) {
    const key = weekKeyOf(value);
    if (!key || key < START_WEEK) return WEEK_CAP;
    return WEEK_CAP * (weeksBetween(START_WEEK, key) + 1);
  }

  function emptyWeek(week) {
    return { week: weekKeyOf(week), tickets: 0, runs: [] };
  }

  function normalizeRun(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const id = String(raw.id == null ? '' : raw.id).slice(0, 64);
    if (!id) return null;
    return {
      id,
      layer: Math.max(0, int(raw.layer)),
      mint: Math.max(0, int(raw.mint)),
      raw: Math.max(0, int(raw.raw)),
      tickets: Math.max(0, int(raw.tickets)),
      at: Math.max(0, int(raw.at)),
    };
  }

  // 只做形状清洗与累计起点迁移，不按当前周重置（服务端结算时才用当前周算额度）。
  // 早于 START_WEEK 的 tickets 不在累计周期内，丢弃；起始周及之后的 tickets 是累计进度。
  function normalizeWeek(raw) {
    const src = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    const week = weekKeyOf(src.week);
    const runs = (Array.isArray(src.runs) ? src.runs : [])
      .map(normalizeRun).filter(Boolean).slice(-MAX_RUNS);
    const tickets = week && week >= START_WEEK
      ? Math.min(capForWeek(week), Math.max(0, int(src.tickets)))
      : 0;
    return { week, tickets, runs };
  }

  // 层数 / 铸币 → 本局应得（未受累计上限影响）。
  function compute(layer, mint) {
    const bestLayer = Math.max(0, Math.min(1000000000, int(layer)));
    const mintCount = Math.max(0, Math.min(1000000000, int(mint)));
    const layerTickets = Math.floor(bestLayer / LAYERS_PER_TICKET);
    const mintBonus = mintCount > MINT_BONUS_THRESHOLD ? 1 : 0;
    return { bestLayer, mintCount, layerTickets, mintBonus, raw: layerTickets + mintBonus };
  }

  // 本局层数下，铸币最多能有多少的宽松上限（合理组合；不是塔内真实掉落公式）。
  function mintLimitOf(layer) {
    return MINT_GRACE + Math.floor(Math.max(0, int(layer)) / 2);
  }

  function plausible(layer, mint) {
    const bestLayer = int(layer);
    const mintCount = int(mint);
    return bestLayer >= 0 && bestLayer <= MAX_LAYER
      && mintCount >= 0 && mintCount <= mintLimitOf(bestLayer);
  }

  // 周报展示字段（score / coinsSpent）只在客户机产生，服务端无法复算；
  // 给正常长局约 2~3 倍余量，只挡明显伪造，不参与发奖。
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
    const calc = compute(o.layer, o.mint);
    const id = String(o.runId == null ? '' : o.runId).slice(0, 64);
    // 字段名沿用旧客户端；weekCap / weekUsed / weekLeft 现在都是累计口径。
    const base = {
      layerTickets: calc.layerTickets,
      mintBonus: calc.mintBonus,
      raw: calc.raw,
      week: week || store.week,
      weekCap: cap,
    };

    // 同一局重复提交（超时重试 / 断线重连）：返回上次的结果，不再发奖。
    if (id) {
      const prev = store.runs.find((r) => r.id === id);
      if (prev) {
        const prevTickets = Math.max(0, int(prev.tickets));
        return {
          box: store,
          result: Object.assign({}, base, {
            ok: true, duplicate: true, runId: id,
            layer: prev.layer, mint: prev.mint,
            layerTickets: Math.floor(prev.layer / LAYERS_PER_TICKET),
            mintBonus: prev.mint > MINT_BONUS_THRESHOLD ? 1 : 0,
            raw: prev.raw,
            granted: prevTickets,
            capped: prev.raw > prevTickets,
            weekUsed: store.tickets,
            weekLeft: Math.max(0, cap - store.tickets),
          }),
        };
      }
    }

    const left = Math.max(0, cap - store.tickets);
    const granted = Math.min(calc.raw, left);
    if (calc.raw > 0 && id) {
      store.runs.push({
        id, layer: calc.bestLayer, mint: calc.mintCount,
        raw: calc.raw, tickets: granted, at: Date.now(),
      });
      if (store.runs.length > MAX_RUNS) store.runs.splice(0, store.runs.length - MAX_RUNS);
    }
    if (granted > 0) store.tickets += granted;
    if (week) store.week = week;

    return {
      box: store,
      result: Object.assign({}, base, {
        ok: true, duplicate: false, runId: id,
        layer: calc.bestLayer, mint: calc.mintCount,
        granted,
        capped: granted < calc.raw,
        weekUsed: store.tickets,
        weekLeft: Math.max(0, cap - store.tickets),
      }),
    };
  }

  window.TowerRewards = Object.freeze({
    WEEK_CAP,
    START_WEEK,
    LAYERS_PER_TICKET,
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
