'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const out = path.resolve(__dirname, '../out');
fs.mkdirSync(out,{recursive:true});
const dir = fs.mkdtempSync(path.join(out,'landlord-'));
process.env.DATA_DIR=dir;
delete process.env.LANDLORD_TEST;
const realNow=Date.now;
const db = require('../server/db');
const auth = require('../server/auth');
const store = require('../server/game/store');
const game = require('../server/game/landlord');

function checkSettlement() {
  const accounts=['地主松鼠','左边松鼠','右边松鼠'].map((name,i)=>{
    const {account}=auth.register({name,password:'local-test1',ip:'127.0.0.1',
      device:{hash:String(i+1).repeat(64),platform:'windows',provider:'machine-guid',weak:false}});
    store.createSave(account.id,name);
    store.runOnSave(account.id,({save})=>{save.goldPoint=100;});
    return account;
  });
  const current=i=>game.current({account:accounts[i]});
  const act=(i,op,params={})=>{
    const t=current(i).table;
    return game.action({account:accounts[i],body:{op,id:t?.id,seq:t?.seq,phase:t?.phase,...params}});
  };
  const start=Date.parse('2027-01-01T00:00:00+08:00'), end=start+14*86400000;
  assert.deepEqual(game.event,{start,end,preview:false});
  Date.now=()=>start-1;
  assert.throws(()=>act(0,'match'),/尚未开放/);
  assert.throws(()=>act(0,'solo'),/尚未开放/);
  assert.equal(current(0).gold,100);
  Date.now=()=>start;
  const first=act(0,'match').table;
  assert.equal(first.due,start+300000);
  Date.now=()=>start+299999;
  assert.equal(act(1,'match').table.due,first.due);
  game.tick(Date.now());
  assert.equal(current(0).table.phase,'wait');
  Date.now=()=>first.due;
  game.tick(Date.now());
  game.tick(Date.now()+1);
  for (const i of [0,1]) {
    const s=current(i);
    assert.equal(s.table,undefined);
    assert.equal(s.gold,100);
    assert.equal(s.cooldown,0);
    assert.equal(s.points,0);
    assert.equal(s.result,null);
    assert.equal(game.current({account:accounts[i],query:{history:'1'}}).history.length,0);
  }
  assert.equal(act(0,'match').table.phase,'wait');
  game.tick(Date.now()+300000);
  assert.equal(current(0).table,undefined);
  assert.equal(current(0).gold,100);
  const {score}=require('../js/landlord-rules');
  assert.deepEqual([score(1,0),score(2,1),score(2,2),score(3,1,true),score(3,4)].map(s=>s.unit),[1,4,8,10,10]);
  const setGold=n=>store.runOnSave(accounts[0].id,({save})=>{save.goldPoint=n;});
  setGold(0);
  const solo=act(0,'solo').table;
  assert.equal(solo.hold,0);
  const done=act(0,'leave');
  assert.equal(done.gold,0);
  assert.equal(done.cooldown,0);
  assert.equal(done.points,Math.max(0,done.result.seats[0].delta));
  assert.equal(done.result.solo,true);
  assert.equal(game.current({account:accounts[0],query:{history:'1'}}).history[0].id,solo.id);
  setGold(19);
  assert.throws(()=>act(0,'match'),/20/);
  setGold(20);
  assert.equal(act(0,'match').gold,0);
  assert.equal(act(0,'leave').gold,20);
  setGold(100);
  assert.equal(act(0,'match').gold,80);
  assert.equal(act(0,'leave').gold,100);
  accounts.forEach((_,i)=>act(i,'match'));
  const t=current(0).table;
  assert.equal(t.phase,'bid');
  assert.equal(t.seats.filter(s=>!s.auto).length,3);
  assert.equal(t.bottom,null);
  assert.equal(current(1).table.seats[0].points,done.points);
  assert.equal(t.seats[1].hand,undefined);
  store.runOnSave(accounts[1].id,({save})=>{
    save.gears=[{id:1,key:'qa-hat',used:true,ext:[]},{id:2,key:'qa-gloves',used:false,ext:[]}];
  });
  assert.deepEqual(current(0).table.seats[1].gears.map(g=>g.id),[1]);
  store.runOnSave(accounts[1].id,({save})=>{save.gears[0].used=false;});
  assert.deepEqual(current(0).table.seats[1].gears,[]);
  const landlord=t.turn;
  const playing=act(landlord,'bid',{n:3}).table;
  assert.equal(new Set(accounts.flatMap((_,i)=>current(i).table.hand)).size,54);
  const card=playing.hand[0];
  assert.throws(()=>act(landlord,'play',{cards:[card,card]}));
  act(landlord,'play',{cards:[card]});
  const left=act(landlord,'leave');
  assert.equal(left.cooldown-left.now,600000);
  assert.equal(left.table,undefined);
  game.stopScheduler();
  db.close();
  db.open({dir});
  game.startScheduler();
  for (let i=0;i<200 && current(landlord).delegated;i++) {
    game.tick(Date.now()+(i+1)*30000);
  }
  const result=current(landlord).result;
  assert.equal(result.id,t.id);
  assert.throws(()=>act(landlord,'solo'));
  game.tick(Date.now()+9999999);
  let total=0;
  accounts.forEach((a,i)=>{
    const delta=result.seats[i].delta;
    assert.ok(Math.abs(delta)<=(i===landlord?20:10) && delta!==0);
    assert.equal(store.peek(a.id).goldPoint,100+delta);
    assert.equal(current(i).points,Math.max(0,(i===0?done.points:0)+delta));
    total+=delta;
  });
  assert.equal(total,0);
  db.run('UPDATE landlord_players SET cooldown=? WHERE account=?',Date.now(),accounts[landlord].id);
  Date.now=()=>end-1;
  assert.equal(act(landlord,'solo').table.phase,'bid');
  const waiting=(landlord+1)%3, other=(landlord+2)%3;
  const gold=current(waiting).gold;
  assert.equal(act(waiting,'match').table.due,end);
  assert.equal(act(other,'match').table.seats.length,2);
  Date.now=()=>end;
  assert.throws(()=>act(waiting,'match'),/已结束/);
  game.tick(end);
  assert.equal(current(waiting).gold,gold);
  assert.equal(current(waiting).table,undefined);
  assert.equal(current(other).table,undefined);
  assert.throws(()=>act(waiting,'solo'),/已结束/);
  assert.throws(()=>act(other,'match'),/已结束/);
  assert.equal(current(landlord).table.phase,'bid');
  assert.equal(act(landlord,'leave').result.solo,true);
}
try {
  db.open({dir});
  require('../server/game/runtime').boot();
  game.startScheduler();
  checkSettlement();
  console.log('PASS 五分钟匹配超时全退，三人到齐即开桌，托管重启与冷却正常');
} finally {
  Date.now=realNow;
  game.stopScheduler();
  db.close();
  if (path.dirname(dir)===out && path.basename(dir).startsWith('landlord-')) fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});
}
