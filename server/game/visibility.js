'use strict';
// server/game/visibility.js — 账号临时隐身（hidden_until 到点自动失效）。
// 公共面（天梯/名次/周报/匹配候选/征战助战）普通视角排除隐身，隐身视角含全体，可见配对不参与。
/* 社交面（搜索/好友/师徒/留言/直连面板）另允许可见配对互相可见。
 * 查看用 canSee；好友申请/切磋/收徒/留言这类私下互动用 mutuallyVisible（双方都看得见）。
 * 只改他人视图，不改存档、评分与关系；论坛与同房间队伍属于显式共享场景，不在此列。 */

const db = require('../db');
const oneWay = require('./one-way');

const MAX_DAYS = 365;
const NOT_FOUND_TEXT = '没有这个玩家';

function nowMs(now) {
  const t = now == null ? Date.now() : Number(now);
  return Number.isFinite(t) ? t : Date.now();
}

function hiddenRow(accountId, now) {
  const id = Number(accountId) || 0;
  if (!id) return null;
  return db.get(
    'SELECT hidden_until, reason, created_at, updated_at FROM hidden_accounts WHERE account_id = ? AND hidden_until > ?',
    id, nowMs(now)
  ) || null;
}

function isHidden(accountId, now) {
  return !!hiddenRow(accountId, now);
}

function hiddenInfo(accountId, now) {
  const id = Number(accountId) || 0;
  const row = hiddenRow(id, now);
  if (!row) return null;
  return {
    accountId: id,
    until: Number(row.hidden_until) || 0,
    reason: String(row.reason || ''),
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
  };
}

// 批量口径：enforcement / 周报这类后台任务一次取齐 active 隐身账号。
function hiddenIdsAt(now) {
  return new Set(db.all('SELECT account_id FROM hidden_accounts WHERE hidden_until > ?', nowMs(now))
    .map((row) => Number(row.account_id)).filter((id) => id > 0));
}

function columnOf(column) {
  const col = String(column || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/.test(col)) {
    throw new Error('visibility: 非法列名 ' + col);
  }
  return col;
}

// 公共口径：`column` 必须是账号 id 列；返回片段带一个 now 参数。
function notHiddenSql(column) {
  return 'NOT EXISTS (SELECT 1 FROM hidden_accounts h WHERE h.account_id = ' + columnOf(column) + ' AND h.hidden_until > ?)';
}

// 唯一 SQL 入口：返回 { sql, params }，调用方把 sql 放进 WHERE、params 按顺序展开。
// viewerId 省略 = 匿名/公共视角（排除隐身）；pairs:true 只给社交面（搜索/好友/留言/面板）。
function hiddenFilter(column, opts) {
  const o = opts || {};
  const col = columnOf(column);
  if (o.includeHidden) return { sql: '1=1', params: [] };
  const viewer = Number(o.viewerId) || 0;
  const now = nowMs(o.now);
  if (viewer && isHidden(viewer, now)) return { sql: '1=1', params: [] };
  const base = notHiddenSql(col);
  const peers = viewer && o.pairs === true ? oneWay.visiblePeerIds(viewer) : [];
  if (!peers.length) return { sql: base, params: [now] };
  return {
    sql: '(' + base + ' OR ' + col + ' IN (' + peers.map(() => '?').join(',') + '))',
    params: [now, ...peers],
  };
}

// 查看类唯一判定：自己/未隐身/隐身互看/可见配对。
function canSee(viewerId, targetId, now) {
  const viewer = Number(viewerId) || 0;
  const target = Number(targetId) || 0;
  if (!target || viewer === target) return true;
  const at = nowMs(now);
  if (!isHidden(target, at)) return true;
  if (!viewer) return false;
  return isHidden(viewer, at) || oneWay.isVisiblePair(viewer, target);
}

// 私下互动：双方都得看得见对方。两边都隐身或都不隐身才算互相可见，否则只认可见配对。
function mutuallyVisible(a, b, now) {
  const x = Number(a) || 0;
  const y = Number(b) || 0;
  if (!x || !y) return false;
  if (x === y) return true;
  const at = nowMs(now);
  return isHidden(x, at) === isHidden(y, at) || oneWay.isVisiblePair(x, y);
}

function notFound() {
  const e = new Error(NOT_FOUND_TEXT);
  e.code = 'NOT_FOUND';
  return e;
}

function assertVisible(viewerId, targetId, now) {
  if (!canSee(viewerId, targetId, now)) throw notFound();
}

function assertMutual(a, b, now) {
  if (!mutuallyVisible(a, b, now)) throw notFound();
}

function normalizeIds(accountIds) {
  return [...new Set((Array.isArray(accountIds) ? accountIds : [accountIds])
    .map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
}

function setHidden(accountIds, until, reason) {
  const ids = normalizeIds(accountIds);
  const expireAt = Math.floor(Number(until));
  if (!ids.length) throw new Error('没有有效的账号 ID');
  if (!Number.isSafeInteger(expireAt) || expireAt <= 0) throw new Error('hidden_until 必须是毫秒时间戳');
  const maxUntil = Date.now() + MAX_DAYS * 86400000;
  if (expireAt > maxUntil) throw new Error('隐身时长不能超过 ' + MAX_DAYS + ' 天');
  const text = String(reason || '').slice(0, 200);
  const stamp = Date.now();
  db.tx(() => {
    for (const id of ids) {
      db.run(
        `INSERT INTO hidden_accounts (account_id, hidden_until, reason, created_at, updated_at)
         VALUES (?,?,?,?,?)
         ON CONFLICT(account_id) DO UPDATE SET
           hidden_until = excluded.hidden_until,
           reason = excluded.reason,
           updated_at = excluded.updated_at`,
        id, expireAt, text, stamp, stamp
      );
    }
  });
  return ids.map((id) => Object.assign({ accountId: id }, hiddenInfo(id) || {}));
}

function clearHidden(accountIds) {
  const ids = normalizeIds(accountIds);
  if (!ids.length) return 0;
  let changed = 0;
  db.tx(() => {
    for (const id of ids) changed += Number(db.run('DELETE FROM hidden_accounts WHERE account_id = ?', id).changes) || 0;
  });
  return changed;
}

function listHidden(opts) {
  const o = opts || {};
  const includeExpired = o.includeExpired === true;
  const now = nowMs(o.now);
  return db.all(
    `SELECT h.account_id, h.hidden_until, h.reason, h.created_at, h.updated_at,
            a.name, a.tag, p.player_id, s.level
       FROM hidden_accounts h
       JOIN accounts a ON a.id = h.account_id
       LEFT JOIN player_ids p ON p.account_id = h.account_id
       LEFT JOIN saves s ON s.account_id = h.account_id AND s.mode = 'classic'
      WHERE (? = 1 OR h.hidden_until > ?)
      ORDER BY h.hidden_until DESC, h.account_id`,
    includeExpired ? 1 : 0, now
  ).map((row) => ({
    accountId: Number(row.account_id),
    playerId: Number(row.player_id) || 0,
    name: String(row.name || ''),
    tag: String(row.tag || ''),
    level: Number(row.level) || 1,
    until: Number(row.hidden_until) || 0,
    reason: String(row.reason || ''),
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
    active: (Number(row.hidden_until) || 0) > now,
  }));
}

function filterFriendMirrors(payload, accountId) {
  if (!payload) return;
  const oneWayHidden = oneWay.hiddenIds('hide_from_friends', accountId);
  const removedNames = new Set();
  payload.friends = (Array.isArray(payload.friends) ? payload.friends : []).filter((row) => {
    const id = Number(row && (row.accountId || row.remoteId)) || 0;
    if (!id) return true;
    const visible = !oneWayHidden.has(id) && canSee(accountId, id);
    if (!visible) removedNames.add(String(row.name || ''));
    return visible;
  });
  if (payload.friendMessages && typeof payload.friendMessages === 'object') {
    for (const name of removedNames) if (name) delete payload.friendMessages[name];
  }
}

module.exports = {
  MAX_DAYS,
  isHidden, hiddenInfo, hiddenIdsAt,
  hiddenFilter, canSee, mutuallyVisible, assertVisible, assertMutual,
  filterFriendMirrors,
  setHidden, clearHidden, listHidden,
};
