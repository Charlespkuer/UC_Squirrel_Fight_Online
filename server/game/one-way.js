'use strict';
// 单向隐身：账号从指定关系方的视图/收益/限额中消失，自己仍保留关系快照。
// 表由 ensure() 懒建；服务端 db.open() 之后才会被调用。

const db = require('../db');

let ready = false;
function ensure() {
  if (ready) return;
  db.run(`CREATE TABLE IF NOT EXISTS one_way_hidden_accounts (
    account_id INTEGER PRIMARY KEY,
    hide_from_friends INTEGER NOT NULL DEFAULT 1,
    hide_from_master INTEGER NOT NULL DEFAULT 1,
    hide_from_prentices INTEGER NOT NULL DEFAULT 1,
    block_outgoing_friend_requests INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  // 单向好友 owner：加好友自动通过，只写自己 → 对方一条关系；对方不收申请 / 消息，
  // 好友页也看不到 owner（配合 hide_from_friends）。
  db.run(`CREATE TABLE IF NOT EXISTS one_way_friend_owners (
    account_id INTEGER PRIMARY KEY,
    created_at INTEGER NOT NULL
  )`);
  // 可见配对：这两个账号互相绕过隐身过滤（含临时隐身），只对彼此可见。
  db.run(`CREATE TABLE IF NOT EXISTS one_way_visible_pairs (
    a INTEGER NOT NULL,
    b INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (a, b)
  )`);
  ready = true;
}

function pairOf(x, y) {
  const a = Number(x) || 0, b = Number(y) || 0;
  if (!a || !b || a === b) return null;
  return a < b ? [a, b] : [b, a];
}

function isVisiblePair(x, y) {
  const pair = pairOf(x, y);
  if (!pair) return false;
  ensure();
  return !!db.get('SELECT 1 AS hit FROM one_way_visible_pairs WHERE a = ? AND b = ?', pair[0], pair[1]);
}

function visiblePeerIds(accountId) {
  const id = Number(accountId) || 0;
  if (!id) return [];
  ensure();
  return db.all(
    'SELECT CASE WHEN a = ? THEN b ELSE a END AS peer FROM one_way_visible_pairs WHERE a = ? OR b = ?',
    id, id, id
  ).map((r) => Number(r.peer)).filter((v) => v > 0);
}

// 关系视图统一用这个集合过滤：一次查出所有隐身账号，再挖掉与 viewer 配对的账号。
function hiddenIds(column, viewerId) {
  const key = {
    hide_from_friends: 'hide_from_friends', hide_from_master: 'hide_from_master',
    hide_from_prentices: 'hide_from_prentices', block_outgoing_friend_requests: 'block_outgoing_friend_requests',
  }[column];
  if (!key) throw new Error('未知隐身列：' + column);
  ensure();
  const set = new Set(db.all(`SELECT account_id FROM one_way_hidden_accounts WHERE ${key} = 1`)
    .map((r) => Number(r.account_id)));
  const viewer = Number(viewerId) || 0;
  if (viewer) for (const peer of visiblePeerIds(viewer)) set.delete(peer);
  return set;
}

function rowOf(accountId) {
  ensure();
  const id = Number(accountId) || 0;
  if (!id) return null;
  return db.get('SELECT * FROM one_way_hidden_accounts WHERE account_id = ?', id) || null;
}

function hidesFromFriends(accountId, viewerId) {
  if (viewerId && isVisiblePair(accountId, viewerId)) return false;
  const r = rowOf(accountId);
  return !!(r && Number(r.hide_from_friends) === 1);
}

function hidesFromMaster(accountId, viewerId) {
  if (viewerId && isVisiblePair(accountId, viewerId)) return false;
  const r = rowOf(accountId);
  return !!(r && Number(r.hide_from_master) === 1);
}

function hidesFromPrentices(accountId, viewerId) {
  if (viewerId && isVisiblePair(accountId, viewerId)) return false;
  const r = rowOf(accountId);
  return !!(r && Number(r.hide_from_prentices) === 1);
}

function blocksOutgoingFriendRequests(accountId, viewerId) {
  if (viewerId && isVisiblePair(accountId, viewerId)) return false;
  const r = rowOf(accountId);
  return !!(r && Number(r.block_outgoing_friend_requests) === 1);
}

// 消息/战报没有具体关系上下文：任一关系面隐身都按「对方看不见」处理。
function hidesFromAny(accountId, viewerId) {
  const r = rowOf(accountId);
  if (!r) return false;
  if (viewerId && isVisiblePair(accountId, viewerId)) return false;
  return Number(r.hide_from_friends) === 1 || Number(r.hide_from_master) === 1
    || Number(r.hide_from_prentices) === 1;
}

// 单向好友 owner：`addFriend` 直接建立 owner → 对方 的一条关系，不写申请、不回写对方。
function isFriendOwner(accountId) {
  const id = Number(accountId) || 0;
  if (!id) return false;
  ensure();
  return !!db.get('SELECT 1 AS hit FROM one_way_friend_owners WHERE account_id = ?', id);
}

function setFriendOwner(accountId) {
  const id = Number(accountId) || 0;
  if (!id) throw new Error('账号 ID 无效');
  ensure();
  const now = Date.now();
  db.run('INSERT OR IGNORE INTO one_way_friend_owners (account_id, created_at) VALUES (?,?)', id, now);
  return true;
}

function clearFriendOwner(accountId) {
  ensure();
  return Number(db.run('DELETE FROM one_way_friend_owners WHERE account_id = ?', Number(accountId) || 0).changes) || 0;
}

function friendOwners() {
  ensure();
  return db.all('SELECT account_id, created_at FROM one_way_friend_owners ORDER BY account_id');
}

function setVisiblePair(x, y) {
  const pair = pairOf(x, y);
  if (!pair) throw new Error('配对需要两个不同的账号 ID');
  ensure();
  db.run('INSERT OR IGNORE INTO one_way_visible_pairs (a, b, created_at) VALUES (?,?,?)',
    pair[0], pair[1], Date.now());
  return true;
}

function clearVisiblePair(x, y) {
  const pair = pairOf(x, y);
  if (!pair) return 0;
  ensure();
  return Number(db.run('DELETE FROM one_way_visible_pairs WHERE a = ? AND b = ?', pair[0], pair[1]).changes) || 0;
}

function visiblePairs() {
  ensure();
  return db.all('SELECT a, b, created_at FROM one_way_visible_pairs ORDER BY a, b');
}

// owner 必须同时「好友隐身」：旧的反向关系行 / 对方的存档镜像还能看到 owner 时，靠这层过滤兜住。
function markHiddenFromFriends(accountId) {
  const id = Number(accountId) || 0;
  if (!id) throw new Error('账号 ID 无效');
  ensure();
  const now = Date.now();
  db.run(
    `INSERT INTO one_way_hidden_accounts
       (account_id, hide_from_friends, hide_from_master, hide_from_prentices, block_outgoing_friend_requests, created_at, updated_at)
     VALUES (?, 1, 1, 1, 1, ?, ?)
     ON CONFLICT(account_id) DO UPDATE SET hide_from_friends = 1, updated_at = excluded.updated_at`,
    id, now, now
  );
}

module.exports = {
  ensure, rowOf, hiddenIds, visiblePeerIds,
  hidesFromFriends, hidesFromMaster, hidesFromPrentices, blocksOutgoingFriendRequests, hidesFromAny,
  isVisiblePair, setVisiblePair, clearVisiblePair, visiblePairs,
  isFriendOwner, setFriendOwner, clearFriendOwner, friendOwners, markHiddenFromFriends,
};
