'use strict';
const { randomInt, randomUUID } = require('node:crypto');
const { moves, rank, stake: HOLD, score } = require('../../js/landlord-rules');
const db = require('../db');
const store = require('./store');
const { fail, rateLimit } = require('../http');
// 旧桌只暂扣过 10 个，恢复它们时按原额度退回和封顶。
const held = r => r.hold ?? 10;
const localTest = require('../config').config.bind === '127.0.0.1' && process.env.LANDLORD_TEST === '1';
const MATCH_MS = 5 * 60 * 1000;
const event = Object.freeze({
  start: Date.parse('2027-01-01T00:00:00+08:00'),
  end: Date.parse('2027-01-15T00:00:00+08:00'),
  preview: localTest,
});
function isOpen(now) {
  return event.preview || (now >= event.start && now < event.end);
}
let timer;

function startScheduler() {
  db.handle().exec(`
    CREATE TABLE IF NOT EXISTS landlord_rooms (
      id TEXT PRIMARY KEY, phase TEXT NOT NULL, due INTEGER NOT NULL, data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS landlord_due ON landlord_rooms(due);
    CREATE TABLE IF NOT EXISTS landlord_players (
      account INTEGER PRIMARY KEY, room TEXT, cooldown INTEGER DEFAULT 0, result TEXT
    );
    CREATE TABLE IF NOT EXISTS landlord_history (
      account INTEGER NOT NULL, game TEXT NOT NULL, at INTEGER NOT NULL, result TEXT NOT NULL,
      PRIMARY KEY(account,game)
    );
    CREATE INDEX IF NOT EXISTS landlord_recent ON landlord_history(account,at DESC);`);
  if (!db.all('PRAGMA table_info(landlord_players)').some(c=>c.name==='points')) {
    db.tx(()=>{
      db.run('ALTER TABLE landlord_players ADD COLUMN points INTEGER NOT NULL DEFAULT 0');
      db.run("INSERT OR IGNORE INTO landlord_history SELECT account,json_extract(result,'$.id'),json_extract(result,'$.at'),result FROM landlord_players WHERE result IS NOT NULL");
    });
  }
  timer = setInterval(tick, 300);
  timer.unref();
}
function stopScheduler() { clearInterval(timer); looks.clear(); }

function persist(r) {
  r.seq++;
  db.run('INSERT OR REPLACE INTO landlord_rooms VALUES (?,?,?,?)', r.id,r.phase,r.due,JSON.stringify(r));
}
function player(id) {
  return db.get('SELECT * FROM landlord_players WHERE account=?',id) || {};
}
function history(id) {
  const rows=db.all('SELECT result FROM landlord_history WHERE account=? ORDER BY at DESC LIMIT 20',id);
  return {ok:true,history:rows.map(row=>JSON.parse(row.result))};
}
function room(id) {
  const row = id && db.get('SELECT data FROM landlord_rooms WHERE id=?',id);
  return row && JSON.parse(row.data);
}
function schedule(r,now) {
  r.due = now + (r.players[r.turn].auto ? 1250 : 25000);
}
function deal(r,now) {
  while (r.solo && r.players.length < 3) {
    r.players.push({name:['松子','栗栗','阿榛'][r.players.length],auto:true});
  }
  const deck = Array.from({length:54},(_,i)=>i);
  for (let i=53;i>0;i--) {
    const j=randomInt(i+1);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  for (const p of r.players) Object.assign(p,{hand:deck.splice(0,17),played:0,action:''});
  Object.assign(r,{phase:'bid',bottom:deck,turn:randomInt(3),bid:0,bids:0,bombs:0,landlord:-1});
  schedule(r,now);
}
function bid(r,n,now) {
  if (![0,1,2,3].includes(n) || (n && n<=r.bid)) throw fail('BAD_REQUEST','叫分需要高于当前分数');
  r.players[r.turn].action = n ? n+' 分' : '不叫';
  if (n) { r.bid=n; r.landlord=r.turn; }
  r.bids++;
  if (n===3 || r.bids===3) {
    if (!r.bid) return deal(r,now);
    r.turn=r.landlord;
    r.phase='play';
    r.players[r.turn].hand.push(...r.bottom);
    for (const p of r.players) p.action='';
  } else r.turn=(r.turn+1)%3;
  schedule(r,now);
}

function scores(r,winner) {
  const won = winner === r.landlord;
  const spring = won ? r.players.every((p,i)=>i===winner || !p.played) : r.players[r.landlord].played===1;
  const {unit}=score(r.bid,r.bombs,spring,held(r)||HOLD);
  return {spring:spring ? (won?'春天':'反春') : '', deltas:r.players.map((_,i)=>
    (i===r.landlord ? 2 : -1) * unit * (won?1:-1))};
}
function settle(r,winner,now) {
  const {spring,deltas}=scores(r,winner);
  const seats=r.players.map((p,i)=>({name:p.name,delta:deltas[i],hand:p.hand}));
  r.players.forEach((p,i)=>{
    if (!p.id) return;
    const delta=deltas[i];
    // 注销账号没有可返还的存档，不能阻塞同桌结算。
    if (!r.solo && store.getRow(p.id)) {
      store.runOnSave(p.id,({save})=>{ save.goldPoint+=held(r)+delta; });
      if (p.auto) require('./fight').message(p.id,'system','元旦斗地主托管结束，金松果 '+(delta>0?'+':'')+delta+'，已结算。');
    }
    const before=player(p.id).points;
    const points=Math.max(0,before+delta);
    const result={id:r.id,solo:!!r.solo,points,change:points-before,hold:held(r),at:now,me:i,winner,landlord:r.landlord,bid:r.bid,bombs:r.bombs,spring,seats,last:r.last};
    const data=JSON.stringify(result);
    db.run('UPDATE landlord_players SET room=NULL,result=?,points=? WHERE account=?',data,points,p.id);
    db.run('INSERT INTO landlord_history VALUES(?,?,?,?)',p.id,r.id,now,data);
    db.run('DELETE FROM landlord_history WHERE rowid IN (SELECT rowid FROM landlord_history WHERE account=? ORDER BY at DESC LIMIT -1 OFFSET 20)',p.id);
  });
  r.phase='done';
  db.run('DELETE FROM landlord_rooms WHERE id=?',r.id);
}
function play(r,cards,now) {
  const p=r.players[r.turn];
  if (!Array.isArray(cards) || cards.length>p.hand.length || new Set(cards).size!==cards.length ||
      cards.some(id=>!p.hand.includes(id))) throw fail('BAD_REQUEST','请重新选牌');
  if (!cards.length) {
    if (!r.last) throw fail('BAD_REQUEST','首家必须出牌');
    p.action='不出';
  } else {
    const move=moves(cards,r.last,true)[0];
    if (!move) throw fail('BAD_REQUEST','牌型不符或没有大过上家');
    p.hand=p.hand.filter(id=>!cards.includes(id));
    p.action=move.type;
    p.played++;
    if (move.power) r.bombs++;
    r.last={...move,seat:r.turn};
    if (!p.hand.length) return settle(r,r.turn,now);
  }
  r.turn=(r.turn+1)%3;
  if (r.last && r.last.seat===r.turn) {
    r.last=null;
    for (const seat of r.players) seat.action='';
  }
  schedule(r,now);
}
function autoTurn(r,now) {
  const p=r.players[r.turn];
  if (r.phase==='bid') {
    const strength=p.hand.reduce((s,c)=>s+Math.max(0,rank(c)-10),0);
    const offer=strength>=10?3:strength>=7?2:strength>=5 || (r.bids===2 && !r.bid)?1:0;
    return bid(r,offer>r.bid?offer:0,now);
  }
  const best=moves(p.hand,r.last)[0];
  const partner=r.last && r.turn!==r.landlord && r.last.seat!==r.landlord;
  const protect=partner && (r.players[r.last.seat].hand.length<=4 || r.last.high>=9 || best?.power);
  play(r,best && (!protect || best.cards.length===p.hand.length) ? best.cards : [],now);
}
function tick(now=Date.now()) {
  for (const row of db.all('SELECT id FROM landlord_rooms WHERE due<=? ORDER BY due LIMIT 100',now)) {
    try {
      db.tx(()=>{
        const r=room(row.id);
        if (!r || r.due>now) return;
        if (r.phase==='wait') {
          while (r.players.length) leave(r,r.players.length-1,now);
          return;
        }
        autoTurn(r,now);
        if (r.phase!=='done') persist(r);
      });
    } catch (e) { console.error('[landlord]',row.id,e.message); }
  }
}

const looks=new Map();
function outfit(p,index) {
  if (!p.id) return [0,1,2,3].map(type=>({id:(index===1?29:41)+type,type}));
  const row=db.get('SELECT revision FROM saves WHERE account_id=? AND mode=?',p.id,store.MODE);
  if (!row) return [];
  const prev=looks.get(p.id);
  if (prev?.revision===row.revision) return prev.gears;
  const worn=(store.peek(p.id)?.gears || []).filter(g=>g.used);
  const gears=globalThis.State.normalizeFoeGears(worn).map(g=>({
    id:g.id,type:g.type,orange:g.orange,ext:Math.max(0,...g.ext.map(e=>Number(e.level)||0))
  }));
  if (looks.size>=512) looks.delete(looks.keys().next().value);
  looks.set(p.id,{revision:row.revision,gears});
  return gears;
}
function view(id,now) {
  const u=player(id);
  const out={ok:true,now,localTest,open:isOpen(now),points:u.points||0,cooldown:u.cooldown||0,result:u.result && JSON.parse(u.result),
    gold:db.get('SELECT gold FROM saves WHERE account_id=? AND mode=?',id,store.MODE)?.gold||0};
  const r=room(u.room);
  if (!r) return out;
  const me=r.players.findIndex(p=>p.id===id);
  if (r.players[me].auto) return {...out,delegated:true};
  const {phase,turn,seq,due,bid,bombs,last}=r;
  out.table={id:r.id,solo:!!r.solo,hold:held(r),me,phase,turn,seq,due,bid,bombs,last,hand:r.players[me].hand,
    bottom:phase==='play'?r.bottom:null,landlord:phase==='play'?r.landlord:-1,
    seats:r.players.map((p,i)=>({name:p.name,points:p.points||0,gears:outfit(p,i),auto:p.auto,count:p.hand?.length,action:p.action}))};
  return out;
}
function join(id,solo,now) {
  if (!isOpen(now)) throw fail('BAD_REQUEST',now<event.start?'元旦斗地主尚未开放':'元旦斗地主已结束');
  const u=player(id);
  if (u.room || u.cooldown>now) throw fail('BAD_REQUEST','已有对局或仍在冷却中');
  const name=solo ? store.peek(id)?.name : store.runOnSave(id,({save})=>{
    if (save.goldPoint<HOLD) throw fail('BAD_REQUEST','至少需要 20 个金松果');
    save.goldPoint-=HOLD;
    return save.name;
  }).value;
  if (!name) throw fail('BAD_REQUEST','没有角色存档');
  const waiting=!solo && db.get("SELECT id FROM landlord_rooms WHERE phase='wait' AND due>? AND json_extract(data,'$.hold')=? ORDER BY due LIMIT 1",now,HOLD);
  // 同桌共享首位玩家的截止时间，加入或取消不延长等待。
  const due=localTest ? now+MATCH_MS : Math.min(now+MATCH_MS,event.end);
  const r=waiting ? room(waiting.id) : {id:randomUUID(),solo,hold:solo?0:HOLD,seq:0,phase:'wait',due,players:[]};
  r.players.push({id,name,auto:false,points:u.points||0});
  db.run('INSERT INTO landlord_players(account,room) VALUES (?,?) ON CONFLICT(account) DO UPDATE SET room=excluded.room,cooldown=0,result=NULL',id,r.id);
  if (solo || r.players.length===3) deal(r,now);
  persist(r);
}
function leave(r,seat,now,skipCooldown) {
  const p=r.players[seat];
  if (r.phase==='wait') {
    if (store.getRow(p.id)) store.runOnSave(p.id,({save})=>{ save.goldPoint+=held(r); });
    db.run('UPDATE landlord_players SET room=NULL WHERE account=?',p.id);
    r.players.splice(seat,1);
    if (!r.players.length) {
      db.run('DELETE FROM landlord_rooms WHERE id=?',r.id);
      return;
    }
  } else {
    p.auto=true;
    const quick = r.solo || (localTest && skipCooldown === true);
    db.run('UPDATE landlord_players SET cooldown=? WHERE account=?',quick ? 0 : now+600000,p.id);
    if (quick && r.players.every(s=>s.auto)) {
      for (let step=0;step<180 && r.phase!=='done';step++) autoTurn(r,now);
      if (r.phase==='done') return;
    }
    if (r.turn===seat) schedule(r,now);
  }
  persist(r);
}
function action(ctx) {
  const id=ctx.account.id, b=ctx.body;
  rateLimit('landlord:'+id,'action');
  return db.tx(()=>{
    const now=Date.now();
    if (b.op==='solo' || b.op==='match') join(id,b.op==='solo',now);
    else {
      const r=room(player(id).room);
      if (!r || r.id!==b.id) throw fail('BAD_REQUEST','本局已结束，请刷新牌桌');
      const seat=r.players.findIndex(p=>p.id===id);
      if (r.players[seat].auto) throw fail('BAD_REQUEST','本局已交给托管');
      if (b.op==='leave' && (b.phase===r.phase || (b.phase==='bid' && r.phase==='play'))) leave(r,seat,now,b.skipCooldown);
      else {
        if (seat!==r.turn || b.seq!==r.seq) throw fail('BAD_REQUEST','牌局已变化，请重新操作');
        if (b.op==='bid' && r.phase==='bid') bid(r,b.n,now);
        else if (b.op==='play' && r.phase==='play') play(r,b.cards,now);
        else throw fail('BAD_REQUEST','操作无效');
        if (r.phase!=='done') persist(r);
      }
    }
    return view(id,now);
  });
}
module.exports={event,startScheduler,stopScheduler,tick,action,current:ctx=>ctx.query?.history==='1' ? history(ctx.account.id) : view(ctx.account.id,Date.now())};
