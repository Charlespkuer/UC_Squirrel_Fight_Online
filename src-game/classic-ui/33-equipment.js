  function gearImg(g) {
    return '<img alt="" src="' + gearIconSrc(g.id) + '" onerror="this.style.visibility=\'hidden\'">';
  }

  function openGears() {
    const S = State.state();
    if (!S || Number(S.level) < 5) { notice('5级后才能使用装备。多多挑战，升级后再来吧！'); return; }
    if (!window.SfStatus || !SfStatus.openGears) { toast('装备页还没加载，请刷新后再试。'); return; }
    stopPageWarm();
    screen = 'status'; activePortrait = null;
    const ui = $('#ui');
    if (!ui) { toast('装备页加载失败，请刷新后再试。'); return; }
    ui.innerHTML = '<section class="classic-home ssfight-home sf-wait-main" aria-label="松鼠状态"></section>';
    const box = $('#ui .ssfight-home');
    if (!box) { toast('装备页加载失败，请刷新后再试。'); return; }
    setWaitArt(box, 'bitmap/3182_0.hd.webp');
    SfStatus.open(box).then(() => SfStatus.openGears()).then(() => {
      box.classList.remove('sf-wait-main');
    }).catch((e) => {
      box.classList.remove('sf-wait-main');
      if (window.__errs) window.__errs.push('SfStatus gears: ' + (e && e.message));
      toast('装备页加载失败，请刷新后重试。');
    });
  }

  let gearSellPage = 0;
  const GEAR_SELL_PER = 6;
  const QUALITY_LABEL = ['普通', '优秀', '杰出', '卓越', '传说', '黑色'];
  function openGearSell(pg) {
    gearSellPage = Math.max(0, typeof pg === 'number' ? pg : 0);
    const gears = State.myGears().slice().reverse(), S = State.state();
    const total = Math.max(1, Math.ceil(gears.length / GEAR_SELL_PER));
    gearSellPage = Math.min(gearSellPage, total - 1);
    const shown = gears.slice(gearSellPage * GEAR_SELL_PER, gearSellPage * GEAR_SELL_PER + GEAR_SELL_PER);
    const card = (g) => {
      const r = State.gearSellRange(g.quality);
      return '<button class="gear-sell-card q' + g.quality + '" data-sell="' + esc(g.key) +
        '" aria-label="出售' + esc(g.name) + '">' +
        '<span class="item-icon">' + gearImg(g) + (g.used ? '<span class="equipped-check">✓</span>' : '') + '</span>' +
        '<span class="gear-sell-info"><b class="q' + g.quality + '">' + esc(g.name) + '</b>' +
        '<span class="gear-sell-price">' + r[0] + '~' + r[1] + ' 金松果</span>' +
        '<span class="gear-sell-meta">' + QUALITY_LABEL[g.quality] + (g.used ? ' · 已装备' : '') + '</span></span></button>';
    };
    const sellLegend = ['白', '绿', '蓝', '紫', '橙', '黑'].map((name, q) => {
      const range = State.gearSellRange(q);
      return name + ' ' + range[0] + '-' + range[1];
    }).join(' · ');
    const head = '<div class="gear-sell-head">' +
      '<span>背包里共 <b>' + gears.length + '</b> 件装备（容量 ' + gears.length + '/' + State.gearCapacity() + '）</span>' +
      '<span>当前金松果 <b class="gold-text">' + S.goldPoint + '</b></span>' +
      '<span class="gear-sell-legend">回收价（随机）：' + sellLegend + '</span></div>';
    const body = gears.length
      ? '<div class="gear-sell-grid">' + shown.map(card).join('') + '</div>'
      : '<div class="empty-state">还没有装备<br><span class="small-label">挑战关卡获得碎片，10 个碎片可以合成一件装备</span></div>';
    const content = head + body +
      (gearSellPage ? '<div class="page-arrow prev">' + btn('‹', 'prev', 'arrow') + '</div>' : '') +
      (gearSellPage < total - 1 ? '<div class="page-arrow">' + btn('›', 'next', 'arrow') + '</div>' : '');
    const p = page('status', 'gear-sell', content, { cls: 'gear-sell-board', counter: (gearSellPage + 1) + '/' + total, homeLabel: '返回' });
    $('[data-action="home"]', p).onclick = openStatus;
    $$('[data-sell]', p).forEach((b) => { b.onclick = () => askSellGear(b.dataset.sell); });
    $('[data-action="prev"]', p) && $('[data-action="prev"]', p).addEventListener('click', () => openGearSell(gearSellPage - 1));
    $('[data-action="next"]', p) && $('[data-action="next"]', p).addEventListener('click', () => openGearSell(gearSellPage + 1));
  }

  function askSellGear(key) {
    const g = State.myGears().find((x) => x.key === key);
    if (!g) { openGearSell(gearSellPage); return; }
    const r = State.gearSellRange(g.quality);
    modal('出售装备', '<p>将以 <b>' + r[0] + '~' + r[1] + '</b> 金松果随机出售【' + esc(g.name) + '】吗？</p>' +
      (g.used ? '<p class="small-label">这件装备正穿戴在身上。</p>' : ''),
      [{ label: '出售', cls: 'gold', run: async () => {
          try {
            const got = await StateCall('sellGear', key, true);
            if (got > 0) toast('卖出【' + g.name + '】，获得 ' + got + ' 金松果');
            else toast('这件装备已不在背包里');
          } catch (e) {
            toast('出售失败：' + ((e && e.message) || '网络异常'));
          }
          openGearSell(gearSellPage);
        } }, { label: '返回', cls: 'muted' }], { small: true });
  }
  function openGear(key) {
    const g=State.myGears().find(x=>x.key===key);if(!g)return;
    const socketable=State.canSocketGem(g);
    const gemUnits=g.gem?State.gemUnitsForGear(g):[];
    const gemTotal=g.gem?State.gemAffixTotal(State.gemLevel(g.gem.id)):0, gemApplied=gemUnits.reduce((a,b)=>a+b,0);
    const gemDetail=!gemUnits.length?'该装备没有附加属性':(gemApplied===gemTotal?gemUnits.join('/'):'本件可分 '+gemApplied+' 档：'+gemUnits.join('/')+'；总 '+gemTotal+' 档');
    const gemInfo=g.gem?'<br>镶嵌宝石：'+esc(propMap.getValue(g.gem.id).name)+'（主属性 +'+State.gemPercent(State.gemLevel(g.gem.id))+'%，附加属性 +'+gemApplied+' 档（'+gemDetail+'））':'';

    const gemCost=socketable?'<br><span class="small-label">宝石：镶嵌免费 / 卸下 5 金松果</span>':'';
    const content='<div class="gear-detail"><div class="catalog-cell"><h3 class="detail-name q'+g.quality+'">'+esc(g.name)+'</h3><span class="item-icon">'+gearImg(g)+'</span><span class="small-label">'+['普通','优秀','杰出','卓越','传说','黑色'][g.quality]+'</span></div><div>装备类别：'+['头部','手部','身体','脚部'][g.type]+'　使用等级：'+g.useLevel+'<br>基本属性：'+esc(g.attrName)+' +'+g.abilityVal+(g.attrBase&&g.attrBase!==g.abilityVal?'（基准 '+g.attrBase+'，本件有浮动）':'')+'<br>附加属性：<br>'+State.extTextForGear(g, true).map(esc).join('<br>')+gemInfo+gemCost+'</div></div>';
    // 装 / 卸之后列表会重排（穿着 > 获得顺序），所以跟着这一件翻到它新位置所在的那一页，
    // 否则在后面的页上点「装备」，东西会当场跳到第一页、看不见了。
    const buttons=[{label:g.used?'卸下':'装备',run:()=>{const ok=g.used?State.unwear(key):State.wear(key);if(ok===false)toast('等级不足，暂时无法装备');
      const idx=State.gearsInDisplayOrder().findIndex(x=>x.key===key);
      openGears();}}];
    // 不再依赖 orange 标记（橙色与黑色装备都可镶嵌，这里只是把它做得更稳、更好找）。
    if(g.gem)buttons.push({label:'卸下宝石',run:()=>{
      const remove=async()=>{try{const r=await StateCall('unsocketGem',key);toast(r.msg);}catch(e){toast('卸下失败：'+((e&&e.message)||'网络异常'));}openGear(key);};
      modal('卸下宝石','<p>确定要卸下这颗宝石吗？卸下需要 5 金松果，宝石会放回背包。</p>',[
        {label:'取消',cls:'muted',run:()=>openGear(key)},
        {label:'确定',cls:'gold',run:remove}
      ],{small:true});
    }});
    else if(socketable)buttons.push({label:'镶嵌宝石',cls:'gold',run:()=>socketGemDialog(key)});
    buttons.push({label:'出售',cls:'muted',run:()=>notice('将以 '+(State.gearSellRange(State.gearQuality(g))[0])+'~'+(State.gearSellRange(State.gearQuality(g))[1])+' 金松果随机出售【'+g.name+'】吗？',[{label:'出售',run:async()=>{try{const got=await StateCall('sellGear',key,true);if(got>0)toast('卖出【'+g.name+'】，获得 '+got+' 金松果');else toast('这件装备已不在背包里');}catch(e){toast('出售失败：'+((e&&e.message)||'网络异常'));}openGears();}},{label:'返回',cls:'muted'}])});
    buttons.push({label:'返回',cls:'muted'});
    const md=modal('我的装备', content, buttons);

    md.element.classList.add('gear-detail-overlay');
  }
  function socketGemDialog(key) {
    const S=State.state();
    const gems=[101,102,103,104,105,106,107].filter(id=>(S.props[id]||0)>0);
    if(!gems.length){notice(window.__SSDZ_ONLINE__ ? '背包里没有宝石。45级后通关关卡（整轮）、竞技场打完一轮有几率获得。' : '背包里没有宝石。45级后通关关卡或在竞技场获胜有几率获得。',[{label:'返回'}]);return;}
    modal('选择宝石','<div class="gem-pick">'+gems.map(id=>'<button type="button" class="help-item" data-gem="'+id+'"><span class="item-icon">'+icon('prop',id)+'</span><span>'+esc(propMap.getValue(id).name)+' ×'+S.props[id]+'</span></button>').join('')+'</div><p class="small-label">镶嵌免费；卸下 5 金松果。附加属性总档随机分到各条词条（单条最多 12 档），可先卸下再镶嵌来重随。</p>',[{label:'返回',cls:'muted'}],{small:true});
    const overlays=$$('.classic-modal-overlay'),m=overlays[overlays.length-1];
    const callGem=(window.StateCall||((name,...args)=>Promise.resolve(State[name](...args))));
    $$('[data-gem]',m).forEach(b=>b.onclick=async()=>{let r;try{r=await callGem('socketGem',key,+b.dataset.gem);}catch(e){toast('镶嵌失败：'+((e&&e.message)||e));return;}toast(r&&r.msg||'镶嵌失败');if(r&&r.ok){m.remove();openGear(key);}});
  }
  function openMerge() {
    if (window.ClassicFusion) window.ClassicFusion.open();
    else if (legacy && typeof legacy.runAction === 'function') legacy.runAction('gears');
  }
