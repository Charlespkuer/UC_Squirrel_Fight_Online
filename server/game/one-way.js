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

module.exports = {
  ensure, rowOf,
  hidesFromFriends, hidesFromMaster, hidesFromPrentices, blocksOutgoingFriendRequests,
};
