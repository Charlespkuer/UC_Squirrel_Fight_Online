  function drawActor(ctx, box, options) {
    options = options || {};
    const player = options.player;
    const animate = !!options.anim;
    const forceLayers = options.forceLayers === true;
    const silhouetteFilter = options.silhouetteBlur ? 'grayscale(1) brightness(1.65) blur(7px)' : 'brightness(0)';
    const silhouetteAlpha = options.silhouetteBlur ? 0.18 : 0.23;
    const classicImage = animate || forceLayers ? null : portraitImage('classic');
    if (classicImage && classicImage.complete && classicImage.naturalWidth) {
      const k = Math.min(box.w/classicImage.width,box.h/classicImage.height);
      const w = classicImage.width*k,h=classicImage.height*k;
      const bob = options.still ? 0 : Math.sin(timer/370)*2;
      ctx.save();
      if(options.silhouette){ctx.filter=silhouetteFilter;ctx.globalAlpha=silhouetteAlpha;}
      ctx.drawImage(classicImage,box.x+(box.w-w)/2,box.y+box.h-h+bob,w,h);
      ctx.restore(); return;
    }
    const name = options.npc ? ({tl:'tl_rest',xh:'xh_rest',xm:'xm_rest'}[options.npc] || 'standby') : (animate ? options.anim : 'standby');
    const frames = Engine.anim(name); if(!frames)return;
    const sheets = options.npc ? ({tl:['tl'],xh:['xh1','xh2'],xm:['xm1','xm2']}[options.npc]) : (animate ? (options.sheets || ['SQ_01','SQ_02']) : ['SQ_01','SQ_02']);
    const frame = frames[options.still || !animate ? 0 : Math.floor(timer/90)%frames.length];

    let bounds = Engine.frameBounds ? Engine.frameBounds(frames[0],{sheets,exclude:['54','75','20001']}) : {x:60,y:320,w:410,h:340};
    // 随机挑战的对手预览：用裸角色包围盒定统一缩放，避免不同装备把角色越撑越小；
    // 但装备本身有外扩，再留一圈固定 padding，否则狂战披风/翅膀会顶出画布。
    if (bounds && options.uniformScale) {
      const pad = 0.19;
      bounds = { x: bounds.x - bounds.w * pad, y: bounds.y - bounds.h * pad,
        w: bounds.w * (1 + pad * 2), h: bounds.h * (1 + pad * 2) };
    }
    if(!bounds || !bounds.w)return;
    const k=Math.min(box.w/bounds.w,box.h/bounds.h);
    const origin={x:(box.x+(box.w-bounds.w*k)/2)/k-bounds.x,y:(box.y+(box.h-bounds.h*k)/2)/k-bounds.y};
    ctx.save();
    if(options.silhouette){ctx.filter=silhouetteFilter;ctx.globalAlpha=silhouetteAlpha;}
    if(player && player.list.length){
      for(const inst of player.list.slice().sort((a,b)=>a.layer-b.layer)){
        Engine.drawFrame(ctx,inst.frames[inst.frame],Object.assign({},inst,{scale:k,x:origin.x,y:origin.y}));
      }
    }else{
      Engine.drawFrame(ctx,frame,{sheets,scale:k,x:origin.x,y:origin.y});
    }
    ctx.restore();
  }
  function heroWalk() {
    const name = (Engine.hasAnim && Engine.hasAnim('mainWalk1')) ? 'mainWalk1' : 'standby';
    return { name: name, sheets: ['SQ_01','SQ_02'] };
  }
  function heroPlayer() {
    return Main.homePlayer ? Main.homePlayer() : null;
  }
  function drawHomeHud(ctx) {
    timer = performance.now();
    if(timer-lastRefresh>700){refreshHome();lastRefresh=timer;}
    if(screen==='home'){
      const walk=heroWalk();
      drawActor(ctx,{x:224,y:239,w:490,h:307},{anim:walk.name,sheets:walk.sheets,player:heroPlayer()});
    }
    if(activePortrait && activePortrait.canvas.isConnected){
      const c=activePortrait.canvas,cx=c.getContext('2d');cx.clearRect(0,0,c.width,c.height);
      drawActor(cx,{x:10,y:6,w:c.width-20,h:c.height-12},activePortrait.options);
    }
    return [{id:'bag',x:22,y:559,w:200,h:114},{id:'status',x:237,y:559,w:200,h:114},{id:'challenge',x:453,y:559,w:276,h:114},{id:'messages',x:746,y:559,w:200,h:114},{id:'system',x:961,y:559,w:200,h:114}];
  }
  function portrait(c,options){activePortrait={canvas:c,options:options||{}};}

  function openStatus() {

    if (currentUiMode() === 'classic' && window.SfStatus && SfStatus.open) {
      screen = 'status'; activePortrait = null;
      $('#ui').innerHTML = '<section class="classic-home ssfight-home sf-wait-main" aria-label="松鼠状态"></section>';
      const box = $('#ui .ssfight-home');
      if (box) {
        setWaitArt(box, 'bitmap/3182_0.hd.webp');
        SfStatus.open(box).then(() => {
          box.classList.remove('sf-wait-main');
          if (window.SfGuide) { try { SfGuide.onPage('status'); } catch (e) {} }
        }).catch((e) => {
          box.classList.remove('sf-wait-main');
          if (window.__errs) window.__errs.push('SfStatus: ' + (e && e.message));
          openStatusDom();
        });
        return;
      }
    }
    openStatusDom();
  }
  function openStatusDom(context) {
    const hero = context && context.hero;
    const S=hero ? null : State.state(),st=hero ? heroSourceStats(hero) : State.totalStats(),fights=S ? S.dailyWins+S.dailyFails : 0;
    const fields = hero ? heroStatusFields(hero) : '<div class="status-exp"><span class="home-exp-label">Exp</span><div class="exp-meter"><i style="width:'+Math.min(100,100*S.exp/GData.nextExp(S.level))+'%"></i><span>'+S.exp+'/'+GData.nextExp(S.level)+'</span></div></div><dl class="status-lines"><dt>今日胜率：</dt><dd>'+(fights?Math.round(S.dailyWins/fights*100):0)+'%</dd><dt>战斗场次：</dt><dd>'+(S.allWins+S.allFails)+'</dd></dl><div class="status-buttons">'+btn('更换装备','gears','gold',true)+btn('装备融合','merge','gold')+'</div>';
    const p=page('status','status','<canvas class="status-character" width="497" height="341" aria-label="'+(hero?'勇者':'我的松鼠')+'"></canvas><div class="status-right">'+fields+'</div>'+statsHtml(st, null, hero), hero ? {
      pageClass: 'hero-context-page', homeLabel: '返回', noAccountPrompts: true,
    } : undefined);
    if (hero) {
      if (hero.mode !== 'setup') $('.page-footer',p).insertAdjacentHTML('beforeend',
        '<button type="button" class="status-sell-link" data-action="hero-log">成长记录</button>' +
        '<button type="button" class="status-fusion-link" data-action="hero-blade">勇者之剑</button>');
      return p;
    }
    portrait($('.status-character',p));
    $('.page-footer',p).insertAdjacentHTML('beforeend',
      '<button class="status-sell-link" data-action="gear-sell" aria-label="装备出售：按品质回收背包里的装备"><span class="status-sell-icon" aria-hidden="true"><i class="status-sell-glyph">$</i></span><span class="status-sell-text">装备出售</span></button>' +
      '<button class="status-fusion-link" data-action="merge" aria-label="装备融合：三件同品质装备合成更高品质"><span class="status-fusion-icon" aria-hidden="true"><i class="status-fusion-glyph">⚒</i></span><span class="status-fusion-text">装备融合</span></button>');
    bind(p,{...actions,merge:openMerge,home});
    return p;
  }
