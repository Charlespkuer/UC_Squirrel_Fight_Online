'use strict';
const db = require('../db');
const store = require('../game/store');
const idem = require('../game/idempotency');
const forum = require('../game/forum');
const {fail, rateLimit} = require('../http');
const {SfFamilyEvents:events} = require('../../js/ssfight/family-events');
const {localDate} = require('../config');

// HD family_award_info, mapped to this client's inventory IDs. Gear is not a prop.
const goods = [
  ['蓝色碎片×100',26,100,12,1], ['力量转化丸',10,1,25,2], ['恶魔果实',48,1,25,3],
  ['银蛋',123,1,35,4], ['四级宝石',104,1,30,5], ['龙鳞',84,1,120,6], ['凤羽',85,1,120,6],
  ['属性碎片×10',51,10,280,7,'shard',3],
  ...['头盔','拳甲','铠甲','短靴'].map((v,i)=>['狂战'+v,201+i,1,800,8,'gear',1]),
  ['黑凤凰碎片',77,1,300,9,'black',3], ['黑圣熊碎片',78,1,300,9,'black',3],
].map(([name,id,count,cost,level,group,limit],index)=>({name,id,count,cost,level,group,limit,index}));
const roles = ['族长','副族长','护法','族员'];
const member = id=>db.get('SELECT * FROM family_members WHERE account_id=?',id);
const family = id=>db.get('SELECT * FROM families WHERE id=?',id);
const size = id=>db.get('SELECT count(*) AS n FROM family_members WHERE family_id=?',id).n;
const level = xp=>Math.min(10,1+Math.floor(xp/100));
const capacity = xp=>20+2*(level(xp)-1);
function check(ok,msg){ if(!ok)throw fail('BAD_REQUEST',msg); }
function clean(value,n,empty=false){
  const s=String(value||'').trim().normalize('NFC');
  check((empty||s) && [...s].length<=n && !/[\x00-\x1f\x7f]/.test(s),'请输入'+(empty?'0':'1')+'至'+n+'个字符');
  check(!forum.checkContent(s).length,'文字中含有不适宜的内容');
  return s;
}
function log(id,text,chat=0){
  db.run('INSERT INTO family_feed(family_id,chat,content,created) VALUES(?,?,?,?)',id,chat,text,Date.now());
  db.run('DELETE FROM family_feed WHERE family_id=? AND chat=? AND id <= (SELECT id FROM family_feed WHERE family_id=? AND chat=? ORDER BY id DESC LIMIT 1 OFFSET 100)',id,chat,id,chat);
}
function used(me,item,period){
  return db.get('SELECT used FROM family_limits WHERE account_id=? AND item=? AND period=?',me,item,period)?.used||0;
}
function spendLimit(me,item,period,max){
  const n=used(me,item,period);
  check(n<max,'本期次数已用完');
  db.run('INSERT INTO family_limits VALUES(?,?,?,?) ON CONFLICT(account_id,item) DO UPDATE SET period=excluded.period,used=excluded.used',me,item,period,n+1);
}
function quests(me,save){
  const today=localDate(), fresh=save.dailyStatsDate===today;
  const wins=fresh?Number(save.dailyWins||0):0, fights=wins+(fresh?Number(save.dailyFails||0):0);
  return [['每日报到',1,1,5],['今日参加战斗',fights,3,10],['今日获胜',wins,3,15]]
    .map(([name,count,goal,points],i)=>({name,count,goal,points,claimed:!!used(me,'q'+i,today)}));
}
const listings = `SELECT f.*,a.name AS leader,(SELECT count(*) FROM family_members WHERE family_id=f.id) AS count
 FROM families f JOIN family_members m ON m.family_id=f.id AND m.role=0 JOIN accounts a ON a.id=m.account_id`;
// Prototype event ledger. Read, settle due matches and pay rewards under
// the same SQLite transaction as the action and its idempotency record.
function activity(id,me,op,target,update){
  return db.tx(()=>{
    const before=db.get('SELECT payload FROM family_event_state WHERE id=1')?.payload;
    const world=before?JSON.parse(before):events.fresh();
    const f=family(id);
    const team=db.all(`SELECT m.account_id AS id,m.role,a.name,s.level FROM family_members m
      JOIN accounts a ON a.id=m.account_id JOIN saves s ON s.account_id=m.account_id AND s.mode='classic'
      WHERE m.family_id=? ORDER BY m.role,m.joined,m.account_id`,id);
    function pay(fid,xp,fame,players,points){
      db.run('UPDATE families SET xp=xp+?,fame=fame+? WHERE id=?',xp,fame,fid);
      for(const p of players) db.run('UPDATE family_members SET points=points+? WHERE family_id=? AND account_id=?',points,fid,p.id);
    }
    const gold=n=>update(({save})=>{save.goldPoint+=n;});
    const result=events.run(world,{now:Date.now(),id,me,name:f.name,level:level(f.xp),team,pay,gold},op,target);
    const after=JSON.stringify(world);
    if(before!==after) db.run('INSERT OR REPLACE INTO family_event_state(id,payload) VALUES(1,?)',after);
    return result;
  });
}
const requestLife=6*3600000;
function view(ctx){
  const me=ctx.account.id, q=ctx.query||{};
  let m=member(me), f=m&&family(m.family_id);
  if(q.brief)return {ok:true,level:f?level(f.xp):0};
  let event;
  if(m){
    event=activity(f.id,me);
    m=member(me);f=family(f.id);
  }
  const query=String(q.search||'').trim().slice(0,20);
  const page=Math.max(0,Math.min(100000,Math.floor(Number(q.page)||0)));
  const list=db.all(listings+' WHERE (?=\'\' OR f.id=? OR instr(f.name,?)>0) ORDER BY f.fame DESC,f.xp DESC,f.id LIMIT 5 OFFSET ?',query,Number(query)||0,query,page*4);
  const data={ok:true,me,roles,list:list.slice(0,4).map(v=>({...v,level:level(v.xp),capacity:capacity(v.xp)})),more:list.length>4,page};
  if(!f){
    data.pending=db.all('SELECT r.family_id AS id,f.name,r.created FROM family_requests r JOIN families f ON f.id=r.family_id WHERE r.account_id=? AND r.created>? ORDER BY r.created DESC',me,Date.now()-requestLife);
    return data;
  }
  const members=db.all(`SELECT m.account_id AS id,a.name,m.role,m.points,s.level FROM family_members m
    JOIN accounts a ON a.id=m.account_id JOIN saves s ON s.account_id=m.account_id AND s.mode='classic'
    WHERE m.family_id=? ORDER BY m.role,m.joined,m.account_id`,f.id);
  const requests=m.role<=1?db.all(`SELECT r.account_id AS id,a.name,s.level FROM family_requests r
    JOIN accounts a ON a.id=r.account_id JOIN saves s ON s.account_id=r.account_id AND s.mode='classic'
    WHERE family_id=? AND r.created>? ORDER BY r.created LIMIT 100`,f.id,Date.now()-requestLife):[];
  const feed=chat=>db.all('SELECT content,created FROM family_feed WHERE family_id=? AND chat=? ORDER BY id DESC LIMIT 50',f.id,chat);
  return {...data,family:{...f,level:level(f.xp),capacity:capacity(f.xp)},role:m.role,points:m.points,
    members,requests,event,chat:feed(1),logs:feed(0),quests:quests(me,store.peek(me)),
    goods:goods.map(g=>({...g,used:g.group?used(me,g.group,localDate().slice(0,7)):0}))};
}
function execute(ctx){
  const me=ctx.account.id, who=ctx.account.name, b=ctx.body, op=b.op;
  const m=member(me), id=m?.family_id, now=Date.now(), target=b.target;
  if(['apply','cancel','accept','reject','kick','role','quest','buy'].includes(op))
    check(Number.isSafeInteger(target) && target>=0,'无效的操作目标');
  const out={ok:true};
  function update(fn){
    const r=store.runOnSave(me,fn,{expectRev:b.rev,snapshotSource:'family'});
    if(r.changed)Object.assign(out,{patch:r.patch,rev:r.rev,summary:r.summary});
  }
  function join(account,fid,role){
    db.run('INSERT INTO family_members(account_id,family_id,role,joined) VALUES(?,?,?,?)',account,fid,role,now);
    db.run('DELETE FROM family_requests WHERE account_id=?',account);
  }
  if(!m){
    if(op==='create'){
      const name=clean(b.name,6), notice=clean(b.notice,30,true);
      check(!db.get('SELECT 1 FROM families WHERE name=?',name),'家族名称已被使用');
      update(({save})=>{
        check(save.level>=50,'角色达到50级后才能创建家族');
        check(save.goldPoint>=3000,'创建家族需要3000金松果');
        save.goldPoint-=3000;
      });
      const fid=Number(db.run('INSERT INTO families(name,notice) VALUES(?,?)',name,notice).lastInsertRowid);
      join(me,fid,0);log(fid,who+' 创建了家族');
    }else if(op==='apply'){
      const f=family(target);
      check(f && size(target)<capacity(f.xp),'家族不存在或已满员');
      db.run('DELETE FROM family_requests WHERE account_id=? AND created<=?',me,now-requestLife);
      const sent=db.all('SELECT family_id FROM family_requests WHERE account_id=?',me);
      check(sent.length<5 && !sent.some(v=>v.family_id===target),'已申请或申请数量已满');
      db.run('INSERT INTO family_requests VALUES(?,?,?)',me,target,now);
    }else if(op==='cancel'){
      db.run('DELETE FROM family_requests WHERE account_id=? AND family_id=?',me,target);
    }else check(false,'请先加入家族');
    return out;
  }
  check(Number(b.familyId)===id,'家族状态已改变，请刷新');
  const f=family(id);
  if(events.operations.includes(op)){
    if(['rob','vote','spar'].includes(op)) check(Number.isSafeInteger(target)&&target>0,'无效的活动目标');
    if(op==='prize') check(typeof target==='string'&&/^\d{4}-\d{2}$/.test(target),'无效的赛季');
    try {out.message=activity(id,me,op,target,update).message;}
    catch(e){if(e.code)throw e; throw fail('BAD_REQUEST',e.message);}
  }else if(op==='chat'){
    rateLimit('family-chat:'+me,'forum-reply');
    log(id,who+'　'+clean(b.text,20),1);
  }else if(op==='notice'){
    check(m.role<=1,'需要族长或副族长权限');
    db.run('UPDATE families SET notice=? WHERE id=?',clean(b.notice,30,true),id);
    log(id,who+' 更新了家族宣言');
  }else if(op==='accept'||op==='reject'){
    check(m.role<=1,'没有审批权限');
    check(db.get('SELECT 1 FROM family_requests WHERE account_id=? AND family_id=? AND created>?',target,id,now-requestLife),'申请已失效');
    if(op==='accept'){
      check(!member(target) && size(id)<capacity(f.xp),'已加入其他家族或家族已满');
      join(target,id,3);
      log(id,db.get('SELECT name FROM accounts WHERE id=?',target).name+' 加入家族');
    }else db.run('DELETE FROM family_requests WHERE account_id=? AND family_id=?',target,id);
  }else if(op==='role'||op==='kick'){
    const other=member(target);
    check(m.role===0 && other?.family_id===id && target!==me,'无法管理该成员');
    const name=db.get('SELECT name FROM accounts WHERE id=?',target).name;
    if(op==='kick'){
      db.run('DELETE FROM family_members WHERE account_id=?',target);
      log(id,who+' 将 '+name+' 移出家族');
    }else{
      check([0,1,2,3].includes(b.role),'职位无效');
      if(!b.role)db.run('UPDATE family_members SET role=3 WHERE account_id=?',me);
      db.run('UPDATE family_members SET role=? WHERE account_id=?',b.role,target);
      log(id,name+' 成为'+roles[b.role]);
    }
  }else if(op==='leave'){
    check(m.role!==0 || (size(id)===1 && b.dissolve===true),'请先转让族长职位');
    log(id,who+' 离开家族');
    db.run('DELETE FROM family_members WHERE account_id=?',me);
  }else if(op==='quest'){
    const quest=quests(me,store.peek(me))[target];
    check(quest && quest.count>=quest.goal,'任务未达成');
    spendLimit(me,'q'+target,localDate(),1);
    db.run('UPDATE family_members SET points=points+? WHERE account_id=?',quest.points,me);
    db.run('UPDATE families SET xp=xp+?,fame=fame+? WHERE id=?',quest.points,quest.points,id);
    log(id,who+' 完成'+quest.name+'，家族经验和威望各增加'+quest.points);
  }else if(op==='buy'){
    const g=goods[target];
    check(g && level(f.xp)>=g.level && m.points>=g.cost,'家族等级或贡献不足');
    if(g.limit)spendLimit(me,g.group,localDate().slice(0,7),g.limit);
    update(({save,api})=>{
      if(g.group==='gear')check(api.addGear(g.id,api.randomExt(2,3)),'装备栏已满');
      else{
        const next=Number(save.props[g.id]||0)+g.count;
        check(next<=9999,'背包中该道具已满');
        save.props[g.id]=next;
      }
    });
    db.run('UPDATE family_members SET points=points-? WHERE account_id=?',g.cost,me);
  }else check(false,'无效的家族操作');
  return out;
}
function action(ctx){
  const key=idem.fromRequest(ctx), me=ctx.account.id;
  check(key,'缺少操作编号');
  return db.tx(()=>{
    const args={...ctx.body}; delete args.rev;
    const previous=idem.replay(me,key,'family',args);
    if(previous)return previous;
    const out=execute(ctx);
    idem.remember(me,key,'family',args,out);
    return out;
  });
}
module.exports={view,action};
