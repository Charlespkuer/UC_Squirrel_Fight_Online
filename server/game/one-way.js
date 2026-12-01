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
  ready = true;
}

function rowOf(accountId) {
  ensure();
  const id = Number(accountId) || 0;
  if (!id) return null;
  return db.get('SELECT * FROM one_way_hidden_accounts WHERE account_id = ?', id) || null;
}

function hidesFromFriends(accountId) {
  const r = rowOf(accountId);
  return !!(r && Number(r.hide_from_friends) === 1);
}

function hidesFromMaster(accountId) {
  const r = rowOf(accountId);
  return !!(r && Number(r.hide_from_master) === 1);
}

function hidesFromPrentices(accountId) {
  const r = rowOf(accountId);
  return !!(r && Number(r.hide_from_prentices) === 1);
}

function blocksOutgoingFriendRequests(accountId) {
  const r = rowOf(accountId);
  return !!(r && Number(r.block_outgoing_friend_requests) === 1);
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
  ensure, rowOf,
  hidesFromFriends, hidesFromMaster, hidesFromPrentices, blocksOutgoingFriendRequests,
  isFriendOwner, setFriendOwner, clearFriendOwner, friendOwners, markHiddenFromFriends,
};
