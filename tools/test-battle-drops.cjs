/* Run: node tools/test-battle-drops.cjs. Real rewards/state with a minimal DOM for pickup interaction. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
/** 项目根：从脚本所在目录往上找含 index.html 的那一层（tools/ 放哪都能用）。 */
function findRoot(start) {
  const fsx = require('node:fs'), px = require('node:path');
  let d = start;
  for (let i = 0; i < 8; i++) {
    if (fsx.existsSync(px.join(d, 'index.html'))) return d;
    const up = px.dirname(d);
    if (up === d) break;
    d = up;
  }
  return px.resolve(start, '..');
}

const project = findRoot(__dirname);
function setup() {
  const storage = new Map(), nodes = [];
  function element(tag) {
    return { tag, attributes:{}, removed:false, setAttribute(key,value){this.attributes[key]=value;}, remove(){this.removed=true;} };
  }
  const c={location:{search:'?qa=1'},document:{createElement:element},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)}};
  c.window=c;vm.createContext(c);
  for(const file of ['js/gamedict.js','js/gamedata.js','js/state.js','js/battle-drops.js'])vm.runInContext(fs.readFileSync(path.join(project,file),'utf8'),c,{filename:file});
  c.State.newGame('掉落测试');
  const root={appendChild(node){nodes.push(node);}};
  function create(values=[0,0,0,0],withRoot=true,kind){let i=0;return c.BattleDrops.create({root:withRoot?root:undefined,random:()=>values[i++]??0,kind});}
  function advance(drop,ms){while(ms>0){const step=Math.min(100,ms);drop.tick(step);ms-=step;}}
  return {c,nodes,root,create,advance,s:()=>c.State.state(),live:tag=>nodes.filter(n=>!n.removed&&(!tag||n.tag===tag)),saved:()=>JSON.parse(storage.get(c.State.saveKey))};
}
const tests=[],test=(name,run)=>tests.push([name,run]);
const same=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));

test('计划固定3次，15FPS的30/180/340帧加共同随机偏移',()=>{
  const g=setup(),minimum=g.c.BattleDrops.plan(()=>0),maximum=g.c.BattleDrops.plan(()=>1);
  same(minimum.map(x=>x.at),[2000,12000,340/15*1000]);
  same(maximum.map(x=>x.at),[160/15*1000,310/15*1000,470/15*1000]);
  same(minimum.map(x=>x.index),[0,1,2]);assert.equal(minimum.length,3);assert.equal(maximum.length,3);
  assert.ok(g.c.BattleDrops.rules.lifetime>=2000&&g.c.BattleDrops.rules.lifetime<2100);
});

test('没有到出场时刻不可领取，三次逐次出现且按钮实际点击发奖',()=>{
  const g=setup(),drop=g.create([0,0,.4,.6]),times=[2000,12000,340/15*1000];let elapsed=0;
  assert.equal(drop.collect(0),false);
  for(let i=0;i<3;i++){
    g.advance(drop,times[i]-elapsed+1);elapsed=times[i]+1;
    const buttons=g.live('button');assert.equal(buttons.length,1);assert.match(buttons[0].attributes['aria-label'],/拾取/);
    buttons[0].onclick();assert.equal(g.live('button').length,0);assert.equal(drop.summary().items.length,i+1);
  }
  same(drop.summary().items.map(x=>x.id),[15,8,21]);assert.equal(g.s().exp,5);assert.equal(g.s().goldPoint,102);assert.equal(g.s().props[21],1);
  assert.equal(g.saved().props[21],1);
});

test('自定义呈现器接管悬浮卡：不建 DOM 按钮，显示/点击/隐藏都转发',()=>{
  const g=setup(), calls={show:[],hide:0,close:0}; let pick=null;
  const presenter={
    show(reward,fn){calls.show.push(reward);pick=fn;},
    hide(){calls.hide++;},
    close(){calls.close++;}
  };
  const drop=g.c.BattleDrops.create({root:g.root,random:()=>0,presenter});
  g.advance(drop,2000);
  assert.equal(g.live('button').length,0,'有呈现器时不能再建旧 DOM 按钮');
  assert.equal(calls.show.length,1);
  assert.equal(calls.show[0].id,15);
  pick();
  assert.equal(drop.summary().items.length,1);
  assert.equal(g.s().exp,5);
  drop.skip();
  assert.ok(calls.hide>0,'隐藏要转发给呈现器');
  assert.equal(calls.close,1);
  assert.equal(g.live('button').length,0);
});

test('拾取战斗掉落会计入每日任务的 pickup 计数',()=>{
  const g=setup(),drop=g.create([0,.4,.4,.4]);
  g.c.State.questStatus();   // 先建好当天计数器
  assert.equal(g.s().dailyCounters.pickup,0);
  g.advance(drop,2000);g.live('button')[0].onclick();
  assert.equal(g.s().dailyCounters.pickup,1,'点一次算一次');
  drop.skip();               // 跳过补齐剩下的两枚
  assert.equal(g.s().dailyCounters.pickup,3,'补领的也要计数');
  assert.equal(g.saved().dailyCounters.pickup,3);
});

test('约2秒未点击消失不发奖，过期的旧按钮也不能补领',()=>{
  const g=setup(),drop=g.create();g.advance(drop,2000);const old=g.live('button')[0];
  g.advance(drop,2100);assert.equal(g.live('button').length,0);assert.equal(drop.collect(0),false);old.onclick();
  assert.equal(drop.summary().items.length,0);assert.equal(g.s().exp,0);
  g.advance(drop,7901);assert.equal(g.live('button').length,1);assert.equal(drop.collect(1),true);assert.equal(g.s().exp,5);
});

test('重复点击、错误序号与过时按钮不重复发奖，提示会清理',()=>{
  const g=setup(),drop=g.create([0,.4,.4,.4]);g.advance(drop,2000);const click=g.live('button')[0].onclick;
  assert.equal(drop.collect(1),false);click();click();assert.equal(drop.collect(0),false);assert.equal(g.s().goldPoint,102);
  assert.equal(drop.summary().items.length,1);assert.equal(g.live('div').length,1);
  g.advance(drop,1701);assert.equal(g.live('div').length,0);
  const snapshot=drop.summary();snapshot.items[0].count=999;assert.equal(drop.summary().items[0].count,2);
});

test('联机拾取等服务端确认后才亮「获得…」提示，战果汇总也采用服务端奖品',async()=>{
  const g=setup();let finish=null;
  const drop=g.c.BattleDrops.create({root:g.root,random:()=>0,onCollect:()=>new Promise(resolve=>{finish=resolve;})});
  g.advance(drop,2000);g.live('button')[0].onclick();
  await Promise.resolve();
  assert.equal(g.live('div').length,0,'服务端确认前不提示');
  finish({prize:{id:26,name:'蓝色碎片',count:7}});
  await new Promise(resolve=>setImmediate(resolve));
  const tips=g.live('div');
  assert.equal(tips.length,1,'确认后亮一条「获得…」');
  assert.equal(tips[0].textContent,'获得蓝色碎片 ×7');
  same(drop.summary().items,[{id:26,name:'蓝色碎片',count:7}]);
});

test('跳过补齐包括过期和未出现的3奖，已点奖不重复且重复跳过无效',()=>{
  const g=setup(),drop=g.create([0,.4,.6,.72]);
  g.advance(drop,4200);assert.equal(drop.summary().items.length,0); // First gold pickup missed.
  g.advance(drop,7801);assert.equal(drop.collect(1),true);assert.equal(g.s().props[21],1);
  drop.skip();
  const skipped=drop.summary().items;
  assert.equal(skipped.length,3,'跳过要补齐三份');
  assert.ok(skipped.every((x)=>[1,2,8,15,21,22,24,25,26,45,46].includes(x.id)),'补齐项来自掉落池');
  assert.equal(g.s().goldPoint,102);
  const counted={}; for(const x of skipped) counted[x.id]=(counted[x.id]||0)+x.count;
  for(const id of Object.keys(counted)) if(id!=='8' && id!=='15') assert.equal(g.s().props[id],counted[id],'补齐项都要入账：'+id);
  assert.equal(g.live().length,0);
  const saved=JSON.stringify(g.saved());drop.skip();g.advance(drop,100000);assert.equal(JSON.stringify(g.saved()),saved);assert.equal(drop.summary().items.length,3);
});

test('自然close或取消只保留已点击奖励，绝不补未领取奖励',()=>{
  for(const collected of [false,true]){
    const g=setup(),drop=g.create([0,.4,.4,.4]);g.advance(drop,2000);
    if(collected)drop.collect(0);
    drop.close();drop.skip();g.advance(drop,50000);assert.equal(drop.collect(1),false);
    assert.equal(g.s().goldPoint,collected?102:100);assert.equal(drop.summary().items.length,collected?1:0);assert.equal(g.live().length,0);
  }
});

test('换档和重载后旧战斗不能把掉落发给新玩家，也不能继续改旧玩家',()=>{
  for(const action of ['new','load']){
    const g=setup(),drop=g.create([0,.4,.56,.68]),owner=g.s();g.advance(drop,2000);
    if(action==='new')g.c.State.newGame('新玩家');else g.c.State.load();
    const next=g.s(),before=JSON.stringify(next);assert.notEqual(next,owner);
    assert.equal(drop.collect(0),false);drop.skip();assert.equal(drop.summary().items.length,0);
    assert.equal(JSON.stringify(next),before);assert.equal(owner.goldPoint,100);assert.equal(g.live().length,0);
  }
});

test('经验掉落走真实升级，跳过3次累计15经验且汇总属性成长与武技三选一',()=>{
  const g=setup();g.s().exp=18;g.c.State.save();const drop=g.create();
  drop.skip();assert.equal(g.s().level,2);assert.equal(g.s().exp,13);
  const summary=drop.summary();assert.equal(summary.items.length,3);assert.equal(summary.ups.length,1);assert.equal(summary.ups[0].level,2);
  // 2 级是武技等级：发一组「三选一」候选（还没学会），玩家在弹窗里选
  assert.ok(summary.ups[0].wsChoice >= 1 && summary.ups[0].wsChoice <= 3, '有三选一候选');
  assert.equal(summary.ups[0].reward, null, '不再自动领悟');
  assert.equal(g.c.State.pendingWS(), 1);
  const choices = g.c.State.currentWSChoices();
  assert.equal(choices.length, summary.ups[0].wsChoice);
  assert.ok(choices.every((c) => ['weapon','skill'].includes(c.kind) && c.name));
  assert.equal(g.c.State.chooseWS(choices[0].kind, choices[0].id).ok, true);
  assert.equal(g.c.State.pendingWS(), 0);
  // 每级 4 个点位：3 点属性 + 生命 5。第 3 点由系统分配（autoPoint 已进属性）。
  const u = summary.ups[0];
  assert.equal(u.power + u.agility + u.speed + u.hp / 5 + (u.autoPoint ? 1 : 0), 4);
  assert.equal(g.saved().level,2);assert.equal(g.saved().exp,13);drop.skip();assert.equal(g.s().exp,13);
});

test('无DOM仍可按时领取与跳过，暂停和非法dt不提前结算',()=>{
  const g=setup(),drop=g.create([0,.4,.4,.4],false);
  for(const dt of [0,-100,NaN,'bad'])drop.tick(dt);assert.equal(drop.collect(0),false);
  drop.tick(999999);assert.equal(drop.collect(0),false); // A suspended frame is capped to 100ms.
  g.advance(drop,1900);assert.equal(drop.collect(0),true);drop.skip();assert.equal(g.s().goldPoint,106);assert.equal(g.nodes.length,0);
});

test('天梯战用专属掉落表：飘出来的是属性碎片与恶魔果实种子',()=>{
  const g=setup();
  // 全 0 的随机源必中每条掉落的第一项：天梯表第一条就是属性碎片（id 51）
  const drop=g.create([0,0,0,0],true,'rank');
  g.advance(drop,2100);
  const card=g.live('button')[0];
  assert.match(card.innerHTML,/请点确定/,'天梯拾取卡文案是「请点确定」');
  assert.match(card.className,/rank/,'天梯拾取卡用 rank 尺寸');
  assert.equal(drop.collect(0),true);
  assert.equal(g.s().props[51],1,'点一下拿到属性碎片');
  drop.skip();assert.equal(g.s().props[51],3,'跳过会补领剩下两帧（都是碎片）');
  const afterRank=g.s().props[51];
  // 普通战斗不会掉属性碎片
  const plain=g.create([0,0,0,0],true,'challenge');
  g.advance(plain,2100);plain.collect(0);plain.skip();
  assert.equal(g.s().props[51],afterRank,'普通战斗不掉属性碎片');
  assert.equal(g.c.BattleDrops.poolFor('rank').some(p=>p.id===51),true);
  assert.equal(g.c.BattleDrops.poolFor().some(p=>p.id===51),false);
  assert.equal(g.c.BattleDrops.poolFor('rank').some(p=>p.id===46),true,'天梯也掉恶魔果实种子');
  /* 50 级以上天梯才追加黑凤凰/黑圣熊碎片：低等级池原样，50 级池尾两项是碎片。 */
  assert.equal(g.c.BattleDrops.poolFor('rank',49).some(p=>[77,78].includes(p.id)),false,'49 级天梯不刷黑装碎片');
  assert.equal(g.c.BattleDrops.poolFor('rank',50).some(p=>p.id===77),true,'50 级天梯池含黑凤凰碎片');
  assert.equal(g.c.BattleDrops.poolFor('rank',50).some(p=>p.id===78),true,'50 级天梯池含黑圣熊碎片');
  const shardPool=g.c.BattleDrops.poolFor('rank',50);
  assert.equal(shardPool.find(p=>p.id===77).weight,0.01,'黑凤凰碎片权重 0.01（两碎片每格合计约 0.02%）');
  assert.equal(shardPool.find(p=>p.id===78).weight,0.01,'黑圣熊碎片权重 0.01（两碎片每格合计约 0.02%）');
  /* 属性碎片单格 1%；权重按其余条目反算，50 级加黑装碎片后仍约 1%。 */
  const ladderBase=g.c.BattleDrops.ladderPool;
  const ladderTotal=ladderBase.reduce((n,p)=>n+Number(p.weight||0),0);
  const ladderRate=ladderBase.find(p=>p.id===51).weight/ladderTotal;
  assert.ok(Math.abs(ladderRate-0.01)<0.0001,
    '属性碎片每卡概率应为 1%（实际 '+(ladderRate*100).toFixed(3)+'%）');
  const shardTotal=shardPool.reduce((n,p)=>n+Number(p.weight||0),0);
  assert.ok(Math.abs(shardPool.find(p=>p.id===51).weight/shardTotal-0.01)<0.0001,
    '50 级池加黑装碎片后属性碎片仍约 1%');
  const top=g.c.BattleDrops.plan(()=>0.999999,'rank',{level:50});
  same(top.map(x=>x.id),[78,78,78],'随机数落在池尾时三格都能刷出黑圣熊碎片');
  const lowTop=g.c.BattleDrops.plan(()=>0.999999,'rank',{level:49});
  same(lowTop.map(x=>x.id),[26,26,26],'49 级仍落在原天梯池尾（蓝色碎片）');
});

test('45 级后关卡战斗飘物池加入 1~2 级宝石，单格约 0.1%、一场约 0.3%',()=>{
  const g=setup();
  assert.equal(g.c.BattleDrops.poolFor('stage',44).some(p=>[101,102].includes(p.id)),false,'44 级不刷宝石');
  const pool=g.c.BattleDrops.poolFor('stage',45);
  assert.equal(pool.some(p=>p.id===101),true,'45 级关卡池含一级宝石');
  assert.equal(pool.some(p=>p.id===102),true,'45 级关卡池含二级宝石');
  assert.equal(g.c.BattleDrops.poolFor('challenge',45).some(p=>[101,102].includes(p.id)),false,'随机挑战不带关卡宝石');
  const total=pool.reduce((n,p)=>n+Number(p.weight||0),0);
  const gem=pool.filter(p=>[101,102].includes(p.id)).reduce((n,p)=>n+Number(p.weight||0),0);
  const battleRate=1-Math.pow(1-gem/total,3);
  assert.ok(Math.abs(battleRate-0.003)<1e-6,
    '一场三格合计应约 0.3%（实际 '+(battleRate*100).toFixed(3)+'%）');
  const top=g.c.BattleDrops.plan(()=>0.999999,'stage',{level:45});
  assert.ok(top.every(x=>[101,102].includes(x.id)),'池尾应能抽到宝石');
});

test('天使/恶魔果实种子权重减半：普通池 3→1.5 / 1.5→0.75，天梯池 15→7.5',()=>{
  const g=setup();
  assert.equal(g.c.BattleDrops.pool.find(p=>p.id===45).weight,1.5,'普通战斗天使果实种子 3 → 1.5');
  assert.equal(g.c.BattleDrops.pool.find(p=>p.id===46).weight,0.75,'普通战斗恶魔果实种子 1.5 → 0.75');
  assert.equal(g.c.BattleDrops.ladderPool.find(p=>p.id===46).weight,7.5,'天梯赛恶魔果实种子 15 → 7.5');
  assert.equal(g.c.BattleDrops.ladderPool.some(p=>p.id===45),false,'天梯池没有天使果实种子');
});

test('10 个属性碎片 + 50 金松果随机合成一个转化丸',()=>{
  const g=setup(),s=g.s();
  assert.equal(g.c.State.composeConvertPill().ok,false,'碎片不够不能合成');
  s.props[51]=10;s.goldPoint=200;
  const r=g.c.State.composeConvertPill();
  assert.equal(r.ok,true);
  assert.ok([10,11,12].includes(r.prop),'产出的应是力量/敏捷/速度转化丸之一');
  assert.equal(s.props[51],0,'消耗 10 个碎片');
  assert.equal(s.goldPoint,150,'消耗 50 金松果');
  assert.equal(s.props[r.prop],1,'转化丸进背包');
  assert.equal(g.c.State.composeConvertPill().ok,false,'碎片用完后不能再合');
});

test('蓝色碎片小幅降期望：除碎片竞技场外都吃同一个系数，白/绿不动',()=>{
  const g=setup(),mul=g.c.GData.BLUE_SHARD_DROP_MUL;
  assert.ok(mul>0&&mul<1,'系数应当是「小幅下调」：'+mul);
  // ① 两个拾取池：只有蓝色碎片（26）按系数缩，白/绿与其它掉落原样
  const blue=(pool)=>pool.find(p=>p.id===26).weight;
  assert.equal(blue(g.c.BattleDrops.pool),1*mul,'普通战斗拾取池的蓝碎片权重');
  assert.equal(blue(g.c.BattleDrops.ladderPool),6*mul,'天梯赛拾取池的蓝碎片权重');
  assert.equal(g.c.BattleDrops.pool.find(p=>p.id===24).weight,5,'白色碎片不变');
  assert.equal(g.c.BattleDrops.pool.find(p=>p.id===25).weight,3,'绿色碎片不变');
  // ② 常驻挑战关卡：熊猫关（基础就是蓝）复摇失败就这次不给；仙鹤关的绿碎片不受影响
  const seq=(c,values)=>vm.runInContext('Math.random=(function(){const q='+JSON.stringify(values)+';let i=0;'+
    'return function(){return i<q.length?q[i++]:0.5;};})()',c);
  const stage=(stageId,values)=>{
    const s=g.c.State.state();s.level=70;s.props={};
    for(let i=1;i<=36;i++)s.stages[i]={npcIndex:3,passed:true};
    s.stageRuns={};s.stageRuns[stageId]={attempt:7,npcIndex:3};
    seq(g.c,values);
    const r=g.c.State.finishStageBattle(stageId,7,true,1);
    return r.drop;
  };
  assert.equal(stage(13,[0.1,0.5]).id,26,'熊猫关：蓝碎片复摇命中 → 照常掉');
  assert.equal(stage(13,[0.1,0.99]),null,'熊猫关：复摇没中 → 这次不掉（基础本来就只有蓝）');
  assert.equal(stage(7,[0.1,0.99]).id,25,'仙鹤★1：绿碎片掉落完全不受蓝碎片系数影响');
  // ③ 挑战塔过关的那一处也必须用同一个系数（塔模块在这里不加载，改查源码常量）
  const src=(f)=>fs.readFileSync(path.join(project,f),'utf8');
  assert.match(src('js/state.js'),/BLUE_SHARD_DROP_MUL/,'关卡掉落要用共享系数');
  assert.match(src('js/tower.js'),/BLUE_SHARD_DROP_MUL/,'挑战塔过关要用共享系数');
});

test('按跳过键只收 2/3（随机抹掉一项）；程序化收尾 / 录像仍按原版补齐三份',()=>{
  /* 用户口径 2026-10：用**跳过键**跳过战斗播放时只能固定收 2/3，
   * 具体实现＝随机抹掉一包三项里的一项（`skip(true)`）。 */
  // ① 抹掉哪一项由随机流决定：这里第 5 个随机数 = 0 → 抹掉第 1 项（经验 15，这一包是 [15,8,21]）。
  const g=setup(),drop=g.create([0,0,.4,.6,0]);
  drop.skip(true);
  const sum=drop.summary();
  same(sum.items.map(x=>x.id),[8,21]);
  assert.equal(sum.lost&&sum.lost.id,15,'结算要能说出少收了哪一项');
  assert.equal(g.s().exp,0,'被抹掉的那份经验不发');
  assert.equal(g.s().goldPoint,102,'剩下两份照常入账');
  // ② 换个随机数 → 抹掉的是另一项（≈1 → 第 3 项 21），说明确实是「随机一项」。
  const g2=setup(),drop2=g2.create([0,0,.4,.6,0.999999]);
  drop2.skip(true);
  same(drop2.summary().items.map(x=>x.id),[15,8]);
  assert.equal(drop2.summary().lost.id,21);
  // ③ 不传 / 传 false ＝ 原版口径（战斗自然收尾、录像回放）：三份全发、lost 为 null。
  const g3=setup(),plain=g3.create([0,0,.4,.6]);
  plain.skip();
  same(plain.summary().items.map(x=>x.id),[15,8,21]);
  assert.equal(plain.summary().lost,null);
  const g4=setup(),prog=g4.create([0,0,.4,.6]);
  prog.skip(false);
  assert.equal(prog.summary().items.length,3);
  assert.equal(prog.summary().lost,null);
  // ④ trimOne 的边界：一项/空清单不会被抹成负数。
  assert.deepEqual(g4.c.BattleDrops.trimOne([{id:1}]).list,[{id:1}]);
  assert.equal(g4.c.BattleDrops.trimOne([]).lost,null);
});

test('先手动拾取再按跳过：只从剩余里补到 2 件，不重复已拾取项、也不额外补两件',()=>{
  /* 用户口径 2026-10：一场的 3 件掉落是预先固定的；捡了 1 件再跳过时，
   * 只能在**没捡的**里面补 1 件（整场 2/3），剩下那件随机丢弃。 */
  const g=setup(),drop=g.create([0,0,.4,.6,.999999]);
  g.advance(drop,2100);
  assert.equal(drop.collect(0),true,'先手动拾取经验');
  assert.equal(g.s().exp,5);
  drop.skip(true);
  same(drop.summary().items.map(x=>x.id),[15,8]);
  assert.equal(drop.summary().items.length,2,'已捡 1 + 补 1，不能变成 3');
  assert.equal(drop.summary().lost.id,21,'随机丢掉的必须是还没捡的那一件');
  assert.equal(g.s().goldPoint,102);
  assert.equal(g.s().props[21],undefined);
  const saved=JSON.stringify(g.saved());
  drop.skip(true);
  assert.equal(JSON.stringify(g.saved()),saved,'重复跳过不再发奖');
  assert.equal(drop.summary().items.length,2);
});

test('战中大小体力药剂掉率再砍一半：权重 5→2.5 / 1→0.5，且小数权重照常摇号',()=>{
  /* 2026-10 用户口径「继续中幅减小」：在上一版基础上再减半。权重是相对值
   * （`plan()` 按权重和摇号），只改这两个数就等于把单卡概率再压一半；
   * 这里直接钉住权重，顺带确认没顺手动到别的条目（金松果 25 是代表性的一条）。 */
  const g=setup(),pool=g.c.BattleDrops.pool;
  assert.equal(pool.find(p=>p.id===1).weight,2.5,'小体力药剂 5 → 2.5');
  assert.equal(pool.find(p=>p.id===2).weight,0.5,'大体力药剂 1 → 0.5');
  assert.equal(pool.find(p=>p.id===8).weight,25,'其它条目不动');
  // 权重可以不是整数：全 0 的随机数落到第一项（经验），≈1 的落到队尾（蓝碎片），一条都不漏。
  assert.equal(g.c.BattleDrops.plan(()=>0)[0].id,15,'全 0 → 池首');
  assert.equal(g.c.BattleDrops.plan(()=>0.999999)[0].id,26,'≈1 → 池尾（小数权重不会漏掉最后一项）');
});

test('每个掉落项的拾取卡图标都在仓库里（prop SVG / PNG 至少一份）',()=>{
  /* 2026-11 用户报「联机竞技场悬浮奖励显示不出来」：拾取卡图标是动态拼出来的，
   * `check-asset-paths` 只认字面量路径，扫不到这里；联机包曾只留了 draw-15，
   * 结果金松果 / 卷轴 / 药剂的卡片都是空图。现在统一走 `propIconSrc`，逐项验文件。 */
  const g=setup();
  const ids=[...new Set([...g.c.BattleDrops.pool,...g.c.BattleDrops.ladderPool,...g.c.BattleDrops.poolFor('rank',50)].map(x=>x.id))];
  const missing=[];
  for(const id of ids){
    const base=path.join(project,'images/ui/icons/prop/prop-'+id);
    if(!fs.existsSync(base+'.svg') && !fs.existsSync(base+'.png')) missing.push('prop-'+id);
  }
  assert.deepEqual(missing,[],'拾取卡图标缺失：'+missing.join(', '));
});


(async()=>{let failed=0;for(const[name,run]of tests){try{await run();console.log('PASS',name);}catch(error){failed++;console.error('FAIL',name,error.stack);}}
console.log(`${tests.length-failed}/${tests.length} battle-drop tests passed`);process.exitCode=failed?1:0;})();
