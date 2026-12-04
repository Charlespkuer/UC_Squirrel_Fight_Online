'use strict';
// server/game/enforcement.js — 账号风险分级、警告与自动封禁
// 只读检测 + 分级处置：先警告并给 24h 观察期；观察期内继续出现脚本证据才封号/IP；
// 7 天内再次命中警告则直接封禁，避免脚本断线躲过到期检查、形成 warn→clear→warn 循环。
// 测试号（dev/sim/hidden）不参与自动处置；手动解封见 server/admin-enforcement.js。

const db = require('../db');

const QQ_GROUP = process.env.ENFORCEMENT_QQ_GROUP || '1128710765';
const ENABLED = process.env.ENFORCEMENT_ENABLED !== '0';
const IP_ALLOWLIST = new Set(String(process.env.ENFORCEMENT_IP_ALLOWLIST || '').split(',').map((ip) => ip.trim()).filter(Boolean));
const DRY_RUN = process.env.ENFORCEMENT_DRY_RUN === '1';
const GRACE_MS = Math.max(60 * 1000, Number(process.env.ENFORCEMENT_GRACE_MS) || 24 * 60 * 60 * 1000);
const SCAN_MS = Math.max(30 * 1000, Number(process.env.ENFORCEMENT_SCAN_MS) || 5 * 60 * 1000);
const IP_BAN_MS = Math.max(60 * 60 * 1000, Number(process.env.ENFORCEMENT_IP_BAN_MS) || 7 * 24 * 60 * 60 * 1000);
const WARN_SCORE = Math.max(1, Number(process.env.ENFORCEMENT_WARN_SCORE) || 6);
const IP_ESCALATE_MIN = Math.max(1, Number(process.env.ENFORCEMENT_IP_ESCALATE_MIN) || 1);
const IP_ESCALATE_WINDOW_MS = Math.max(60 * 60 * 1000, Number(process.env.ENFORCEMENT_IP_ESCALATE_WINDOW_MS) || 24 * 60 * 60 * 1000);
const IP_BAN_REPEAT_MS = Math.max(IP_BAN_MS, Number(process.env.ENFORCEMENT_IP_BAN_REPEAT_MS) || 30 * 86400000);
const REPEAT_WARN_MS = Math.max(60 * 60 * 1000, Number(process.env.ENFORCEMENT_REPEAT_WARN_MS) || 7 * 86400000);
// 只认最近 7 天还在用的非游戏客户端会话；否则一条过期会话会每天重复触发警告。
const UA_FRESH_MS = Math.max(60 * 60 * 1000, Number(process.env.ENFORCEMENT_UA_FRESH_MS) || 7 * 86400000);
// 单一动作占绝对多数 + 动作种类极少：人工点不出这种比例，通常是脚本循环。
const FINGERPRINT_MIN_ACTIONS = Math.max(50, Number(process.env.ENFORCEMENT_FINGERPRINT_MIN_ACTIONS) || 200);
const FINGERPRINT_SHARE = Math.min(1, Math.max(0.5, Number(process.env.ENFORCEMENT_FINGERPRINT_SHARE) || 0.75));
const FINGERPRINT_MAX_KINDS = Math.max(2, Number(process.env.ENFORCEMENT_FINGERPRINT_MAX_KINDS) || 10);
// 设备数 >20 是强信号；10-20 只给弱分，单独不足以警告。
const DEVICE_WARN_COUNT = Math.max(1, Number(process.env.ENFORCEMENT_DEVICE_WARN_COUNT) || 10);
const NEW_HEAVY_MS = 3 * 86400000;
const NEW_HEAVY_ACTIONS = 200;
const IP_CLUSTER_BANNED = 2;

const SCRIPT_UA_TOKENS = Object.freeze([
  'Python-urllib', 'python-requests', 'aiohttp', 'httpx', 'HeadlessChrome',
  'curl/', 'Go-http-client', 'okhttp', 'Java/', 'libwww-perl', 'Wget/',
  'node-fetch', 'axios', 'PostmanRuntime',
]);
const SCRIPT_UA_SQL = SCRIPT_UA_TOKENS.map(() => 'ua LIKE ?').join(' OR ');


function ensureSchema() {
  db.handle().exec(`
    CREATE TABLE IF NOT EXISTS account_watch (
      account_id INTEGER PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'warned',
      score INTEGER NOT NULL DEFAULT 0,
      reasons TEXT NOT NULL DEFAULT '[]',
      evidence TEXT NOT NULL DEFAULT '{}',
      warned_at INTEGER NOT NULL DEFAULT 0,
      warn_until INTEGER NOT NULL DEFAULT 0,
      evidence_at INTEGER NOT NULL DEFAULT 0,
      banned_at INTEGER NOT NULL DEFAULT 0,
      ban_reason TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_account_watch_status ON account_watch(status, warn_until);
    CREATE TABLE IF NOT EXISTS banned_ips (
      ip TEXT PRIMARY KEY,
      until INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      account_id INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_banned_ips_until ON banned_ips(until);
    CREATE TABLE IF NOT EXISTS enforcement_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      evidence TEXT NOT NULL DEFAULT '{}',
      ip TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
  `);
}
ensureSchema();

const now = () => Date.now();
function json(text, fallback) {
  try { const v = JSON.parse(text); return v == null ? fallback : v; } catch (_) { return fallback; }
}
function shortUa(value) {
  const ua = String(value || '');
  const token = SCRIPT_UA_TOKENS.find((t) => ua.toLowerCase().includes(t.toLowerCase()));
  return token ? token + '（非游戏客户端）' : ua.slice(0, 60);
}
function log(accountId, action, reason, evidence, ip) {
  db.run('INSERT INTO enforcement_log(account_id,action,reason,evidence,ip,created_at) VALUES (?,?,?,?,?,?)',
    Number(accountId), String(action), String(reason || ''), JSON.stringify(evidence || {}), String(ip || ''), now());
}
function excludedIds(at) {
  const ids = new Set();
  for (const r of db.all('SELECT account_id FROM dev_accounts')) ids.add(Number(r.account_id));
  for (const r of db.all('SELECT account_id FROM simulated_accounts')) ids.add(Number(r.account_id));
  for (const r of db.all('SELECT account_id FROM hidden_accounts WHERE hidden_until > ?', at)) ids.add(Number(r.account_id));
  return ids;
}
function writeWatch(accountId, risk, at) {
  const until = at + GRACE_MS;
  db.run(`INSERT INTO account_watch(account_id,status,score,reasons,evidence,warned_at,warn_until,evidence_at,banned_at,ban_reason,updated_at)
          VALUES (?,?,?,?,?,?,?,?,0,'',?)
          ON CONFLICT(account_id) DO UPDATE SET
            status='warned', score=excluded.score, reasons=excluded.reasons, evidence=excluded.evidence,
            warned_at=excluded.warned_at, warn_until=excluded.warn_until, evidence_at=excluded.evidence_at,
            banned_at=0, ban_reason='', updated_at=excluded.updated_at`,
    Number(accountId), 'warned', risk.score, JSON.stringify(risk.reasons), JSON.stringify(risk.evidence),
    at, until, risk.evidenceAt, at);
  log(accountId, 'warn', risk.reasons.join('；'), risk.evidence, '');
}
function clearWatch(accountId, at) {
  db.run('DELETE FROM account_watch WHERE account_id = ?', Number(accountId));
  log(accountId, 'clear', '观察期结束且未再出现脚本证据', {}, '');
}
function banText(risk) {
  const detail = (risk.reasons || []).slice(0, 4).join('；');
  return `自动封禁：检测到自动化脚本/多开行为（${detail}）。解封请加 QQ 群 ${QQ_GROUP} 联系群主。`;
}
function banAccount(accountId, risk, at) {
  const id = Number(accountId);
  const reason = banText(risk);
  const evidence = JSON.stringify(risk.evidence || {});
  const ips = db.all(`SELECT ip FROM account_ips WHERE account_id = ? AND ip <> ''
                      ORDER BY last_seen DESC, logins DESC LIMIT 3`, id);
  db.tx(() => {
    db.run('UPDATE accounts SET banned = 1, ban_reason = ? WHERE id = ?', reason, id);
    const sessions = db.all('SELECT token_hash FROM sessions WHERE account_id = ?', id);
    for (const s of sessions) {
      db.run('INSERT OR REPLACE INTO session_kicks(token_hash,account_id,reason,created_at) VALUES (?,?,?,?)',
        String(s.token_hash), id, 'banned', at);
    }
    db.run('DELETE FROM sessions WHERE account_id = ?', id);
    for (const row of ips) {
      const ip = String(row.ip || '');
      if (!ip || ip === '127.0.0.1' || ip === '::1' || IP_ALLOWLIST.has(ip)) continue;
      db.run(`INSERT INTO banned_ips(ip,until,reason,account_id,created_at) VALUES (?,?,?,?,?)
              ON CONFLICT(ip) DO UPDATE SET until=excluded.until, reason=excluded.reason,
                account_id=excluded.account_id, created_at=excluded.created_at`,
        ip, at + IP_BAN_MS, reason, id, at);
    }
    // 直接封禁时可能还没有 watch 行（如 7 天内重复警告），用 upsert；已有 warned 行的警告时间保留。
    db.run(
      `INSERT INTO account_watch(account_id,status,score,reasons,evidence,warned_at,warn_until,evidence_at,banned_at,ban_reason,updated_at)
       VALUES (?, 'banned', ?, ?, ?, 0, 0, ?, ?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET
         status='banned', score=excluded.score, reasons=excluded.reasons, evidence=excluded.evidence,
         evidence_at=excluded.evidence_at, banned_at=excluded.banned_at,
         ban_reason=excluded.ban_reason, updated_at=excluded.updated_at`,
      id, Math.max(0, Number(risk.score) || 0), JSON.stringify(risk.reasons || []), evidence,
      Number(risk.evidenceAt) || at, at, reason, at
    );
    log(id, 'ban', reason, risk.evidence, ips.map((x) => x.ip).join(','));
  });
  return { accountId: id, reason, ips: ips.map((x) => x.ip) };
}

function evaluate(at) {
  const excluded = excludedIds(at);
  const uaRows = db.all(`SELECT account_id, ua, MAX(last_seen) last_seen FROM sessions
    WHERE expires_at > ? AND last_seen >= ? AND ua <> '' AND (${SCRIPT_UA_SQL})
    GROUP BY account_id`, at, at - UA_FRESH_MS, ...SCRIPT_UA_TOKENS.map((t) => '%' + t + '%'));
  const uaMap = new Map(uaRows.map((r) => [Number(r.account_id), r]));
  const devRows = db.all(`SELECT account_id, COUNT(*) total,
      SUM(CASE WHEN bound_at >= ? THEN 1 ELSE 0 END) d1h,
      SUM(CASE WHEN bound_at >= ? THEN 1 ELSE 0 END) d24h,
      MAX(bound_at) last_bound
    FROM account_devices GROUP BY account_id`, at - 3600000, at - 86400000);
  const devMap = new Map(devRows.map((r) => [Number(r.account_id), r]));
  const burstRows = db.all(`SELECT account_id, CAST(created_at / 1000 AS INTEGER) sec,
      COUNT(*) n, MAX(created_at) last
    FROM action_log WHERE created_at >= ?
    GROUP BY account_id, sec HAVING n >= 5`, at - 3600000);
  const burstMap = new Map();
  for (const r of burstRows) {
    const id = Number(r.account_id), cur = burstMap.get(id) || { count: 0, max: 0, last: 0 };
    cur.count++; cur.max = Math.max(cur.max, Number(r.n) || 0); cur.last = Math.max(cur.last, Number(r.last) || 0);
    burstMap.set(id, cur);
  }
  // 7 天动作指纹：一个动作占绝对多数且动作种类极少。
  const actionMap = new Map();
  for (const r of db.all(`SELECT account_id, name, COUNT(*) n, MAX(created_at) last
      FROM action_log WHERE created_at >= ? GROUP BY account_id, name`, at - 7 * 86400000)) {
    const id = Number(r.account_id);
    const cur = actionMap.get(id) || { total: 0, kinds: 0, topName: '', topN: 0, last: 0 };
    const n = Number(r.n) || 0;
    cur.total += n; cur.kinds += 1;
    if (n > cur.topN) { cur.topN = n; cur.topName = String(r.name || ''); }
    cur.last = Math.max(cur.last, Number(r.last) || 0);
    actionMap.set(id, cur);
  }
  const priorMap = new Map(db.all(`SELECT account_id, MAX(created_at) last FROM enforcement_log
    WHERE action IN ('warn', 'warn_manual') AND created_at >= ? GROUP BY account_id`, at - REPEAT_WARN_MS)
    .map((r) => [Number(r.account_id), Number(r.last) || 0]));
  // 与已封账号共用同一个精确 IP 的账号数；只作为弱信号，移动网络共享出口不会单独触发。
  const ipMap = new Map(db.all(`SELECT ai.account_id, COUNT(DISTINCT b.id) n
    FROM account_ips ai
    JOIN account_ips bi ON bi.ip = ai.ip
    JOIN accounts b ON b.id = bi.account_id AND b.banned = 1
    WHERE ai.ip <> '' AND b.id <> ai.account_id
    GROUP BY ai.account_id`)
    .map((r) => [Number(r.account_id), Number(r.n) || 0]));
  const accounts = db.all(`SELECT a.id,a.name,a.tag,a.banned,a.created_at FROM accounts a
    WHERE a.banned = 0 AND NOT EXISTS (SELECT 1 FROM dev_accounts d WHERE d.account_id=a.id)
      AND NOT EXISTS (SELECT 1 FROM simulated_accounts s WHERE s.account_id=a.id)
      AND NOT EXISTS (SELECT 1 FROM hidden_accounts h WHERE h.account_id=a.id AND h.hidden_until > ?)`, at);
  const out = [];
  for (const a of accounts) {
    const id = Number(a.id);
    if (excluded.has(id)) continue;
    const ua = uaMap.get(id), dev = devMap.get(id) || { total: 0, d1h: 0, d24h: 0, last_bound: 0 };
    const burst = burstMap.get(id), act = actionMap.get(id);
    const priorWarn = priorMap.get(id) || 0;
    const ipBanned = ipMap.get(id) || 0;
    let score = 0; const reasons = []; let evidenceAt = 0;
    const evidence = {};
    if (ua) {
      score += 6;
      reasons.push('会话客户端为 ' + shortUa(ua.ua));
      evidenceAt = Math.max(evidenceAt, Number(ua.last_seen) || 0);
      evidence.ua = String(ua.ua).slice(0, 160);
    }
    if (Number(dev.total) > 20) {
      score += 6;
      reasons.push('累计绑定 ' + Number(dev.total) + ' 个设备标识（浏览器弱标识可被脚本批量生成）');
      evidenceAt = Math.max(evidenceAt, Number(dev.last_bound) || 0);
      evidence.devicesTotal = Number(dev.total);
    } else if (Number(dev.total) >= DEVICE_WARN_COUNT) {
      score += 2;
      reasons.push('累计绑定 ' + Number(dev.total) + ' 个设备标识');
      evidenceAt = Math.max(evidenceAt, Number(dev.last_bound) || 0);
      evidence.devicesTotal = Number(dev.total);
    }
    if (Number(dev.d1h) >= 5 || Number(dev.d24h) >= 20) {
      score += 4;
      const n = Number(dev.d1h) >= 5 ? Number(dev.d1h) : Number(dev.d24h);
      reasons.push('过去 1 小时/24 小时新增 ' + n + ' 个设备绑定');
      evidenceAt = Math.max(evidenceAt, Number(dev.last_bound) || 0);
      evidence.devices1h = Number(dev.d1h); evidence.devices24h = Number(dev.d24h);
    }
    if (burst && burst.count) {
      score += 3;
      reasons.push('过去 1 小时出现 ' + burst.count + ' 个秒级批量操作（同一秒 ≥5 次）');
      evidenceAt = Math.max(evidenceAt, burst.last);
      evidence.bursts = burst.count; evidence.burstMax = burst.max;
    }
    if (act && act.total >= FINGERPRINT_MIN_ACTIONS && act.topN / act.total >= FINGERPRINT_SHARE
      && act.kinds <= FINGERPRINT_MAX_KINDS) {
      score += 4;
      reasons.push('7 天内 ' + act.total + ' 次动作中「' + act.topName + '」占 '
        + Math.round(act.topN / act.total * 100) + '%，仅 ' + act.kinds + ' 种动作');
      evidenceAt = Math.max(evidenceAt, act.last);
      evidence.actionFingerprint = { total: act.total, top: act.topName, topN: act.topN, kinds: act.kinds };
    }
    if (priorWarn) {
      score += 2;
      reasons.push('7 天内已有警告记录');
      evidence.priorWarnAt = priorWarn;
    }
    if (ipBanned >= IP_CLUSTER_BANNED) {
      score += 2;
      reasons.push('与 ' + ipBanned + ' 个已封账号共用 IP');
      evidence.ipBannedAccounts = ipBanned;
    }
    if (Number(a.created_at) && at - Number(a.created_at) <= NEW_HEAVY_MS
      && act && act.total >= NEW_HEAVY_ACTIONS) {
      score += 2;
      reasons.push('新账号 3 天内 ' + act.total + ' 次动作');
      evidenceAt = Math.max(evidenceAt, act.last);
      evidence.newAccountActions = act.total;
    }
    if (score >= WARN_SCORE && reasons.length) out.push({ accountId: id, name: a.name, tag: a.tag, score, reasons, evidenceAt, evidence });
  }
  return out.sort((a, b) => b.score - a.score || a.accountId - b.accountId);
}

function escalateIps(at, dry, risks) {
  const out = [];
  const riskById = new Map((risks || []).map((r) => [Number(r.accountId), r]));
  const isLoopback = (ip) => !ip || ip === '127.0.0.1' || ip === '::1' || /^127\./.test(ip);
  const accountIps = new Map();
  const addIp = (id, ip) => {
    const value = String(ip || '').trim();
    if (!value || isLoopback(value)) return;
    if (!accountIps.has(id)) accountIps.set(id, new Set());
    accountIps.get(id).add(value);
  };
  for (const row of db.all("SELECT account_id, ip FROM account_ips WHERE ip <> ''")) addIp(Number(row.account_id), row.ip);
  const allAccounts = db.all('SELECT id, name, created_at, reg_at, reg_ip, ip, banned FROM accounts');
  for (const a of allAccounts) { addIp(Number(a.id), a.reg_ip); addIp(Number(a.id), a.ip); }
  const banned = db.all(`SELECT a.id, a.name, a.reg_at, a.created_at, w.banned_at, w.warned_at, w.ban_reason
    FROM accounts a LEFT JOIN account_watch w ON w.account_id = a.id
    WHERE a.banned = 1`);
  const byIp = new Map();
  for (const a of banned) {
    const id = Number(a.id);
    const marks = [Number(a.banned_at) || 0, Number(a.warned_at) || 0].filter((t) => t > 0);
    const firstAt = marks.length ? Math.min(...marks) : (Number(a.reg_at) || Number(a.created_at) || 0);
    if (!firstAt) continue;
    for (const ip of (accountIps.get(id) || [])) {
      const cur = byIp.get(ip) || { ip, count: 0, firstAt, ids: [] };
      cur.count++;
      cur.firstAt = Math.min(cur.firstAt, firstAt);
      cur.ids.push(id);
      byIp.set(ip, cur);
    }
  }
  for (const [ip, info] of byIp) {
    if (IP_ALLOWLIST.has(ip)) continue;
    const prior = db.get('SELECT until FROM banned_ips WHERE ip = ?', ip);
    if (prior && Number(prior.until) > at) continue; // 已经在封，不反复续期
    const newAccounts = [];
    for (const a of allAccounts) {
      if (Number(a.banned)) continue;
      const created = Math.max(Number(a.created_at) || 0, Number(a.reg_at) || 0);
      if (created <= info.firstAt || created < at - IP_ESCALATE_WINDOW_MS) continue;
      if ((accountIps.get(Number(a.id)) || new Set()).has(ip)) newAccounts.push(Number(a.id));
    }
    const scriptIds = newAccounts.filter((id) => riskById.has(id));
    if (!scriptIds.length || scriptIds.length < IP_ESCALATE_MIN) continue;
    const until = at + (prior ? IP_BAN_REPEAT_MS : IP_BAN_MS);
    const days = Math.max(1, Math.round((until - at) / 86400000));
    const reason = '关联账号被警告/封禁后同一 IP 继续注册脚本账号：新注册 ' + newAccounts.length +
      ' 个，其中 ' + scriptIds.length + ' 个命中脚本证据；封禁 ' + days + ' 天。解封请加 QQ 群 ' + QQ_GROUP + ' 联系群主。';
    const evidence = { bannedAccounts: info.count, firstBanAt: info.firstAt, newAccounts, scriptAccounts: scriptIds, ip };
    if (dry) { out.push({ ip, reason, evidence, dry: true }); continue; }
    db.run(`INSERT INTO banned_ips(ip,until,reason,account_id,created_at) VALUES (?,?,?,?,?)
            ON CONFLICT(ip) DO UPDATE SET until=excluded.until, reason=excluded.reason,
              account_id=excluded.account_id, created_at=excluded.created_at`,
      ip, until, reason, info.ids[0] || 0, at);
    log(0, 'ban_ip', reason, evidence, ip);
    out.push({ ip, until, reason, evidence });
  }
  return out;
}

// 7 天内已有警告（含人工）→ 第二次命中直接封，不再进新一轮 24h 观察。
function priorWarnAt(accountId, at) {
  const row = db.get(
    `SELECT created_at FROM enforcement_log
      WHERE account_id = ? AND action IN ('warn', 'warn_manual')
        AND created_at >= ? AND created_at <= ?
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    Number(accountId), at - REPEAT_WARN_MS, at
  );
  return row ? Number(row.created_at) || 0 : 0;
}

function scan(opts) {
  const at = now();
  const dry = !!(opts && opts.dry) || DRY_RUN;
  const risks = evaluate(at);
  const byId = new Map(risks.map((r) => [r.accountId, r]));
  const watches = new Map(db.all('SELECT * FROM account_watch').map((r) => [Number(r.account_id), r]));
  const result = { at, candidates: risks, warned: [], banned: [], cleared: [], ipBanned: [], dry };
  const all = new Set([...byId.keys(), ...watches.keys()]);
  for (const id of all) {
    const risk = byId.get(id);
    const w = watches.get(id);
    if (w && w.status === 'banned') continue;
    if (w && w.status === 'warned') {
      const warnedAt = Number(w.warned_at) || 0;
      if (at >= Number(w.warn_until)) {
        // 24h 观察期结束：期间又出现脚本证据才封；完全停了就清掉警告。
        const newEvidence = !!risk && risk.score >= WARN_SCORE && risk.evidenceAt > warnedAt + 60 * 1000;
        if (newEvidence) result.banned.push(dry ? { accountId: id, dry: true, risk } : banAccount(id, risk, at));
        else if (!dry) { clearWatch(id, at); result.cleared.push(id); }
        else result.cleared.push(id);
      }
      continue;
    }
    if (risk && risk.score >= WARN_SCORE) {
      const prior = priorWarnAt(id, at);
      if (prior) {
        risk.reasons = (risk.reasons || []).concat('7 天内重复警告');
        risk.evidence = Object.assign({}, risk.evidence || {}, { repeatWarnAt: prior });
        result.banned.push(dry ? { accountId: id, dry: true, risk } : banAccount(id, risk, at));
        continue;
      }
      if (!dry) { writeWatch(id, risk, at); result.warned.push({ accountId: id, score: risk.score, reasons: risk.reasons }); }
      else result.warned.push({ accountId: id, score: risk.score, reasons: risk.reasons, dry: true });
    }
  }
  result.ipBanned = escalateIps(at, dry, risks);
  // 先算升级再清理过期行，过期 IP 的再次违规才能按“重复”延长。
  if (!dry) db.run('DELETE FROM banned_ips WHERE until <= ?', at);
  return result;
}

function statusFor(accountId) {
  const id = Number(accountId);
  if (!id) return null;
  const account = db.get('SELECT banned, ban_reason FROM accounts WHERE id = ?', id);
  const w = db.get('SELECT * FROM account_watch WHERE account_id = ?', id);
  if (account && Number(account.banned)) {
    const until = db.get('SELECT MAX(until) until FROM banned_ips WHERE account_id = ?', id);
    return { status: 'banned', reason: String((w && w.ban_reason) || account.ban_reason || '违规'), qq: QQ_GROUP, until: Number(until && until.until) || 0 };
  }
  if (!w || w.status !== 'warned') return null;
  if (Number(w.warn_until) <= now()) return null;
  return {
    status: 'warned', score: Number(w.score), reasons: json(w.reasons, []), qq: QQ_GROUP,
    warnedAt: Number(w.warned_at), warnUntil: Number(w.warn_until),
    graceHours: Math.round(GRACE_MS / 3600000), ipBanDays: Math.round(IP_BAN_MS / 86400000),
  };
}
function ipBanFor(ip) {
  const value = String(ip || '');
  if (!value || IP_ALLOWLIST.has(value)) return null;
  const row = db.get('SELECT ip,until,reason FROM banned_ips WHERE ip = ? AND until > ?', value, now());
  return row ? { status: 'banned', ip: value, until: Number(row.until), reason: String(row.reason || ''), qq: QQ_GROUP } : null;
}
function banExtra(ban) {
  if (!ban) return null;
  return { ban: { status: ban.status || 'banned', reason: String(ban.reason || '违规'), until: Number(ban.until) || 0, qq: QQ_GROUP, ip: ban.ip || '' } };
}

function warnAccount(accountId, score, reasons, evidence) {
  const at = now();
  const list = (Array.isArray(reasons) ? reasons : [reasons]).map((x) => String(x || '').trim()).filter(Boolean);
  writeWatch(Number(accountId), {
    score: Math.max(1, Number(score) || WARN_SCORE),
    reasons: list.length ? list : ['人工风险警告'],
    evidence: evidence && typeof evidence === 'object' ? evidence : {},
    evidenceAt: at,
  }, at);
  log(accountId, 'warn_manual', list.join('；'), evidence || {}, '');
  return statusFor(accountId);
}

function alerts(accountId) {
  const status = statusFor(accountId);
  return status ? [status] : [];
}

function health() {
  const at = now();
  const count = (sql, ...args) => Number((db.get(sql, ...args) || {}).n) || 0;
  return {
    enabled: ENABLED,
    dryRun: DRY_RUN,
    warned: count("SELECT COUNT(*) n FROM account_watch WHERE status = 'warned' AND warn_until > ?", at),
    banned: count('SELECT COUNT(*) n FROM accounts WHERE banned = 1'),
    bannedIps: count('SELECT COUNT(*) n FROM banned_ips WHERE until > ?', at),
  };
}

let timer = null;
function startScheduler() {
  if (!ENABLED || timer) return;
  const run = () => { try { const r = scan(); if (r.warned.length || r.banned.length || r.ipBanned.length) console.log('[enforcement] warn=' + r.warned.length + ' ban=' + r.banned.length + ' ip=' + r.ipBanned.length); } catch (e) { console.error('[enforcement] scan failed', e && e.message); } };
  timer = setInterval(run, SCAN_MS);
  timer.unref();
  const boot = setTimeout(run, 5000);
  if (boot.unref) boot.unref();
}
function stopScheduler() { if (timer) { clearInterval(timer); timer = null; } }

module.exports = {
  QQ_GROUP, GRACE_MS, IP_BAN_MS, IP_ESCALATE_MIN, IP_ESCALATE_WINDOW_MS, IP_BAN_REPEAT_MS, REPEAT_WARN_MS,
  UA_FRESH_MS, FINGERPRINT_MIN_ACTIONS, FINGERPRINT_SHARE, FINGERPRINT_MAX_KINDS, DEVICE_WARN_COUNT,
  WARN_SCORE, evaluate, scan, escalateIps, statusFor, ipBanFor, banExtra,
  startScheduler, stopScheduler, banAccount, warnAccount, clearWatch, alerts, health,
};
