'use strict';
const db = require('../db');

function accountOf(id) {
  const row = db.get('SELECT id,name,tag,banned FROM accounts WHERE id = ?', id);
  if (!row) throw new Error('账号 #' + id + ' 不存在');
  if (Number(row.banned) !== 0) throw new Error('账号 #' + id + ' 已封禁');
  if (db.get('SELECT 1 AS hit FROM simulated_accounts WHERE account_id = ?', id)) throw new Error('账号 #' + id + ' 是模拟号');
  if (db.get('SELECT 1 AS hit FROM dev_accounts WHERE account_id = ?', id)) throw new Error('账号 #' + id + ' 是开发号');
  const save = db.get("SELECT 1 AS hit FROM saves WHERE account_id = ? AND mode = 'classic'", id);
  if (!save) throw new Error('账号 #' + id + ' 没有 classic 存档');
  return row;
}

function targets(args) {
  const keys = args.filter(k => k === '--accounts' || k === '--players');
  if (keys.length !== 1) throw new Error('指定 --players 玩家ID列表 或 --accounts 内部账号列表');
  const key = keys[0];
  const ids = String(args[args.indexOf(key) + 1] || '').split(',').map(raw => {
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('无效 ID ' + raw);
    if (key === '--accounts') return Number(raw);
    const row = db.get('SELECT account_id FROM player_ids WHERE player_id=?', Number(raw));
    if (!row) throw new Error('找不到玩家 ' + raw);
    return row.account_id;
  });
  return [...new Set(ids)];
}

module.exports = { accountOf, targets };
