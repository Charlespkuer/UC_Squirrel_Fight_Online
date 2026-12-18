'use strict';
// Executed through stdin on the target host; GAME_ROOT and DATA_DIR must be explicit.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

function main() {
  const cfg = JSON.parse(Buffer.from(process.env.SSDZ_ITEM_REQUEST || '', 'base64').toString('utf8'));
  const root = process.env.GAME_ROOT;
  const dataDir = process.env.DATA_DIR;
  if (!root || !dataDir) throw Error('GAME_ROOT and DATA_DIR are required');
  const file = path.join(dataDir, 'ssdz.db');
  if (!fs.existsSync(file)) throw Error('Target database does not exist: ' + file);
  const runtime = require(path.join(root, 'server/game/runtime'));
  const store = require(path.join(root, 'server/game/store'));
  const { propEntriesOf, rewardSuffix } = require(path.join(root, 'server/game/mail-reward'));
  runtime.boot();
  // props 参数：一封邮件同时带多个普通道具（可再带金松果）。与 --item/--gold 互斥。
  const multiMail = cfg.mode === 'mail' && cfg.props != null;
  const singleMail = cfg.mode === 'mail' && cfg.item != null;
  const goldMail = cfg.mode === 'mail' && cfg.gold != null && !singleMail;
  const goldDeduct = cfg.mode === 'bag' && cfg.action === 'gold-deduct';
  if (cfg.action === 'gold-deduct' && !goldDeduct) throw Error('gold-deduct is only valid in bag mode');
  if (cfg.mode === 'mail' && cfg.gold != null) {
    if (!Number.isSafeInteger(cfg.gold) || cfg.gold < 1 || cfg.gold > 100000) throw Error('Gold must be 1–100000');
  }
  if (!['bag', 'mail'].includes(cfg.mode) || !['add', 'set', 'mail', 'gold-deduct'].includes(cfg.action) ||
      (cfg.mode === 'mail') !== (cfg.action === 'mail')) throw Error('Invalid operation');
  if (goldDeduct) {
    if (cfg.item != null || cfg.count != null) throw Error('gold-deduct cannot be combined with --item / --count');
    if (!Number.isSafeInteger(cfg.gold) || cfg.gold < 1 || cfg.gold > 100000) throw Error('Gold must be 1–100000');
  }
  if (cfg.mode !== 'mail' && multiMail) throw Error('props 仅用于邮件模式');
  if (multiMail) {
    if (typeof cfg.props !== 'object' || Array.isArray(cfg.props) || !Object.keys(cfg.props).length)
      throw Error('props 须为非空对象：{"道具id":数量}');
    if (cfg.item != null || cfg.count != null) throw Error('props 不能与 --item / --count 同用');
    const entries = propEntriesOf({ props: cfg.props }); // 校验道具 id/数量并取显示名
    for (const [pid, count] of entries) {
      if (!Number.isSafeInteger(count) || count < 1 || count > 9999)
        throw Error('props 数量须为 1–9999：' + pid);
    }
    // props 与 --gold 可同时使用：一封邮件同时发金松果和多个普通道具。
    // 校验放在 goldMail 分支之外，避免与旧 goldMail+item 互斥逻辑冲突。
  }
  if (goldMail && cfg.item != null) throw Error('Gold mail cannot set item');
  const entries = multiMail ? propEntriesOf({ props: cfg.props })
    : goldMail || goldDeduct ? [] : propEntriesOf({ props: { [cfg.item]: cfg.count || 1 } });
  if (!goldMail && !goldDeduct && !multiMail && (entries.length !== 1 || !Number.isSafeInteger(cfg.count) || cfg.count < 0 ||
      cfg.count > 9999 || (cfg.action !== 'set' && cfg.count === 0)))
    throw Error('Invalid item or count');
  if (cfg.mode === 'mail' && !goldMail && !multiMail && (!Number.isSafeInteger(cfg.count) || cfg.count < 1 || cfg.count > 9999))
    throw Error('Mail attachment must be 1–9999');
  const item = entries.length ? entries[0][0] : null, itemName = entries.length ? entries[0][2] : '';
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(cfg.requestId || '')) throw Error('request ID must have 8–80 ASCII letters, digits, _ or -');
  if (!['account', 'player'].includes(cfg.targetType) || !Number.isSafeInteger(cfg.target) || cfg.target < 1)
    throw Error('Explicit numeric account ID or player ID is required');
  if (cfg.mode === 'mail' && (typeof cfg.text !== 'string' || !cfg.text.trim() || cfg.text.length > 200))
    throw Error('Mail text must be 1–200 characters');
  const title = cfg.mode === 'mail'
    ? (cfg.title == null ? '管理员奖励' : String(cfg.title).trim().slice(0, 20))
    : '管理员奖励';
  if (!title) throw Error('Mail title must be 1–20 characters');
  const sql = cfg.targetType === 'account'
    ? 'SELECT a.id,a.name,a.tag,a.banned,p.player_id FROM accounts a LEFT JOIN player_ids p ON p.account_id=a.id WHERE a.id=?'
    : 'SELECT a.id,a.name,a.tag,a.banned,p.player_id FROM accounts a JOIN player_ids p ON p.account_id=a.id WHERE p.player_id=?';
  const request = {mode:cfg.mode,action:cfg.action,targetType:cfg.targetType,target:cfg.target,
    text:cfg.mode === 'mail' ? cfg.text.trim() : ''};
  if (multiMail) request.props = cfg.props;
  else if (!goldDeduct) { request.item = item; request.count = cfg.count; }
  if (cfg.mode === 'mail' && cfg.title != null) request.title = cfg.title.trim();
  if (cfg.mode === 'mail' && cfg.gold != null) request.gold = cfg.gold;
  if (goldDeduct) request.gold = cfg.gold;
  const digest = crypto.createHash('sha256').update(JSON.stringify(request)).digest('hex');
  const readAccount = (get) => {
    const a = get(sql, cfg.target);
    if (!a) throw Error('Account not found');
    if (Number(a.banned)) throw Error('Account is banned; resolve its status separately');
    const row = get("SELECT revision,payload FROM saves WHERE account_id=? AND mode='classic'", Number(a.id));
    if (!row) throw Error('Account has no classic save');
    const save = store.decode(row.payload);
    const currency = save && Number(save.goldPoint);
    if (!Number.isSafeInteger(currency) || currency < 0) throw Error('Invalid stored gold');
    const base = {accountId:Number(a.id),playerId:a.player_id == null ? null : Number(a.player_id),name:a.name,tag:a.tag,
      revision:Number(row.revision)};
    if (cfg.mode === 'mail' && cfg.gold != null && !multiMail) return {...base, gold:cfg.gold, goldBefore:currency};
    if (goldDeduct) {
      if (currency < cfg.gold) throw Error('Insufficient gold: current ' + currency + ' < deduct ' + cfg.gold);
      return {...base, gold:cfg.gold, goldBefore:currency, goldAfter:currency - cfg.gold};
    }
    if (multiMail) {
      const goldBefore = cfg.gold != null ? {gold:cfg.gold, goldBefore:currency} : {};
      return {...base, ...goldBefore, props:cfg.props, propsBefore:Object.fromEntries(
        Object.keys(cfg.props).map((pid) => [pid, (save && save.props && save.props[pid]) || 0])
      )};
    }
    const raw = save && save.props && save.props[item];
    const before = raw == null ? 0 : Number(raw);
    if (!Number.isSafeInteger(before) || before < 0 || before > 9999) throw Error('Invalid stored item count');
    const after = cfg.action === 'set' ? cfg.count : before + cfg.count;
    if (cfg.mode === 'bag' && after > 9999) throw Error('Result exceeds the 9999 item limit');
    return {...base, itemId:item,itemName,before,after:cfg.mode === 'bag' ? after : before};
  };
  if (!cfg.apply) {
    const conn = new DatabaseSync(file, { readOnly: true });
    try {
      const exists = conn.prepare("SELECT 1 AS hit FROM sqlite_master WHERE type='table' AND name='admin_item_operations'").get();
      const prev = exists && conn.prepare('SELECT digest,result FROM admin_item_operations WHERE id=?').get(cfg.requestId);
      if (prev && prev.digest !== digest) throw Error('Request ID already used for different parameters');
      if (prev) {
        console.log(JSON.stringify({phase:'preview',operation:request,requestId:cfg.requestId,
          duplicate:true,previousResult:JSON.parse(prev.result)}));
      } else {
        const info = readAccount((q, ...v) => conn.prepare(q).get(...v));
        console.log(JSON.stringify({phase:'preview',operation:request,requestId:cfg.requestId,account:info,
          duplicate:false,note:cfg.mode === 'mail' ? 'Mail is claimable; inventory changes only after player claims it.' : 'No changes made.'}));
      }
    } finally { conn.close(); }
    return;
  }
  const db = require(path.join(root, 'server/db'));
  db.open();
  try {
    const result = db.tx(() => {
      db.run('CREATE TABLE IF NOT EXISTS admin_item_operations (id TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT NOT NULL, created_at INTEGER NOT NULL)');
      const old = db.get('SELECT digest,result FROM admin_item_operations WHERE id=?', cfg.requestId);
      if (old) {
        if (old.digest !== digest) throw Error('Request ID already used for different parameters');
        return {phase:'duplicate',requestId:cfg.requestId,original:JSON.parse(old.result)};
      }
      const info = readAccount((q, ...v) => db.get(q, ...v));
      if (!Number.isSafeInteger(cfg.expectRevision) || cfg.expectRevision !== info.revision)
        throw Error('Save revision changed or missing; preview again before applying');
      let output;
      if (cfg.mode === 'bag') {
        const updated = store.runOnSave(info.accountId, ({ save }) => {
          if (goldDeduct) save.goldPoint = info.goldAfter;
          else {
            if (!save.props || typeof save.props !== 'object' || Array.isArray(save.props)) save.props = {};
            if (info.after === 0) delete save.props[item]; else save.props[item] = info.after;
          }
          return {before:info.before,after:info.after};
        }, { expectRev: info.revision, deferSettle:true, snapshotSource:'admin-item' });
        const verifiedRow = store.getRow(info.accountId);
        const verifiedSave = verifiedRow && store.decode(verifiedRow.payload);
        if (!verifiedRow || Number(verifiedRow.revision) !== updated.rev)
          throw Error('Stored revision differs from requested result');
        if (goldDeduct) {
          const actualGold = verifiedSave && Number(verifiedSave.goldPoint);
          if (actualGold !== info.goldAfter)
            throw Error('Stored gold differs from requested result');
          output = {phase:'applied',operation:request,requestId:cfg.requestId,account:info,
            revisionAfter:updated.rev,goldBefore:info.goldBefore,goldAfter:actualGold};
        } else {
          const actual = verifiedSave && verifiedSave.props && verifiedSave.props[item];
          if (Number(actual || 0) !== info.after)
            throw Error('Stored item count differs from requested result');
          output = {phase:'applied',operation:request,requestId:cfg.requestId,account:info,
            revisionAfter:updated.rev,actualAfter:Number(actual || 0)};
        }
      } else {
        const mailId = 'servermail:admin-item:' + cfg.requestId;
        let payload;
        if (multiMail) {
          payload = {mailId, title, minLevel:1, claimable:true};
          if (cfg.gold != null) payload.gold = cfg.gold;
          payload.props = Object.fromEntries(entries.map(([pid, count]) => [pid, count]));
        } else if (goldMail) {
          payload = {mailId, title, minLevel:1, gold:cfg.gold, claimable:true};
        } else {
          payload = {mailId, title, minLevel:1, props:{[item]:cfg.count}, claimable:true};
        }
        // 标题驱动展示：玩家侧邮件标题只认 payload.title（列表行与弹窗标题），
        // 正文只作补充；两者混在 --text 里曾让内容顶替标题。校验只约束显式传值。
        const body = cfg.title == null ? cfg.text.trim()
          : (cfg.text.trim() && cfg.text.trim() !== title ? cfg.text.trim() + '\n' : '') + title;
        const text = body + rewardSuffix(payload, entries);
        db.run('INSERT INTO messages(id,account_id,kind,text,payload,created_at) VALUES(?,?,?,?,?,?)',
          mailId, info.accountId, 'announcement', text, JSON.stringify(payload), Date.now());
        const delivered = db.get('SELECT account_id,kind,payload FROM messages WHERE id=?', mailId);
        const savedMail = delivered && JSON.parse(delivered.payload);
        const mailOk = multiMail
          ? (cfg.gold == null || Number(savedMail.gold) === cfg.gold) &&
            JSON.stringify(savedMail.props || {}) === JSON.stringify(payload.props)
          : goldMail
            ? Number(savedMail.gold) === cfg.gold
            : Number(savedMail.props && savedMail.props[item]) === cfg.count;
        if (!delivered || Number(delivered.account_id) !== info.accountId || delivered.kind !== 'announcement' ||
            !savedMail.claimable || savedMail.title !== title || !mailOk)
          throw Error('Mail verification failed');
        output = {phase:'applied',operation:request,requestId:cfg.requestId,account:info,
          mailId,claimable:true,note:'Inventory changes only after the recipient claims the mail.'};
      }
      db.run('INSERT INTO admin_item_operations(id,digest,result,created_at) VALUES(?,?,?,?)',
        cfg.requestId,digest,JSON.stringify(output),Date.now());
      return output;
    });
    console.log(JSON.stringify(result));
  } finally { db.close(); }
}
try { main(); } catch (e) { console.error('[account-item] ' + e.message); process.exitCode=1; }
