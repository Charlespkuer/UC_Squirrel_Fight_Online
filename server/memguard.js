#!/usr/bin/env node
'use strict';
// root 定时器入口：把 ssdz-online 的 cgroup 页缓存压回自适应目标。
// 只写 memory.reclaim；不重启服务、不动 anon，也不写游戏数据库。
const fs = require('node:fs');
const path = require('node:path');
const { parseMemoryStat, decide, mib } = require('./game/mem-policy');

const CG = process.env.SSDZ_MEM_CG || '/sys/fs/cgroup/system.slice/ssdz-online.service';
const RUNTIME = process.env.SSDZ_MEM_RUNTIME || '/run';
const STATUS = process.env.SSDZ_MEM_STATUS || path.join(RUNTIME, 'ssdz-memguard-status.json');
const STATE = process.env.SSDZ_MEM_STATE || path.join(RUNTIME, 'ssdz-memguard-state.json');
const HOUR = 3600000;

function read(file) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; }
}

function writeJson(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value), { encoding: 'utf8', mode: 0o644 });
    // ssdz-online 以 ssdz 用户读状态；旧文件是 0600 时 writeFileSync 不会改权限。
    try { fs.chmodSync(file, 0o644); } catch (_) {}
  } catch (_) {}
}

function readState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE, 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch (_) { return {}; }
}

function sumReclaimed(state, now) {
  return (Array.isArray(state.history) ? state.history : [])
    .filter((x) => x && Number(x.at) > now - HOUR)
    .reduce((n, x) => n + (Number(x.bytes) || 0), 0);
}

function snapshot() {
  const current = Number(read(path.join(CG, 'memory.current'))) || 0;
  const high = Number(read(path.join(CG, 'memory.high'))) || 0;
  const max = Number(read(path.join(CG, 'memory.max'))) || 0;
  const stat = parseMemoryStat(read(path.join(CG, 'memory.stat')));
  return { current, high, max, stat };
}

function run(opts) {
  const options = opts || {};
  const now = Number(options.now) || Date.now();
  const snap = snapshot();
  if (!snap.current || !snap.high) return { skipped: 'no-cgroup' };
  const state = readState();
  const reclaimedLastHour = sumReclaimed(state, now);
  const decision = decide({
    current: snap.current,
    high: snap.high,
    stat: snap.stat,
    now,
    lastReclaimAt: Number(state.lastReclaimAt) || 0,
    reclaimedLastHour,
    policy: options.policy,
  });
  const status = {
    at: now,
    ok: true,
    dryRun: !!options.dryRun,
    current: snap.current,
    high: snap.high,
    max: snap.max,
    anon: snap.stat.anon || 0,
    file: snap.stat.file || 0,
    currentMiB: mib(snap.current),
    highMiB: mib(snap.high),
    anonMiB: mib(snap.stat.anon || 0),
    fileMiB: mib(snap.stat.file || 0),
    target: decision.target,
    targetMiB: mib(decision.target),
    action: decision.action,
    reason: decision.reason,
    need: decision.need,
    needMiB: mib(decision.need),
    reclaimed: 0,
    after: snap.current,
    afterMiB: mib(snap.current),
  };
  if (decision.action === 'reclaim' && !options.dryRun) {
    try {
      fs.writeFileSync(path.join(CG, 'memory.reclaim'), String(decision.need) + '\n');
      status.after = Number(read(path.join(CG, 'memory.current'))) || snap.current;
      status.afterMiB = mib(status.after);
      status.reclaimed = Math.max(0, snap.current - status.after);
      const history = (Array.isArray(state.history) ? state.history : [])
        .filter((x) => x && Number(x.at) > now - HOUR);
      history.push({ at: now, bytes: status.reclaimed });
      writeJson(STATE, { lastReclaimAt: now, history });
    } catch (e) {
      status.ok = false;
      status.error = String((e && e.message) || e);
    }
  }
  if (!options.dryRun) writeJson(STATUS, status);
  // 只在真正动手 / 失败 / 显式 verbose 时写 journal；否则 1440 行/天的空日志没有价值。
  if (options.dryRun || status.action === 'reclaim' || !status.ok || process.env.SSDZ_MEM_VERBOSE === '1') {
    console.log(JSON.stringify(status));
  }
  return status;
}

if (require.main === module) {
  try {
    run({ dryRun: process.argv.includes('--dry-run') });
  } catch (e) {
    console.error('[memguard] ' + ((e && e.message) || e));
    process.exitCode = 0;
  }
}

module.exports = { run, snapshot, readState, decide };
