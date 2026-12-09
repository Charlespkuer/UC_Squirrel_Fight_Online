#!/usr/bin/env node
'use strict';
// server/admin-visibility.js — 临时隐身账号的运维入口（只改 hidden_accounts）。
// 用法：
//   node server/admin-visibility.js --list
//   node server/admin-visibility.js --set SK-666,SK-777,cassius --days 7 --reason "测试期隐身"
//   node server/admin-visibility.js --clear SK-666
// 默认库：DATA_DIR/ssdz.db → /var/lib/ssdz/ssdz.db → 仓库 save/online/ssdz.db。

const fs = require('node:fs');
const path = require('node:path');
const db = require('./db');
const visibility = require('./game/visibility');

const ROOT = path.resolve(__dirname, '..');
const TZ = process.env.TZ_NAME || 'Asia/Shanghai';

function parseArgs(argv) {
  const out = { db: '', list: false, set: '', clear: '', days: 7, until: '', reason: '', json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const need = () => { if (i + 1 >= argv.length) throw new Error(a + ' 缺少值'); return argv[++i]; };
    if (a === '--db') out.db = need();
    else if (a === '--list') out.list = true;
    else if (a === '--set') out.set = need();
    else if (a === '--clear') out.clear = need();
    else if (a === '--days') out.days = Number(need());
    else if (a === '--until') out.until = need();
    else if (a === '--reason') out.reason = need();
    else if (a === '--json') out.json = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error('未知参数：' + a);
  }
  return out;
}

function usage() {
  return [
    '临时隐身账号（不改存档/天梯分数；hidden_until 到点自动失效）',
    '',
    '  node server/admin-visibility.js --list [--json]',
    '  node server/admin-visibility.js --set SK-666,SK-777 --days 7 --reason "测试期隐身"',
    '  node server/admin-visibility.js --set SK-666 --until "2026-11-26T11:20:00+08:00"',
    '  node server/admin-visibility.js --clear SK-666,SK-777',
    '',
    '  --db <file>   指定库；默认 DATA_DIR/ssdz.db → /var/lib/ssdz/ssdz.db → save/online/ssdz.db',
    '  --json        机器可读输出',
  ].join('\n');
}

function pickDb(explicit) {
  if (explicit) {
    if (!fs.existsSync(explicit)) throw new Error('数据库不存在：' + path.resolve(explicit));
    return path.resolve(explicit);
  }
  const candidates = [];
  if (process.env.DATA_DIR) candidates.push(path.join(process.env.DATA_DIR, 'ssdz.db'));
  candidates.push('/var/lib/ssdz/ssdz.db');
  candidates.push(path.join(ROOT, 'save', 'online', 'ssdz.db'));
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error('找不到 ssdz.db，试过：' + candidates.join('、') + '；请用 --db 指定');
}

function findAccounts(text) {
  const q = String(text || '').trim();
  if (!q) return [];
  const rows = db.all(
    `SELECT a.id, a.name, a.tag, p.player_id
       FROM accounts a LEFT JOIN player_ids p ON p.account_id = a.id
      WHERE a.id = ? OR a.name = ? OR (a.name || '#' || a.tag) = ? OR CAST(p.player_id AS TEXT) = ?
      ORDER BY a.id`,
    Number(q) || 0, q, q, q
  );
  const seen = new Set();
  return rows.filter((r) => {
    const id = Number(r.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function fmt(t) {
  if (!t) return '-';
  try {
    return new Date(Number(t)).toLocaleString('zh-CN', { timeZone: TZ, hour12: false });
  } catch (_) { return new Date(Number(t)).toISOString(); }
}

function oneAccount(key) {
  const found = findAccounts(key);
  if (!found.length) throw new Error('找不到账号：' + key);
  if (found.length > 1) throw new Error('账号不唯一：' + key + ' → ' + found.map((r) => r.id + ':' + r.name).join(','));
  return found[0];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(usage()); return; }
  const file = pickDb(opts.db);
  db.open({ file });
  const now = Date.now();

  try {
    if (opts.clear) {
      const names = String(opts.clear).split(',').map((x) => x.trim()).filter(Boolean);
      if (!names.length) throw new Error('--clear 至少给一个账号');
      let changed = 0;
      for (const name of names) {
        const acc = oneAccount(name);
        const removed = visibility.clearHidden([Number(acc.id)]);
        changed += removed;
        console.log('cleared', Number(acc.id), acc.name + '#' + acc.tag);
      }
      console.log('cleared rows', changed);
      return;
    }

    if (opts.set) {
      let until = 0;
      if (opts.until) {
        until = Date.parse(opts.until);
        if (!Number.isFinite(until)) throw new Error('--until 不是合法时间：' + opts.until);
      } else {
        const days = Number(opts.days);
        if (!Number.isFinite(days) || days <= 0 || days > visibility.MAX_DAYS) throw new Error('--days 必须在 1~' + visibility.MAX_DAYS);
        until = now + Math.round(days * 86400000);
      }
      if (until <= now) throw new Error('隐身截止时间必须晚于当前时间');
      const names = String(opts.set).split(',').map((x) => x.trim()).filter(Boolean);
      if (!names.length) throw new Error('--set 至少给一个账号');
      const targets = names.map(oneAccount);
      const reason = String(opts.reason || '').slice(0, 200);
      visibility.setHidden(targets.map((r) => Number(r.id)), until, reason);
      console.log(JSON.stringify({
        ok: true, until, untilText: fmt(until), reason,
        accounts: targets.map((r) => ({ id: Number(r.id), playerId: Number(r.player_id) || 0, name: r.name, tag: r.tag })),
      }, null, 2));
      return;
    }

    // list
    const out = visibility.listHidden({ includeExpired: true, now }).map((r) => Object.assign({}, r, { untilText: fmt(r.until) }));
    if (opts.json) console.log(JSON.stringify({ ok: true, now, accounts: out }, null, 2));
    else {
      console.log('库：' + file + '（只读列表）');
      if (!out.length) console.log('（没有隐身账号）');
      for (const r of out) {
        console.log(
          String(r.accountId).padStart(5), (r.name + '#' + r.tag).padEnd(20),
          'Lv' + String(r.level).padEnd(3), r.active ? 'ACTIVE' : 'expired',
          'until ' + r.untilText, r.reason ? '· ' + r.reason : ''
        );
      }
      console.log('active', out.filter((r) => r.active).length, '/ total', out.length);
    }
  } finally {
    db.close();
  }
}

try { main(); } catch (e) {
  console.error('[admin-visibility] ' + ((e && e.message) || e));
  process.exitCode = 1;
}
