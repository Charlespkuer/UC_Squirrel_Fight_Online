#!/usr/bin/env node
'use strict';
/* 天梯周奖励新口径：换周时冻结上周日 23:59 的最终名次，下一周只按这份快照结算。
   覆盖：名次/场次/超过人机、隐身双榜、旧规则领奖不阻断终榜奖励、没参赛无记录、积分按换周曲线结算、
   换周积分快照与论坛自动周报（排除隐身/开发者）。 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ROOT = path.resolve(__dirname, '..');
const dir = path.join(ROOT, 'out', '_ladder-award-' + process.pid + '-' + Date.now().toString(36));
process.env.DATA_DIR = dir;
process.env.GAME_ROOT = ROOT;

const db = require(path.join(ROOT, 'server', 'db.js'));
db.open({ dir });
const runtime = require(path.join(ROOT, 'server', 'game', 'runtime.js'));
const store = require(path.join(ROOT, 'server', 'game', 'store.js'));
const settlement = require(path.join(ROOT, 'server', 'game', 'settlement.js'));
const forum = require(path.join(ROOT, 'server', 'game', 'forum.js'));
const visibility = require(path.join(ROOT, 'server', 'game', 'visibility.js'));
runtime.boot();

let seq = 0;
function makeAccount(name, level) {
  const ts = Date.now();
  seq += 1;
  db.run(`INSERT INTO accounts (name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen)
          VALUES (?,?,?,?,?,?,?)`, name, String(seq).padStart(4, '0'), 'x', 'y', 'z', ts, ts);
  const id = Number(db.get('SELECT id FROM accounts WHERE name = ?', name).id);
  db.run('INSERT INTO player_ids (account_id, player_id) VALUES (?,?)', id, 100000 + seq);
  store.createSave(id, name);
  store.runOnSave(id, ({ save }) => { save.level = level; });
  return id;
}
function setRating(id, week, score, wins, losses) {
  db.run('DELETE FROM ratings WHERE account_id = ?', id);
  db.run('INSERT INTO ratings (account_id, season, score, wins, losses, streak, updated_at) VALUES (?,?,?,?,?,0,?)',
    id, week, score, wins, losses, Date.now());
}

try {
  const current = settlement.weekKey();
  const prev = settlement.previousWeekKey(current);
  assert.ok(current > prev, '周键必须递增');
  const A = makeAccount('终榜甲', 40);
  const B = makeAccount('终榜乙', 40);
  const C = makeAccount('终榜丙', 42);
  const D = makeAccount('终榜隐身', 41);
  const E = makeAccount('终榜新号', 35);
  // B 登记为开发者、D 隐身：周报与积分快照都必须排除他们。
  db.run('INSERT INTO dev_accounts (account_id,label,note,created_at) VALUES (?,?,?,?)',
    B, '测试开发者', '周报应排除', Date.now());
  // 一个脚本封禁号：只用于周报末尾的“已封禁脚本账号”计数，不进榜。
  db.run(`INSERT INTO accounts (name,tag,pass_hash,pass_salt,recovery_hash,created_at,last_seen,banned,ban_reason)
          VALUES (?,?,?,?,?,?,?,1,?)`, '终榜已封脚本', '9999', 'x', 'y', 'z', Date.now(), Date.now(), '自动封禁：测试脚本');

  // 周一第一次请求时人机还是旧周的 300 分；capture 必须看到这份，而不是新周重置后的分数。
  settlement.ensureBots(current);
  db.run('UPDATE rank_bots SET week = ?, score = 300, wins = 0, losses = 0', prev);
  setRating(A, prev, 800, 3, 1);
  setRating(B, prev, 500, 1, 0);
  setRating(C, prev, 450, 2, 2);
  setRating(D, prev, 900, 2, 1);
  visibility.setHidden([D], Date.now() + 86400000, 'test');
  // 上周的注册总数（再上一周的落库值），换周时拿来对比“上周”。
  db.run('INSERT INTO ladder_week_stats (week,payload,created_at) VALUES (?,?,?)',
    settlement.previousWeekKey(prev), JSON.stringify({ accountsTotal: 3 }), Date.now());
  db.run("UPDATE meta SET value = ? WHERE key = 'rank_week'", prev);
  // 周报战斗/抽奖榜：A/C 进榜，开发者 B 与隐身 D 不进；E 只有 1 场，不能进胜率榜。
  const seedDaily = (id, kind, n) => db.run(
    `INSERT INTO daily_counts (account_id,kind,date,count) VALUES (?,?,?,?)
     ON CONFLICT(account_id,kind,date) DO UPDATE SET count = excluded.count`,
    id, kind, prev, n);
  seedDaily(A, 'battle', 130); seedDaily(A, 'battle_win', 100); seedDaily(A, 'lottery', 5);
  seedDaily(C, 'battle', 140); seedDaily(C, 'battle_win', 120); seedDaily(C, 'lottery', 7);
  seedDaily(D, 'battle', 100); seedDaily(D, 'battle_win', 90); seedDaily(D, 'lottery', 100);
  seedDaily(B, 'battle', 50); seedDaily(B, 'battle_win', 40);
  seedDaily(E, 'battle', 1); seedDaily(E, 'battle_win', 1);
  // 无尽塔最高层：C/A/E 进榜，开发者 B 与隐身 D 不进。
  const seedTower = (id, layer) => store.runOnSave(id, ({ save }) => {
    save.towerWeek = {
      week: prev, tickets: 0,
      runs: [{ id: 'tw' + id + '_' + layer, layer, mint: 0, raw: 1, tickets: 0, at: Date.now() }],
    };
  });
  seedTower(A, 60); seedTower(C, 90); seedTower(D, 200); seedTower(B, 150); seedTower(E, 5);
  const seedRun = (id, run, week, layer, score, spent, ruleset) => db.run(
    'INSERT INTO tower_run_results VALUES (?,?,?,?,?,?,?,?)', id, run, week, Date.now(), layer, score, spent, ruleset);
  seedRun(A, 'a1', prev, 40, 1000, 300, 'default');
  seedRun(A, 'a2', prev, 60, 800, 500, 'hero');
  seedRun(C, 'c1', prev, 50, 1200, 200, 'hero');
  seedRun(C, 'c2', current, 90, 9000, 9000, 'default');
  // 局数榜只数 11 层及以上：这两局不影响积分 / 消耗榜的最佳值，只用来验证过滤。
  seedRun(A, 'a3', prev, 10, 100, 10, 'default');
  seedRun(C, 'c3', prev, 11, 150, 20, 'default');
  seedRun(D, 'd1', prev, 200, 9999, 9999, 'hero');
  // 旧口径按当周领奖，不能阻断换周后的终榜奖励。
  db.run('INSERT INTO rank_awards (account_id, week, rank, cups, created_at) VALUES (?,?,1,?,?)',
    C, prev, 50, Date.now() - 86400000);

  // 第一次读取触发换周：先 capture 旧周终榜，再迁移积分 / 重置人机。
  const aAward = settlement.rankAwardStatus(A);
  assert.equal(aAward.mode, 'final');
  assert.equal(aAward.week, prev);
  assert.equal(aAward.currentWeek, current);
  assert.equal(aAward.rank, 1, 'A 的普通视角排第 1（隐身 D 不占普通榜名额）');
  assert.equal(aAward.played, 4);
  assert.equal(aAward.eligible, true);
  assert.equal(aAward.claimed, false);
  assert.match(aAward.msg, /^$/);

  const finals = db.get('SELECT * FROM rank_finals WHERE account_id = ? AND week = ?', A, prev);
  assert.ok(finals, '换周时必须写 rank_finals');
  assert.deepEqual(
    [finals.division, finals.rank, finals.rank_hidden, finals.played, finals.surpassed_bot, finals.surpassed_bot_hidden],
    ['d40', 1, 2, 4, 1, 1],
    '终榜要同时记普通视角名次与隐身视角名次：' + JSON.stringify(finals)
  );

  const dHidden = settlement.rankAwardStatus(D);
  assert.equal(dHidden.rank, 1, '隐身账号按含隐身的全榜算，D 是第 1');
  assert.equal(dHidden.eligible, true);
  // 取消隐身后仍按 D 的分数（900）排在 A 前面；两种视角下 D 都是第 1。
  visibility.clearHidden([D]);
  assert.equal(settlement.rankAwardStatus(D).rank, 1);

  const eAward = settlement.rankAwardStatus(E);
  assert.equal(eAward.mode, 'final');
  assert.equal(eAward.noRecord, true);
  assert.equal(eAward.eligible, false);
  assert.equal(settlement.claimRankAward(E).ok, false);

  assert.equal(settlement.rankAwardStatus(C).claimed, false, '旧规则领奖不阻断终榜奖励');
  assert.equal(settlement.claimRankAward(C).ok, true);
  assert.equal(settlement.claimRankAward(C).already, true);

  // 修复前已在快照生成后领过终榜奖励的裸周键仍必须识别。
  db.run('INSERT INTO rank_awards (account_id, week, rank, cups, created_at) VALUES (?,?,1,50,?)',
    D, prev, Date.now());
  assert.equal(settlement.claimRankAward(D).already, true);

  const beforeCup = Number(store.peek(A).goldCup) || 0;
  const claim = require(path.join(ROOT, 'server', 'api', 'social.js')).claimRankAward({ account: { id: A } });
  assert.equal(claim.ok, true);
  assert.equal(claim.award.week, prev);
  assert.equal(claim.rank, 1);
  assert.equal(claim.cups, 50);
  assert.equal(store.peek(A).goldCup, beforeCup + 50, '终榜奖励必须写入存档');
  assert.equal(claim.patch.set.goldCup, beforeCup + 50, '客户端必须收到更新后的金杯');
  assert.equal(settlement.claimRankAward(A).already, true, '同周只能领一次');

  const currentRating = db.get('SELECT * FROM ratings WHERE account_id = ? AND season = ?', A, current);
  assert.ok(currentRating && currentRating.score === 262 && currentRating.wins === 0 && currentRating.losses === 0,
    '换周按曲线结算积分、胜负清零：' + JSON.stringify(currentRating));
  // ≤100 不动；100-300 折半超出部分；>300 连续压进 200-299（最高 299）；隔两周连续套两次。
  assert.deepEqual(
    [100, 101, 200, 300, 301, 800, 100000].map((v) => settlement.weekResetScore(v)),
    [100, 100, 150, 200, 200, 262, 299], '换周曲线边界');
  assert.equal(settlement.weekResetScore(400, 2), 162, '隔两周按连续两次结算');

  // 换周时截一份每段前 10 积分快照，并由系统账号在论坛自动发周报：排除隐身（D）与开发者（B）。
  const snap = db.all('SELECT division, rank, name, score FROM ladder_week_top WHERE week = ? ORDER BY division, rank', prev);
  assert.deepEqual(
    snap.map((r) => [r.division, Number(r.rank), r.name, Number(r.score)]),
    [['d40', 1, '终榜甲', 800], ['d40', 2, '终榜丙', 450]], '积分快照要排除隐身与开发者');
  const report = db.get(
    `SELECT p.*, a.name AS author_name FROM forum_posts p JOIN accounts a ON a.id = p.author_id
      WHERE p.author_id = (SELECT id FROM accounts WHERE name = ?) AND p.request_key = ?`,
    forum.LADDER_REPORT_AUTHOR, 'ladder-report:' + prev);
  assert.ok(report, '换周必须自动发天梯周报');
  assert.equal(report.author_name, forum.LADDER_REPORT_AUTHOR);
  assert.ok(forum.isAdmin(report.author_id), '周报作者要有论坛管理员身份');
  assert.match(report.title, new RegExp(prev));
  assert.match(report.body, /1\. 终榜甲 800 分/);
  assert.match(report.body, /2\. 终榜丙 450 分/);
  assert.ok(!report.body.includes('终榜乙') && !report.body.includes('终榜隐身'), '周报正文不能出现隐身/开发者');
  assert.ok(!/已排除|不含隐身|每段取前/.test(report.body), '周报正文不写排除/取前 10 名的说明');
  assert.ok(/各分区天梯积分排名前十玩家公示：/.test(report.body) && /全服玩家数据概况：/.test(report.body),
    '天梯/玩家板块都要有一句引言');
  // 玩家板块：注册总数（开发者 B 不计、隐身 D 仍算）、上周总数、等级前十（排除 B/D）。
  const stats = JSON.parse(db.get('SELECT payload FROM ladder_week_stats WHERE week = ?', prev).payload);
  assert.equal(stats.accountsTotal, 4, 'A/C/D/E 四个注册账号，开发者 B 不计');
  assert.equal(stats.accountsPrev, 3);
  assert.equal(stats.bannedScriptAccounts, 1);
  assert.deepEqual(stats.top.map((r) => [r.name, r.level]),
    [['终榜丙', 42], ['终榜甲', 40], ['终榜新号', 35]]);
  assert.deepEqual(stats.battle.most.map((r) => [r.name, r.battles]),
    [['终榜丙', 140], ['终榜甲', 130], ['终榜新号', 1]], '战斗榜排除开发者/隐身，按场次降序');
  assert.deepEqual(stats.battle.rate.map((r) => [r.name, r.wins, r.battles]),
    [['终榜丙', 120, 140], ['终榜甲', 100, 130]], '胜率榜只收 20 级以上且至少 100 场');
  assert.deepEqual(stats.lottery.map((r) => [r.name, r.draws]),
    [['终榜丙', 7], ['终榜甲', 5]], '抽奖榜排除开发者/隐身');
  assert.deepEqual(stats.tower.best.map((r) => [r.name, r.bestLayer]),
    [['终榜丙', 90], ['终榜甲', 60], ['终榜新号', 5]], '无尽塔榜排除开发者/隐身，按最高层降序');
  assert.deepEqual(stats.tower.score.map((r) => [r.name, r.score, r.bestLayer, r.ruleset]),
    [['终榜丙', 1200, 50, 'hero'], ['终榜甲', 1000, 40, 'default']], '只取本周每人最佳单局，保留对应层数和剧本');
  assert.deepEqual(stats.tower.coinSpend.map(r => [r.name, r.coinsSpent]), [['终榜甲', 500], ['终榜丙', 200]]);
  assert.deepEqual(stats.tower.count.map(r => [r.name, r.count]),
    [['终榜甲', 2], ['终榜丙', 2]], '局数榜只数 11 层及以上的已结算局');
  assert.match(report.body, /本周已结算局数前三（11 层及以上）：/);
  assert.match(report.body, /本周战斗次数最多：/);
  assert.match(report.body, /1\. 终榜丙 140 场/);
  assert.match(report.body, /1\. 终榜丙 85\.7%（120 胜 \/ 140 场）/);
  assert.match(report.body, /本周每日抽奖次数最多：/);
  assert.match(report.body, /1\. 终榜丙 7 次/);
  assert.match(report.body, /历史最佳层数前十：/);
  assert.match(report.body, /1\. 终榜丙 1200 分（50 层，勇者剧本）/);
  assert.match(report.body, /2\. 终榜甲 1000 分（40 层，普通剧本）/);
  assert.match(report.body, /1\. 终榜丙 90 层/);
  assert.match(report.body, /总注册账号数：4（上周 3，净增 \+1）/);
  assert.match(report.body, /已封禁脚本账号：1 个/);
  assert.match(report.body, /请勿使用脚本/);
  assert.match(report.body, /1\. 终榜丙 42 级/);
  assert.match(report.body, /2\. 终榜甲 40 级/);
  assert.match(report.body, /3\. 终榜新号 35 级/);
  const bot = db.get('SELECT * FROM rank_bots LIMIT 1');
  assert.equal(String(bot.week), current, '人机重置到新周');

  // 进程重启后从快照补发，榜单及剧本必须与首次发布一致。
  let replay;
  const publish = forum.publishWeeklyReport;
  forum.publishWeeklyReport = (week, data) => { replay = data; return true; };
  db.metaSet('ladder_top_report', '');
  const settlementPath = require.resolve(path.join(ROOT, 'server', 'game', 'settlement.js'));
  delete require.cache[settlementPath];
  require(settlementPath).weekTick();
  forum.publishWeeklyReport = publish;
  assert.deepEqual(replay.players.tower, stats.tower, '补发应保留完整无尽塔榜单');

  console.log('PASS 天梯周奖励：终榜快照 / 隐身双榜 / 旧规则记录不阻断 / 终榜奖励不重复 / 换周快照与论坛周报');
} finally {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
