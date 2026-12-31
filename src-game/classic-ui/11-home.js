  // 「绝大多数时候只有一个深绿色的背景」。复现：经典主页的空壳 `.ssfight-home` 是不透明深绿底
  // （#203a27），`SfUiMain.mount()` 一旦因为素材请求失败 / 超时 throw，空壳留在页面上、里面没有 SVG，
  // 三次都失败就停在复刻主页。成功路径完全不变。
  let forceDomHome = false;
  const CLASSIC_HOME_MOUNT_TIMEOUT_MS = 9000;
  let classicHomeMountSeq = 0;

  function classicHomeHasArt(box) {
    try {
      const svg = box && box.querySelector && box.querySelector('svg');
      return !!(svg && svg.childElementCount > 0);
    } catch (e) { return false; }
  }
  function mountClassicHome(box, attempt) {
    attempt = attempt | 0;
    const seq = ++classicHomeMountSeq;
    const timeoutMs = CLASSIC_HOME_MOUNT_TIMEOUT_MS + attempt * 3000;
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => finish(new Error('挂载超时')), timeoutMs);
      function finish(err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (seq !== classicHomeMountSeq) { resolve(); return; }
        if (!err && !classicHomeHasArt(box)) err = new Error('挂载结果为空');
        if (!err) {
          // 挂载期间壳是隐藏的（不透明深绿底不能盖住 canvas 主页），成了再交给 CSS 正常接管。
          if (window.Landlord) window.Landlord.mount(box);
          try { box.style.visibility = ''; } catch (e) {}
          try { const dom = $('#ui .classic-home:not(.ssfight-home)'); if (dom) dom.remove(); } catch (e) {}
          resolve(); return;
        }
        if (window.__errs) window.__errs.push('SfUiMain: ' + (err && err.message ? err.message : err));
        if (screen !== 'home' || !box || box.isConnected === false) { resolve(); return; }
        // 空壳必须先摘：它会把 canvas 主界面整块盖住，留着就是「深绿屏」。
        if (!classicHomeHasArt(box)) {
          try { box.remove(); } catch (e) {}
          try { if (window.Main && Main.resumeHomeScene) Main.resumeHomeScene(); } catch (e) {}
        }

        let domHome = $('#ui .classic-home:not(.ssfight-home)');
        if (!domHome) {
          if (attempt === 0) toast('原版主界面加载失败，正在重试…');
          forceDomHome = true;
          try { renderHome(); } catch (e) { if (window.__errs) window.__errs.push('renderHome fallback: ' + (e && e.message)); }
          // 复刻主页是透明的：必须让 canvas 把村庄背景/主角画在它下面。
          try { if (window.Main && Main.resumeHomeScene) Main.resumeHomeScene(); } catch (e) {}
          domHome = $('#ui .classic-home:not(.ssfight-home)');
        }
        if (attempt < 2) {
          setTimeout(() => {
            if (seq !== classicHomeMountSeq || screen !== 'home') { resolve(); return; }
            let host = $('#ui .ssfight-home');
            if (!host) {
              host = document.createElement('section');
              host.className = 'classic-home ssfight-home';
              host.setAttribute('aria-label', '松鼠大战主页');

              host.style.visibility = 'hidden';
              $('#ui').appendChild(host);
            }
            mountClassicHome(host, attempt + 1).then(resolve);
          }, 800 * (attempt + 1));
          return;
        }

        toast('原版主界面加载失败，已切回复刻主页');
        resolve();
      }
      try {
        Promise.resolve(window.SfUiMain.mount(box)).then(() => finish(null), (e) => finish(e || new Error('挂载失败')));
      } catch (e) { finish(e || new Error('挂载失败')); }
    });
  }
  // 页签矢量 / 菜单条 / 翻页箭头都来自 tags-daoju（约 700KB 原始），
  // 主页第一帧用不到；等页面停稳再进空闲队列，别和 tags-home / tags-gear 抢首屏带宽。
  let chromeWarmTimer = 0;
  function scheduleChromeWarm() {
    if (chromeWarmTimer) return;
    const conn = (window.navigator && navigator.connection) || {};
    if (conn.saveData) return;
    chromeWarmTimer = setTimeout(() => {
      chromeWarmTimer = 0;
      const run = () => {
        void preloadTabVectors('bag');
        void chromeArt('menu');
        void chromeArt('arrow');
      };
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 5000 });
      else run();
    }, 4000);
  }

  function renderHome() {
    closeOriginalResult();
    screen = 'home'; activePortrait = null;
    const S = State.state();

    if (!forceDomHome && currentUiMode() === 'classic' && window.SfUiMain) {
      // 回主界面 = 把上一棵原版页面收干净。`SfUiMain.mount()` 自己会拆自己那一棵，
      // 但状态页 / 挑战页是并列的两棵树（各自带 1s 重刷），必须在这里一起收掉 ——
      if (window.SfStatus && SfStatus.destroy) { try { SfStatus.destroy(); } catch (e) {} }
      if (window.SfChallenge && SfChallenge.destroy) { try { SfChallenge.destroy(); } catch (e) {} }
      if (window.SfVillage && SfVillage.destroy) { try { SfVillage.destroy(); } catch (e) {} }
      if (window.SfMessage && SfMessage.destroy) { try { SfMessage.destroy(); } catch (e) {} }

      $('#ui').innerHTML = '<section class="classic-home ssfight-home" aria-label="松鼠大战主页" style="visibility:hidden"></section>';
      const box = $('#ui .ssfight-home');
      if (box) mountClassicHome(box, 0);

      scheduleChromeWarm();
      promptLevelUpChoices();
      return;
    }
    forceDomHome = false;
    $('#ui').innerHTML = '<section class="classic-home" aria-label="松鼠大战主页"><div class="home-status"><span class="home-name">' + vipBadge() + esc(S.name) + '</span><span class="home-level">' + num(S.level, true) + '</span><span class="energy-label cartoon">体力</span><div class="uc-meter home-energy"><i></i><span class="home-energy-val">' + num(S.energy + '/' + S.maxEnergy, true) + '</span></div></div><div class="home-subbar"><span class="home-exp-label" role="img" aria-label="经验" title="经验">' + '<img alt="" class="home-exp-art" src="images/ui/icons/prop/prop-15.svg">' + '</span><div class="exp-meter"><i></i><span class="home-exp-val">' + num(S.exp + '/' + GData.nextExp(S.level), true) + '</span></div><div class="home-money">' + icon('prop',1) + '<button data-action="shop" aria-label="金松果商店">' + num(S.goldPoint, true) + '</button></div></div><div class="home-buffs" aria-label="生效中的限时用品"></div><div class="home-side"><button class="picture-button' + (dailyAttention() ? ' attention' : '') + '" data-action="daily" aria-label="活动' + (dailyAttention() ? '，有可领取的奖励' : '') + '">' + icon('prop', 28) + '</button></div><button class="village-door" data-action="village" aria-label="村庄"><span>村庄</span></button><nav class="home-menu" aria-label="主菜单">' + btn('道具','bag') + btn('状态','status') + btn('开始挑战','challenge','gold') + btn('消息','messages') + btn('系统','system') + '</nav></section>';
    bind($('.classic-home'),actions);buffSignature='';
    refreshHome();
    renderNumbers();
    promptLevelUpChoices();
  }
  function refreshHome() {
    const S = State.state(); if (!S) return;
    const h = $('.classic-home'); if (!h) return;

    if (h.classList && h.classList.contains('ssfight-home')) return;
    State.tickEnergy();
    $('.home-name',h).textContent = S.name;
    setNum($('.home-level .num',h), S.level);
// 药剂可以把体力顶到自然上限之上，这时按上限封顶显示并加个 over 标记。
    const over = S.energy > S.maxEnergy;
    $('.home-energy>i',h).style.width = Math.min(100, 100*S.energy/S.maxEnergy)+'%';
    $('.home-energy',h).classList.toggle('over', over);
    setNum($('.home-energy-val .num',h), S.energy + '/' + S.maxEnergy);
    $('.home-energy',h).title = over
      ? '体力已超过自然上限（' + S.energy + '/' + S.maxEnergy + '），不会自然回复'
      : '每5分钟恢复1点体力' + (State.energyCountdown() ? '，下一点 '+State.energyCountdown() : '');
    const needExp = GData.nextExp(S.level);
    const pct = Math.min(100,100*S.exp/needExp);
    $('.home-subbar .exp-meter>i',h).style.width = pct+'%';
    setNum($('.home-exp-val .num',h), S.exp + '/' + needExp);
    setNum($('.home-money .num',h), S.goldPoint);
    const moneyIcon = $('.home-money img', h); if (moneyIcon) moneyIcon.src = GOLD_ICON;
    const act = $('.home-side [data-action="daily"]', h);
    if (act) {
      const att = dailyAttention();
      if (act.classList.contains('attention') !== att) {
        act.classList.toggle('attention', att);
        act.setAttribute('aria-label', att ? '活动，有可领取的奖励' : '活动');
      }
    }
    const buffBox = $('.home-buffs',h);
    if (buffBox) {
      const states = S.propsStates || {};
      const sig = BUFF_PROPS.map(([id]) => states[id] > 0 ? id + ':' + states[id] : '').join();
      if (sig !== buffSignature) {
        buffSignature = sig;
        buffBox.innerHTML = BUFF_PROPS.filter(([id]) => states[id] > 0).map(([id, desc]) => {
          const prop = propMap.getValue(id);
          return '<span class="home-buff" title="' + esc((prop ? prop.name : '') + '：' + desc + '，剩余 ' + states[id] + ' 场战斗') + '">' + icon('prop', id) + '<i>' + states[id] + '</i></span>';
        }).join('');
      }
    }
  }
