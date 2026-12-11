'use strict';
/* 风险提示、观察证据与人工复核。 */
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

  // 旧证据不应在观察结束后形成重新警告或封禁。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-REPEAT', '2', 'h', 's', 'r', now, now, '203.0.113.11');
  const addScriptSession = (id, token) => db.run(
    `INSERT INTO sessions(token_hash,account_id,created_at,last_seen,expires_at,ua,ip,device_hash)
     VALUES (?,?,?,?,?,?,?,?)`, token, id, now, now, now + 3600000, 'Python-urllib/3.14', '203.0.113.11', 'dev');

  addScriptSession(2, 'qa-repeat-1');
  assert.ok(enforcement.scan({ dry: true }).warned.some((w) => w.accountId === 2));
  assert.equal(require('../server/device').unreadAlerts(2).length, 0, '模拟扫描不发送警告');
  const firstScan = enforcement.scan();
  assert.ok(firstScan.warned.some((w) => w.accountId === 2), '首次命中只警告');
  assert.equal(db.get('SELECT status FROM account_watch WHERE account_id = 2').status, 'warned');
  const notices = require('../server/device').unreadAlerts(2);
  assert.equal(notices.length, 1, '风险警告必须作为未读消息送达客户端');
  assert.equal(notices[0].payload.kind, 'enforcement_warning');
  assert.match(notices[0].text, /并不代表已认定违规/);
  for (let i = 0; i < 6; i++) db.run('INSERT INTO messages(id,account_id,kind,text,payload,created_at) VALUES (?,?,?,?,?,?)',
    'qa-other-alert-' + i, 2, 'login_alert', '登录提醒', '{}', now + i + 100);
  assert.equal(require('../server/device').unreadAlerts(2)[0].payload.kind, 'enforcement_warning', '警告不能被普通登录提醒挤出');
  enforcement.scan();
  assert.equal(Number(db.get("SELECT COUNT(*) n FROM messages WHERE id LIKE 'enforcement-warning:2:%'").n), 1, '重复扫描不能重复发送警告');

  db.run('UPDATE account_watch SET warn_until = ? WHERE account_id = 2', now - 1000);
  const clearScan = enforcement.scan();
  assert.ok(clearScan.cleared.includes(2), '观察期没有新证据时清掉警告');
  assert.equal(db.get('SELECT 1 AS x FROM account_watch WHERE account_id = 2'), undefined);

  const repeatScan = enforcement.scan();
  assert.ok(!repeatScan.warned.some((w) => w.accountId === 2), '旧证据不能重新触发警告');
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id = 2').banned), 0);

  // 非游戏客户端：python-requests（旧 SQL 漏掉的 A 类）。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-UA', '3', 'h', 's', 'r', now, now, '203.0.113.12');
  db.run(`INSERT INTO sessions(token_hash,account_id,created_at,last_seen,expires_at,ua,ip,device_hash)
          VALUES (?,?,?,?,?,?,?,?)`, 'qa-ua', 3, now, now, now + 3600000, 'python-requests/2.34.2', '203.0.113.12', 'dev');
  const uaScan = enforcement.scan();
  assert.ok(uaScan.warned.some((w) => w.accountId === 3), 'python-requests 要被识别为非游戏客户端');
  assert.match(db.get('SELECT reasons FROM account_watch WHERE account_id = 3').reasons, /python-requests/);

  // 观察期内独立证据会持久保存，并在期满后触发自动封号。
  const warnedAt = Number(db.get('SELECT warned_at FROM account_watch WHERE account_id=3').warned_at);
  const realNow = Date.now;
  let clock = warnedAt + 5000;
  Date.now = () => clock;
  db.run('UPDATE sessions SET last_seen=? WHERE account_id=3', clock);
  db.tx(() => {
    for (let sec = 1; sec <= 3; sec++) for (let i = 0; i < 5; i++) db.run(
      'INSERT INTO action_log(account_id,name,args,rev_before,rev_after,ok,msg,ip,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      3, 'useProp', '[]', 0, 0, 1, '', '', warnedAt + sec * 1000);
  });
  enforcement.scan();
  const observed = JSON.parse(db.get('SELECT evidence FROM account_watch WHERE account_id=3').evidence).afterWarning;
  assert.ok(observed.ua && observed.bursts);
  db.run('DELETE FROM sessions WHERE account_id=3');
  clock = warnedAt + enforcement.GRACE_MS + 1000;
  assert.ok(enforcement.scan({ dry: true }).banned.some(x => x.accountId === 3));
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id=3').banned), 0);
  assert.ok(enforcement.scan().banned.some(x => x.accountId === 3));
  assert.equal(enforcement.statusFor(3).status, 'banned');
  assert.ok(!db.get('SELECT ip FROM banned_ips WHERE account_id=3'), '不自动连带封禁 IP');
  enforcement.scan();
  assert.equal(Number(db.get("SELECT COUNT(*) n FROM enforcement_log WHERE account_id=3 AND action='ban'").n), 1);
  Date.now = realNow;

  // 提示权和历史警告不能被当成脚本判据。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-FP', '4', 'h', 's', 'r', now, now, '203.0.113.13');
  db.tx(() => {
    for (let i = 0; i < 220; i++) {
      db.run(`INSERT INTO action_log(account_id,name,args,rev_before,rev_after,ok,msg,ip,created_at)
              VALUES (?,?,?,?,?,?,?,?,?)`, 4, 'supportPromptTake', '[]', 0, 0, 1, '', '', now - i * 1000);
    }
    for (let i = 0; i < 6; i++) db.run(
      'INSERT INTO action_log(account_id,name,args,rev_before,rev_after,ok,msg,ip,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      4, 'buyProp', '[]', 0, 0, 0, '网络重试', '', now);
    db.run('INSERT INTO enforcement_log(account_id,action,reason,evidence,ip,created_at) VALUES (?,?,?,?,?,?)',
      4, 'warn', '测试旧警告', '{}', '', now - 3600000);
  });
  const fpScan = enforcement.scan();
  assert.ok(!fpScan.warned.some((b) => b.accountId === 4));
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id = 4').banned), 0);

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

  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-DEVICE', '7', 'h', 's', 'r', now - 30 * 86400000, now, '203.0.113.16');
  for (let i = 0; i < 21; i++) db.run(
    'INSERT INTO account_devices(device_hash,account_id,platform,provider,weak,bound_at,last_seen,last_ip) VALUES (?,?,?,?,?,?,?,?)',
    'old-device-' + i, 7, 'browser', 'installation', 1, now - 2 * 86400000, now - 2 * 86400000, '203.0.113.16');
  const deviceScan = enforcement.scan();
  assert.ok(!deviceScan.warned.some(w => w.accountId === 7), '历史设备数单独不足以触发警告');
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id = 7').banned), 0);

  // 高频和重复可能来自同一行为，不能相互佐证。
  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-ONE-SOURCE', '8', 'h', 's', 'r', now, now, '203.0.113.17');
  enforcement.warnAccount(8, 6, ['test'], {});
  const at8 = Number(db.get('SELECT warned_at FROM account_watch WHERE account_id=8').warned_at);
  let clock8 = at8 + 5000;
  Date.now = () => clock8;
  db.tx(() => {
    for (let i = 0; i < 210; i++) db.run(
      'INSERT INTO action_log(account_id,name,args,rev_before,rev_after,ok,msg,ip,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      8, 'useProp', '[]', 0, 0, 1, '', '', at8 + 1000 + (i % 3) * 1000);
  });
  enforcement.scan();
  clock8 = at8 + enforcement.GRACE_MS + 1000;
  assert.ok(enforcement.scan().cleared.includes(8));
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id=8').banned), 0);
  Date.now = realNow;

  db.run(`INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,ip)
          VALUES (?,?,?,?,?,?,?,?)`, 'QA-LEGACY', '9', 'h', 's', 'r', now, now, '203.0.113.18');
  enforcement.warnAccount(9, 6, ['old'], {afterWarning:{ua:{at:1},bursts:{at:1}}});
  db.run("UPDATE account_watch SET status='review',warn_until=? WHERE account_id=9", now - 1);
  assert.ok(enforcement.scan().warned.some(x => x.accountId === 9 && x.migrated));
  const w9 = db.get('SELECT * FROM account_watch WHERE account_id=9');
  assert.equal(w9.status, 'warned');
  assert.ok(Number(w9.warn_until) > Date.now());
  assert.equal(JSON.parse(w9.evidence).afterWarning, undefined);
  assert.equal(Number(db.get('SELECT banned FROM accounts WHERE id=9').banned), 0);

  console.log('PASS enforcement warning delivery / stale evidence / automatic account ban / IP safety');
} finally {
  cleanup();
}
