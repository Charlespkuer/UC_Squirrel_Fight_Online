'use strict';
// 内存水位策略：cgroup 里大部分是 page cache，只回收超过“anon + 文件缓存保留量”的部分；
// 匿名内存接近上限时不再强行 reclaim，避免把 Node 堆和 SQLite 工作集反复打回磁盘。
const MIB = 1024 * 1024;

const DEFAULTS = Object.freeze({
  // 保留给 SQLite 页缓存 / 静态文件的冷缓存；再低会让读库重新走磁盘。
  fileReserveMiB: 128,
  // 始终给 MemoryHigh 留出的余量，避免正好贴着 high 触发内核节流。
  minHeadroomMiB: 64,
  // 低于 target 这么多就不动，防止每分钟都擦边回收。
  hysteresisMiB: 16,
  // 单次回收上限；紧急（已到 high）时才放宽到 urgentMax。
  maxReclaimMiB: 128,
  urgentMaxReclaimMiB: 256,
  // 至少保留的文件缓存，防止把热页全部打掉。
  minFileMiB: 32,
  // 一小时内最多回收的量；防止页缓存反复回填导致 I/O 抖动。
  hourlyBudgetMiB: 512,
  cooldownMs: 90 * 1000,
});

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseMemoryStat(text) {
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const i = line.indexOf(' ');
    if (i <= 0) continue;
    const key = line.slice(0, i);
    out[key] = num(line.slice(i + 1));
  }
  return out;
}

function mib(bytes) {
  return Math.round((num(bytes) / MIB) * 10) / 10;
}

function decide(input) {
  const opts = Object.assign({}, DEFAULTS, input && input.policy ? input.policy : {});
  const current = num(input && input.current);
  const high = num(input && input.high);
  const stat = (input && input.stat) || {};
  const anon = num(stat.anon);
  const file = num(stat.file);
  const now = num(input && input.now) || Date.now();
  const lastReclaimAt = num(input && input.lastReclaimAt);
  const reclaimedLastHour = num(input && input.reclaimedLastHour);
  const target = Math.max(0, Math.min(
    high > 0 ? high - opts.minHeadroomMiB * MIB : 0,
    anon + opts.fileReserveMiB * MIB,
  ));
  const base = { current, high, anon, file, target, cooldownMs: opts.cooldownMs };

  if (!current || !high) return Object.assign(base, { action: 'none', need: 0, reason: 'no-cgroup' });
  if (current <= target + opts.hysteresisMiB * MIB) {
    return Object.assign(base, { action: 'none', need: 0, reason: 'below-target' });
  }
  // anon 自己已经接近 high：reclaim 只能拿文件页，继续压只会让下一次读库更慢。
  if (anon >= high - opts.minHeadroomMiB * MIB) {
    return Object.assign(base, { action: 'anon-pressure', need: 0, reason: 'anon-near-high' });
  }
  const urgent = current >= high;
  if (!urgent && now - lastReclaimAt < opts.cooldownMs) {
    return Object.assign(base, { action: 'none', need: 0, reason: 'cooldown' });
  }
  if (reclaimedLastHour >= opts.hourlyBudgetMiB * MIB) {
    return Object.assign(base, { action: 'none', need: 0, reason: 'hourly-budget' });
  }
  let need = current - target;
  const cap = (urgent ? opts.urgentMaxReclaimMiB : opts.maxReclaimMiB) * MIB;
  if (need > cap) need = cap;
  // 不要把文件缓存压到 minFile 以下；anon 不计入 file。
  const fileRoom = Math.max(0, file - opts.minFileMiB * MIB);
  if (need > fileRoom) need = fileRoom;
  if (need <= 0) return Object.assign(base, { action: 'none', need: 0, reason: 'file-floor' });
  return Object.assign(base, {
    action: 'reclaim',
    need,
    reason: urgent ? 'above-high' : 'above-target',
  });
}

module.exports = { MIB, DEFAULTS, parseMemoryStat, decide, mib, num };
