#!/usr/bin/env node
'use strict';
// server/admin-oneway.js — 单向好友 owner 的运维入口（只改 one_way_friend_owners / one_way_hidden_accounts）。
// 用法：
//   node server/admin-oneway.js --list
//   node server/admin-oneway.js --set 百度东魔 --clean-reverse
//   node server/admin-oneway.js --clear 百度东魔
// 库：DATA_DIR/ssdz.db（服务端：sudo -u ssdz env DATA_DIR=/var/lib/ssdz node server/admin-oneway.js ...）。

const db = require('./db');
const oneWay = require('./game/one-way');

function parseArgs(argv) {
  const out = { list: false, set: '', clear: '', cleanReverse: false, dataDir: '', json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const need = () => { if (i + 1 >= argv.length) throw new Error(a + ' 缺少值'); return argv[++i]; };
    if (a === '--list') out.list = true;
    else if (a === '--set') out.set = need();
    else if (a === '--clear') out.clear = need();
    else if (a === '--clean-reverse') out.cleanReverse = true;
    else if (a === '--data-dir') out.dataDir = need();
    else if (a === '--json') out.json = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error('未知参数：' + a);
  }
  return out;
}

function usage() {
  return [
    '单向好友 owner：加好友自动通过，只写 owner → 对方 一条关系；对方不收申请/消息、好友页看不到 owner。',
    '',
    '  node server/admin-oneway.js --list',
    '  node server/admin-oneway.js --set 百度东魔 --clean-reverse',
    '  node server/admin-oneway.js --clear 百度东魔',
    '',
    '  --set 同时把账号标记为「好友隐身」（旧的对方 → owner 关系行不再露出来）。',
    '  --clean-reverse 顺便删掉已有的「对方 → owner」关系行与相关好友申请（不可恢复）。',
    '  --data-dir <dir>  指定 DATA_DIR（默认环境变量 / 仓库 save/online）',
  ].join('\n');
}

function findAccount(key) {
  const q = String(key || '').trim();
  if (!q) return [];
  const rows = db.all(
    `SELECT a.id, a.name, a.tag, p.player_id
       FROM accounts a LEFT JOIN player_ids p ON p.account_id = a.id
      WHERE a.id = ? OR a.name = ? OR (a.name || '#' || a.tag) = ? OR CAST(p.player_id AS TEXT) = ?
      ORDER BY a.id`,
    Number(q) || 0, q, q, q
  );
  const seen = new Set();
  return rows.filter((r) => { const id = Number(r.id); if (seen.has(id)) return false; seen.add(id); return true; });
}

function oneAccount(key) {
  const found = findAccount(key);
  if (!found.length) throw new Error('找不到账号：' + key);
  if (found.length > 1) throw new Error('账号不唯一：' + key + ' → ' + found.map((r) => r.id + ':' + r.name).join(','));
  return found[0];
}

function reverseRowsOf(accountId) {
  return Number(db.get('SELECT COUNT(*) AS c FROM friendships WHERE friend_id = ? AND account_id <> ?', accountId, accountId).c) || 0;
}

function ownerRow(row) {
  const id = Number(row.account_id);
  const hidden = db.get('SELECT * FROM one_way_hidden_accounts WHERE account_id = ?', id);
  return {
    accountId: id,
    playerId: Number(row.player_id) || 0,
    name: String(row.name || ''),
    tag: String(row.tag || ''),
    level: Number(row.level) || 1,
    hiddenFromFriends: !!(hidden && Number(hidden.hide_from_friends) === 1),
    reverseFriends: reverseRowsOf(id),
    createdAt: Number(row.created_at) || 0,
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(usage()); return; }
  if (opts.dataDir) process.env.DATA_DIR = opts.dataDir;
  db.open();
  oneWay.ensure();
  try {
    if (opts.set) {
      const acc = oneAccount(opts.set);
      const id = Number(acc.id);
      const before = reverseRowsOf(id);
      oneWay.setFriendOwner(id);
      oneWay.markHiddenFromFriends(id);
      let cleaned = { friendships: 0, requests: 0 };
      if (opts.cleanReverse) {
        db.tx(() => {
          cleaned.friendships = Number(db.run('DELETE FROM friendships WHERE friend_id = ? AND account_id <> ?', id, id).changes) || 0;
          cleaned.requests = Number(db.run('DELETE FROM friend_requests WHERE from_id = ? OR to_id = ?', id, id).changes) || 0;
        });
      }
      const out = {
        ok: true, action: 'set', accountId: id, name: acc.name, tag: acc.tag,
        reverseFriendsBefore: before, cleaned, hiddenFromFriends: true,
      };
      console.log(opts.json ? JSON.stringify(out, null, 2) : '已设为单向好友 owner：#' + id + ' ' + acc.name + '#' + acc.tag
        + (opts.cleanReverse ? '；清掉反向关系 ' + cleaned.friendships + ' 条、申请 ' + cleaned.requests + ' 条' : '；反向关系 ' + before + ' 条未清'));
      return;
    }
    if (opts.clear) {
      const acc = oneAccount(opts.clear);
      const id = Number(acc.id);
      const removed = oneWay.clearFriendOwner(id);
      const out = { ok: true, action: 'clear', accountId: id, name: acc.name, tag: acc.tag, removed };
      console.log(opts.json ? JSON.stringify(out, null, 2) : '已取消单向好友 owner：#' + id + ' ' + acc.name + '#' + acc.tag + '（删除 ' + removed + ' 行）');
      return;
    }
    if (opts.list) {
      const rows = db.all(
        `SELECT o.account_id, o.created_at, a.name, a.tag, p.player_id, s.level
           FROM one_way_friend_owners o
           JOIN accounts a ON a.id = o.account_id
           LEFT JOIN player_ids p ON p.account_id = o.account_id
           LEFT JOIN saves s ON s.account_id = o.account_id AND s.mode = 'classic'
          ORDER BY o.account_id`
      );
      const owners = rows.map(ownerRow);
      if (opts.json) { console.log(JSON.stringify({ ok: true, owners }, null, 2)); return; }
      console.log('单向好友 owner：' + owners.length + ' 个');
      for (const o of owners) {
        console.log('  #' + o.accountId, (o.name + '#' + o.tag).padEnd(18), 'Lv' + String(o.level).padEnd(3),
          o.hiddenFromFriends ? '好友隐身' : '未隐身', '反向关系 ' + o.reverseFriends);
      }
      return;
    }
    console.log(usage());
  } finally {
    db.close();
  }
}

try { main(); } catch (e) {
  console.error('[admin-oneway] ' + ((e && e.message) || e));
  process.exitCode = 1;
}
