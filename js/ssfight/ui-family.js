// 家族大殿。沿用村庄的时间轴、按钮反馈和 320 × 196 舞台。
(function () {
  'use strict';
  // The local server now has the basic family protocol; the client keeps the
  // in-memory exhibition by default. Opt in explicitly for API tests or use
  // ?family_api=1 on localhost for a local-server-backed preview.
  const previewing=()=>{
    const localHost=/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
    const localOptIn=localHost && /[?&]family_api=1(?:&|$)/.test(location.search);
    return !(window.__SSDZ_FAMILY_API__===true || localOptIn) || !(window.Online&&window.Online.ready);
  };
  const localLevel=()=>previewing() ? ((SfFamilyPreview.view().family||{}).level||0) : 0;
  function mount(view, wire, back, toast) {
    let local=previewing();
    let data, layer, busy=false, closed=false, page=0, search='', listPage=0, draft='';
    let clock, received;
    const brown='#692607', red='#af3213', green='#387014';
    const titles={home:'家族大殿',create:'创建家族',browse:'家族排行',pending:'我的申请',
      members:'家族成员',requests:'入族申请',quests:'家族任务',goods:'家族福利',
      logs:'家族动态',chat:'家族聊天',notice:'修改公告',find:'查找家族',manage:'成员管理',confirm:'请确认'};
    function svg(type,attrs,parent=layer) {
      const el=document.createElementNS('http://www.w3.org/2000/svg',type);
      for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
      parent.appendChild(el);
      return el;
    }
    function panel(x,y,width,height,fill='#fff2be') {
      svg('rect',{x,y,width,height,fill,rx:5,stroke:'#c57d2a','stroke-width':.8});
    }
    function label(x,y,value,size=10,width=300,color=brown,center=false,parent=layer) {
      const el=svg('text',{x,y,'font-size':size,'font-family':'Microsoft YaHei,sans-serif',
        'font-weight':800,fill:color,'text-anchor':center?'middle':'start','pointer-events':'none'},parent);
      el.textContent=value;
      if(el.getComputedTextLength()>width) {
        el.setAttribute('textLength',width);
        el.setAttribute('lengthAdjust','spacingAndGlyphs');
      }
      if(color==='white') {
        el.setAttribute('stroke','#771e08');
        el.setAttribute('stroke-width',size*.21);
        el.setAttribute('paint-order','stroke');
        el.setAttribute('stroke-linejoin','round');
      }
      return el;
    }
    function button(id,text,x,y,w,h,run) {
      const clip=view.attachChild('94024',1,'family-'+id);
      clip.g.setAttribute('data-family',id);
      clip.g.setAttribute('aria-label',text);
      clip.setExtraTransform('translate('+x+' '+y+') scale('+w/136+' '+h/54+')');
      const caption=svg('g',{transform:'scale('+136/w+' '+54/h+')'},clip.getContentHost());
      if(!SfFamilyType.draw(caption,text,w/2,h*.475,h*.54,w*.84))
        label(w/2,h*.68,text,h*.54,w*.84,'white',true,caption);
      const ink=caption.querySelector('path,text');
      const inkStroke=ink&&ink.getAttribute('stroke');
      // 换帧重建的键面插在内容末尾，会被盖住；每帧把字放回最上层。
      clip.__frameFix=()=>clip.getContentHost().appendChild(caption);
      clip.g.setAttribute('role','button');
      clip.g.setAttribute('tabindex','0');
      clip.g.addEventListener('keydown',e=>{
        if(e.key==='Enter'||e.key===' ') {e.preventDefault();e.stopPropagation();clip.g.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
      });
      wire(clip,()=>{if(!busy && !closed && clip.g.isConnected) run();},{hover:2});
      clip.g.addEventListener('mouseenter',()=>{if(ink&&inkStroke) ink.setAttribute('stroke','#28391c');});
      clip.g.addEventListener('mouseleave',()=>{if(ink&&inkStroke) ink.setAttribute('stroke',inkStroke);});
    }
    function nav(...items) {
      const gap=306/items.length;
      items.forEach(([id,title,fn],i)=> {
        const w=Math.min(67,gap-3);
        button(id,title,7+gap*i+(gap-w)/2,168,w,25,fn);
      });
    }
    function field(id,x,y,w,n,value='',hint='') {
      const fo=svg('foreignObject',{x,y,width:w,height:21,'pointer-events':'auto'});
      const input=document.createElement('input');
      input.style.cssText='pointer-events:auto;display:block;margin:0;box-sizing:border-box;width:100%;height:20px;padding:1px 5px;font:bold 11px Microsoft YaHei,sans-serif;color:#662400;background:#fff9df;border:1px solid #ba701c;border-radius:4px;user-select:text;outline:none';
      input.maxLength=n; input.value=value; input.placeholder=hint;
      input.dataset.field=id;
      input.setAttribute('aria-label',hint);
      input.addEventListener('focus',()=>{input.style.borderColor='#e0a63a';input.style.boxShadow='0 0 0 2px rgba(224,166,58,.28)';});
      input.addEventListener('blur',()=>{input.style.borderColor='#ba701c';input.style.boxShadow='none';});
      input.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(e.key==='Enter'&&!e.isComposing) {
          const action=id==='chat'?'send':id==='search'?'search':'submit';
          const btn=view.g.querySelector('[data-family="'+action+'"]'); if(btn) btn.dispatchEvent(new MouseEvent('click',{bubbles:true}));
        }
      });
      fo.appendChild(input);
      return ()=>input.value.trim();
    }
    function frame(key,title=titles[key]) {
      clearInterval(clock);
      view.detachAll();
      const cnt=view.g.querySelector('[data-count]'); if(cnt) cnt.remove();
      if(layer) layer.remove();
      layer=svg('g',{'data-family-page':key},view.getContentHost());
      if(!SfFamilyType.draw(layer,title,160,16,15,108)) label(160,22,title,16,108,'white',true);
      if(local) {
        const tab=svg('g',{class:'uc-pop','data-family':'preview',role:'button','aria-label':'本地预览设置',cursor:'pointer','pointer-events':'auto'});
        const pill=svg('rect',{x:9,y:7,width:45,height:17,rx:8,fill:'#8d4814',stroke:'#ffd77b'},tab);
        SfFamilyType.draw(tab,'本地预览',31.5,15.5,8.6,39,null,'#fff7c7');
        tab.setAttribute('tabindex','0');
        tab.addEventListener('keydown',e=>{
          if(!busy && (e.key==='Enter'||e.key===' ')) {e.preventDefault();options();}
        });
        tab.addEventListener('click',()=>{if(!busy) options();});
        if(window.SfUiFeedback) SfUiFeedback.bind(tab,{});
        tab.addEventListener('pointerenter',()=>pill.setAttribute('fill','#b25f18'));
        tab.addEventListener('pointerleave',()=>pill.setAttribute('fill','#8d4814'));
      }
      if(data&&data.family) label(local?57:12,19,'贡献 '+data.points,9,local?53:81);
    }
    function home() { show('home'); }
    const exit=['back','返回',home], village=['village','回村庄',back];
    const link=(key,title)=>[key,title,()=>show(key)];
    function confirm(msg,fn,cancel) {
      frame('confirm');
      label(160,103,msg,13,287,red,true);
      nav(['yes','确定',fn],['no','取消',cancel]);
    }
    function options() {
      frame('preview','本地预览');
      const apply=(role,level)=>{
        SfFamilyPreview.reset(role,level);
        page=listPage=0; search=draft='';refresh();
      };
      label(160,52,'选择身份或大殿等级，重新载入示例',11,282,brown,true);
      ['未入族','族长','副族长','护法','族员'].forEach((name,i)=>
        button('demoRole'+i,name,13+59*i,61,56,22,()=>apply(i-1,(data.family||{}).level||8)));
      [1,3,5,7,10].forEach((level,i)=>
        button('demoLevel'+level,'Lv'+level,13+59*i,96,56,22,()=>apply(data.family?data.role:0,level)));
      label(160,139,'仅在本次打开游戏时保留，不影响账号和背包',10,282,green,true);
      label(160,155,'返回村庄可检查对应等级的建筑',9,282,brown,true);
      nav(['reset','重置',()=>apply(0,8)],exit,village);
    }
    async function refresh(key='home',op,args={}) {
      if(busy || closed) return;
      busy=true;
      let message;
      try {
        if(op) {
          try {
            if(local) message=SfFamilyPreview.action(op,args);
            else if(op==='friend'){
              const result=await Online.post('/api/friends',{accountId:args.target});
              if(result.accepted||result.already) await Online.syncState();
              message=result.accepted?'已成功添加好友':result.already?'已经是好友':'已发送好友申请';
            } else {
              const result=await Online.post('/api/family',{op,rev:0,familyId:(data.family&&data.family.id),...args},{idem:true,preserveMirror:true});
              message=result.message;
            }
          } catch(e) {
            if(!closed) toast(e.message || '操作失败');
            return;
          }
          if(closed) return;
          if(op==='create'||op==='leave') {search=''; listPage=0;}
          if(op==='create'||op==='leave'||op==='chat') draft='';
        }
        const next=local?SfFamilyPreview.view(search,listPage):await Online.get('/api/family?search='+encodeURIComponent(search)+'&page='+listPage);
        if(closed) return;
        data=next; received=Date.now();
        if(!data.family && !['browse','pending'].includes(key)) key='browse';
        const keepPage=['buy','quest','accept','reject','cancel'].includes(op);
        show(key,keepPage ? Math.min(page,Math.max(0,Math.ceil(((data[key]||[]).length)/4)-1)) : 0);
        if(message&&op!=='defend'&&op!=='spar') toast(message);
        if(op==='buy') toast((local?'预览兑换成功 · ':'兑换成功 · ')+data.goods[args.target].name);
      } catch(e) {
        if(closed) return;
        if(local) throw e;
        local=true;
        data=SfFamilyPreview.view(); received=Date.now();
        show('home');
        toast('已切换到本地预览');
      } finally { busy=false; }
    }
    function hall(f) {
      if(data.event) button('war','家族战',238,4,65,23,()=>refresh('war'));
      const art=view.attachChild('94010',Math.ceil(f.level/2),'family-hall');
      art.stop();
      art.setExtraTransform('translate(64 120) scale(.23)');
      art.g.style.pointerEvents='none';
      panel(26,38,76,16,'#ffc64f');
      label(64,50,'Lv'+f.level+'  '+f.name,11,69,brown,true);
      const xp=f.level===10?100:f.xp%100;
      svg('rect',{x:20,y:122,width:88,height:11,rx:5.5,fill:'#79390f'});
      svg('rect',{x:21,y:123,width:86*xp/100,height:9,rx:4.5,fill:'#78bc28'});
      label(64,130.5,f.level===10?'已满级':xp+' / 100',8,76,'white',true);
      label(64,146,'编号 '+f.id+'  '+data.roles[data.role],9,105,brown,true);
      label(64,158,'成员 '+data.members.length+'/'+f.capacity,9,105,brown,true);
      panel(120,39,188,72);
      SfFamilyType.draw(layer,'家族公告',154,49,11,58,null,red);
      if(data.role<=1) button('notice','修改',263,41,39,16,()=>show('notice'));
      const chars=Array.from(f.notice||'族长还没有发布公告');
      for(let i=0;i<2;i++) label(128,70+i*13,chars.slice(i*15,i*15+15).join(''),10,171);
      label(128,102,'经验 '+f.xp+'   威望 '+f.fame,10,170,green);
      const admin=data.role<=1;
      button('logs','动态',admin?125:139,115,admin?54:62,20,()=>show('logs'));
      button('browse','排行',admin?187:226,115,admin?54:62,20,()=>{listPage=0;search='';refresh('browse');});
      if(data.role<=1) {
        button('requests','申请',249,115,54,20,()=>show('requests'));
        if(data.requests.length){
          const badge=svg('g',{'pointer-events':'none'},view.getContentHost());
          badge.setAttribute('data-count','');
          svg('circle',{cx:299,cy:117,r:6,fill:'#cd2813',stroke:'#ffed9e'},badge);
          label(299,120,data.requests.length,8,10,'white',true,badge);
        }
      }
      const leader=data.role===0;
      button('leave',leader?'解散家族':'退出家族',139,139,62,21,()=>{
        if(leader && data.members.length>1) return toast('请先转让族长职位');
        confirm(leader?'确定解散家族？':'退出家族会清空贡献，确定退出？',()=>refresh('home','leave',{dissolve:leader}),home);
      });
      button('reload','刷新',226,139,62,21,()=>refresh());
      nav(link('members','成员'),link('quests','任务'),link('goods','福利'),link('chat','聊天'),village);
    }
    function manage(row) {
      frame('manage',data.role?'成员详情':titles.manage);
      panel(19,44,282,data.role?92:52);
      label(160,data.role?74:65,row.name+'  Lv'+row.level,14,260,red,true);
      label(160,data.role?97:84,'当前职位  '+data.roles[row.role]+'     家族贡献  '+row.points,10,260,brown,true);
      let column=0;
      if(!data.role) data.roles.forEach((r,i)=>{
        if(i===row.role) return;
        button('role'+i,i?'任命'+r:'转让族长',25+column++*95,112,80,27,()=>
          confirm('确定将 '+row.name+' 任命为'+r+'？',()=>refresh('members','role',{target:row.id,role:i}),()=>manage(row)));
      });
      const left=((data.event&&data.event.spar.find(m=>m.id===row.id))||{}).left;
      if(left!=null) label(160,data.role?119:154,'今日还可与该成员切磋 '+left+' 次',10,256,green,true);
      const actions=[];
      if(!data.role) actions.push(['kick','移出家族',()=>confirm('确定移出 '+row.name+'？',()=>refresh('members','kick',{target:row.id}),()=>manage(row))]);
      if(left) actions.push(['spar','切磋',()=>refresh('fights','spar',{target:row.id})]);
      actions.push(['friend','加好友',()=>refresh('members','friend',{target:row.id})]);
      nav(...actions,link('members','返回'));
    }
    const eventTitles={war:'家族战',boss:'BOSS入侵',road:'镖行天下',guard:'押镖',targets:'劫镖',raid:'劫镖',
      guardTeam:'参战成员',raidTeam:'参战成员',news:'镖行战报',rules:'规则',arena:'群英会',vote:'投票',votes:'投票记录',history:'历史战报',
      fights:'战报',defReports:'押镖战报',attReports:'劫镖战报',rounds:'战斗详情'};
    Object.assign(titles,eventTitles);
    const stamp=t=>new Date(t+28800000).toISOString().slice(5,16).replace('T',' ');
    const duration=ms=>[3600,60,1].map((n,i)=>String(Math.floor(Math.max(0,Math.ceil(ms/1000))/n)%(i?60:100)).padStart(2,'0')).join(':');
    function countdown(x,y,end,key,width,changeAt=end){
      const timer=label(x,y,'',10,width,red,true);
      function tick(){
        const left=end-data.event.now-(Date.now()-received);
        timer.textContent='剩余 '+duration(left);
        if(left<=end-changeAt&&!busy){ clearInterval(clock); refresh(key); }
      }
      clock=setInterval(tick,1000);
      tick();
    }
    function emblem(key,x,y,size){
      const g=svg('g',{transform:'translate('+x+' '+y+') scale('+size/80+')',
        stroke:'#692c0d','stroke-width':2.3,'stroke-linejoin':'round','stroke-linecap':'round','pointer-events':'none'});
      const path=(d,fill,stroke)=>svg('path',{d,fill,...(stroke?{stroke}:{})},g);
      const circle=(cx,cy,r,fill)=>svg('circle',{cx,cy,r,fill},g);
      svg('ellipse',{cx:0,cy:30,rx:33,ry:4,fill:'#da9a39',opacity:.48,stroke:'none'},g);
      if(key==='boss'){
        const host=layer,id=95001+(data.event.boss.id-184)%3;
        SfRender.loadExtra('tags-family-boss.json').then(()=>{
          if(closed||host!==layer)return;
          const clip=view.attachChild(String(id),1,'invasion');
          clip.stop();
          SfUiMain.toolkit.freezeDescendants(clip);
          clip.g.style.pointerEvents='none';
          const b=clip.g.getBBox(),k=size/Math.max(1,b.width,1.1*b.height);
          clip.setExtraTransform('translate('+x+' '+(y+size*.38)+') scale('+k+') translate('+(-b.x-b.width/2)+' '+(-b.y-b.height)+')');
        }).catch(()=>{if(!closed&&host===layer)label(x,y,data.event.boss.name,11,size,red,true);});
      }else if(key==='road'){
        path('M-28 7L-25 -35M-25 -32Q-12 -37 4 -31L-3 -25L2 -18Q-11 -22 -26 -17Z','#ea4320');
        circle(-25,-36,2,'#ffda41');
        path('M-19 -27L-8 -28L-14 -23Z','#ffdb36','#ffda43');
        path('M-17 9L-15 -8Q-3 -22 13 -14L24 -4L24 10Z','#b75620');
        path('M-17 0Q-17 -16 2 -16Q23 -16 24 0Z','#ffb92c');
        path('M-9 8L-7 -14L-2 -15L-3 9M10 8L9 -15L14 -13L16 8','#fff19a');
        path('M-34 5L25 5L38 1L38 6L24 12L-31 14Z','#e78a2b');
        path('M-3 -2L5 -2L5 5L-3 5Z','#ffce35');
        for(const cx of [-20,15]){
          circle(cx,19,11,'#884120');circle(cx,19,7,'#ffc44a');
          path('M'+cx+' 12v14m-7 -7h14','none');circle(cx,19,3,'#ffdb75');
        }
      }else{
        path('M-9 3L-29 24L-19 23L-17 32L0 9L17 32L19 23L29 24L9 3Z','#dd3519');
        path('M-17 -24Q-44 -30 -26 -8L-12 1L12 1L26 -8Q44 -30 17 -24Z','#ffba18');
        path('M-4 2L-7 18L-15 21L-15 26H15V21L7 18L4 2Z','#ffb512');
        path('M-21 -28H21Q19 4 0 10Q-19 4 -21 -28Z','#ffcd27');
        path('M-13 -24Q-12 -11 -7 -6L-10 -24Z','#fff49c','#fff49c');
        path('M-22 -31H22V-25H-22Z','#ffed70');
        path('M0 -22L3 -15L10 -14L5 -9L6 -2L0 -6L-6 -2L-5 -9L-10 -14L-3 -15Z','#f15212','#9f3e0a');
        path('M-18 25H18L20 31H-20Z','#a74a1c');
      }
    }
    // The HD escort scene uses a pine forest and a sunlit road.
    function forest(){
      const g=svg('g',{transform:'translate(16 43)','pointer-events':'none'});
      svg('rect',{width:106,height:112,rx:5,fill:'#315839'},g);
      svg('path',{d:'M4 7H102V86H4Z',fill:'#76ba59'},g);
      const pine='M0 0L-11 22L-5 21L-16 38L-8 36L-22 56L-12 53L-25 69L-2 63V84H3V63L24 69L11 52L20 55L8 36L15 38L5 20L11 22Z';
      for(const [x,y,k,fill] of [[41,16,.73,'#40884d'],[66,8,.88,'#2f7a46'],[25,1,1,'#135039'],[81,1,1,'#135039']])
        svg('path',{d:pine,fill,transform:'translate('+x+' '+y+') scale('+k+')'},g);
      svg('path',{d:'M2 78Q60 69 104 79V103H2Z',fill:'#d59949'},g);
      svg('path',{d:'M2 86Q65 79 104 86V97Q54 93 2 99Z',fill:'#ffd379'},g);
      svg('path',{d:'M2 82L11 98L10 88L19 101Q55 94 88 101L97 87L95 97L104 87V107H2Z',fill:'#164f2b'},g);
      svg('path',{d:'M49 4H67L31 81H10Z',fill:'#fff590',opacity:.16},g);
      emblem('road',68,103,76);
    }
    function eventPage(key,p){
      const e=data.event,a=e.arena,b=e.boss,cal=e.cal,r=e.reward;
      const backWar=['back','返回',()=>show('war')],backRoad=['back','返回',()=>show('road')],backArena=['back','返回',()=>show('arena')];
      const reload=['reload','刷新',()=>refresh(key)];
      const fast=mode=>local?[['fast','快进',()=>{
        try{SfFamilyPreview.advance(mode,key);refresh(key);}catch(err){toast(err.message);}
      }]]:[];
      const mid=(y,msg,color=brown,sz=11)=>label(160,y,msg,sz,278,color,true);
      const side=(y,msg,color=brown,sz=11)=>label(211,y,msg,sz,177,color,true);
      const go=(id,title,op,to)=>[id,title,()=>refresh(to,op)];
      const leader=data.role===0;
      if(key==='war'){
        const status=[b.hp?b.name:'已击退',e.convoy?(e.convoy.done?'已送达':'押镖中'):cal.dispatch?'可发镖':'周三、周五',
          a.champion?'本期已结束':cal.dom<=2?(a.joined?'已报名':'报名中'):a.candidates.length?'第 '+(a.round+1)+' 轮':'无人报名'];
        ['boss','road','arena'].forEach((id,i)=>{
          const x=61+i*99;
          panel(x-46,39,92,120,i===1?'#ffe69a':'#fff2be');
          emblem(id,x,78,68);
          label(x,122,status[i],10,84,i===0?red:green,true);
          button(id,eventTitles[id],x-41,128,82,25,()=>refresh(id));
        });
        return nav(link('fights','战报'),reload,exit);
      }
      if(key==='boss'){
        panel(13,39,294,120);
        emblem(key,66,97,100);
        side(60,b.name+'（精英）',red,14);
        svg('rect',{x:132,y:71,width:158,height:14,rx:7,fill:'#70260c'});
        svg('rect',{x:133,y:72,width:156*b.hp/b.max,height:12,rx:6,fill:'#ed4623'});
        label(211,81.5,b.hp+' / '+b.max,10,146,'white',true);
        side(106,'我的伤害  '+b.damage);
        side(128,b.hp?(b.damage?'已参战，可继续防守':'守护家族，击退入侵者！'):'已成功击退，下轮即将开启',green,10);
        countdown(211,146,b.end,key,170);
        return nav(...(b.hp?[go('defend','参战','defend',key)]:[]),link('fights','战报'),reload,...fast('boss'),backWar);
      }
      if(key==='road'){
        panel(13,39,294,120);
        emblem(key,65,93,86);
        side(59,'周三、周五  ·  镖行天下',red,12);
        side(81,'完美押镖奖励',green);
        side(98,'威望 +'+r.fame+'　经验 +'+r.xp+'　贡献 +'+r.points,brown,10);
        side(120,'押镖　'+(e.convoy?(e.convoy.done?'已送达':'运送中'):'09:00 — 22:00'));
        side(140,'劫镖　'+(e.raid?(e.raid.done?'已结束':'集结中'):'09:30 — 23:50'));
        label(65,146,stamp(e.now),9,95,green,true);
        return nav(link('guard','押镖'),link(e.raid?'raid':'targets','劫镖'),link('rules','规则'),link('news','战报'),backWar);
      }
      if(key==='rules'){
        panel(13,39,294,120);
        ['每周三、周五，族长各可发起一次押镖和劫镖。',
          '押镖持续两小时，前半小时可加入，期间不能被劫。',
          '劫镖集结十分钟，结束时双方依次出战，胜者留场。',
          '族长、副族长和护法自动参战，其他族员可自行加入。',
          '守住镖车可获全额奖励，失守会减少押镖收益。'
        ].forEach((v,i)=>label(23,58+i*22,v,10,274,i===0?red:brown));
        return nav(backRoad);
      }
      if(key==='guard'||key==='raid'){
        const guard=key==='guard',m=guard?e.convoy:e.raid,actions=[];
        panel(13,39,294,120);
        if(!m){
          emblem('road',64,102,85);
          side(64,'今日还未发镖',red,13);
          side(91,cal.dispatch?(leader?'可立即发起押镖':'等待族长发起押镖'):'周三、周五 09:00 — 22:00');
          side(116,'全程 120 分钟，前 30 分钟可加入',green,10);
          side(139,'族长、副族长和护法自动参战',brown,10);
          if(leader&&cal.dispatch)actions.push(go('convoy','发起押镖','convoy',key));
        }else{
          const open=!m.done&&(!guard||e.now<m.start+1800000);
          forest();
          side(58,guard?m.name+' 的镖车':'劫镖目标 · '+m.targetName,red,13);
          const line=guard?'失守 '+m.loss+' 次':m.win?'劫镖成功':'劫镖失败';
          if(m.done)side(80,(guard?'已送达 · ':'')+line,green);
          else countdown(211,80,m.end,key,170,guard&&open?m.start+1800000:m.end);
          side(100,'参战 '+m.team.length+' 人　'+(m.inTeam?'已参战':open?'可加入':'未参战')+(guard&&!m.done?'　'+line:''),green,10);
          side(119,m.team.slice(0,4).join('、')+(m.team.length>4?' 等':''),brown,10);
          side(143,m.done?'结算结果请查看战报':guard?'加入截止 '+stamp(m.start+1800000):'集结结束后自动开战',brown,10);
          if(open&&!m.inTeam)actions.push(go('join','加入',key,key));
          actions.push(link(guard?'guardTeam':'raidTeam','成员'));
          if(!m.done)actions.push(...fast('road'));
        }
        return nav(...actions,link(guard?'defReports':'attReports','战报'),reload,backRoad);
      }
      if(key==='arena'){
        const index=a.candidates.findIndex(t=>t.id===data.family.id);
        const opponent=a.candidates[index^1],register=cal.dom<=2;
        panel(13,39,294,120);
        emblem(key,66,98,86);
        const playing=!register&&cal.minutes>=720&&cal.minutes<780;
        const phase=a.champion?'本届冠军':register?'报名中':!a.candidates.length?'无人报名':playing?'比赛中':'第 '+(a.round+1)+' 轮';
        side(59,a.month+'　'+phase,red,12);
        side(80,a.champion||(!a.joined?'本家族未报名':register?'本家族已报名':index<0?'本家族已淘汰':opponent?'对阵 '+opponent.name:'本轮轮空'),green,12);
        side(100,'每月 1、2 日由族长报名',brown,10);
        side(117,'3 日起每日 12:00 — 13:00 比赛',brown,10);
        side(137,'猜中冠军可领 200 金松果',red,10);
        label(66,147,stamp(e.now),9,98,green,true);
        const signup=register&&!a.joined&&leader?[go('enlist','报名','enlist',key)]:[];
        return nav(...signup,link('vote','投票'),link('history','历史'),...(a.champion||!a.candidates.length?[]:fast('arena')),backWar);
      }
      const tab=key==='news'||key==='defReports'||key==='attReports';
      const roster=key==='guardTeam'||key==='raidTeam';
      const lists={guardTeam:(e.convoy||{}).team,raidTeam:(e.raid||{}).team,targets:e.targets,vote:a.candidates,votes:a.votes,history:a.history,
        news:e.logs.filter(l=>['convoy','guard','rob'].includes(l.type)),
        defReports:e.logs.filter(l=>['convoy','guard'].includes(l.type)),attReports:e.logs.filter(l=>l.type==='rob')};
      const rows=lists[key]||e.logs;
      const empty={targets:cal.attack?'暂无可劫的镖车':'周三、周五 09:30 至 23:50 可劫镖',vote:'还没有家族报名',votes:'尚未参与竞猜',history:'尚未产生比赛结果'};
      function list(items,idx,turn,draw){
        if(!items.length)mid(102,empty[key]||'暂无战报');
        if(items.length>4){
          label(264,20,(idx+1)+'/'+Math.ceil(items.length/4),10,22,brown,true);
          if(idx)button('prev','上页',216,5,36,19,()=>turn(idx-1));
          if((idx+1)*4<items.length)button('next','下页',277,5,36,19,()=>turn(idx+1));
        }
        items.slice(idx*4,idx*4+4).forEach((row,i)=>{
          const y=38+i*31;
          panel(11,y,298,28,i%2?'#ffedae':'#fff6d3');
          draw(row,i,y);
        });
      }
      function details(row,idx=0){
        frame('rounds');
        list(row.rounds,idx,n=>details(row,n),(text,i,y)=>{
          label(19,y+18,'第 '+(idx*4+i+1)+' 场',10,48,red);
          label(70,y+18,text,10,230);
        });
        nav(['back','返回',()=>show(key,p)]);
      }
      list(rows,p,n=>show(key,n),(row,i,y)=>{
        const act=(id,text,fn)=>button(id+i,text,251,y+4,52,20,fn);
        if(roster){
          label(20,y+18,'第 '+(p*4+i+1)+' 位',10,58,red);
          label(81,y+18,row,11,210);
        }else if(key==='targets'){
          label(19,y+18,row.name+' Lv'+row.level+'　'+row.count+' 人护镖　'+stamp(row.end).slice(-5)+' 送达',10,225);
          if(leader)act('rob','劫镖',()=>refresh('raid','rob',{target:row.id}));
          else label(253,y+18,'族长发起',10,48,green);
        }else if(key==='vote'){
          label(20,y+18,row.name,11,140);
          const paused=cal.dom>=3&&cal.minutes>=720&&cal.minutes<780;
          if(a.champion||a.voted||paused)
            label(232,y+18,a.champion?'已结束':a.voted?((a.votes[0]||{}).target===row.id?'已投票':'本期已投'):'比赛中',10,64,green,true);
          else act('vote','投票',()=>confirm('本期仅限一票，支持 '+row.name+'？',()=>refresh('votes','vote',{target:row.id}),()=>show(key,p)));
        }else if(key==='votes'){
          label(20,y+18,stamp(row.time)+'　'+row.name+'　'+row.result,10,220);
          if(row.claimed)label(256,y+18,'已领取',10,46,green);
          else if(row.result==='猜中')act('prize','领奖',()=>refresh(key,'prize',{target:row.month}));
        }else{
          label(18,y+18,stamp(row.time),9,58,green);
          label(82,y+18,row.text,10,row.rounds.length?163:220);
          if(row.rounds.length)act('details','详情',()=>details(row));
        }
      });
      if(roster)return nav(['back','返回',()=>show(key==='guardTeam'?'guard':'raid')]);
      if(tab)return nav(link('defReports','押镖'),link('attReports','劫镖'),reload,backRoad);
      if(key==='targets')return nav(reload,backRoad);
      if(key==='vote')return nav(link('votes','投票记录'),reload,backArena);
      if(key==='votes')return nav(link('vote','投票'),backArena);
      if(key==='history')return nav(reload,backArena);
      return nav(reload,backWar);
    }
    function show(key,p=0) {
      const f=data.family;
      if(key==='home' && !f) key='browse';
      if(key==='pending' && f) key='home';
      if(key==='home'&&f) {search='';listPage=0;}
      frame(key,key==='browse' && search?'查找结果':titles[key]);
      page=p;
      if(key==='home') return hall(f);
      if(data.event && eventTitles[key]) return eventPage(key,p);
      if(key==='create'||key==='notice') {
        const create=key==='create';
        label(160,57,create?'创建条件  50 级 · 消耗 3000 金松果':f.name,12,285,red,true);
        let name;
        if(create) {
          SfFamilyType.draw(layer,'名称',30,85,11,25,null,brown);
          name=field('name',53,75,245,6,'','最多 6 个字');
        }
        const y=create?106:83;
        SfFamilyType.draw(layer,'公告',30,y+10,11,25,null,brown);
        const notice=field('notice',53,y,245,30,f&&f.notice,'最多 30 个字');
        label(160,y+38,create?(local?'预览创建不会扣除金松果':'名称最多 6 个字，公告最多 30 个字'):'全体族员和查找家族的玩家均可看到公告',9,280,green,true);
        return nav(['submit',create?'确认创建':'保存',()=>refresh('home',key,{name:typeof name==='function'?name():undefined,notice:notice()})],exit);
      }
      if(key==='find') {
        label(160,70,'按家族名称或编号查找',12,280,red,true);
        const query=field('search',30,86,260,20,search,'请输入名称或编号');
        label(160,128,'名称可以只输入一部分，留空查看全部家族',9,270,green,true);
        return nav(['search','查找',()=>{search=query();listPage=0;refresh('browse');}],link('browse','返回'));
      }
      const browse=key==='browse', chat=key==='chat', rows=browse?data.list:data[key];
      const count=4, idx=browse?listPage:page;
      const prev=idx>0, next=browse?data.more:rows.length>(idx+1)*count;
      function turn(by) {
        if(browse) {listPage+=by;refresh(key);}
        else show(key,idx+by);
      }
      if(prev||next) {
        label(264,20,browse?idx+1:(idx+1)+'/'+Math.ceil(rows.length/count),10,22,brown,true);
        if(prev) button('prev','上页',216,5,36,19,()=>turn(-1));
        if(next) button('next','下页',277,5,36,19,()=>turn(1));
      }
      const empty={pending:'还没有提交入族申请',requests:'暂无待审批的入族申请',chat:'还没有留言，和大家打个招呼吧',logs:'暂无家族动态'};
      if(!rows.length) label(160,97,browse?(search?'没有找到对应家族':'还没有家族，来创建第一个吧'):empty[key]||'暂无记录',12,280,brown,true);
      const pendingTimers=[];
      if(key==='pending'&&rows.length){
        clock=setInterval(()=>{
          const now=Date.now();
          for(const {end,node} of pendingTimers){
            if(end<=now&&!busy){clearInterval(clock);refresh(key);return;}
            node.textContent='剩余 '+duration(end-now);
          }
        },1000);
      }
      if(key==='quests') label(160,150,'完成任务可获得贡献，并增加家族经验和威望',9.5,285,green,true);
      const start=browse?0:p*count;
      rows.slice(start,start+count).forEach((row,i)=>{
        const y=38+i*(chat?24:31), target=row.id;
        panel(11,y,298,chat?22:28,i%2?'#ffedae':'#fff6d3');
        const act=(id,title,fn,x=255,w=49)=>button(id+i,title,x,y+4,w,20,fn);
        const line=(x,text,w,color=brown)=>label(x,y+18,text,10,w,color);
        if(browse) {
          const rank=idx*count+i+1;
          if(!search) {
            svg('circle',{cx:23,cy:y+14,r:9,fill:['#ffbf22','#d4dbea','#ed9e55'][rank-1]||'#ffe9a4',stroke:'#b26b1b'});
            label(23,y+17.5,rank,10,15,brown,true);
          }
          const x=search?17:35;
          label(x,y+12,row.name+'  Lv'+row.level+'   '+row.count+'/'+row.capacity,10,150-x,red);
          label(x,y+23,'#'+row.id+'  '+row.leader+'  ·  威望 '+row.fame,8,150-x);
          const words=Array.from(row.notice||'暂无公告');
          const len=f?15:10;
          const y0=words.length>len?y+12:y+18;
          label(154,y0,words.slice(0,len).join(''),9,f?149:94);
          if(words.length>len) label(154,y+23,words.slice(len,len*2).join('')+(words.length>len*2?'…':''),9,f?149:94);
          if(!f) {
            const applied=data.pending.some(a=>a.id===target);
            act('apply',applied?'撤回':'申请',()=>refresh(key,applied?'cancel':'apply',{target}));
          }
        } else if(key==='pending') {
          line(18,row.name+'   等待审批',121);
          const end=row.created+21600000;
          pendingTimers.push({end,node:line(149,'剩余 '+duration(end-Date.now()),98,green)});
          act('cancel','撤回',()=>refresh(key,'cancel',{target}));
        } else if(key==='members') {
          line(18,row.name+' Lv'+row.level,112,target===data.me?green:brown);
          SfFamilyType.draw(layer,data.roles[row.role],154,y+14,10,43,null,red);
          line(185,'贡献 '+row.points,65,green);
          if(target!==data.me) act(data.role?'details':'manage',data.role?'详情':'管理',()=>manage(row));
        } else if(key==='requests') {
          line(18,row.name+' Lv'+row.level,170);
          act('accept','同意',()=>refresh(key,'accept',{target}),196);
          act('reject','拒绝',()=>refresh(key,'reject',{target}));
        } else if(key==='quests') {
          line(18,row.name,99); line(125,row.count+'/'+row.goal,47); line(181,'贡献 +'+row.points,68,green);
          if(row.claimed||row.count<row.goal) line(263,row.claimed?'已领取':'未达成',43,red);
          else act('quest','领取',()=>refresh(key,'quest',{target:start+i}));
        } else if(key==='goods') {
          const icon='images/ui/icons/'+(row.group==='gear'?'gear/gear-':'prop/prop-')+row.id+(row.group==='gear'?'-classic':'')+'.svg';
          svg('image',{href:icon,x:14,y:y+3,width:22,height:22});
          line(38,row.name,74); line(117,'Lv'+row.level+(row.limit?' 月限 '+row.used+'/'+row.limit:''),71);
          line(190,row.cost+' 贡献',59,green);
          if(f.level<row.level || row.used>=row.limit || data.points<row.cost)
            line(254,f.level<row.level?'未解锁':row.used>=row.limit?'已兑完':'贡献不足',51,red);
          else act('buy','兑换',()=>confirm('使用 '+row.cost+' 贡献兑换'+row.name+'？',()=>refresh(key,'buy',{target:row.index}),()=>show(key,p)));
        } else {
          const date=new Date(row.created);
          label(17,y+(chat?15:18),date.toTimeString().slice(0,5),9,33,green);
          label(54,y+(chat?15:18),row.content,10,249);
        }
      });
      if(browse) {
        const reload=search?['clear','排行',()=>{search='';listPage=0;refresh(key);}]:['reload','刷新',()=>refresh(key)];
        return nav(...(f?[]:[link('create','创建'),link('pending','已申请')]),link('find','查找'),reload,f?exit:village);
      }
      if(chat) {
        const message=field('chat',13,138,294,20,draft,'说点什么吧，最多 20 个字');
        layer.querySelector('input').addEventListener('input',e=>{draft=e.target.value;});
        nav(['send','发送',()=>refresh(key,'chat',{text:message()})],['reload','刷新',()=>{page=0;refresh(key);}],exit);
      } else nav(['reload','刷新',()=>{page=0;refresh(key);}],exit);
    }
    frame('loading','家族大殿');
    label(160,101,'正在进入大殿…',12,280,brown,true);
    refresh();
    return ()=>{
      closed=true;
      clearInterval(clock);
      if(SfRender.queueExtraRelease) SfRender.queueExtraRelease('tags-family-boss.json',800);
    };
  }
  window.SfFamily={mount,previewing,localLevel};
})();
