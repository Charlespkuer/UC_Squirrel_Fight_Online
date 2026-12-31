  // 按钮底色走 CSS 药丸；原版有对应元件的键（页脚返回菜单 / 翻页箭头 / 页签）由
  // `installVectorChrome()` 换成原版矢量图，矢量没到时才用 `.chev` 人字形兜底。
  const btn = (label, action, cls) => '<button type="button" class="uc-button ' + (cls || '') + '" data-action="' + esc(action) + '"' +
    ((label === '‹' || label === '›') ? ' aria-label="' + (label === '‹' ? '上一页' : '下一页') + '"' : '') + '>' +
    ((label === '‹' || label === '›') ? '<span class="reference-button-label">' + label + '</span><span class="page-arrow-art" aria-hidden="true"></span><i class="chev ' + (label === '‹' ? 'chev-l' : 'chev-r') + '" aria-hidden="true"></i>' : esc(label)) + '</button>';

  // 真正切页时立刻停掉后台预热：在途预取会 abort，带宽让给当前页要显示的素材。
  function stopPageWarm() {
    try { if (window.Main && Main.cancelPageWarm) Main.cancelPageWarm(); } catch (e) {}
  }
  // 占位底图走版本号 URL：与 SVG 内嵌位图共用同一条缓存，避免再拉一份。
  function setWaitArt(box, file) {
    try {
      if (!box || !window.SfRender || !SfRender.assetUrl) return;
      box.style.backgroundImage = 'url("' + SfRender.assetUrl('images/ssfight/ui/' + file) + '")';
    } catch (e) {}
  }

  function systemTabArt(label, active) {
    const stops = active ? ['#e9ffaf', '#a8e363', '#6ca52c'] : ['#fff9a7', '#ffdb54', '#eba611'];
    const edge = active ? '#365d25' : '#704719';
    const image = label === '系统' ? 'system-system-label.svg' :
      label === '帮助' ? 'system-help-label.svg' : 'system-vip-label.svg';
    const glyph = '<img class="system-tab-label" alt="" src="images/ui/buttons/' + image + '">';
    return '<span class="reference-button-label">' + esc(label) + '</span>' +
      '<svg class="system-tab-art" viewBox="0 0 220 76" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="system-tab-' + (active ? 'active' : 'normal') + '" x2="0" y2="1">' +
      '<stop stop-color="' + stops[0] + '"/><stop offset=".5" stop-color="' + stops[1] + '"/><stop offset="1" stop-color="' + stops[2] + '"/></linearGradient></defs>' +
      '<rect x="6" y="6" width="208" height="64" rx="32" fill="url(#system-tab-' + (active ? 'active' : 'normal') + ')" stroke="' + edge + '" stroke-width="11"/>' +
      '</svg>' + glyph;
  }
  function tabs(group, active) {
    const sets = {
      status: [['status','状态'],['weapons','武器'],['skills','技能']],
      challenge: [['challenge','随机'],['friends','好友'],['arena','竞技'],['stages','关卡']],
      message: [['messages','消息'],['chat','聊天'],['ranklog','天梯赛'],['revenge','复仇'],['toplist','排行榜']],
      bag: [['bag','背包'],['shop','商店'],['exchange','兑换']],
      system: [['system','系统'],['help','帮助'],['vip','超级松鼠']]
    };
    const labels=sets[group].map(([id,t])=>{
      const art=group==='system'?systemTabArt(t,id===active):t;
      // 道具页与状态组三颗页签：文字留给读屏，原版矢量图由 `installTabVectors()` 挂进这个壳；
      // 矢量包到达前按钮走 `.classic-tabs .uc-tab` 的金/绿药丸兜底。
      const vector=(group==='bag'||group==='status')?'<span class="tab-art" aria-hidden="true"></span>':'';
      return '<button class="uc-tab '+(id===active?'active':'')+'" data-action="'+id+'" aria-current="'+(id===active?'page':'false')+'">'+art+vector+'</button>';
    }).join('');
    return '<nav class="classic-tabs ' + (sets[group].length > 3 ? 'four' : group==='bag'?'bag-tabs':'') + '" data-group="' + group + '" aria-label="游戏分页">' + labels + (group === 'challenge' ? '<span class="tab-energy">体力 ' + State.state().energy + '/' + State.state().maxEnergy + '</span>' : group==='bag'?'<span class="bag-coins">'+goldIcon()+'<b>'+State.state().goldPoint+'</b></span>':'') + '</nav>';
  }

  function refreshHeader() {
    const S = State.state(); if (!S) return;
    $$('.bag-coins b').forEach((el) => { el.textContent = S.goldPoint; });
    $$('[data-live-gold]').forEach((el) => { el.textContent = S.goldPoint; });
    const home = $('.home-money .num u'); if (home) setNum($('.home-money .num'), S.goldPoint);
  }
  // 原版矢量键：每帧先渲染成静态 SVG 模板再克隆进页面 —— 页面换掉时跟着 DOM 走，
  // 挂载用的临时视图立刻销毁，不留在 SfRender 播放表里。
  // menu=3362「返回菜单」（f1 金=常态/f2 绿=悬停）；arrow=3156 翻页固定 f1 深绿（与好友页一致），
  // 向右那颗水平镜像；悬停只由 `.sf-feedback` 给光晕与放大，不再切 f3 浅绿加深颜色。
  const CHROME_ART = {
    menu: { bundle: 'tags-daoju.json', symbol: '3362', frames: [1, 2] },
    arrow: { bundle: 'tags-daoju.json', symbol: '3156', frames: [1] },
  };
  const chromeArtPromises = Object.create(null);
  function buildArtFrames(spec) {
    if (!window.SfRender || !SfRender.loadExtra || !SfRender.mountSymbol) return Promise.resolve(null);
    return (async () => {
      await SfRender.loadExtra(spec.bundle);
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:196px;overflow:hidden;pointer-events:none';
      document.body.appendChild(host);
      try {
        const out = {};
        for (const frame of spec.frames) {
          const cell = document.createElement('div');
          host.appendChild(cell);
          const view = await SfRender.mountSymbol(cell, spec.symbol, { frame });
          let box = null;
          try { box = view.g.getBBox(); } catch (e) { box = null; }
          if (!box || !(box.width > 0) || !(box.height > 0)) { try { view.destroy(); } catch (e) {} return null; }
          const svg = view.g.cloneNode(true);
          svg.removeAttribute('style');
          svg.setAttribute('class', 'vector-art-svg');
          svg.setAttribute('aria-hidden', 'true');
          svg.setAttribute('viewBox', box.x + ' ' + box.y + ' ' + box.width + ' ' + box.height);
          svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
          out[frame] = svg;
          try { view.destroy(); } catch (e) {}
          cell.remove();
        }
        return out;
      } finally { host.remove(); }
    })();
  }
  function chromeArt(key) {
    if (!chromeArtPromises[key]) {
      chromeArtPromises[key] = buildArtFrames(CHROME_ART[key]).catch((e) => {
        if (window.__errs) window.__errs.push('vector art(' + key + '): ' + (e && e.message));
        return null;
      });
    }
    return chromeArtPromises[key];
  }
  function paintArt(host, frames, frame, mirror) {
    const tpl = frames && frames[frame];
    if (!host || !tpl) return false;
    while (host.firstChild) host.removeChild(host.firstChild);
    const svg = tpl.cloneNode(true);
    if (mirror) { svg.style.transform = 'scaleX(-1)'; svg.style.transformOrigin = 'center'; }
    host.appendChild(svg);
    return true;
  }
  // 页脚键的文案由页面自己决定（塔页会改成「返回」「返回村庄」）；一旦不是「返回菜单」，
  // 带字原版矢量键就撤掉，避免键面 baked 的四个字和真实文案对不上。
  function setHomeLabel(p, text) {
    const home = p && p.querySelector ? p.querySelector('.page-home-btn') : null;
    if (!home) return null;
    const label = home.querySelector('.page-home-label');
    if (label) label.textContent = text;
    if (text !== '返回菜单') {
      home.dataset.vector = '';
      home.__vectorDrop = true;
      const art = home.querySelector('.page-home-art');
      if (art) art.remove();
      home.classList.remove('has-vector-art');
    }
    return home;
  }
  function installVectorChrome(p) {
    if (!p || !p.querySelectorAll) return p;
    installTabVectors(p);
    const home = p.querySelector('.page-home-btn[data-vector="menu"]');
    if (home && !home.__vectorArt) {
      home.__vectorArt = true;
      chromeArt('menu').then((frames) => {
        if (!frames || !home.isConnected || home.__vectorDrop || home.dataset.vector !== 'menu') return;
        const host = home.querySelector('.page-home-art');
        if (!host) return;
        home.classList.add('has-vector-art');
        const idle = () => paintArt(host, frames, 1);
        const over = () => paintArt(host, frames, 2);
        idle();
        home.addEventListener('pointerenter', over);
        home.addEventListener('pointerleave', idle);
      });
    }
    const arrows = [...p.querySelectorAll('.page-arrow .uc-button')].filter((b) => !b.__vectorArt);
    if (!arrows.length) return p;
    chromeArt('arrow').then((frames) => {
      if (!frames) return;
      for (const button of arrows) {
        if (!button.isConnected || button.__vectorArt) continue;
        button.__vectorArt = true;
        let host = button.querySelector('.page-arrow-art');
        if (!host) {
          host = document.createElement('span');
          host.className = 'page-arrow-art';
          host.setAttribute('aria-hidden', 'true');
          button.appendChild(host);
        }
        const wrap = button.closest('.page-arrow');
        const mirror = !(wrap && wrap.classList.contains('prev'));
        // 塔页的武技面板是纯文字「‹ / ›」：矢量到了就把文字节点摘掉，只留 aria-label。
        for (const node of [...button.childNodes]) if (node.nodeType === 3) button.removeChild(node);
        button.classList.add('has-vector-art');
        // 翻页键常驻深绿帧：不挂 pointerenter/leave 换帧，悬停的光晕与放大由 .sf-feedback 负责。
        paintArt(host, frames, 1, mirror);
      }
    });
    return p;
  }
  function page(group, active, content, opts) {
    closeOriginalResult();
    opts = opts || {}; screen = active; activePortrait = null;
    // 重画同一页时别把人弹回页首：先记住旧滚动容器的位置，新页面挂上去后再放回去。
    // 「把存档送过去 / 检查更新」这类原地动作会多次重画系统页 ——
    const oldBoard = (typeof document !== 'undefined')
      ? document.querySelector('#ui .classic-page[data-screen="' + active + '"] > .classic-board') : null;
    const keepTop = oldBoard ? oldBoard.scrollTop : 0;
    const keepLeft = oldBoard ? oldBoard.scrollLeft : 0;
    const old = $('#ui .classic-page'); if (old) old.remove();
    // ⚠ 主页那一层（`.classic-home`；ssflight 经典模式下的村庄页也是它）是整屏的，
    $$('#ui .classic-home').forEach(e => e.remove());
    $$('.classic-modal-overlay').forEach(e => e.remove());
    const p = document.createElement('section'); p.className = 'classic-page' + (opts.pageClass ? ' ' + opts.pageClass : ''); p.dataset.screen = active;
    // 经典二级页自己带底图：不依赖 canvas 是否已经画过首页背景（首次进游戏时 canvas 可能还是黑的）。
    if (currentUiMode() === 'classic') p.classList.add('classic-bg');
    // 经典塔页：不要现代顶部分页横条、不要底部「返回菜单」；由 TowerUI 自己塞一条
    const head = opts.noTabs ? '' : tabs(group, active);
    const homeLabel = opts.homeLabel || '返回菜单';
    // 原版 3362 的键面自带「返回菜单」四个字，只有这种标签才换矢量键；
    // 「返回」等自设文案仍走药丸，免得键面文字和 aria 对不上。
    const homeVector = homeLabel === '返回菜单';
    const homeBtn = '<button type="button" class="uc-button gold page-home-btn"' + (homeVector ? ' data-vector="menu"' : '') +
      ' data-action="home"><span class="page-home-label">' + esc(homeLabel) + '</span>' +
      (homeVector ? '<span class="page-home-art" aria-hidden="true"></span>' : '') + '</button>';
    const foot = opts.noFooter ? '' : '<footer class="page-footer">' + (opts.left || '') + homeBtn + (opts.right || '') + '</footer>';
    p.innerHTML = head + (opts.above || '') + '<div class="classic-board ' + (opts.cls || '') + '">' + content + '</div>' + foot + (opts.counter ? '<span class="page-counter' + (opts.counterPlace === 'board' ? ' in-board' : '') + '">' + opts.counter + '</span>' : '');
    $('#ui').appendChild(p);
    installVectorChrome(p);
    const footerHome=$('.page-home-btn',p);
    if(footerHome && window.SfUiFeedback) SfUiFeedback.bind(footerHome);
    bind(p, Object.assign({}, actions, {home}));
    if(window.Main && Main.resizeLayout)Main.resizeLayout();
    if (keepTop || keepLeft) {
      const nb = Array.prototype.find.call(p.children, (el) => el && el.classList && el.classList.contains('classic-board'));
      if (nb) { nb.scrollTop = keepTop; nb.scrollLeft = keepLeft; }
    }
    if (!opts.noAccountPrompts) {
      if (window.SfGuide) { try { SfGuide.onPage(active); } catch (e) {} }
      promptLevelUpChoices();
    }
    return p;
  }
