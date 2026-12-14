'use strict';
// 内存水位策略 + 应用侧 SQLite 释放的回归：只验证决策与入口，不启动游戏服务。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MIB, decide } = require('../server/game/mem-policy');

const results = [];
function check(name, fn) {
  try { fn(); results.push([name, true]); }
  catch (e) { results.push([name, false, e && e.message]); }
}

function policy(over) {
  return decide(Object.assign({
    current: 493 * MIB,
    high: 480 * MIB,
    now: Date.now(),
    lastReclaimAt: 0,
    reclaimedLastHour: 0,
    stat: { anon: 218 * MIB, file: 219 * MIB },
  }, over));
}

check('超过目标会回收且保留 128M 文件缓存', () => {
  const d = policy({ current: 470 * MIB });
  assert.equal(d.action, 'reclaim');
  assert.equal(d.target, (218 + 128) * MIB);
  assert.equal(d.need, 124 * MIB); // 470-target=124M，未到单次 128M 上限
});

check('目标 16M 滞回区内不回收', () => {
  const d = policy({ current: 355 * MIB, stat: { anon: 218 * MIB, file: 137 * MIB } });
  assert.equal(d.action, 'none');
  assert.equal(d.reason, 'below-target');
});

check('anon 接近 high 时不再压页缓存', () => {
  const d = policy({ current: 450 * MIB, stat: { anon: 420 * MIB, file: 10 * MIB } });
  assert.equal(d.action, 'anon-pressure');
});

check('冷却期内不重复回收', () => {
  const now = Date.now();
  const d = policy({ current: 430 * MIB, now, lastReclaimAt: now - 10 * 1000 });
  assert.equal(d.action, 'none');
  assert.equal(d.reason, 'cooldown');
});

check('已到 high 时忽略冷却，按紧急上限回收', () => {
  const now = Date.now();
  const d = policy({ current: 500 * MIB, now, lastReclaimAt: now - 1 * 1000 });
  assert.equal(d.action, 'reclaim');
  assert.equal(d.reason, 'above-high');
  assert.equal(d.need, 154 * MIB); // 500-346
});

check('一小时预算用完时停止回收', () => {
  const d = policy({ current: 430 * MIB, reclaimedLastHour: 512 * MIB });
  assert.equal(d.action, 'none');
  assert.equal(d.reason, 'hourly-budget');
});

check('文件缓存低于 32M 时不再回收', () => {
  const d = policy({ current: 450 * MIB, stat: { anon: 380 * MIB, file: 20 * MIB } });
  assert.equal(d.action, 'none');
  assert.equal(d.reason, 'file-floor');
});

check('目标不会低于 anon + 128M 或 high-64M 的较小值', () => {
  const d = policy({ current: 470 * MIB, stat: { anon: 100 * MIB, file: 370 * MIB } });
  assert.equal(d.target, (100 + 128) * MIB);
});

// 用假 cgroup 验证 memguard 的入口/状态文件，不碰真实 /sys。
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdz-mem-'));
const cg = path.join(tmp, 'cg');
const runDir = path.join(tmp, 'run');
fs.mkdirSync(cg, { recursive: true });
fs.mkdirSync(runDir, { recursive: true });
fs.writeFileSync(path.join(cg, 'memory.current'), String(493 * MIB));
fs.writeFileSync(path.join(cg, 'memory.high'), String(480 * MIB));
fs.writeFileSync(path.join(cg, 'memory.max'), String(640 * MIB));
fs.writeFileSync(path.join(cg, 'memory.stat'), 'anon ' + 218 * MIB + '\nfile ' + 219 * MIB + '\n');
process.env.SSDZ_MEM_CG = cg;
process.env.SSDZ_MEM_RUNTIME = runDir;

const memguard = require('../server/memguard');
function silent(fn) {
  const log = console.log;
  console.log = () => {};
  try { return fn(); } finally { console.log = log; }
}
check('memguard dry-run 输出回收决策', () => {
  const s = silent(() => memguard.run({ dryRun: true, now: Date.now() }));
  assert.equal(s.action, 'reclaim');
  assert.equal(s.target, (218 + 128) * MIB);
});

check('memguard 实际写入 memory.reclaim 并落状态', () => {
  const s = silent(() => memguard.run({ now: Date.now() }));
  assert.equal(s.ok, true);
  assert.equal(fs.readFileSync(path.join(cg, 'memory.reclaim'), 'utf8').trim(), String(s.need));
  assert.ok(fs.existsSync(path.join(runDir, 'ssdz-memguard-status.json')));
  const status = JSON.parse(fs.readFileSync(path.join(runDir, 'ssdz-memguard-status.json'), 'utf8'));
  assert.equal(status.action, 'reclaim');
});

check('/api/health 的 memory 观测能读到 cgroup 与 memguard 状态', () => {
  const memory = require('../server/game/memory');
  const h = memory.health();
  assert.ok(h.rssMiB > 0);
  assert.equal(h.cgroupCurrentMiB, 493);
  assert.equal(h.cgroupHighMiB, 480);
  assert.equal(h.memguard.action, 'reclaim');
});

// SQLite 释放入口；临时库，不读线上库。
const db = require('../server/db');
check('db.optimizeMemory 释放缓存并做非阻塞 checkpoint', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdz-db-'));
  const file = path.join(dir, 'ssdz.db');
  try {
    db.open({ file });
    const out = db.optimizeMemory();
    assert.equal(out.shrink, true);
    assert.equal(out.optimize, true);
    assert.ok(out.checkpoint && Number.isInteger(out.checkpoint.busy));
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

let failed = 0;
for (const [name, pass, err] of results) {
  if (pass) console.log('  ✓ ' + name);
  else { failed++; console.log('  ✗ ' + name + (err ? ' — ' + err : '')); }
}
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
if (failed) {
  console.error('\n' + failed + ' 项失败');
  process.exit(1);
}
console.log('\nmemory governor: ' + results.length + ' 项通过');
