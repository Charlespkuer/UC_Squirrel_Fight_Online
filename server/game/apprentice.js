'use strict';
// server/game/apprentice.js — 联机师徒
// 存档里的 `save.master` / `save.prentices` 只是给界面和关卡「徒弟先上阵」用的镜像，

const db = require('../db');
const store = require('./store');
const runtime = require('./runtime');
const battle = require('./battle');
const snapshots = require('./snapshot');
const vip = require('./vip');
const cheer = require('./cheer');
const oneWay = require('./one-way');
const visibility = require('./visibility');
const { fighterFromSnapshot, fighterFromState } = require('./fighter');
const { config, localDate } = require('../config');

const ACTIVE = 'active';

function error(code, text) { const e = new Error(text); e.code = code; return e; }

function previousDate(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}
function yesterday() { return previousDate(localDate()); }

function capFor(level) {
  const lv = Math.max(1, Number(level) || 1);
  return Math.min(Math.max(1, config.apprenticeCap), lv >= 20 ? 3 : lv >= 10 ? 2 : 1);
}

function rowFor(prenticeId) {
  return db.get('SELECT * FROM apprenticeships WHERE prentice_id = ? AND status = ?', Number(prenticeId), ACTIVE);
}
function rowsForMaster(masterId) {
  oneWay.ensure();
  const hidden = oneWay.hiddenIds('hide_from_master', Number(masterId));
  return db.all(
    `SELECT ap.*, a.name AS acc_name, a.tag AS acc_tag
     FROM apprenticeships ap JOIN accounts a ON a.id = ap.prentice_id
     WHERE ap.master_id = ? AND ap.status = ?
     ORDER BY ap.since, ap.prentice_id`,
    Number(masterId), ACTIVE
  ).filter((row) => !hidden.has(Number(row.prentice_id)) && visibility.canSee(masterId, row.prentice_id));
}
function accountOf(accountId) {
  return db.get('SELECT id,name,tag,banned FROM accounts WHERE id = ?', Number(accountId));
}

// 战斗体 → 存档里师徒面板用的快照（武器/技能存 `id:level` 字符串）。
function displayStats(f) {
  const src = f || {};
  const ref = (list) => (Array.isArray(list) ? list : []).map((x) => {
    if (typeof x === 'string') return x;
    if (!x || x.id == null) return '';
    return Number(x.id) + ':' + Math.max(1, Number(x.level) || 1);
  }).filter(Boolean);
  const gears = (Array.isArray(src.gears) ? src.gears : []).filter((g) => g && g.id != null);
  return {
    name: String(src.name || '').slice(0, 20),
    level: Math.max(1, Math.round(Number(src.level) || 1)),
    power: Math.max(0, Math.round(Number(src.power) || 0)),
    agility: Math.max(0, Math.round(Number(src.agility) || 0)),
    speed: Math.max(0, Math.round(Number(src.speed) || 0)),
    hp: Math.max(0, Math.round(Number(src.maxHp) || Number(src.hp) || 0)),
    weapons: ref(src.weapons), skills: ref(src.skills), gears,
  };
}

function fighterOfAccount(accountId) {
  const snap = snapshots.currentSnapshot(accountId, 'classic');
  if (snap && snap.fighter) return fighterFromSnapshot(snap.fighter);
  const save = store.peek(accountId);
  if (!save) return null;
  return fighterFromSnapshot({
    name: save.name, level: save.level, power: save.power, agility: save.agility,
    speed: save.speed, hp: save.maxHp, maxHp: save.maxHp,
    weapons: save.weapons, skills: save.skills, gears: save.gears,
    effects: save.effects || {}, pets: [],
  });
}

// 师徒面板与改版后的「徒弟先上阵」都按当前存档现算：防守快照只保证到最近一次
// 带 snapshotSource 的写入，徒弟换装/加点后可能落后，不能当作实时属性来源。
// 调用点都在 `runtime.withState` 之外（见 store.runOnSave）。
// `save` 可选：调用方已经 `store.peek` 过同一账号时传进来，省一次整档 JSON 解析。
function liveFighterOfAccount(accountId, save) {
  const data = save || store.peek(accountId);
  if (!data) return fighterOfAccount(accountId);
  try {
    // 只取面板：不要走 withState 的 export/parse（整档序列化，师徒页一次要算好几个）。
    return runtime.withStateRead(data, () => fighterFromState({ useProps: false, accountId })) || fighterOfAccount(accountId);
  } catch (_) {
    return fighterOfAccount(accountId);
  }
}

// 师父存档里的 `prentices` 镜像（关卡「徒弟先上阵」读它）按当前存档刷新。
// 返回 Map<prenticeAccountId, displayStats>，在进入 runOnSave 之前算好，
// 回调里只做同步赋值，避免嵌套 runtime.withState 串档。
function livePrenticeStats(masterId) {
  const out = new Map();
  for (const row of rowsForMaster(masterId)) {
    const id = Number(row.prentice_id);
    if (!(id > 0)) continue;
    const f = liveFighterOfAccount(id, store.peek(id));
    if (!f) continue;
    const stats = displayStats(f);
    stats.tag = String(row.acc_tag || '');
    stats.since = String(row.since_date || '');
    out.set(id, stats);
  }
  return out;
}

// 有 active 师徒行、但师父当前看不见的徒弟（临时/单向隐身）。这些行必须从
// `save.prentices` 镜像里摘掉，否则关卡 `stagePrentice()` 仍会把隐身徒弟派上场。
function hiddenPrenticeIds(masterId, save) {
  const visible = new Set(rowsForMaster(masterId).map((row) => Number(row.prentice_id)));
  const oneWayHidden = oneWay.hiddenIds('hide_from_master', Number(masterId));
  const out = new Set();
  for (const row of db.all('SELECT prentice_id FROM apprenticeships WHERE master_id = ? AND status = ?',
    Number(masterId), ACTIVE)) {
    const id = Number(row.prentice_id);
    if (id > 0 && !visible.has(id)) out.add(id);
  }
  // 解除关系后的旧镜像也按当前账号可见性过滤，不能继续进关卡。
  for (const row of (save && Array.isArray(save.prentices) ? save.prentices : [])) {
    const id = Number(row && (row.realId || row.accountId)) || 0;
    if (id > 0 && (oneWayHidden.has(id) || !visibility.canSee(masterId, id))) out.add(id);
  }
  return out;
}

const MIRROR_STAT_KEYS = ['name', 'level', 'power', 'agility', 'speed', 'hp', 'weapons', 'skills', 'gears', 'tag'];
function applyPrenticeStatsInto(save, statsById, masterId) {
  if (!save) return false;
  const visibleStats = statsById || new Map();
  let changed = false;
  if (masterId) {
    const master = save.master;
    const masterAccountId = master && !master.bot ? Number(master.accountId) || 0 : 0;
    if (masterAccountId > 0 && (oneWay.hidesFromPrentices(masterAccountId, masterId)
      || !visibility.canSee(masterId, masterAccountId))) {
      save.master = null;
      changed = true;
    }
    const hidden = hiddenPrenticeIds(masterId, save);
    if (hidden.size) {
      const list = Array.isArray(save.prentices) ? save.prentices : [];
      const next = list.filter((p) => {
        const id = Number(p && (p.realId || p.accountId)) || 0;
        return !id || !hidden.has(id);
      });
      if (next.length !== list.length) {
        save.prentices = next;
        changed = true;
      }
    }
  }
  if (!Array.isArray(save.prentices)) save.prentices = [];
  const known = new Set();
  for (const p of save.prentices) {
    if (!p) continue;
    const id = Math.max(0, Number(p.realId || p.accountId) || 0);
    if (id) known.add(id);
    const stats = id ? visibleStats.get(id) : null;
    if (!stats) continue;
    for (const key of MIRROR_STAT_KEYS) {
      if (!(key in stats)) continue;
      if (store.deepEqual(p[key], stats[key])) continue;
      p[key] = stats[key];
      changed = true;
    }
  }
  /* 旧关系/旧存档可能只有 apprenticeships 行、没有师父存档镜像；缺行时补上，
   * 否则 stagePrentice() 看不到这个徒弟，关卡永远只让师父上阵。 */
  const cap = capFor(save.level);
  for (const [id, stats] of visibleStats) {
    if (known.has(id) || save.prentices.length >= cap) continue;
    save.prentices.push({
      name: stats.name, level: stats.level, exp: 0,
      power: stats.power, agility: stats.agility, speed: stats.speed, hp: stats.hp,
      weapons: stats.weapons, skills: stats.skills, gears: stats.gears,
      accountId: id, realId: id, tag: stats.tag || '', bot: false,
      since: stats.since || localDate(), joinedAt: Date.now(),
    });
    changed = true;
  }
  return changed;
}


function masterView(prenticeId) {
  const row = rowFor(prenticeId);
  if (row && row.master_kind === 'account'
    && (oneWay.hidesFromPrentices(row.master_id, prenticeId) || !visibility.canSee(prenticeId, row.master_id))) return null;
  if (!row) {
    // 旧档/关系表被清掉时，存档里的 `master` 也要能显示出来（否则界面会以为没有师父，
    // 但服务端又因为 `save.master` 拒绝重新拜师）。
    const save = store.peek(prenticeId);
    if (!save || !save.master) return null;
    const masterAccountId = Math.max(0, Number(save.master.accountId) || 0);
    if (masterAccountId > 0
      && (oneWay.hidesFromPrentices(masterAccountId, prenticeId) || !visibility.canSee(prenticeId, masterAccountId))) return null;
    const stats = displayStats((masterAccountId ? liveFighterOfAccount(masterAccountId) : null) || save.master);
    const snap = masterAccountId ? snapshots.currentSnapshot(masterAccountId, 'classic') : null;
    return Object.assign(stats, {
      accountId: masterAccountId, bot: !!save.master.bot,
      tag: String(save.master.tag || ''), since: '',
      snapshotId: snap ? snap.id : '',
      vipLevel: vip.levelAt(save.vip && save.vip.level, save.vip && save.vip.until),
      display: stats.name || '师父',
      isMaster: true,
    });
  }
  if (row.master_kind === 'bot') {
    let f = null;
    try { f = JSON.parse(row.master_json || 'null'); } catch (_) { f = null; }
    const stats = displayStats(f || {});
    return Object.assign(stats, {
      accountId: 0, bot: true, tag: '', display: (stats.name || '人机师父') + ' AI',
      vipLevel: 0,
      since: String(row.since_date || ''), isMaster: true,
    });
  }
  const acc = accountOf(row.master_id);
  const f = liveFighterOfAccount(row.master_id);
  const stats = displayStats(f || { name: acc ? acc.name : '', level: 1 });
  const snap = snapshots.currentSnapshot(row.master_id, 'classic');
  return Object.assign(stats, {
    accountId: Number(row.master_id), bot: false,
    name: stats.name || (acc ? String(acc.name) : ''),
    tag: acc ? String(acc.tag || '') : '',
    snapshotId: snap ? snap.id : '',
    vipLevel: vip.levelOf(row.master_id),
    display: stats.name || (acc ? acc.name : '师父'),
    since: String(row.since_date || ''), isMaster: true,
  });
}

const { active: specialFillFor } = require('./tribute-pass');

function tributeCaps(date) {
  const G = globalThis.GData || {};
  const totals = G.apprenticeTributeTotalCaps
    ? G.apprenticeTributeTotalCaps(date || localDate())
    : (String(date || localDate()) >= '2026-12-15' ? { exp: 1000, gold: 400 } : { exp: 1500, gold: 600 });
  return {
    exp: Math.max(0, Math.floor(Number(G.APPRENTICE_TRIBUTE_EXP_CAP) || 800)),
    gold: Math.max(0, Math.floor(Number(G.APPRENTICE_TRIBUTE_GOLD_CAP) || 300)),
    totalExp: totals.exp,
    totalGold: totals.gold,
  };
}

function tributeUsed(masterId, date) {
  const rows = db.all('SELECT kind, count FROM daily_counts WHERE account_id = ? AND date = ? AND kind IN (?,?)',
    masterId, date, 'apprentice_tribute_exp', 'apprentice_tribute_gold');
  if (rows.length) {
    const counts = Object.fromEntries(rows.map(r => [r.kind, Math.max(0, Number(r.count) || 0)]));
    return { exp: counts.apprentice_tribute_exp || 0, gold: counts.apprentice_tribute_gold || 0 };
  }
  // Legacy claims have no ledger; reconstruct still-linked claims using the previous individual caps.
  const claimed = db.all('SELECT prentice_id FROM apprenticeships WHERE master_id = ? AND master_kind = ? AND last_tribute_date = ?',
    masterId, 'account', date);
  return claimed.reduce((used, row) => {
    const save = store.peek(row.prentice_id);
    const earn = save && Array.isArray(save.earnHistory) && save.earnHistory.find(d => d && String(d.date) === date);
    if (earn) {
      used.exp += Math.min(1000, Math.floor(Math.max(0, Number(earn.exp) || 0) * config.apprenticeTributeExpRate));
      used.gold += Math.min(300, Math.floor(Math.max(0, Number(earn.gold) || 0) * config.apprenticeTributeGoldRate));
    }
    return used;
  }, { exp: 0, gold: 0 });
}

function passReward(accountId, caps, used, today) {
  if (!specialFillFor(accountId, today)) return null;
  const exp = Math.max(0, caps.totalExp - used.exp);
  const gold = Math.max(0, caps.totalGold - used.gold);
  const claimable = exp > 0 || gold > 0;
  return { name: '月卡日供', exp, gold, claimable, claimed: !claimable };
}

function allocateTribute(prentices, caps, used) {
  let remainingExp = Math.max(0, caps.totalExp - used.exp);
  let remainingGold = Math.max(0, caps.totalGold - used.gold);
  for (const p of prentices) {
    const t = p.tribute;
    if (!t.claimable) continue;
    t.exp = Math.min(t.exp, remainingExp);
    t.gold = Math.min(t.gold, remainingGold);
    remainingExp -= t.exp;
    remainingGold -= t.gold;
    t.claimable = t.exp > 0 || t.gold > 0;
  }
}

function tributeOf(row, save) {
  const y = yesterday();
  const blank = { date: y, exp: 0, gold: 0, claimable: false, claimed: false, newPrentice: false };
  if (!row || row.master_kind !== 'account' || !(Number(row.master_id) > 0)) return blank;
  const claimed = String(row.last_tribute_date || '') === y;
  const since = String(row.since_date || '');

  // 收徒当天还没走完，不能结算；从收徒次日起把「收徒当天」的收益也计入。
  if (since && since > y) return Object.assign({}, blank, { claimed, newPrentice: true });
  const data = save || store.peek(row.prentice_id);
  if (!data) return Object.assign({}, blank, { claimed });
  const earn = (Array.isArray(data.earnHistory) ? data.earnHistory : [])
    .find((d) => d && String(d.date) === y) || { exp: 0, gold: 0 };
  const caps = tributeCaps();
  const exp = Math.min(caps.exp, Math.floor(Math.max(0, Number(earn.exp) || 0) * config.apprenticeTributeExpRate));
  const gold = Math.min(caps.gold, Math.floor(Math.max(0, Number(earn.gold) || 0) * config.apprenticeTributeGoldRate));
  return {
    date: y, exp, gold, claimed, newPrentice: false,
    claimable: !claimed && (exp > 0 || gold > 0),
  };
}

function prenticeView(row, save) {
  const snap = snapshots.currentSnapshot(row.prentice_id, 'classic');
  const data = save || store.peek(row.prentice_id);
  const live = liveFighterOfAccount(row.prentice_id, data);
  return {
    accountId: Number(row.prentice_id),
    name: String(row.acc_name || (data && data.name) || ''),
    tag: String(row.acc_tag || ''),
    level: Math.max(1, Number(data ? data.level : (snap ? snap.level : 1)) || 1),
    vipLevel: data ? vip.levelAt(data.vip && data.vip.level, data.vip && data.vip.until) : 0,
    since: String(row.since_date || ''),
    snapshotId: snap ? snap.id : '',
    stats: displayStats(live || { name: row.acc_name, level: 1 }),
    cheer: cheer.forPrentice(row.prentice_id),
    tribute: tributeOf(row, data),
  };
}

function list(accountId) {
  const save = store.peek(accountId);
  if (!save) throw error('CONFLICT', '还没有存档');
  const today = localDate(Date.now()), date = previousDate(today);
  // 同一徒弟的存档在视图 / 实时属性 / 日供里各用一次：先解一次再往下传。
  const prentices = rowsForMaster(accountId).map((row) => prenticeView(row, store.peek(row.prentice_id)));
  const caps = tributeCaps();
  const used = tributeUsed(accountId, date);
  const pass = passReward(accountId, caps, used, today);
  if (pass) {
    for (const p of prentices) Object.assign(p.tribute, { exp: 0, gold: 0, claimable: false });
  } else allocateTribute(prentices, caps, used);
  const rewards = pass ? [pass] : prentices.map(p => p.tribute).filter(t => t.claimable);
  return {
    ok: true,
    master: masterView(accountId),
    prentices,
    cap: capFor(save.level),
    kickedToday: String(save.masterKickDate || '') === localDate(),

    myCheer: cheer.forPrentice(accountId),
    oiling: cheer.summaryFor(accountId),
    tribute: {
      date, pass,
      exp: rewards.reduce((n, t) => n + t.exp, 0),
      gold: rewards.reduce((n, t) => n + t.gold, 0),
      claimable: rewards.filter(t => t.claimable).length,
    },
    config: {
      cap: config.apprenticeCap,
      expRate: config.apprenticeTributeExpRate, goldRate: config.apprenticeTributeGoldRate,
      expCap: caps.exp, goldCap: caps.gold,
      totalExpCap: caps.totalExp, totalGoldCap: caps.totalGold,
      recruitCost: config.apprenticeRecruitCost, recruitEnergy: config.apprenticeRecruitEnergy,
      leaveCost: config.apprenticeLeaveCost,
    },
  };
}

// 稳定种子：同一天同一账号的人机师父候选不随刷新变化（选中后服务端还要重算校验）。
function seedOf(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

function botMasterCandidates(accountId, save) {
  const day = localDate();
  const level = Math.max(1, Math.min(90, Number(save.level) || 1));
  const seed = seedOf('master:' + Number(accountId) + ':' + day);
  return runtime.withState(save, ({ api: S }) => battle.withSeed(seed, () => {
    const out = [];
    for (let i = 0; i < 3; i++) {
      const lv = Math.min(90, Math.max(2, level + 2 + i * 4));
      out.push(Object.assign(displayStats(S.genAI(lv, '', { levelJitter: 0 })), {
        bot: true, accountId: 0, tag: '',
      }));
    }
    return out;
  })).value;
}

// 同一设备上的账号不能互相收徒（防小号刷日供）。
function sameDevice(accountId, otherAccountId) {
  const a = Number(accountId), b = Number(otherAccountId);
  if (!(a > 0) || !(b > 0) || a === b) return false;
  const hashes = db.all('SELECT device_hash FROM account_devices WHERE account_id = ?', a)
    .map((r) => String(r.device_hash)).filter(Boolean);
  if (!hashes.length) return false;
  return hashes.some((hash) => !!db.get('SELECT 1 AS x FROM account_devices WHERE device_hash = ? AND account_id = ?', hash, b));
}

// 收徒只在好友之间开放：`friendships` 正常是双向两行，老数据可能只有一侧，两行任一存在都算好友。
function areFriends(a, b) {
  const x = Number(a), y = Number(b);
  if (!(x > 0) || !(y > 0) || x === y) return false;
  return !!db.get(
    `SELECT 1 AS x FROM friendships
      WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)`,
    x, y, y, x
  );
}

function recruitCandidates(accountId, save) {
  oneWay.ensure();
  const level = Math.max(1, Math.min(90, Number(save.level) || 1));
  const mine = accountOf(accountId);
  const devices = db.all('SELECT device_hash FROM account_devices WHERE account_id = ?', Number(accountId))
    .map((r) => String(r.device_hash)).filter(Boolean);
  const sameDevice = new Set();
  for (const hash of devices) {
    for (const row of db.all('SELECT account_id FROM account_devices WHERE device_hash = ?', hash)) {
      sameDevice.add(Number(row.account_id));
    }
  }
  const masterRow = rowFor(accountId);
  const params = [Number(accountId), Math.max(1, level - 3), Math.min(90, level + 3),
    Date.now() - config.opponentIdleDays * 86400000, Number(accountId), Number(accountId), Number(accountId), level];

  // 候选只列好友：`runRecruit` 按同一份双向好友关系拦截，旧客户端也拿不到陌生人名单。
  const rows = db.all(
    `SELECT a.id, a.name, a.tag, s.level,
            (SELECT ap.master_id FROM apprenticeships ap WHERE ap.prentice_id = a.id AND ap.status = 'active') AS master_id,
            (SELECT ap.master_kind FROM apprenticeships ap WHERE ap.prentice_id = a.id AND ap.status = 'active') AS master_kind
     FROM accounts a JOIN saves s ON s.account_id = a.id AND s.mode = 'classic'
     WHERE a.id <> ? AND a.banned = 0 AND s.level BETWEEN ? AND ?
       AND a.last_seen >= ?
       AND EXISTS (SELECT 1 FROM friendships f
                   WHERE (f.account_id = ? AND f.friend_id = a.id) OR (f.account_id = a.id AND f.friend_id = ?))
       AND NOT EXISTS (SELECT 1 FROM apprenticeships ap
                       WHERE ap.prentice_id = a.id AND ap.status = 'active' AND ap.master_id = ?)
     ORDER BY ABS(s.level - ?), a.last_seen DESC, a.id LIMIT 24`,
    ...params
  );
  const out = [];
  const hidden = oneWay.hiddenIds('hide_from_friends', Number(accountId));
  for (const row of rows) {
    const id = Number(row.id);
    if (hidden.has(id)) continue;
    if (!visibility.mutuallyVisible(Number(accountId), id)) continue;
    if (sameDevice.has(id)) continue;
    if (masterRow && Number(masterRow.master_id) === id) continue;
    if (mine && Number(mine.id) === id) continue;
    // 服务端 SQL 已经排掉「我的徒弟」；这里再兜一次旧数据/并发写入。
    if (Number(row.master_id) === Number(accountId) && row.master_kind === 'account') continue;
    const master = masterView(id);
    const stats = displayStats(liveFighterOfAccount(id) || { name: row.name, level: row.level });
    out.push({
      accountId: id, name: String(row.name), tag: String(row.tag),
      level: Math.max(1, Number(row.level) || 1), display: String(row.name),
      stats,
      master: master ? { name: master.name, level: master.level, accountId: master.accountId, bot: master.bot } : null,
    });
    if (out.length >= 6) break;
  }
  return out;
}

function candidates(accountId) {
  const save = store.peek(accountId);
  if (!save) throw error('CONFLICT', '还没有存档');
  return {
    ok: true,
    masters: botMasterCandidates(accountId, save),
    prentices: recruitCandidates(accountId, save),
    cap: capFor(save.level),
    config: { recruitCost: config.apprenticeRecruitCost, recruitEnergy: config.apprenticeRecruitEnergy },
  };
}

// 当前真人师父若对徒弟不可见（临时隐身/单向隐身），返回其账号 id；否则 0。
// 这种师父不该再用 save.master 把徒弟锁在「已经有师父」状态里。
function invisibleMasterId(prenticeId, save) {
  const row = rowFor(prenticeId);
  const data = save || store.peek(prenticeId);
  const masterId = row && row.master_kind === 'account' ? Number(row.master_id)
    : (data && data.master && !data.master.bot ? Number(data.master.accountId) || 0 : 0);
  if (!(masterId > 0)) return 0;
  return (oneWay.hidesFromPrentices(masterId, prenticeId) || !visibility.canSee(prenticeId, masterId)) ? masterId : 0;
}

function removePrenticeFromSave(masterId, prenticeId, prenticeName) {
  const id = Number(prenticeId);
  if (!(Number(masterId) > 0) || !(id > 0)) return false;
  let changed = false;
  try {
    store.runOnSave(masterId, ({ save }) => {
      const list = Array.isArray(save.prentices) ? save.prentices : [];
      const next = list.filter((p) => {
        if (!p) return false;
        const pid = Number(p.realId || p.accountId) || 0;
        if (pid) return pid !== id;
        return !prenticeName || String(p.name || '') !== String(prenticeName);
      });
      if (next.length === list.length) return false;
      save.prentices = next;
      changed = true;
      return true;
    });
  } catch (_) { return false; }
  return changed;
}

// 拜人机为师。候选由服务端按「账号 + 日期」确定性生成，客户端只交下标。
function setBotMaster(accountId, index, rev) {
  const idx = Math.max(0, Math.min(2, Math.trunc(Number(index) || 0)));
  return db.tx(() => {
    const save = store.peek(accountId);
    if (!save) throw error('CONFLICT', '还没有存档');
    const current = masterView(accountId);
    const hiddenMaster = current ? 0 : invisibleMasterId(accountId, save);
    if (current || (save.master && !hiddenMaster)) throw error('CONFLICT', '已经有师父了，先出师再拜师');
    const cand = botMasterCandidates(accountId, save)[idx];
    if (!cand) throw error('BAD_REQUEST', '师父候选已失效，请刷新');
    const out = store.runOnSave(accountId, ({ api: S }) => {
      const r = S.setMaster(cand);
      if (!r || !r.ok) throw error('CONFLICT', (r && r.msg) || '拜师失败');
      return r;
    }, { expectRev: rev, snapshotSource: 'apprentice-master' });
    db.run(
      `INSERT INTO apprenticeships (prentice_id, master_id, master_kind, master_json, since, since_date, status, last_tribute_date)
       VALUES (?,0,'bot',?,?,?,'active','')
       ON CONFLICT(prentice_id) DO UPDATE SET master_id=0, master_kind='bot', master_json=excluded.master_json,
         since=excluded.since, since_date=excluded.since_date, status='active', last_tribute_date=''`,
      Number(accountId), JSON.stringify(cand), Date.now(), localDate()
    );
    if (hiddenMaster) removePrenticeFromSave(hiddenMaster, accountId, save.name || '');
    return { ok: true, result: out.value, rev: out.rev, patch: out.patch, master: masterView(accountId) };
  });
}

function recruitFoe(targetAccountId, viewerId) {
  const target = accountOf(targetAccountId);
  if (!target) throw error('NOT_FOUND', '找不到这个玩家');
  const row = rowFor(targetAccountId);
  if (row && row.master_kind === 'account') {
    const masterId = Number(row.master_id);
    // 旧师父对收徒方不可见、或该师父对徒弟单向隐身时改打徒弟本人：
    // 不能让隐身账号的面板从收徒战里漏出来。
    const masterHidden = (viewerId && !visibility.canSee(viewerId, masterId))
      || oneWay.hidesFromPrentices(masterId, targetAccountId);
    if (!masterHidden) {
      const snap = snapshots.currentSnapshot(masterId, 'classic');
      if (!snap || !snap.fighter) throw error('CONFLICT', '对方的师父还没有战斗快照，稍后再试');
      return { fighter: fighterFromSnapshot(snap.fighter), via: 'master', masterAccountId: masterId, snapshotId: snap.id };
    }
  }
  if (row && row.master_kind === 'bot') {
    let f = null;
    try { f = JSON.parse(row.master_json || 'null'); } catch (_) { f = null; }
    const fighter = fighterFromSnapshot(f || null);
    if (!fighter) throw error('CONFLICT', '对方的人机师父数据已失效，稍后再试');
    return { fighter, via: 'master', masterAccountId: 0, snapshotId: '' };
  }
  const snap = snapshots.currentSnapshot(targetAccountId, 'classic');
  if (!snap || !snap.fighter) throw error('CONFLICT', '对方还没有战斗快照，稍后再试');
  return { fighter: fighterFromSnapshot(snap.fighter), via: 'self', masterAccountId: Number(targetAccountId), snapshotId: snap.id };
}

function targetStats(targetAccountId) {
  const target = accountOf(targetAccountId);
  if (!target) return null;
  return displayStats(liveFighterOfAccount(targetAccountId) || { name: target.name, level: 1 });
}

// 师徒与好友是两套关系：成为师徒只自动补一条好友，删好友不会回头拆师徒。
// `force` 让这条自动好友关系越过 50 人上限，避免「刚收徒却加不上好友」。
function addKinFriendSave(ownerId, targetId) {
  const target = accountOf(targetId);
  if (!target) return;
  const save = store.peek(targetId);
  const snap = snapshots.currentSnapshot(targetId, 'classic');
  const stats = targetStats(targetId) || { name: target.name, level: save ? save.level : 1 };
  const foe = Object.assign({}, stats, {
    name: String(target.name || stats.name || ''), level: Number(stats.level) || 1,
    accountId: Number(targetId), remoteId: Number(targetId),
    tag: String(target.tag || ''), snapshotId: snap ? snap.id : '', force: true,
  });
  try { store.runOnSave(ownerId, ({ api }) => { api.addFriend(foe); }); } catch (_) {}
}

function ensureFriendship(a, b) {
  const x = Number(a), y = Number(b);
  if (!(x > 0 && y > 0) || x === y) return;
  db.run('INSERT OR IGNORE INTO friendships (account_id, friend_id, created_at) VALUES (?,?,?)', x, y, Date.now());
  db.run('INSERT OR IGNORE INTO friendships (account_id, friend_id, created_at) VALUES (?,?,?)', y, x, Date.now());
  addKinFriendSave(x, y);
  addKinFriendSave(y, x);
}

// 老关系补齐：上线前已经结成的真人师徒也要有一点好友关系（只跑一次；删掉的好友不会被重启加回来）。
function backfillFriendships() {
  const key = 'apprentice_friend_backfill_v1';
  if (db.get('SELECT value FROM meta WHERE key = ?', key)) return 0;
  const rows = db.all(
    `SELECT prentice_id, master_id FROM apprenticeships
      WHERE status = 'active' AND master_kind = 'account' AND master_id > 0`
  );
  let added = 0;
  for (const row of rows) {
    const a = Number(row.master_id), b = Number(row.prentice_id);
    if (!(a > 0 && b > 0) || a === b) continue;
    const pair = db.get(
      `SELECT COUNT(*) AS c FROM friendships
        WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)`,
      a, b, b, a
    );
    if (Number(pair && pair.c) >= 2) continue;
    ensureFriendship(a, b);
    added++;
  }
  db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, String(Date.now()));
  return added;
}

// 收徒成功：把师徒关系落到两边的存档与师徒表（旧师父那边同步摘掉）。
function commitRecruit(masterId, targetId, won, masterName, combatId, via) {
  const target = accountOf(targetId);
  if (!target) return { ok: false };
  const targetRow = rowFor(targetId);
  if (!won) {
    const guardedByMaster = via !== 'self' && targetRow && targetRow.master_kind !== 'bot';
    notify(targetId, 'apprentice', '【' + (masterName || '对手') + '】想收你为徒，但被' +
      (guardedByMaster ? '你的师父' : '你') + '打退了。',
      { combatId, fromId: masterId, fromName: masterName, payload: { win: true } });
    return { ok: true, recruited: false };
  }
  const old = targetRow;
  const masterSave = store.peek(masterId);
  const masterFighter = masterSave ? liveFighterOfAccount(masterId) : null;
  if (old && old.master_kind === 'account' && Number(old.master_id) > 0) {
    const oldMasterId = Number(old.master_id);
    removePrenticeFromSave(oldMasterId, targetId, target.name);
    notify(oldMasterId, 'apprentice', '你的徒弟【' + target.name + '】被【' + (masterName || '别人') + '】收走了。', {
      combatId, fromId: masterId, fromName: masterName,
    });
  }
  db.run('DELETE FROM apprenticeships WHERE prentice_id = ?', Number(targetId));
  db.run(
    `INSERT INTO apprenticeships (prentice_id, master_id, master_kind, master_json, since, since_date, status, last_tribute_date)
     VALUES (?,?,'account','',?,?,'active','')`,
    Number(targetId), Number(masterId), Date.now(), localDate()
  );
  const stats = targetStats(targetId) || { name: target.name, level: 1 };

  try {
    store.runOnSave(targetId, ({ api: S }) => {
      const r = S.setMaster(Object.assign(displayStats(masterFighter || { name: masterName, level: 1 }), {
        name: (masterSave && masterSave.name) || masterName, accountId: Number(masterId),
        tag: (accountOf(masterId) || {}).tag || '', bot: false,
      }));
      if (!r || !r.ok) throw error('CONFLICT', '写入师父失败');
      return r;
    }, { snapshotSource: 'apprentice-master' });
  } catch (_) {}

  let masterOut = null;
  const masterRow = rowFor(targetId);
  // 名额按「师父看得见的徒弟」算：隐藏的旧徒弟不占位，也要从存档镜像里摘掉，
  // 否则预检看到 2 个、结算却按 3 个判满（见 addPrentice 的 cap 检查）。
  const visible = new Set(rowsForMaster(masterId).map((row) => Number(row.prentice_id)));
  masterOut = store.runOnSave(masterId, ({ api: S, save: s }) => {

    s.prentices = (Array.isArray(s.prentices) ? s.prentices : []).filter((p) => {
      if (!p) return false;
      const pid = Number(p.realId || p.accountId) || 0;
      if (!pid) return true;
      if (pid === Number(targetId)) return false;
      return visible.has(pid);
    });

    const cap = typeof S.apprenticeCap === 'function' ? S.apprenticeCap(s.level) : 3;
    while (s.prentices.length >= cap) {
      const idx = s.prentices.findIndex((p) => !p || !(Number(p.realId || p.accountId) > 0));
      if (idx < 0) break;
      s.prentices.splice(idx, 1);
    }
    const r = S.addPrentice(Object.assign({}, stats, {
      accountId: Number(targetId), realId: Number(targetId), tag: target.tag || '',
      bot: false, since: masterRow ? (masterRow.since_date || localDate()) : localDate(),
    }));
    if (!r || !r.ok) throw error('CONFLICT', (r && r.msg) || '收徒失败');
    return r;
  });
  notify(targetId, 'apprentice', '你在收徒挑战中落败，【' + (masterName || '对手') + '】收你为徒，已学会「师父驾到」。', {
    combatId, fromId: masterId, fromName: masterName, payload: { win: false },
  });
  try { ensureFriendship(masterId, targetId); } catch (_) {}
  return {
    ok: true, recruited: true,
    masterPatch: masterOut ? masterOut.patch : null, masterRev: masterOut ? masterOut.rev : 0,
  };
}

function leaveMaster(accountId, rev) {
  return db.tx(() => {
    const row = rowFor(accountId);
    const save = store.peek(accountId);
    if (!save) throw error('CONFLICT', '还没有存档');
    if (!row && !save.master) throw error('CONFLICT', '还没有师父');
    const masterId = row && row.master_kind === 'account' ? Number(row.master_id)
      : (!row && save.master ? Math.max(0, Number(save.master.accountId) || 0) : 0);
    const out = store.runOnSave(accountId, ({ api: S, save: s }) => {
      const cost = Math.max(0, Number(config.apprenticeLeaveCost) || 0);
      if (Math.max(0, Number(s.goldPoint) || 0) < cost) throw error('CONFLICT', '金松果不足 ' + cost + '，无法出师');
      if (cost > 0) S.addGold(-cost, { count: false });
      S.clearMaster();
      return { cost };
    }, { expectRev: rev, snapshotSource: 'apprentice-leave' });
    db.run('DELETE FROM apprenticeships WHERE prentice_id = ?', Number(accountId));
    if (masterId) {
      try {
        store.runOnSave(masterId, ({ save: s }) => {
          s.prentices = (Array.isArray(s.prentices) ? s.prentices : [])
            .filter((p) => !p || (Number(p.realId || p.accountId) !== Number(accountId) && String(p.name || '') !== String(save.name || '')));
        });
      } catch (_) {}
      notify(masterId, 'apprentice', '你的徒弟【' + (save.name || '') + '】出师了。', { fromId: accountId, fromName: save.name || '' });
    }
    return { ok: true, result: out.value, rev: out.rev, patch: out.patch };
  });
}

function kickPrentice(accountId, targetAccountId, rev) {
  return db.tx(() => {
    const today = localDate();
    const save = store.peek(accountId);
    if (!save) throw error('CONFLICT', '还没有存档');
    if (String(save.masterKickDate || '') === today) throw error('CONFLICT', '今天已经踢过一个徒弟了，明天再来');
    const row = db.get('SELECT * FROM apprenticeships WHERE prentice_id = ? AND master_id = ? AND status = ?',
      Number(targetAccountId), Number(accountId), ACTIVE);
    if (!row) throw error('NOT_FOUND', '没有这个徒弟');
    visibility.assertMutual(accountId, targetAccountId);
    const target = accountOf(targetAccountId);
    const out = store.runOnSave(accountId, ({ save: s }) => {
      s.prentices = (Array.isArray(s.prentices) ? s.prentices : [])
        .filter((p) => !p || (Number(p.realId || p.accountId) !== Number(targetAccountId) && String(p.name || '') !== String(target ? target.name : '')));
      s.masterKickDate = today;
    }, { expectRev: rev });
    db.run('DELETE FROM apprenticeships WHERE prentice_id = ?', Number(targetAccountId));
    try {
      store.runOnSave(targetAccountId, ({ api: S, save: s }) => {
        if (s.master && Number(s.master.accountId || 0) === Number(accountId)) S.clearMaster();
      }, { snapshotSource: 'apprentice-kick' });
    } catch (_) {}
    notify(targetAccountId, 'apprentice', '你被师父【' + (save.name || '') + '】逐出师门。', {
      fromId: accountId, fromName: save.name || '',
    });
    return { ok: true, rev: out.rev, patch: out.patch, name: target ? target.name : '' };
  });
}

function claimTribute(accountId, rev) {
  return db.tx(() => {
    const today = localDate(Date.now()), date = previousDate(today);
    const used = tributeUsed(accountId, date);
    const caps = tributeCaps();
    const pass = passReward(accountId, caps, used, today);
    let details = [];
    if (pass) {
      if (pass.claimable) details.push({ name: pass.name, exp: pass.exp, gold: pass.gold, special: true });
    } else {
      const rows = rowsForMaster(accountId);
      const candidates = rows.map(row => ({ row, tribute: tributeOf(row) })).filter(p => p.tribute.claimable);
      allocateTribute(candidates, caps, used);
      details = candidates
        .filter((candidate) => candidate.tribute.claimable)
        .map((candidate) => ({
          accountId: Number(candidate.row.prentice_id), name: String(candidate.row.acc_name || ''),
          exp: candidate.tribute.exp, gold: candidate.tribute.gold,
        }));
    }
    const totalExp = details.reduce((n, d) => n + d.exp, 0);
    const totalGold = details.reduce((n, d) => n + d.gold, 0);
    if (!details.length) return { ok: false, msg: '暂无可领取的昨日日供，新收徒要等次日结算。', date };
    const out = store.runOnSave(accountId, ({ api: S }) => {
      const ups = totalExp > 0 ? S.gainExp(totalExp, { noTrack: true }) : [];
      if (totalGold > 0) S.addGold(totalGold, { count: false });
      return { ups };
    }, { expectRev: rev, snapshotSource: 'apprentice-tribute' });
    for (const [kind, value] of [['apprentice_tribute_exp', used.exp + totalExp], ['apprentice_tribute_gold', used.gold + totalGold]]) {
      db.run(`INSERT INTO daily_counts (account_id, kind, date, count) VALUES (?,?,?,?)
        ON CONFLICT(account_id, kind, date) DO UPDATE SET count=excluded.count`, accountId, kind, date, value);
    }
    // 月卡只占用账号日供额度，不改真实师徒关系。
    if (!pass) for (const d of details) {
      db.run('UPDATE apprenticeships SET last_tribute_date = ? WHERE prentice_id = ? AND status = ?', date, d.accountId, ACTIVE);
    }
    return {
      ok: true, date, details, totalExp, totalGold,
      ups: out.value.ups || [], rev: out.rev, patch: out.patch,
      msg: '昨日日供：经验 +' + totalExp + '、金松果 +' + totalGold,
    };
  });
}

function cheerMaster(accountId) {
  const out = cheer.mark(accountId);
  const m = masterView(accountId);
  const master = m ? { accountId: Number(m.accountId) || 0, name: String(m.name || ''), level: Number(m.level) || 1, bot: !!m.bot } : null;
  if (!out.already && master && master.accountId && !master.bot) {
    const save = store.peek(accountId);
    const name = String((save && save.name) || '徒弟');
    const label = String(out.statLabel || out.stat || '');
    const stacks = Math.max(1, Number(out.stacks) || 1);
    const text = '【' + name + '】为你加油：' + label + ' +5%（你当前' + label + '加油 +' + (stacks * 5) +
      '%，单项最高 +15%，只在你的主动战斗中生效）。';
    try {
      notify(master.accountId, 'apprentice', text, {
        fromId: Number(accountId), fromName: name,
        payload: { cheer: true, stat: out.stat, statLabel: label, percent: 5, stacks, masterPercent: stacks * 5 },
      });
    } catch (e) {
      console.warn('[apprentice] cheer message failed:', e && e.message);
    }
  }
  return Object.assign(out, { master });
}

function notify(accountId, kind, text, opts) {
  const o = opts || {};
  const { message } = require('./fight');
  message(accountId, kind, text, o);
}

function currentMasterLevel(prenticeId, save) {
  const row = rowFor(prenticeId);
  if (row) {
    if (row.master_kind === 'account'
      && (oneWay.hidesFromPrentices(row.master_id, prenticeId) || !visibility.canSee(prenticeId, row.master_id))) return 0;
    if (row.master_kind === 'bot') {
      try {
        const f = JSON.parse(row.master_json || 'null');
        if (f && Number(f.level) > 0) return Math.max(1, Number(f.level));
      } catch (_) {}
    } else if (Number(row.master_id) > 0) {
      // 只要等级：直接读 saves.level 列，别为了一个数字解码师父整份存档。
      const m = db.get('SELECT level FROM saves WHERE account_id = ? AND mode = ?', Number(row.master_id), store.MODE);
      if (m) return Math.max(1, Number(m.level) || 1);
    }
  }
  const masterAccountId = Math.max(0, Number(save && save.master && save.master.accountId) || 0);
  if (masterAccountId > 0) {
    if (oneWay.hidesFromPrentices(masterAccountId, prenticeId) || !visibility.canSee(prenticeId, masterAccountId)) return 0;
    const m = db.get('SELECT level FROM saves WHERE account_id = ? AND mode = ?', masterAccountId, store.MODE);
    if (m) return Math.max(1, Number(m.level) || 1);
  }
  return Math.max(0, Number(save && save.master && save.master.level) || 0);
}

// 只同步「师父驾到」实际用到的等级；属性/装备面板仍沿用拜师时的快照。
// 在已经注入存档的 runOnSave 回调里调用，避免嵌套 store 事务。
function refreshMasterLevelInto(prenticeId, save) {
  if (!save || !save.master) return false;
  const level = currentMasterLevel(prenticeId, save);
  if (!(level > 0) || Number(save.master.level) === level) return false;
  save.master.level = level;
  return true;
}

function refreshMasterLevel(prenticeId) {
  const out = store.runOnSave(prenticeId, ({ save }) => {
    const changed = refreshMasterLevelInto(prenticeId, save);
    const filtered = applyPrenticeStatsInto(save, null, prenticeId);
    return { changed: changed || filtered, master: save.master || null };
  }, { snapshotSource: 'master-refresh' });
  return {
    ok: true,
    master: out.value.master,
    changed: out.value.changed,
    rev: out.rev,
    patch: out.patch,
    save: out.payload,
  };
}

module.exports = {
  ACTIVE, yesterday, previousDate, capFor, tributeCaps,
  rowFor, rowsForMaster, masterView, tributeOf, prenticeView,
  specialFillFor,
  list, candidates, botMasterCandidates, recruitCandidates,
  setBotMaster, recruitFoe, targetStats, commitRecruit, sameDevice,
  areFriends, ensureFriendship, backfillFriendships,
  leaveMaster, kickPrentice, claimTribute, cheerMaster, displayStats, fighterOfAccount,
  liveFighterOfAccount, livePrenticeStats, applyPrenticeStatsInto,
  refreshMasterLevel, refreshMasterLevelInto,
};
