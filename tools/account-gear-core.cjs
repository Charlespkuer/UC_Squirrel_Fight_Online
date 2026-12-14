'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

function main() {
  const cfg = JSON.parse(Buffer.from(process.env.SSDZ_ITEM_REQUEST || '', 'base64').toString('utf8'));
  const root = process.env.GAME_ROOT, dataDir = process.env.DATA_DIR;
  if (!root || !dataDir) throw Error('GAME_ROOT and DATA_DIR are required');
  const file = path.join(dataDir, 'ssdz.db');
  if (!fs.existsSync(file)) throw Error('Target database does not exist');
  if (cfg.mode !== 'gear' || !['list','add','affixes','remove','pet'].includes(cfg.action)) throw Error('Invalid operation');
  if (!['account','player'].includes(cfg.targetType) || !Number.isSafeInteger(cfg.target) || cfg.target < 1) throw Error('Explicit account or player ID required');
  if (cfg.action !== 'list' && !/^[A-Za-z0-9_-]{8,80}$/.test(cfg.requestId || '')) throw Error('Invalid request ID');
  if (cfg.action === 'list' && cfg.apply) throw Error('List is read-only');
  if (cfg.action === 'add' && (!Number.isSafeInteger(cfg.gearId) || cfg.gearId < 1)) throw Error('Invalid gear ID');
  if (['affixes','remove'].includes(cfg.action) && (typeof cfg.gearKey !== 'string' || !cfg.gearKey || cfg.gearKey.length > 200)) throw Error('An exact gear key is required');
  if (cfg.attr != null && (!Number.isSafeInteger(cfg.attr) || cfg.attr < 1 || cfg.attr > 1000000)) throw Error('Invalid base attribute');

  const runtime = require(path.join(root, 'server/game/runtime'));
  const store = require(path.join(root, 'server/game/store'));
  runtime.boot();
  let affixes = null;
  if (cfg.action === 'add' || cfg.action === 'affixes') {
    affixes = [];
    if (cfg.affixes != null && cfg.affixes !== '') {
      for (const part of String(cfg.affixes).split(',')) {
        const match = /^(\d+):([123])$/.exec(part.trim());
        if (!match) throw Error('Affixes use id:level,id:level; level must be 1–3');
        const id = Number(match[1]), level = Number(match[2]);
        if (id === 32 || !globalThis.attachmentMap.getValue(id)) throw Error('Unknown or legacy affix ID: ' + id);
        if (affixes.some(x => x.id === id)) throw Error('Duplicate affix ID: ' + id);
        affixes.push({id, level});
      }
    }
    if (affixes.length > 3) throw Error('At most three affixes are supported');
  }

  const sql = cfg.targetType === 'account'
    ? 'SELECT a.id,a.name,a.tag,a.banned,p.player_id FROM accounts a LEFT JOIN player_ids p ON p.account_id=a.id WHERE a.id=?'
    : 'SELECT a.id,a.name,a.tag,a.banned,p.player_id FROM accounts a JOIN player_ids p ON p.account_id=a.id WHERE p.player_id=?';
  const request = {mode:'gear',action:cfg.action,targetType:cfg.targetType,target:cfg.target,
    gearId:cfg.gearId,gearKey:cfg.gearKey,affixes,attr:cfg.attr,
    allowEquipped:!!cfg.allowEquipped,allowSocketed:!!cfg.allowSocketed};
  const isPet = cfg.action === 'pet';
  if (isPet) {
    if (![cfg.petId, cfg.level].every(n => Number.isSafeInteger(n) && n > 0)) throw Error('Invalid pet ID or level');
    Object.assign(request, {petId:cfg.petId, level:cfg.level});
  }
  function grantPet(api) {
    const result = api.grantPet({id:cfg.petId, level:cfg.level});
    if (!result.ok) throw Error(result.msg);
    if (result.pet.level !== cfg.level) throw Error('Level exceeds pet limit');
    return result.pet;
  }
  const digest = crypto.createHash('sha256').update(JSON.stringify(request)).digest('hex');
  const inspect = (get) => {
    const a = get(sql,cfg.target);
    if (!a) throw Error('Account not found');
    if (Number(a.banned)) throw Error('Account is banned');
    const row = get("SELECT revision,payload FROM saves WHERE account_id=? AND mode='classic'",Number(a.id));
    if (!row) throw Error('Account has no classic save');
    const raw = store.decode(row.payload);
    const view = runtime.withStateRead(raw, ({api,save}) => {
      if (isPet) {
        const {id, name, level} = grantPet(api);
        return {proposed:{id, name, level}};
      }
      const gears = save.gears.map(g => {
        const info = api.gearInst(g.id,g.ext,g.attr);
        return {key:g.key,id:g.id,name:info ? info.name : '',used:!!g.used,attr:g.attr,ext:g.ext,affixText:api.extText(g.ext),gem:g.gem || null};
      });
      const result = {gearCount:gears.length,capacity:api.gearCapacity()};
      if (cfg.action === 'list') result.gears=gears;
      if (cfg.action === 'add') {
        const info = api.gearInst(cfg.gearId,affixes,cfg.attr);
        if (!info) throw Error('Unknown gear ID');
        const base = cfg.attr == null ? api.gearBaseAttr(cfg.gearId) : cfg.attr;
        const added = api.addGear(cfg.gearId,affixes,base);
        if (!added) throw Error('Gear is disabled or inventory capacity is full');
        result.proposed = {id:info.id,name:info.name,attr:added.attr,ext:added.ext};
      }
      if (cfg.action === 'affixes' || cfg.action === 'remove') {
        const matches=gears.filter(g => g.key === cfg.gearKey);
        if (matches.length !== 1) throw Error('Gear key not found or not unique');
        result.selected=matches[0];
        if (cfg.action === 'affixes' && result.selected.gem) throw Error('Editing socketed gear is unsupported; preserve its gem first');
        if (cfg.action === 'remove' && result.selected.used && !cfg.allowEquipped) throw Error('Gear is equipped; add --allow-equipped to remove it');
        if (cfg.action === 'remove' && result.selected.gem && !cfg.allowSocketed) throw Error('Gear has a gem; --allow-socketed removes the gem with it');
        if (cfg.action === 'affixes') result.proposed={...result.selected,ext:affixes};
      }
      return result;
    }, {deferSettle:true});
    return {accountId:Number(a.id),playerId:a.player_id == null ? null : Number(a.player_id),
      name:a.name,tag:a.tag,revision:Number(row.revision),...view};
  };
  if (!cfg.apply) {
    const conn = new DatabaseSync(file,{readOnly:true});
    try {
      const table=conn.prepare("SELECT 1 AS hit FROM sqlite_master WHERE type='table' AND name='admin_item_operations'").get();
      const old=cfg.action !== 'list' && table && conn.prepare('SELECT digest,result FROM admin_item_operations WHERE id=?').get(cfg.requestId);
      if (old && old.digest !== digest) throw Error('Request ID already used for different parameters');
      if (old) {
        console.log(JSON.stringify({phase:'preview',operation:request,requestId:cfg.requestId,
          duplicate:true,previousResult:JSON.parse(old.result)}));
      } else {
        const info = inspect((q,...v)=>conn.prepare(q).get(...v));
        console.log(JSON.stringify({phase:'preview',operation:request,requestId:cfg.requestId,account:info,duplicate:false}));
      }
    } finally { conn.close(); }
    return;
  }
  const db=require(path.join(root,'server/db'));
  db.open();
  try {
    const result=db.tx(() => {
      db.run('CREATE TABLE IF NOT EXISTS admin_item_operations (id TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT NOT NULL, created_at INTEGER NOT NULL)');
      const old=db.get('SELECT digest,result FROM admin_item_operations WHERE id=?',cfg.requestId);
      if (old) {
        if (old.digest !== digest) throw Error('Request ID already used for different parameters');
        return {phase:'duplicate',requestId:cfg.requestId,original:JSON.parse(old.result)};
      }
      const info=inspect((q,...v)=>db.get(q,...v));
      if (!Number.isSafeInteger(cfg.expectRevision) || cfg.expectRevision !== info.revision) throw Error('Save revision changed or missing; preview again');
      const updated=store.runOnSave(info.accountId,({api,save}) => {
        if (isPet) return {key:grantPet(api).key};
        if (cfg.action === 'add') {
          const base=cfg.attr == null ? api.gearBaseAttr(cfg.gearId) : cfg.attr;
          const item=api.addGear(cfg.gearId,affixes,base);
          if (!item) throw Error('Failed to add gear');
          return {key:item.key};
        }
        const index=save.gears.findIndex(g => g.key === cfg.gearKey);
        if (index < 0) throw Error('Gear no longer exists');
        if (cfg.action === 'affixes') save.gears[index].ext=affixes;
        else save.gears.splice(index,1);
        return {key:cfg.gearKey};
      },{expectRev:info.revision,deferSettle:true,snapshotSource:isPet ? 'admin-pet' : 'admin-gear'});
      const row=store.getRow(info.accountId), save=row && store.decode(row.payload);
      const items = save && (isPet ? save.pets : save.gears);
      const found=Array.isArray(items) ? items.filter(g => g.key === updated.value.key) : [];
      if (!row || Number(row.revision) !== updated.rev ||
          (cfg.action === 'remove' ? found.length !== 0 : found.length !== 1) ||
          (isPet && (found[0].id !== cfg.petId || found[0].level !== cfg.level)) ||
          (!isPet && cfg.action !== 'remove' && JSON.stringify(found[0].ext) !== JSON.stringify(affixes)) ||
          (cfg.action === 'add' && Number(found[0].id) !== cfg.gearId))
        throw Error('Stored gear verification failed');
      const output={phase:'applied',operation:request,requestId:cfg.requestId,account:info,
        revisionAfter:updated.rev, ...(isPet ? {petAfter:found[0]} : {gearKey:updated.value.key,gearAfter:found[0] || null})};
      db.run('INSERT INTO admin_item_operations(id,digest,result,created_at) VALUES(?,?,?,?)',
        cfg.requestId,digest,JSON.stringify(output),Date.now());
      return output;
    });
    console.log(JSON.stringify(result));
  } finally { db.close(); }
}
try { main(); } catch (e) { console.error('[account-gear] ' + e.message); process.exitCode=1; }
