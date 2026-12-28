// Local, in-memory exhibition. Never reads a save, inventory, or network.
(function () {
  'use strict';
  const roles=['族长','副族长','护法','族员'];
  const catalog=[
    ['蓝色碎片×100',26,12,1],['力量转化丸',10,25,2],['恶魔果实',48,25,3],['银蛋',123,35,4],
    ['四级宝石',104,30,5],['龙鳞',84,120,6],['凤羽',85,120,6],['属性碎片×10',51,280,7,'shard',3],
    ...['头盔','拳甲','铠甲','短靴'].map((name,i)=>['狂战'+name,201+i,800,8,'gear',1]),
    ['黑凤凰碎片',77,300,9,'black',3],['黑圣熊碎片',78,300,9,'black',3]
  ];
  const families=['松风谷','山海阁','橡果森林','月光林地','星河','竹影','雾隐峰','红枫小筑','云上村'].map((name,i)=>({
    id:101+i,name,leader:['小栗','流星','阿青','松饼','木木','林间风','薄荷','小云','秋果'][i],
    level:10-i,fame:9240-i*758,count:30-i*3,capacity:38-2*i,
    notice:['每天一起做任务','随时欢迎新朋友','欢迎加入橡果森林，一起守护松鼠村庄！','常来聊聊天','周末一起征战','慢慢玩，开心就好','一起成长','欢迎新手','招募族员'][i]
  }));
  const E=window.SfFamilyEvents;
  let state,world,start,offset;
  const demoDate=Date.parse('2026-07-01T10:00:00+08:00'); // Wednesday and enrolment day.
  const now=()=>demoDate+offset+(Date.now()-start);
  function seed(){
    start=Date.now();offset=0;world=E.fresh();
    for(const f of families.slice(0,7).filter(f=>f.id!==103)){
      const team=[0,1,2].map(i=>({id:1000+f.id*10+i,name:[f.leader,'松果','树苗'][i],level:65-i*6,role:i}));
      const ctx={now:demoDate-40*E.minute,id:f.id,name:f.name,level:f.level,team,me:team[0].id,pay(){}};
      E.run(world,ctx,'convoy');
      E.run(world,ctx,'enlist');
    }
  }
  function event(op,target){
    const s=state,f=s.family;
    if(!f)return null;
    function pay(id,xp,fame,team,points){
      if(f.id!==id)return;
      f.xp+=xp;f.fame+=fame;f.level=Math.min(10,1+Math.floor(f.xp/100));f.capacity=18+2*f.level;
      for(const m of s.members)if(team.some(p=>p.id===m.id))m.points+=points;
      s.points=s.members[0].points;
    }
    const ctx={now:now(),id:f.id,name:f.name,level:f.level,team:s.members,me:s.me,pay,gold:n=>{s.gold+=n;}};
    return E.run(world,ctx,op,target);
  }
  function advance(mode,kind){
    const at=now(),cal=E.calendar(at);
    if(mode==='arena')offset+=cal.midnight+Math.max(0,3-cal.dom)*E.day+780*E.minute-at+(cal.dom>=3&&cal.minutes>=780?E.day:0);
    else if(mode==='boss')offset+=event().boss.end-at+1;
    else if(mode==='road'){
      const e=event(),mission=kind==='guard'?e.convoy:e.raid;
      if(!mission||mission.done)throw Error('请先发起押镖或劫镖');
      if(mission===e.convoy&&at<mission.start+30*E.minute){
        offset+=mission.start+30*E.minute-at+1;
        const enemy=families[0];
        const actor={id:1000+enemy.id*10,name:enemy.leader,level:72,role:0};
        if(!world.raids[enemy.id]&&E.calendar(now()).attack)
          E.run(world,{id:enemy.id,level:enemy.level,name:enemy.name,now:now(),me:actor.id,team:[actor],pay(){}},'rob',state.family.id);
      }
      offset+=mission.end-now()+1;
    }
  }
  function reset(role=0,level=8) {
    const members=['小橡果','阿青','栗子糕','小松','风铃','木槿','山茶','白露','小核桃'].map((name,i)=>({
      id:i+1,name,role:Math.min(i,3),level:88-i*4,points:1280-i*119
    }));
    if(role>0) {members[0].role=role;members[role].role=0;}
    seed();
    state={gold:0,friends:[],me:1,roles,role,points:1280,pending:[],members:role<0?[]:members,
      requests:['小铃铛','冬青','松子'].map((name,i)=>({id:20+i,name,level:54-i*3})),
      family:role<0?null:{...families[2],level,capacity:18+2*level,xp:level*100-38},
      quests:[['每日报到',1,1,5],['今日参加战斗',3,3,10],['今日获胜',2,3,15]]
        .map(([name,count,goal,points])=>({name,count,goal,points,claimed:false})),
      goods:catalog.map(([name,id,cost,level,group,limit],index)=>({name,id,cost,level,group,limit,index,used:0})),
      logs:[],chat:[]};
    // Non-leader exhibits start with both teams assembled by the leader.
    if(role>0){
      const f=state.family,ctx={now:now(),id:f.id,name:f.name,level,team:members,me:members[role].id,pay(){}};
      E.run(world,ctx,'convoy');
      E.run(world,ctx,'rob',families[0].id);
      E.run(world,ctx,'enlist');
    }
    for(const [key,lines] of Object.entries({
      logs:['小松 加入家族','阿青 完成每日报到','栗子糕 成为护法','风铃 完成今日参加战斗','山茶 加入家族'],
      chat:['阿青　欢迎新朋友！','小松　大家好呀','风铃　今天的任务做完啦','木槿　一起去征战吗？','白露　好呀']
    })) state[key]=lines.map((content,i)=>({content,created:Date.now()-(i+1)*120000}));
  }
  reset();
  function view(search='',page=0) {
    const s=state, f=s.family;
    s.pending=s.pending.filter(v=>Date.now()-v.created<21600000);
    const events=event();
    const list=families.filter(v=>v.id!==(f&&f.id));
    if(f) list.push({...f,leader:(s.members.find(m=>m.role===0)||{}).name,count:s.members.length});
    const found=list.filter(v=>!search||v.name.includes(search)||String(v.id)===search).sort((a,b)=>b.fame-a.fame);
    return {...s,event:events,members:[...s.members].sort((a,b)=>a.role-b.role),list:found.slice(page*4,page*4+4),more:found.length>page*4+4,page};
  }
  function action(op,{name,notice,text,target,role}) {
    const s=state, f=s.family, me=s.members.find(m=>m.id===s.me);
    const log=content=>s.logs.unshift({content,created:Date.now()});
    if(E.operations.includes(op))return event(op,target).message;
    if(op==='friend'){
      if(!s.friends.includes(target))s.friends.push(target);
      return '预览中已添加好友';
    }
    if(op==='create') {
      seed();
      if(!name || families.some(v=>v.name===name)) throw Error('请填写一个未使用的家族名称');
      s.family={id:110,name,notice,level:1,xp:0,fame:0,capacity:20};
      s.role=0;s.points=0;s.pending=[];s.chat=[];s.logs=[];
      s.members=[{id:1,name:'小橡果',level:88,role:0,points:0}]; log('小橡果 创建了家族');
    } else if(op==='apply') {
      if(s.pending.length>=5) throw Error('最多同时申请 5 个家族');
      s.pending.push({...families.find(v=>v.id===target),created:Date.now()});
    } else if(op==='cancel') s.pending=s.pending.filter(v=>v.id!==target);
    else if(op==='notice') { f.notice=notice;log(me.name+' 修改了家族公告'); }
    else if(op==='chat') {
      if(!text) throw Error('请输入聊天内容');
      s.chat.unshift({content:me.name+'　'+text,created:Date.now()});
    } else if(op==='accept'||op==='reject') {
      const applicant=s.requests.find(m=>m.id===target);
      if(op==='accept') {
        s.members.push({...applicant,role:3,points:0});
        log(applicant.name+' 加入了家族');
      }
      s.requests=s.requests.filter(m=>m.id!==target);
    } else if(op==='kick'||op==='role') {
      const member=s.members.find(m=>m.id===target);
      if(op==='kick') {s.members=s.members.filter(m=>m!==member);log(member.name+' 离开了家族');}
      else {
        if(role===0) s.role=me.role=3;
        member.role=role;log(member.name+' 成为'+roles[role]);
      }
    } else if(op==='leave') { s.family=null;s.role=-1;s.members=[]; }
    else if(op==='quest') {
      const q=s.quests[target];
      if(q.claimed||q.count<q.goal) throw Error('任务暂不可领取');
      q.claimed=true; s.points+=q.points; f.xp+=q.points; f.fame+=q.points;
      f.level=Math.min(10,Math.floor(f.xp/100)+1);f.capacity=18+2*f.level;
      me.points=s.points;log(me.name+' 完成了'+q.name);
    } else if(op==='buy') {
      const g=s.goods[target];
      if(g.cost>s.points||g.level>f.level||g.used>=g.limit) throw Error('暂不可兑换');
      me.points=s.points-=g.cost;
      if(g.group) for(const v of s.goods) if(v.group===g.group) v.used++;
      log(me.name+' 兑换了'+g.name);
    }
  }
  window.SfFamilyPreview={reset,view,action,advance};
})();
