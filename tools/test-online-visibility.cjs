'use strict';
/* 临时隐身：普通视角排除搜索结果、公开候选和天梯；好友/师徒/留言/直连面板与私下互动默认也不可见，可见配对例外。 */
const path = require('node:path');
const fs = require('node:fs');
const OUT = path.resolve(__dirname, '..', 'out');
fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(OUT, '_visibility-api-'));
process.env.DATA_DIR = DATA;
process.env.PORT = '0';
process.env.BIND = '127.0.0.1';
process.env.LOG_LEVEL = 'warn';
process.env.ALLOW_BROWSER_DEVICES = 'true';
process.env.ACCOUNTS_PER_IP = '0';
process.env.ACCOUNT_DAILY_LIMIT = '0';
process.env.OWNER_IP_ONLY = 'true';

const { start } = require('../server/index.js');
const db = require('../server/db');
const settlement = require('../server/game/settlement');
const visibility = require('../server/game/visibility');
let BASE = '', running;

function cleanup() {
  try { if (running) running.close(); } catch (_) {}
  try { db.close(); } catch (_) {}
  if (path.dirname(DATA) !== OUT || !path.basename(DATA).startsWith('_visibility-api-')) throw new Error('invalid test data path');
  fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
const tokenDevices = new Map();
const qaDevice = (id) => ({ 'x-device-id': id.padEnd(32, '_'), 'x-device-platform': 'browser', 'x-device-provider': 'installation' });
async function call(method, url, body, token, device) {
  const dev = device || tokenDevices.get(token) || {};
  const headers = { 'content-type': 'application/json', ...dev };
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { json = { raw: text.slice(0, 300) }; }
  if (!res.ok) {
    const e = new Error('HTTP ' + res.status + ' ' + (json && json.error ? json.error.code + ':' + json.error.msg : text.slice(0, 160)));
    e.status = res.status; e.body = json; throw e;
  }
  if (json.token && device) tokenDevices.set(json.token, device);
  return json;
}
const results = [];
function ok(name, cond, extra) {
  results.push({ name, pass: !!cond, extra });
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : (extra ? ' — ' + JSON.stringify(extra).slice(0, 400) : '')));
}

async function main() {
  const started = await start(0);
  running = started.server; BASE = 'http://127.0.0.1:' + started.port;
  const A = await call('POST', '/api/register', { name: '隐甲', password: 'pass-a1' }, undefined, qaDevice('vis-a'));
  const B = await call('POST', '/api/register', { name: '隐乙', password: 'pass-b1' }, undefined, qaDevice('vis-b'));
  const C = await call('POST', '/api/register', { name: '隐丙', password: 'pass-c1' }, undefined, qaDevice('vis-c'));
  const aId = Number(A.profile.account.accountId), bId = Number(B.profile.account.accountId), cId = Number(C.profile.account.accountId);
  const store = require('../server/game/store');
  for (const id of [aId, bId, cId]) {
    db.tx(() => store.runOnSave(id, ({ save }) => { save.level = 30; }, { snapshotSource: 'test-visibility' }));
  }
  const stA = await call('GET', '/api/state', undefined, A.token);
  const stB = await call('GET', '/api/state', undefined, B.token);
  const stC = await call('GET', '/api/state', undefined, C.token);
  ok('setup: three level 30 accounts with snapshots', stA.save.level === 30 && stB.save.level === 30 && stC.save.level === 30 && stA.snapshot && stB.snapshot && stC.snapshot);

  const week = settlement.weekKey();
  // 高分 + 至少一场天梯：保证三个人都在人机之上，且满足周奖励的 played>0。
  // 两个隐身号刻意高于 A：A 的榜/领奖若把隐身算进去就会掉到第 3，能钉住「普通玩家不计隐身」。
  db.run('UPDATE ratings SET score = 500, wins = 1 WHERE account_id = ? AND season = ?', aId, week);
  db.run('UPDATE ratings SET score = 600, wins = 1 WHERE account_id IN (?,?) AND season = ?', bId, cId, week);
  const ladderBefore = await call('GET', '/api/ladder?limit=200', undefined, A.token);
  const bBefore = ladderBefore.top.find((x) => Number(x.accountId) === bId);
  const rankBefore = settlement.rankOf(bId);
  ok('before hide: B is in A ladder and has a rank', !!bBefore && rankBefore > 0, { rankBefore });

  visibility.setHidden([bId, cId], Date.now() + 86400000, 'test visibility');

  const ladderA = await call('GET', '/api/ladder?limit=200', undefined, A.token);
  const ladderB = await call('GET', '/api/ladder?limit=200', undefined, B.token);
  ok('hidden: B/C absent from A ladder top', !ladderA.top.some((x) => Number(x.accountId) === bId || Number(x.accountId) === cId));
  ok('hidden: B own ladder includes hidden C and keeps a real rank', ladderB.hidden === true
    && ladderB.me.hidden === true && ladderB.me.rank === 1 && ladderB.me.score === 600
    && ladderB.top.some((x) => Number(x.accountId) === cId));
  ok('hidden: settlement.rankOf(B) matches inclusive ladder rank', settlement.rankOf(bId) === 1
    && settlement.rankOf(bId) === ladderB.me.rank);
  const awardB = settlement.rankAwardStatus(bId);
  ok('hidden: B is eligible for the weekly top-30 award', awardB.hidden === true && awardB.eligible === true
    && awardB.rank > 0 && awardB.rank <= 30 && awardB.surpassedBot === true, awardB);
  // 普通玩家 A 的榜/领奖排名不计隐身 B/C：A 仍是第 1。
  const awardA = settlement.rankAwardStatus(aId);
  ok('normal: A rank/award ignores hidden B/C', awardA.rank === 1 && awardA.eligible === true
    && settlement.rankOf(aId) === 1, awardA);
  const bBeforeClaim = await call('GET', '/api/state', undefined, B.token);
  const bClaim = await call('POST', '/api/ladder/award', {}, B.token);
  const bAfterClaim = await call('GET', '/api/state', undefined, B.token);
  ok('hidden: B can claim the weekly top-30 award', bClaim.ok === true && Number(bClaim.cups) === 50
    && Number(bClaim.rank) === awardB.rank
    && bAfterClaim.save.goldCup === bBeforeClaim.save.goldCup + 50
    && bClaim.award && bClaim.award.claimed === true, { bClaim, before: bBeforeClaim.save.goldCup, after: bAfterClaim.save.goldCup });
  const aClaim = await call('POST', '/api/ladder/award', {}, A.token);
  ok('normal: A can claim with hidden players excluded from its rank', aClaim.ok === true
    && Number(aClaim.rank) === 1 && Number(aClaim.cups) === 50, aClaim);

  /* 固定随机流取池头真人：隐身者 B 的池里应有 A 和 C 两个真人。 */
  async function opponentsAt(who, value) {
    const saved = Math.random;
    try { Math.random = () => value; return await call('GET', '/api/opponents', undefined, who); }
    finally { Math.random = saved; }
  }
  const rankOpp = await opponentsAt(A.token, 0.000001);
  const bOpp = await opponentsAt(B.token, 0.000001);
  ok('hidden: B rank pool still includes visible A and hidden C', bOpp.ok === true
    && bOpp.match.poolReal === 2 && bOpp.match.poolBots === 30
    && bOpp.opponents.length === 1
    && bOpp.opponents.every((x) => Number(x.accountId) !== bId));
  ok('hidden: B absent from A rank candidates', !rankOpp.opponents.some((x) => Number(x.accountId) === bId));
  const randomRows = require('../server/game/opponents').randomPlayers(aId, 30, []);
  ok('hidden: B absent from randomPlayers pool', !randomRows.some((x) => Number(x.accountId) === bId));

  const bOffer = bOpp.opponents.find((x) => Number(x.accountId) === aId);
  ok('hidden: hidden B can see visible A as a rank opponent', !!bOffer);
  if (bOffer) {
    const bState = await call('GET', '/api/state', undefined, B.token);
    const rankFight = await call('POST', '/api/battle', {
      kind: 'rank', snapshotId: bOffer.snapshotId, rev: bState.rev, idemKey: 'vis-hidden-rank',
    }, B.token);
    const aMsgs = await call('GET', '/api/messages', undefined, A.token);
    const leaked = aMsgs.messages.filter((m) => m.from && Number(m.from.accountId) === bId && /^rank_/.test(m.kind));
    ok('hidden: B rank attack leaves no defense report for A', rankFight.ok === true && leaked.length === 0);
    let replayForA = null;
    try { require('../server/game/fight').loadCombat(rankFight.combatId, aId); } catch (e) { replayForA = e.code; }
    ok('hidden: old combat replay is blocked by current visibility', replayForA === 'NOT_FOUND');
    const revenge = require('../server/game/fight').revengeInfoFor(aId, rankFight.combatId);
    ok('hidden: B rank attack is not revengeable by A', revenge === null);
  }

  let directSnap = null, directAccount = null, visibleToHidden = null, hiddenToHidden = null;
  try { directSnap = await call('GET', '/api/fighter?snapshotId=' + encodeURIComponent(stB.snapshot.id), undefined, A.token); } catch (e) { directSnap = e; }
  try { directAccount = await call('GET', '/api/fighter?accountId=' + bId, undefined, A.token); } catch (e) { directAccount = e; }
  try { visibleToHidden = await call('GET', '/api/fighter?accountId=' + aId, undefined, B.token); } catch (e) { visibleToHidden = e; }
  try { hiddenToHidden = await call('GET', '/api/fighter?snapshotId=' + encodeURIComponent(stC.snapshot.id), undefined, B.token); } catch (e) { hiddenToHidden = e; }
  ok('hidden: ordinary direct view blocked, hidden can view visible and hidden players',
    directSnap.status === 404 && directAccount.status === 404
    && visibleToHidden && visibleToHidden.ok === true && Number(visibleToHidden.accountId) === aId
    && hiddenToHidden && hiddenToHidden.ok === true && Number(hiddenToHidden.accountId) === cId,
    { directSnap: directSnap && directSnap.status, directAccount: directAccount && directAccount.status,
      visible: visibleToHidden && visibleToHidden.ok, hidden: hiddenToHidden && hiddenToHidden.ok });

  const search = await call('GET', '/api/players?q=' + encodeURIComponent('隐乙'), undefined, A.token);
  ok('hidden: ordinary search excludes hidden B', Array.isArray(search.results) && !search.results.some((x) => Number(x.accountId) === bId));
  const searchCByB = await call('GET', '/api/players?q=' + encodeURIComponent('隐丙'), undefined, B.token);
  const searchCByA = await call('GET', '/api/players?q=' + encodeURIComponent('隐丙'), undefined, A.token);
  ok('hidden: hidden B can search hidden C, ordinary A cannot', searchCByB.results.some((x) => Number(x.accountId) === cId)
    && !searchCByA.results.some((x) => Number(x.accountId) === cId));

  const addB = await call('POST', '/api/friends', { accountId: bId }, A.token);
  const reqB = await call('GET', '/api/friends/requests', undefined, B.token);
  const addA = await call('POST', '/api/friends', { accountId: aId }, B.token);
  const addC = await call('POST', '/api/friends', { accountId: aId }, C.token);
  const reqA = await call('GET', '/api/friends/requests', undefined, A.token);
  ok('hidden: friend requests are suppressed in both directions',
    addB.ok === true && addB.suppressed === true && addA.suppressed === true && addC.suppressed === true
    && reqB.requests.length === 0 && reqA.requests.length === 0,
    { addB, addA, addC, reqB: reqB.requests.length, reqA: reqA.requests.length });

  const stamp = Date.now();
  const badgeBefore = await call('GET', '/api/messages/badge', undefined, A.token);
  db.run('INSERT INTO messages (id,account_id,kind,from_id,from_name,text,payload,created_at) VALUES (?,?,?,?,?,?,?,?)',
    'old-hidden-message', aId, 'friend_message', bId, '隐乙', '旧消息', '{}', stamp);
  db.run('INSERT INTO friend_messages (id,to_id,from_id,from_name,text,created_at) VALUES (?,?,?,?,?,?)',
    'old-hidden-board', aId, bId, '隐乙', '旧留言', stamp);
  const oldMessages = await call('GET', '/api/messages', undefined, A.token);
  const oldBoard = await call('GET', '/api/board', undefined, A.token);
  const oldBadge = await call('GET', '/api/messages/badge', undefined, A.token);
  ok('hidden: stored messages, board and unread badge exclude hidden senders',
    !oldMessages.messages.some((m) => m.id === 'old-hidden-message')
    && !oldBoard.messages.some((m) => m.id === 'old-hidden-board')
    && oldBadge.total === badgeBefore.total, { messages: oldMessages.messages.length, board: oldBoard.messages.length, before: badgeBefore.total, after: oldBadge.total });
  db.tx(() => store.runOnSave(aId, ({ save }) => {
    save.friends = (Array.isArray(save.friends) ? save.friends : []).concat([{ name: '隐乙', accountId: bId, remoteId: bId, level: 30 }]);
    save.friendMessages = Object.assign({}, save.friendMessages, { '隐乙': [{ text: '旧好友镜像' }] });
  }));
  const mirrorState = await call('GET', '/api/state', undefined, A.token);
  ok('hidden: full save strips hidden friend mirror and friend messages',
    !(mirrorState.save.friends || []).some((f) => Number(f.accountId || f.remoteId) === bId)
    && !(mirrorState.save.friendMessages || {})['隐乙']);

  db.tx(() => {
    db.run('INSERT OR IGNORE INTO friendships(account_id,friend_id,created_at) VALUES (?,?,?)', aId, bId, Date.now());
    db.run('INSERT OR IGNORE INTO friendships(account_id,friend_id,created_at) VALUES (?,?,?)', bId, aId, Date.now());
    db.run('INSERT OR IGNORE INTO friendships(account_id,friend_id,created_at) VALUES (?,?,?)', bId, cId, Date.now());
    db.run('INSERT OR IGNORE INTO friendships(account_id,friend_id,created_at) VALUES (?,?,?)', cId, bId, Date.now());
  });
  const friendsA = await call('GET', '/api/friends', undefined, A.token);
  const friendsB = await call('GET', '/api/friends', undefined, B.token);
  ok('hidden: visible A does not see hidden B in friends; hidden B still sees A and hidden C',
    !friendsA.friends.some((x) => Number(x.accountId) === bId)
    && friendsB.friends.some((x) => Number(x.accountId) === aId)
    && friendsB.friends.some((x) => Number(x.accountId) === cId));

  const apprA = await call('GET', '/api/apprentice/candidates', undefined, A.token);
  const apprB = await call('GET', '/api/apprentice/candidates', undefined, B.token);
  ok('hidden: recruit candidates follow mutual visibility',
    !apprA.prentices.some((x) => Number(x.accountId) === bId)
    && apprB.prentices.some((x) => Number(x.accountId) === cId)
    && !apprB.prentices.some((x) => Number(x.accountId) === aId),
    { a: apprA.prentices.map((x) => x.accountId), b: apprB.prentices.map((x) => x.accountId) });

  let boardReadA, boardReadB;
  try { await call('GET', '/api/board?accountId=' + bId, undefined, A.token); } catch (e) { boardReadA = e.status; }
  try { boardReadB = await call('GET', '/api/board?accountId=' + aId, undefined, B.token); } catch (e) { boardReadB = e; }
  ok('hidden: ordinary cannot read hidden board; hidden can read visible board',
    boardReadA === 404 && boardReadB && boardReadB.ok === true,
    { boardReadA, boardReadB: boardReadB && boardReadB.ok });

  const aRev = (await call('GET', '/api/state', undefined, A.token)).rev;
  const bRev = (await call('GET', '/api/state', undefined, B.token)).rev;
  let sparA, sparB, boardA, boardB;
  try { await call('POST', '/api/battle', { kind: 'friend', snapshotId: stB.snapshot.id, rev: aRev, idemKey: 'vis-spar-a' }, A.token); } catch (e) { sparA = e.status; }
  try { require('../server/game/fight').runFriend({ accountId: bId, snapshotId: stA.snapshot.id, rev: bRev, idemKey: 'vis-spar-b' }); } catch (e) { sparB = e.code; }
  try { await call('POST', '/api/board', { toId: bId, text: '测试' }, A.token); } catch (e) { boardA = e.status; }
  try { await call('POST', '/api/board', { toId: aId, text: '测试' }, B.token); } catch (e) { boardB = e.status; }
  ok('hidden: spar and leaving messages are blocked in both directions', sparA === 404 && sparB === 'NOT_FOUND' && boardA === 404 && boardB === 404,
    { sparA, sparB, boardA, boardB });

  let recruitA, recruitB;
  try { require('../server/game/fight').runRecruit({ accountId: bId, targetAccountId: aId, rev: bRev, idemKey: 'vis-recruit-b' }); } catch (e) { recruitB = e.code; }
  try { require('../server/game/fight').runRecruit({ accountId: aId, targetAccountId: bId, rev: aRev, idemKey: 'vis-recruit-a' }); } catch (e) { recruitA = e.code; }
  ok('hidden: recruit is blocked in both directions', recruitA === 'NOT_FOUND' && recruitB === 'NOT_FOUND', { recruitA, recruitB });

  const oneWay = require('../server/game/one-way');
  oneWay.setVisiblePair(aId, bId);
  const pairedSearch = await call('GET', '/api/players?q=' + encodeURIComponent('隐乙'), undefined, A.token);
  const pairedFriends = await call('GET', '/api/friends', undefined, A.token);
  const pairedDirect = await call('GET', '/api/fighter?accountId=' + bId, undefined, A.token);
  const friendSpar = await call('POST', '/api/battle', {
    kind: 'friend', snapshotId: stB.snapshot.id, rev: aRev, idemKey: 'vis-hidden-friend-spar',
  }, A.token);
  const pairedMessage = await call('POST', '/api/board', { toId: bId, text: '配对可见' }, A.token);
  ok('hidden: visible pair restores search/list/panel/spar/message',
    pairedSearch.results.some((x) => Number(x.accountId) === bId)
    && pairedFriends.friends.some((x) => Number(x.accountId) === bId)
    && pairedDirect.ok === true && Number(pairedDirect.accountId) === bId
    && friendSpar.ok === true && pairedMessage.ok === true,
    { search: pairedSearch.results.length, friends: pairedFriends.friends.length, direct: pairedDirect.ok, spar: friendSpar.ok, board: pairedMessage.ok });
  oneWay.clearVisiblePair(aId, bId);

  // 存档与天梯分数不受隐身影响
  const stB2 = await call('GET', '/api/state', undefined, B.token);
  ok('hidden: B level untouched by hiding and rank attack', stB2.save.level === 30);
  const stA2 = await call('GET', '/api/state', undefined, A.token);
  ok('hidden: A unaffected', stA2.save.level === 30 && stA2.hidden === false);

  // 到期恢复
  db.run('UPDATE hidden_accounts SET hidden_until=? WHERE account_id=?', Date.now() - 1, bId);
  const ladderAfter = await call('GET', '/api/ladder?limit=200', undefined, A.token);
  const bAfter = ladderAfter.top.find((x) => Number(x.accountId) === bId);
  const ladderBAfter = await call('GET', '/api/ladder?limit=200', undefined, B.token);
  ok('expired: B reappears in ladder and rank', !!bAfter && settlement.rankOf(bId) > 0 && ladderBAfter.hidden === false && ladderBAfter.me.rank > 0);
  const fighterAfter = await call('GET', '/api/fighter?snapshotId=' + encodeURIComponent(stB.snapshot.id), undefined, A.token);
  ok('expired: direct snapshot view still works', fighterAfter.ok === true && Number(fighterAfter.accountId) === bId);

  const failed = results.filter((x) => !x.pass);
  console.log('');
  console.log('visibility test: ' + (results.length - failed.length) + '/' + results.length + ' PASS');
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e && e.stack || e); process.exitCode = 1; }).finally(cleanup);
