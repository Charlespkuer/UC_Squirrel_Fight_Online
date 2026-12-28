// Shared by the offline exhibit and the authoritative Node adapter.
// All dates are China game time. Only the caller supplies time and rosters.
(function (root) {
  'use strict';
  const minute=60000, day=1440*minute, zone=480*minute;
  const operations=['defend','convoy','rob','guard','raid','enlist','vote','prize','spar'];
  const bosses=['暗御狡兔','暗御狼王','暗御猿将'];
  function calendar(now) {
    const d=new Date(now+zone), date=d.toISOString().slice(0,10);
    const minutes=d.getUTCHours()*60+d.getUTCMinutes(), open=[3,5].includes(d.getUTCDay());
    return {date,month:date.slice(0,7),dom:d.getUTCDate(),minutes,
      midnight:Math.floor((now+zone)/day)*day-zone,
      dispatch:open&&minutes>=540&&minutes<=1320, attack:open&&minutes>=570&&minutes<=1430};
  }
  function check(ok,msg){if(!ok)throw new Error(msg);}
  function reward(level){
    // HD escort_reward.csv rows 1–10 (mana, exp, contri).
    return {fame:54+6*level,xp:90+10*level,points:30};
  }
  // The last launch minute is inclusive. At 23:50 the final raid ends
  // at midnight, before the next game day's queues replace today's.
  const raidEnd=(now,cal)=>Math.min(now+10*minute,cal.midnight+day);
  function fresh(){
    return {convoys:{},raids:{},bosses:{},spar:{},logs:{},seasons:{}};
  }
  function record(w,id,time,type,text,rounds=[]){
    const list=w.logs[id] ||= [];
    list.unshift({time,type,text,rounds});
    if(list.length>1&&list[1].time>time)list.sort((a,b)=>b.time-a.time);
    if(list.length>60)list.length=60;
  }
  // Provisional wheel matches. Remaining strength carries into the next duel.
  // Keep the actual sequence for reports instead of simulating again on replay.
  function match(a,b){
    const rounds=[];
    let i=0,j=0,hpA=0,hpB=0;
    while(i<a.length && j<b.length){
      const x=a[i],y=b[j];
      hpA ||= 20+x.level;
      hpB ||= 20+y.level;
      const diff=hpA-hpB;
      const win=diff>0||(diff===0&&x.id<y.id);
      rounds.push(x.name+' 对 '+y.name+'　'+(win?x.name:y.name)+'胜');
      if(win){hpA=Math.max(1,diff);hpB=0;j++;}
      else {hpB=Math.max(1,-diff);hpA=0;i++;}
    }
    return {win:i<a.length,rounds};
  }
  function seasonRound(w,s,time){
    const pool=s.pool, next=[];
    s.round++;
    for(let i=0;i<pool.length;i+=2){
      const a=pool[i],b=pool[i+1];
      const result=b?match(a.team,b.team):{win:true,rounds:[]};
      const winner=result.win?a:b;
      next.push(winner);
      const text='第'+s.round+'轮　'+a.name+(b?' 对 '+b.name+'　'+winner.name+'胜':' 轮空晋级');
      s.history.unshift({time,text,rounds:result.rounds});
      for(const team of [a,b])if(team)record(w,team.id,time,'arena',text,result.rounds);
    }
    s.pool=next;
    if(next.length===1)s.champion=next[0].id;
  }
  function settle(w,now,pay){
    const cal=calendar(now);
    for(const raid of Object.values(w.raids).sort((a,b)=>a.end-b.end)){
      if(raid.done||raid.end>now)continue;
      const def=w.convoys[raid.target];
      const {win,rounds}=match(raid.team,def.team);
      raid.done=true;raid.win=win;
      if(win)def.loss++;
      const points=Math.max(1,Math.round(reward(def.level).points*(win ? .5 : .1)*def.level/raid.level));
      pay(raid.id,0,0,raid.team,points);
      record(w,raid.id,raid.end,'rob','劫镖'+(win?'成功':'失败')+' · '+def.name+'　贡献 +'+points,rounds);
      record(w,def.id,raid.end,'guard',raid.name+'来袭 · '+(win?'失守':'守住镖车'),rounds);
    }
    for(const def of Object.values(w.convoys)){
      if(def.done||def.end>now)continue;
      const r=reward(def.level);
      // The client specifies the perfect payout only. Use a capped loss per breach.
      const amount=n=>Math.round(n*Math.max(.25,1-.2*def.loss));
      def.done=true;
      pay(def.id,amount(r.xp),amount(r.fame),def.team,amount(r.points));
      record(w,def.id,def.end,'convoy','运镖结束 · 失守'+def.loss+'次　威望 +'+amount(r.fame)+'　经验 +'+amount(r.xp)+'　贡献 +'+amount(r.points));
    }
    if(w.date!==cal.date){
      w.date=cal.date;w.convoys={};w.raids={};w.bosses={};w.spar={};
    }
    for(const [key,s] of Object.entries(w.seasons)){
      const start=Date.parse(key+'-03T13:00:00+08:00');
      while(!s.champion&&s.pool.length&&start+s.round*day<=now)
        seasonRound(w,s,start+s.round*day);
      if(now-start>95*day) delete w.seasons[key];
    }
  }
  function run(w,c,op,target) {
    const {now,id,name,level,team,me,pay}=c;
    const cal=calendar(now), player=team.find(p=>p.id===me);
    check(player,'请先加入家族');
    settle(w,now,pay);
    const slot=Math.floor((now-cal.midnight)/(6*60*minute));
    const index=(Math.floor(cal.midnight/day)*4+slot)%6;
    const max=300+90*level;
    const old=w.bosses[id];
    const boss=(old&&old.slot===slot)?old:{slot,id:184+index,name:bosses[index%3],hp:max,max,
      end:cal.midnight+(slot+1)*360*minute,hits:{}};
    const season=w.seasons[cal.month] ||= {entries:[],pool:[],votes:{},history:[],round:0,champion:0};
    const joined=season.entries.some(t=>t.id===id);
    const duelKey=me+'-'+target;
    const entry=()=>({id,name,level,team:team.filter(m=>m.role<=2).map(p=>({...p})),start:now,done:false});
    const leader=()=>check(player.role===0,'需要由族长发起');
    let message='';
    switch(op){
      case 'defend':{
        check(boss.hp>0,'本次入侵已经结束');
        const damage=Math.min(boss.hp,30+player.level*2);
        boss.hp-=damage;
        boss.hits[me]=(boss.hits[me]||0)+damage;
        w.bosses[id]=boss;
        message=player.name+' 对'+boss.name+'造成 '+damage+' 伤害'+(!boss.hp?'，防守成功！':'');
        record(w,id,now,'boss',message);
        break;
      }
      case 'spar':{
        const other=team.find(m=>m.id===target&&m.id!==me);
        check(other,'请选择其他族员');
        check((w.spar[duelKey]||0)<2,'今天和该族员已切磋两次');
        w.spar[duelKey]=(w.spar[duelKey]||0)+1;
        const result=match([player],[other]);
        message='切磋 · '+result.rounds[0];
        record(w,id,now,'spar',message,result.rounds);
        break;
      }
      case 'convoy':
        leader();check(cal.dispatch,'周三、周五 09:00 至 22:00 可发镖');
        check(!w.convoys[id],'今天已发过镖');
        w.convoys[id]={...entry(),loss:0,end:Math.min(now+120*minute,cal.midnight+day)};
        break;
      case 'rob':{
        leader();check(cal.attack,'周三、周五 09:30 至 23:50 可劫镖');
        const def=w.convoys[target];
        check(!w.raids[id],'今天已发起过劫镖');
        check(def&&target!==id&&def.start+30*minute<=now&&def.end>=raidEnd(now,cal),'目标不在可劫镖时段');
        w.raids[id]={...entry(),target,targetName:def.name,end:raidEnd(now,cal)};
        break;
      }
      case 'guard':case 'raid':{
        const guard=op==='guard', mission=(guard?w.convoys:w.raids)[id];
        check(mission&&!mission.done,'当前没有可加入的队伍');
        check(!guard||now<mission.start+30*minute,'仅发镖前 30 分钟可加入');
        check(!mission.team.some(m=>m.id===me),'已在队伍中');
        mission.team.push({...player});
        break;
      }
      case 'enlist':{
        leader();check(cal.dom<=2,'每月 1、2 日报名');
        check(!joined,'家族已经报名');
        const registered={id,name,team:team.map(p=>({...p}))};
        season.entries.push(registered);season.pool.push(registered);
        break;
      }
      case 'vote':
        check(!season.champion&&!season.votes[me],'本期投票已结束或已投票');
        check(cal.dom<=2||cal.minutes<720||cal.minutes>=780,'比赛期间暂停投票');
        check(season.pool.some(t=>t.id===target),'请选择尚未淘汰的家族');
        season.votes[me]={target,time:now,claimed:false};
        break;
      case 'prize':{
        const s=Object.hasOwn(w.seasons,target)&&w.seasons[target], v=(s&&s.votes)?s.votes[me]:undefined;
        check(v&&s.champion===v.target&&!v.claimed,'没有可领取的竞猜奖励');
        c.gold(200);v.claimed=true;message='已领取 200 金松果';
        break;
      }
      case undefined:break;
      default:throw new Error('未知家族活动');
    }
    const info=m=>m&&({name:m.name,team:m.team.map(p=>p.name),inTeam:m.team.some(p=>p.id===me),
      end:m.end,start:m.start,loss:m.loss,done:m.done,targetName:m.targetName,win:m.win});
    const votes=[],history=[];
    for(const month of Object.keys(w.seasons).sort().reverse()){
      const s=w.seasons[month],v=s.votes[me];
      if(v) votes.push({...v,month,name:s.entries.find(t=>t.id===v.target).name,
        result:s.champion?(s.champion===v.target?'猜中':'未猜中'):'未进行'});
      history.push(...s.history.slice(0,64).map(h=>({...h,month})));
    }
    const targets=Object.values(w.convoys).filter(d=>cal.attack&&!d.done&&d.id!==id&&d.start+30*minute<=now&&d.end>=raidEnd(now,cal))
      .map(d=>({id:d.id,name:d.name,level:d.level,count:d.team.length,end:d.end}));
    return {now,cal,message,boss:{id:boss.id,name:boss.name,hp:boss.hp,max:boss.max,end:boss.end,damage:boss.hits[me]||0},
      convoy:info(w.convoys[id]),raid:info(w.raids[id]),targets,reward:reward(level),logs:w.logs[id]||[],
      arena:{month:cal.month,joined:season.entries.some(t=>t.id===id),round:season.round,champion:(season.pool.find(t=>t.id===season.champion)||{}).name,
        candidates:season.pool.map(t=>({id:t.id,name:t.name})),voted:!!season.votes[me],votes,history},
      spar:team.map(t=>({id:t.id,left:2-(w.spar[me+'-'+t.id]||0)}))};
  }
  root.SfFamilyEvents={fresh,run,operations,calendar,minute,day};
})(typeof window==='undefined'?module.exports:window);
