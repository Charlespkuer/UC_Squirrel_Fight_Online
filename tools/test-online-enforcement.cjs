'use strict';
/* 反作弊分级：警告 → 观察期 → 账号 / IP 封禁的纯数据库契约。 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const OUT = path.resolve(__dirname, '..', 'out');
fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(OUT, '_enforcement-'));
process.env.DATA_DIR = DATA;
process.env.GAME_ROOT = path.resolve(__dirname, '..');
process.env.ENFORCEMENT_IP_ALLOWLIST = '203.0.113.250';

const db = require('../server/db');
db.open({ dir: DATA });
const enforcement = require('../server/game/enforcement');

function cleanup() {
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

try {
  const now = Date.now();
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-ENF', '1', 'h', 's', 'r', now, now, '203.0.113.9');

  const base = enforcement.health();
  assert.equal(base.enabled, true);
  assert.equal(base.warned, 0);
  assert.equal(base.banned, 0);
  assert.equal(base.bannedIps, 0);

  const warned = enforcement.warnAccount(1, 6, ['测试风险'], { ua: 'HeadlessChrome' });
  assert.equal(warned.status, 'warned');
  assert.equal(warned.score, 6);
  assert.deepEqual(warned.reasons, ['测试风险']);
  assert.equal(enforcement.statusFor(1).status, 'warned');
  assert.equal(enforcement.alerts(1)[0].status, 'warned');
  assert.equal(enforcement.health().warned, 1);

  assert.equal(enforcement.ipBanFor('203.0.113.9'), null);
  db.run(`INSERT INTO banned_ips(ip,until,reason,account_id,created_at) VALUES (?,?,?,?,?)`,
    '203.0.113.9', now + 3600000, '自动化脚本', 1, now);
  const ban = enforcement.ipBanFor('203.0.113.9');
  assert.equal(ban.status, 'banned');
  assert.equal(ban.reason, '自动化脚本');
  assert.equal(enforcement.banExtra(ban).ban.qq, enforcement.QQ_GROUP);
  assert.equal(enforcement.health().bannedIps, 1);

  // 7 天内重复警告：第二次命中直接封禁，不再进入新一轮 24h 观察。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-REPEAT', '2', 'h', 's', 'r', now, now, '203.0.113.11');
  const addScriptSession = (id, token) => db.run(
    `INSERT INTO sessions(token_hash,account_id,created_at,last_seen,expires_at,ua,ip,device_hash)
     VALUES (?,?,?,?,?,?,?,?)`, token, id, now, now, now + 3600000, 'Python-urllib/3.14', '203.0.113.11', 'dev');

  addScriptSession(2, 'qa-repeat-1');
  const firstScan = enforcement.scan();
  assert.ok(firstScan.warned.some((w) => w.accountId === 2), '首次命中只警告');
  assert.equal(db.get('SELECT status FROM account_watch WHERE account_id = 2').status, 'warned');

  db.run('UPDATE account_watch SET warn_until = ? WHERE account_id = 2', now - 1000);
  db.run('DELETE FROM sessions WHERE account_id = 2');
  const clearScan = enforcement.scan();
  assert.ok(clearScan.cleared.includes(2), '观察期结束且无现行证据时清掉警告');
  assert.equal(db.get('SELECT 1 AS x FROM account_watch WHERE account_id = 2'), undefined);

  addScriptSession(2, 'qa-repeat-2');
  const repeatScan = enforcement.scan();
  assert.ok(repeatScan.banned.some((b) => b.accountId === 2), '7 天内第二次命中直接封禁');
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id = 2').banned), 1);
  assert.equal(db.get('SELECT status FROM account_watch WHERE account_id = 2').status, 'banned');
  assert.equal(Number(db.get('SELECT COUNT(*) AS n FROM sessions WHERE account_id = 2').n), 0);
  const banLog = db.get("SELECT reason FROM enforcement_log WHERE account_id = 2 AND action = 'ban' ORDER BY id DESC LIMIT 1");
  assert.match(banLog.reason, /7 天内重复警告/);
  assert.equal(enforcement.health().banned, 1);

  // 非游戏客户端：python-requests（旧 SQL 漏掉的 A 类）。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-UA', '3', 'h', 's', 'r', now, now, '203.0.113.12');
  db.run(`INSERT INTO sessions(token_hash,account_id,created_at,last_seen,expires_at,ua,ip,device_hash)
          VALUES (?,?,?,?,?,?,?,?)`, 'qa-ua', 3, now, now, now + 3600000, 'python-requests/2.34.2', '203.0.113.12', 'dev');
  const uaScan = enforcement.scan();
  assert.ok(uaScan.warned.some((w) => w.accountId === 3), 'python-requests 要被识别为非游戏客户端');
  assert.match(db.get('SELECT reasons FROM account_watch WHERE account_id = 3').reasons, /python-requests/);

  // 单一动作占 100% + 7 天前已有警告：直接封禁。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-FP', '4', 'h', 's', 'r', now, now, '203.0.113.13');
  db.tx(() => {
    for (let i = 0; i < 220; i++) {
      db.run(`INSERT INTO action_log(account_id,name,args,rev_before,rev_after,ok,msg,ip,created_at)
              VALUES (?,?,?,?,?,?,?,?,?)`, 4, 'supportPromptTake', '[]', 0, 0, 1, '', '', now - i * 1000);
    }
    db.run('INSERT INTO enforcement_log(account_id,action,reason,evidence,ip,created_at) VALUES (?,?,?,?,?,?)',
      4, 'warn', '测试旧警告', '{}', '', now - 3600000);
  });
  const fpScan = enforcement.scan();
  assert.ok(fpScan.banned.some((b) => b.accountId === 4), '动作指纹 + 旧警告要直接封禁');
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id = 4').banned), 1);
  const fpWatch = db.get('SELECT status,ban_reason FROM account_watch WHERE account_id = 4');
  assert.equal(fpWatch.status, 'banned');
  assert.match(fpWatch.ban_reason, /supportPromptTake/);
  assert.match(fpWatch.ban_reason, /7 天内已有警告记录/);

  const protectedIp = '203.0.113.250';
  db.run('INSERT INTO banned_ips(ip,until,reason,account_id,created_at) VALUES (?,?,?,?,?)',
    protectedIp, now + 3600000, 'old ban', 0, now);
  assert.equal(enforcement.ipBanFor(protectedIp), null, 'allowlist bypasses existing IP bans');
  db.run('DELETE FROM banned_ips WHERE ip = ?', protectedIp);
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-ALLOW-IP', '5', 'h', 's', 'r', now, now, protectedIp);
  db.run('INSERT INTO account_ips(account_id,ip,first_seen,last_seen,logins) VALUES (?,?,?,?,?)',
    5, protectedIp, now, now, 1);
  enforcement.banAccount(5, { reasons: ['test'], evidence: {} }, now);
  assert.equal(db.get('SELECT ip FROM banned_ips WHERE ip = ?', protectedIp), undefined, 'account bans do not ban allowlisted IPs');
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-ALLOW-ESCALATE', '6', 'h', 's', 'r', now + 1, now + 1, protectedIp);
  const escalation = enforcement.escalateIps(now + 2, false, [{ accountId: 6 }]);
  assert.equal(escalation.some((entry) => entry.ip === protectedIp), false, 'escalation skips allowlisted IPs');
  assert.equal(db.get('SELECT ip FROM banned_ips WHERE ip = ?', protectedIp), undefined);

  console.log('PASS enforcement warn / observe / repeat ban / UA / fingerprint / IP ban / allowlist / health');
} finally {
  cleanup();
}
