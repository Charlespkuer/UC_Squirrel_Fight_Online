'use strict';
// server/game/idempotency.js — 经济动作编号的落库与回放

const crypto = require('node:crypto');
const db = require('../db');

function error(code, msg) {
  const e = new Error(msg);
  e.code = code;
  return e;
}

function normalizeKey(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return '';
  if (raw.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(raw)) {
    throw error('BAD_REQUEST', '动作编号格式不合法');
  }
  return raw;
}

function fromRequest(ctx) {
  const headers = (ctx && ctx.headers) || {};
  const body = (ctx && ctx.body) || {};
  const values = [
    headers['idempotency-key'],
    body.actionId,
    body.idemKey,
  ].map((v) => String(v == null ? '' : v).trim()).filter(Boolean);
  if (!values.length) return '';
  if (values.some((v) => v !== values[0])) throw error('BAD_REQUEST', '动作编号不一致');
  return normalizeKey(values[0]);
}

function canonical(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonical);
  const out = {};
  for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
  return out;
}

function requestHash(scope, args) {
  return crypto.createHash('sha256')
    .update(JSON.stringify([String(scope), canonical(args)]))
    .digest('hex');
}

function replay(accountId, actionId, scope, args) {
  if (!actionId) return null;
  const row = db.get(
    'SELECT action, request_hash, response FROM action_idempotency WHERE account_id = ? AND action_id = ?',
    Number(accountId), actionId
  );
  if (!row) return null;
  if (String(row.action) !== String(scope) || String(row.request_hash) !== requestHash(scope, args)) {
    throw error('CONFLICT', '同一动作编号不能用于不同的操作');
  }
  let saved;
  try {
    saved = JSON.parse(row.response);
  } catch (_) {
    throw error('SERVER', '动作结算回放数据损坏');
  }
  return Object.assign({}, saved, { duplicate: true });
}

function remember(accountId, actionId, scope, args, response) {
  if (!actionId) return;
  db.run(
    `INSERT INTO action_idempotency (account_id, action_id, action, request_hash, response, created_at)
     VALUES (?,?,?,?,?,?)`,
    Number(accountId), actionId, String(scope), requestHash(scope, args),
    JSON.stringify(response), Date.now()
  );
}

module.exports = { normalizeKey, fromRequest, requestHash, replay, remember };
