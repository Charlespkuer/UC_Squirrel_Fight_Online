'use strict';
const db = require('../db');
const { localDate } = require('../config');
const legacyKey = 'apprentice_special_fill_v1';
const keyFor = id => 'tribute_pass:' + id;

function validDate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
}

function windowFor(startDate, days = 88, endDate) {
  if (!validDate(startDate)) throw new Error('开始日期无效');
  if (endDate === undefined) {
    if (!Number.isSafeInteger(days) || days < 1 || days > 3650000) throw new Error('天数无效');
    endDate = new Date(Date.parse(startDate) + (days - 1) * 86400000).toISOString().slice(0, 10);
  }
  if (!validDate(endDate) || endDate < startDate) throw new Error('结束日期无效');
  return { startDate, endDate };
}

function active(id, today = localDate()) {
// 独立配置优先，显式撤销用 null 遮蔽旧名单。
  const own = db.metaGet(keyFor(id));
  const raw = own || db.metaGet(legacyKey);
  if (!raw) return false;
  let cfg;
  try { cfg = JSON.parse(raw); } catch { return false; }
  if (!cfg || (!own && !(Array.isArray(cfg.accountIds) && cfg.accountIds.includes(Number(id))))) return false;
  return validDate(cfg.startDate) && validDate(cfg.endDate) && today >= cfg.startDate && today <= cfg.endDate;
}

module.exports = { active, keyFor, windowFor };
