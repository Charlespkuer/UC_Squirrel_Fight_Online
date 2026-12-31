  let catalogPage = 0;
  const selectedItems = {weapon:0,skill:0};

  function allItems(kind) {
    const a=[];(kind==='weapon'?weaponsMap:skillsMap).each((id,v)=>{if(v&&+id>0)a.push({...v,id:+id});});
    return a.sort((a,b)=>a.id-b.id);
  }

  function catalogInfo(kind, pg) {
    const own = kind === 'weapon' ? State.myWeapons() : State.mySkills();
    const items = allItems(kind);
    const pages = Math.max(1, Math.ceil(items.length / 10));
    const page = Math.max(0, Math.min(Math.max(0, (pg | 0)), pages - 1));
    const slice = items.slice(page * 10, page * 10 + 10).map((it) => {
      const has = own.find((x) => x.id === it.id) || null;
      return {
        id: it.id, name: it.name, has: !!has,
        level: has ? has.level : 0,
        trueForm: !!has && isTrueGear(has),
        // 原版那一格是不是"当前选中的那一项"：选中决定卡片用绿底那一帧、
        // 也决定卡片下方要不要显示名字（见 js/ssfight/ui-status.js 的 paintCell 四档表）。
        selected: !!has && selectedItems[kind] === it.id,
        label: has ? levelLabel(has.level) : '',
        // `iconRoots()`）。这张表由生成器产出、运行时只读。
        // ⚠ `locked` 是另一颗库元件（名字 + "1"）：原版 `showWeaponSkills`
        icon: wsIconOf(kind, it.id),
        lockedIcon: wsIconOf(kind, it.id, true),
      };
    });
    return { items: slice, page, pages };
  }

  let wsIcons = null, wsIconsPromise = null;
  function loadWsIcons() {
    if (wsIconsPromise) return wsIconsPromise;
    const pending = window.SfRender && SfRender.loadTable
      ? SfRender.loadTable('weapon-skill-icons.json')
      : fetch('images/ssfight/ui/weapon-skill-icons.json').then((r) => (r.ok ? r.json() : {}));
    wsIconsPromise = Promise.resolve(pending).then((table) => {
      wsIcons = table || {};
      if (window.SfStatus && SfStatus.refresh) SfStatus.refresh();
      return wsIcons;
    }, () => { wsIcons = {}; return wsIcons; });
    return wsIconsPromise;
  }
  function wsIconOf(kind, id, locked) {
    if (!wsIcons) loadWsIcons();
    const row = wsIcons && wsIcons[kind] && wsIcons[kind][id];
    if (!row) return null;
    if (locked) return row.locked ? String(row.locked) : String(row.id);
    return String(row.id);
  }
  function openCatalog(kind,pg,context) {
    const hero=context && context.hero,setup=hero && hero.mode==='setup';
    const owned=hero ? heroOwnedMap(hero) : null;
    const own=hero ? Array.from(owned.values()).filter(it=>it.kind===kind)
      : kind==='weapon'?State.myWeapons():State.mySkills();
    const items=hero ? heroCatalogOf(kind) : allItems(kind),total=Math.max(1,Math.ceil(items.length/10)),key=kind==='weapon'?'weapons':'skills';
    const pageNo=Math.max(0,Math.min(Number(pg)||0,total-1));
    if (!hero) catalogPage=pageNo;
    else {
      context.state.pages[kind]=pageNo;
      if (!context.state.selected) context.state.selected={weapon:null,skill:null};
    }
    const shown=items.slice(pageNo*10,pageNo*10+10);
    const cells=shown.map(it=>{
      const has=own.find(x=>x.id===it.id);
      const selected=has && (setup || (hero ? context.state.selected[kind] : selectedItems[kind])===it.id);

      const trueForm = !!has && isTrueGear(has);

      return '<button class="catalog-cell '+(!has?'locked':selected?'selected':'')+(trueForm?' true-form':'')+'" data-item="'+it.id+'"'+
        (hero?' data-hero-cell="'+kind+':'+it.id+'" aria-pressed="'+(selected?'true':'false')+'"':'')+
        ' aria-label="'+esc(it.name)+(has?' '+levelLabel(has.level):' 尚未获得')+'"><span class="item-icon">'+icon(kind,it.id,!has,selected,trueForm)+'</span><span class="item-caption">'+(has?levelLabel(has.level):'')+'</span></button>';
    }).join('')+Array.from({length:10-shown.length},()=>'<div class="catalog-cell empty-slot" aria-hidden="true"><span class="item-icon"></span></div>').join('');
    const options={counter:(pageNo+1)+'/'+total,cls:'collection-board'};
    if (hero) Object.assign(options,{pageClass:'hero-context-page',homeLabel:'返回',noAccountPrompts:true,
      left:'<span class="hero-page-hint">'+(setup?'已点亮 '+heroPickRefs(hero).length+' / '+HERO_PICK_LIMIT+' · 点一下切换':'已掌握 '+own.length+' 项')+'</span>'});
    const p=page('status',key,'<div class="catalog-grid">'+cells+'</div>'+(pageNo?'<div class="page-arrow prev">'+btn('‹','prev','arrow')+'</div>':'')+(pageNo<total-1?'<div class="page-arrow">'+btn('›','next','arrow')+'</div>':''),options);
    $$('[data-item]',p).forEach(b=>b.onclick=()=>{
      const id=+b.dataset.item;
      if (setup) {
        const picks=heroPickRefs(hero),at=picks.findIndex(it=>it.kind===kind && it.id===id);
        if(at>=0)picks.splice(at,1);
        else if(picks.length<HERO_PICK_LIMIT)picks.push({kind,id});
        else {toast('已经点亮 3 个武技；先点暗一个再换。');return;}
        hero.picks=picks;
        if(hero.onPicks)hero.onPicks(picks.map(it=>Object.assign({},it)));
        context.redraw();return;
      }
      if(hero){context.state.selected[kind]=id;context.redraw();}
      else {selectedItems[kind]=id;openCatalog(kind,pageNo);}
      openItem(kind,id,context);
    });
    const turn=next=>{if(hero){context.state.pages[kind]=next;context.redraw();}else openCatalog(kind,next);};
    $('[data-action="prev"]',p) && $('[data-action="prev"]',p).addEventListener('click',()=>turn(pageNo-1));
    $('[data-action="next"]',p) && $('[data-action="next"]',p).addEventListener('click',()=>turn(pageNo+1));
    return p;
  }
  function openItem(kind,id,context) {
    const hero=context && context.hero,isW=kind==='weapon',S=hero?null:State.state(),base=(isW?weaponsMap:skillsMap).getValue(id);
    const owned=hero ? heroOwnedMap(hero).get(kind+':'+id) : null;
    const it=hero ? (owned ? (isW?(window.TowerHero&&TowerHero.heroWeapon?TowerHero.heroWeapon(id+':'+owned.level):State.weaponInst(id+':'+owned.level)):State.skillInst(id+':'+owned.level)) : null)
      : (isW?State.myWeapons():State.mySkills()).find(x=>x.id===id);

    const heroUp=hero&&it&&window.TowerHero&&TowerHero.upgradeInfoOf
      ? TowerHero.upgradeInfoOf(hero, (isW?'w:':'s:')+id) : null;
    const up=hero ? heroUp : (it?State.upgradeInfo(kind,id):null);
    const description=base.remark||'';
    const locked=!it;
    const unupgradeable=hero ? !!(up && up.max) : !isW && (base.type==='被动' && (up && up.max) || id===13);
    const extra=isW?'伤害 '+(it?it.harmLo+'-'+it.harmHi:base.harm):'类别 '+esc(base.type);
    const right=hero ? (locked ? '<div class="locked-message">尚未掌握<br><span class="small-label">在塔内学习新的武技</span></div>' :
      unupgradeable ? '<div class="locked-message">该武技<br>不能升级</div>' :
      '<h3>下一级成功率</h3><div><span>成功率</span><b>'+(up&&up.rate!=null?up.rate+'%':'—')+'</b></div>'+
        (up&&up.fails?'<span class="upgrade-pity">失败 '+up.fails+' 次，已加 '+up.fails*3+'%</span>':'')+
        '<p class="small-label">本局勇者武技 · 无法直接升级。</p>') :
      locked?'<div class="locked-message">尚未获得<br><span class="small-label">升级、开启礼包有机会获得</span></div>':(up && up.max)||unupgradeable?'<div class="locked-message">该'+(isW?'武器':'技能')+'<br>不能升级</div>':'<h3>需要　<span class="muted-text">已有</span></h3><div><span>金松果 '+up.coin+'</span><b>'+S.goldPoint+'</b></div><div><span>卷轴 '+up.book+'</span><b>'+(S.props[up.bookId]||0)+'</b></div><span class="upgrade-rate">成功率 '+up.rate+'%'+(up.fails?'<i class="upgrade-pity">（失败 '+up.fails+' 次，已加 '+up.fails*State.UPGRADE_FAIL_BONUS+'%）</i>':'')+'</span>'+(up.isTrue?'<span class="upgrade-true-tip">真化第 '+up.trueAttempt+' 次（当日 24:00 次数与费用清零，真化不吃失败保底）</span>':'')+'<span class="small-label">需要角色 '+up.levelLimit+' 级</span>';
    const content='<div class="item-detail"><div><h3 class="detail-name">'+esc(base.name)+'</h3><div class="detail-summary"><span class="item-icon">'+icon(kind,id,locked,false,isTrueGear(it))+'</span><div class="detail-rows"><span class="detail-row">'+(isW?'阶段':'等级')+' '+(it?levelLabel(it.level,false):1)+(it&&isTrueGear(it)?'（真形态）':'')+'</span><span class="detail-row">'+extra+'</span><span class="detail-row">类型 '+esc(base.type)+'</span></div></div><div class="detail-description">'+esc(description)+(isW&&it?'<br>升至下一阶段额外提升'+esc(base.harmAdd)+'点基础伤害！':'')+'</div></div><div class="detail-upgrade">'+right+'</div></div>';
// 按钮顺序统一成「动作在前、返回在最后」，与其它弹窗一致
    modal(isW?'武器详情':'技能详情',content,[{label:locked?(hero?'尚未掌握':'尚未获得'):(hero?'勇者 · 只读':(up && up.max)||unupgradeable?'不能升级':'立即升级'),cls:locked||(up && up.max)||unupgradeable||hero?'muted':'gold',run:async()=>{
      if(hero||locked||(up && up.max)||unupgradeable)return;
      // 联机版：升级成功率在服务端掷（`doUpgrade` 是 async 动作），必须 await。
      const r=await StateCall('doUpgrade',kind,id);toast(r.msg);openCatalog(kind,catalogPage);openItem(kind,id);
    }},{label:'返回',cls:'muted'}]);
  }
