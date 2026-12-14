'use strict';
// 应用层内存管家：定期释放 SQLite 临时页缓存，并把 cgroup/进程内存写进 /api/health。
// cgroup 的 memory.reclaim 只有 root 能写，实际回收由 ssdz-memguard.timer 执行；这里只做
// 应用侧（shrink_memory / WAL checkpoint）和观测，避免把两个写入口混在一起。
const fs = require('node:fs');
const path = require('node:path');
const { MIB, parseMemoryStat, mib } = require('./mem-policy');
const db = require('../db');
const { config } = require('../config');

const CG = process.env.SSDZ_MEM_CG || '/sys/fs/cgroup/system.slice/ssdz-online.service';
const RUNTIME = process.env.SSDZ_MEM_RUNTIME || '/run';
const MEMGUARD_STATUS = process.env.SSDZ_MEM_STATUS || path.join(RUNTIME, 'ssdz-memguard-status.json');

let timer = null;
let bootTimer = null;
let lastOptimize = null;
let lastLogAt = 0;

function read(file) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; }
}

function cgroup() {
  const current = Number(read(path.join(CG, 'memory.current'))) || 0;
  const high = Number(read(path.join(CG, 'memory.high'))) || 0;
  const max = Number(read(path.join(CG, 'memory.max'))) || 0;
  const stat = parseMemoryStat(read(path.join(CG, 'memory.stat')));
  return {
    current, high, max,
    anon: stat.anon || 0,
    file: stat.file || 0,
    currentMiB: mib(current),
    highMiB: mib(high),
    anonMiB: mib(stat.anon || 0),
    fileMiB: mib(stat.file || 0),
  };
}

function memguard() {
  try {
    const raw = JSON.parse(read(MEMGUARD_STATUS) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    return {
      at: Number(raw.at) || 0,
      action: String(raw.action || ''),
      reason: String(raw.reason || ''),
      currentMiB: Number(raw.currentMiB) || 0,
      targetMiB: Number(raw.targetMiB) || 0,
      reclaimedMiB: mib(Number(raw.reclaimed) || 0),
      ok: raw.ok !== false,
    };
  } catch (_) { return null; }
}

function processStats() {
  const m = process.memoryUsage();
  return {
    rss: Number(m.rss) || 0,
    heapTotal: Number(m.heapTotal) || 0,
    heapUsed: Number(m.heapUsed) || 0,
    external: Number(m.external) || 0,
    arrayBuffers: Number(m.arrayBuffers) || 0,
    rssMiB: mib(m.rss),
    heapUsedMiB: mib(m.heapUsed),
    externalMiB: mib(m.external),
  };
}

function snapshot() {
  const mem = processStats();
  const cg = cgroup();
  return {
    at: Date.now(),
    process: mem,
    cgroup: cg,
    memguard: memguard(),
    lastOptimize,
  };
}

function maybeOptimize(snap) {
  const cg = snap.cgroup;
  const highWater = cg.high > 0 && cg.current >= cg.high * 0.9;
  const nativeHigh = snap.process.rss >= config.memoryOptimizeRssMiB * MIB
    || cg.anon >= config.memoryOptimizeAnonMiB * MIB;
  if (!highWater && !nativeHigh) return null;
  try {
    const out = db.optimizeMemory();
    lastOptimize = Object.assign({ at: Date.now(), trigger: highWater ? 'cgroup-high' : 'native-high' }, out);
    console.log('[memory] optimize ' + JSON.stringify(lastOptimize));
    return lastOptimize;
  } catch (e) {
    console.log('[memory] optimize failed ' + ((e && e.message) || e));
    return null;
  }
}

function tick() {
  const snap = snapshot();
  maybeOptimize(snap);
  const now = Date.now();
  // 30 分钟一条摘要足够定位趋势；真正触发优化时上面的日志会单独记。
  if (now - lastLogAt >= 30 * 60 * 1000) {
    lastLogAt = now;
    console.log('[memory] ' + JSON.stringify({
      rssMiB: snap.process.rssMiB,
      heapUsedMiB: snap.process.heapUsedMiB,
      externalMiB: snap.process.externalMiB,
      cgroupCurrentMiB: snap.cgroup.currentMiB,
      cgroupHighMiB: snap.cgroup.highMiB,
      anonMiB: snap.cgroup.anonMiB,
      fileMiB: snap.cgroup.fileMiB,
      memguard: snap.memguard,
      lastOptimize: lastOptimize && { at: lastOptimize.at, trigger: lastOptimize.trigger },
    }));
  }
  return snap;
}

function startScheduler() {
  if (timer || !config.memoryGuardEnabled) return timer;
  bootTimer = setTimeout(() => {
    bootTimer = null;
    try { tick(); } catch (e) { console.log('[memory] tick failed ' + ((e && e.message) || e)); }
  }, 30 * 1000);
  if (bootTimer.unref) bootTimer.unref();
  timer = setInterval(() => {
    try { tick(); } catch (e) { console.log('[memory] tick failed ' + ((e && e.message) || e)); }
  }, config.memoryGuardIntervalMs);
  if (timer.unref) timer.unref();
  return timer;
}

function stopScheduler() {
  if (bootTimer) { clearTimeout(bootTimer); bootTimer = null; }
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

function health() {
  const snap = snapshot();
  return {
    rssMiB: snap.process.rssMiB,
    heapUsedMiB: snap.process.heapUsedMiB,
    heapTotalMiB: mib(snap.process.heapTotal),
    externalMiB: snap.process.externalMiB,
    arrayBuffersMiB: mib(snap.process.arrayBuffers),
    cgroupCurrentMiB: snap.cgroup.currentMiB,
    cgroupHighMiB: snap.cgroup.highMiB,
    cgroupAnonMiB: snap.cgroup.anonMiB,
    cgroupFileMiB: snap.cgroup.fileMiB,
    memguard: snap.memguard,
    lastOptimize: snap.lastOptimize,
  };
}

module.exports = { startScheduler, stopScheduler, tick, snapshot, health };
