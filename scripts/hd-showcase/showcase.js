/* HD 版并入工作台 —— 选单 + 真实游戏驱动
 *
 * 舞台不是自绘界面：右侧 <iframe id="game"> 加载的就是真实游戏入口
 * `scripts/index-online.html`（同一个服务器 / 同一个存档体系）。
 * 点左侧条目 = 在真实游戏里切到该项实际出现的界面 / 战斗回合：
 *   · mode 'home'   → UI.runAction('home') 回真实主界面（main.js 播 main_bg）
 *   · mode 'battle' → Main.startBattle(foe, { fighter, result, … }) 让真实战斗页
 *                    （SfFight）回放一段按条目写好的录像；音效由 ui-fight.js 里的
 *                    window.SfSfx 接线触发（走的是真实游戏代码，不是工作台代播）。
 *
 * 运行前提：本地起服务 `node server/index.js` 后打开
 *   http://127.0.0.1:3100/scripts/hd-showcase/index.html
 * （file:// 打不开同源 iframe 与 /api，会直接提示。）
 */
(function () {
  'use strict';

  const CAT = window.HD_SHOWCASE;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const DEMO_NAME = '演示松鼠';
  const DEMO_PASS = 'HdDemo2026';

  const state = {
    sectionId: 'audio',
    flat: [],
    curIdx: -1,
    curItem: null,
    entered: false,
    booting: false,
    loginTried: false,
    activeBattle: null,
    runToken: 0,
    pendingId: null,
  };

  const frame = $('game');
  let W = null; // iframe contentWindow（真实游戏）
  let Doc = null;

  /* ============================ 小工具 ============================ */
  function setStatus(text, cls) {
    const el = $('status');
    el.textContent = text || '';
    el.className = 'status' + (cls ? ' ' + cls : '');
  }
  function showFatal(text) {
    const el = $('fatal');
    el.textContent = text;
    el.hidden = false;
  }
  async function waitFor(fn, timeout, step) {
    const t0 = Date.now();
    while (Date.now() - t0 < (timeout || 10000)) {
      try { const v = fn(); if (v) return v; } catch (e) {}
      await sleep(step || 120);
    }
    return null;
  }

  /* ============================ 侧栏 ============================ */
  function renderTabs() {
    const host = $('section-tabs');
    host.innerHTML = '';
    for (const sec of CAT.sections) {
      const btn = document.createElement('button');
      btn.className = 'section-tab' + (sec.id === state.sectionId ? ' active' : '');
      btn.type = 'button';
      const count = sec.items ? sec.items.length + ' 项' : '';
      btn.innerHTML = `<span class="ico">${sec.icon || '•'}</span><span>${sec.title}</span>`
        + `<span class="pill">${sec.status === 'merged' ? '已并入' : '待并入'}</span>`
        + `<span class="cnt">${count}</span>`;
      btn.addEventListener('click', () => selectSection(sec.id));
      host.appendChild(btn);
    }
    $('brand-sub').textContent = '更新 ' + CAT.updated + ' · 舞台 = 真实游戏';
  }

  function renderList() {
    const host = $('item-list');
    host.innerHTML = '';
    const sec = CAT.sections.find((s) => s.id === state.sectionId);
    state.flat = sec.items || [];
    if (!state.flat.length) {
      const gt = document.createElement('div');
      gt.className = 'group-title';
      gt.textContent = '尚未并入 · 计划清单';
      host.appendChild(gt);
      for (const p of sec.planned || []) {
        const row = document.createElement('div');
        row.className = 'item pending';
        row.innerHTML = `<span class="dot" style="background:#5a6462"></span><span class="name">${p}</span><span class="n">待办</span>`;
        host.appendChild(row);
      }
      return;
    }
    let lastGroup = '', n = 0;
    state.flat.forEach((it, idx) => {
      if (it.group && it.group !== lastGroup) {
        lastGroup = it.group;
        const gt = document.createElement('div');
        gt.className = 'group-title';
        gt.textContent = it.group;
        host.appendChild(gt);
      }
      n++;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'item' + (state.curItem === it ? ' active' : '');
      btn.innerHTML = `<span class="dot ${it.merged === 'upgrade' ? 'upgrade' : ''}"></span>`
        + `<span class="name">${it.title}<small>${it.file} · ${it.mode === 'home' ? '主界面' : '战斗回合与结算'}</small></span>`
        + `<span class="n">${String(n).padStart(2, '0')}</span>`;
      btn.addEventListener('click', () => selectItem(idx));
      host.appendChild(btn);
    });
  }

  function renderInfo(it) {
    if (!it) { $('info').innerHTML = ''; return; }
    const sec = CAT.sections.find((s) => s.id === state.sectionId);
    if (sec && sec.status === 'pending') {
      $('info').innerHTML = `<h2>${sec.title}<span class="tag pending">待并入</span></h2>`
        + `<p class="desc">${sec.summary || ''}</p>`
        + `<ul class="planned">${(sec.planned || []).map((p) => '<li>' + p + '</li>').join('')}</ul>`;
      $('screen-chip').textContent = '';
      return;
    }
    const tag = it.merged === 'upgrade'
      ? '<span class="tag upgrade">升级替换</span>' : '<span class="tag">本次新增</span>';
    $('info').innerHTML = `
      <h2>${it.title}${tag}</h2>
      <div class="meta">
        <span>文件 <b>audio/${it.file}</b></span>
        <span>真实界面 <b>${it.screen}</b></span>
        <span>时长 <b>${it.duration}</b></span>
        <span>大小 <b>${it.size}</b></span>
      </div>
      <p class="desc">${it.desc}</p>
      ${it.mergedNote ? `<p class="desc" style="color:#ffe08a">${it.mergedNote}</p>` : ''}
      <code class="trigger">${it.trigger}</code>`;
    $('screen-chip').textContent = it.screen || '';
  }

  function selectSection(id) {
    if (state.sectionId === id) return;
    state.sectionId = id;
    renderTabs();
    const sec = CAT.sections.find((s) => s.id === id);
    if (sec.items && sec.items.length) {
      let idx = 0;
      if (state.curItem) { const k = sec.items.indexOf(state.curItem); if (k >= 0) idx = k; }
      selectItem(idx);
    } else {
      state.runToken++;
      stopBattle();
      state.curItem = null;
      state.curIdx = -1;
      renderList();
      renderInfo(sec);
      setStatus('该部分尚未并入真实游戏；并入后这里会直接打开对应的真实界面。', '');
    }
  }

  /* ============================ 真实游戏 iframe ============================ */
  // 真实游戏的 SfRender 节拍器在 window blur 时暂停（render.js 的 pageBlurred）。
  // 人在舞台外点选单/按钮时，iframe 的 window 会收到 blur；这里把「焦点回到 iframe」补回去，
  // 否则嵌在工作台里的真实游戏动画会停住。
  function wakeIframe() {
    if (!W) return;
    try { if (W.focus) W.focus(); } catch (e) {}
    try { W.dispatchEvent(new W.Event('focus')); } catch (e) {}
  }
  document.addEventListener('pointerdown', () => {
    if (!W) return;
    wakeIframe();
    setTimeout(wakeIframe, 60);
  }, true);

  function ensureAudioPoke() {
    if (!W) return;
    wakeIframe();
    // main.js 的首次手势解锁（armFirstGesture）与 js/sfx.js 都监听 window 的 pointerdown。
    // 在侧栏点击的同一拍里把事件送进 iframe，让真实游戏的 BGM / 音效可以出声。
    try {
      const Ev = W.PointerEvent || W.MouseEvent;
      W.dispatchEvent(new Ev('pointerdown', { bubbles: true, cancelable: true }));
    } catch (e) {}
    try { W.dispatchEvent(new W.KeyboardEvent('keydown', { bubbles: true, key: 'Shift' })); } catch (e) {}
  }

  async function boot() {
    if (state.booting || state.entered) return;
    state.booting = true;
    if (location.protocol === 'file:') {
      setStatus('请用本地服务打开工作台', 'err');
      showFatal('工作台直接驱动真实游戏页面（同源 iframe + /api），不能用 file:// 打开。\n\n请在仓库根目录运行（浏览器登录必须放行 browser 设备）：\n  ALLOW_BROWSER_DEVICES=true node server/index.js\n然后访问：\n  http://127.0.0.1:3100/scripts/hd-showcase/index.html');
      state.booting = false;
      return;
    }
    try {
      localStorage.setItem('ssdz-online-base', location.origin);
      localStorage.setItem('ssdz-online-first-run-done', '1');
      localStorage.setItem('ssdz-online-notice-seen', '1');
      localStorage.setItem('ssdz-online-release-seen', '99.0.0');
    } catch (e) {}

    setStatus('正在载入真实游戏（scripts/index-online.html）…');
    frame.src = new URL('../index-online.html', location.href).href;
    const ok = await waitFor(() => {
      W = frame.contentWindow;
      Doc = frame.contentDocument;
      return W && Doc && Doc.body && W.Online && W.OnlineUI && W.Main;
    }, 20000);
    if (!ok) {
      setStatus('真实游戏入口加载超时', 'err');
      showFatal('没有等到真实游戏页面就绪。\n请确认本地服务已启动（ALLOW_BROWSER_DEVICES=true node server/index.js），且 scripts/index-online.html 可以正常打开。');
      state.booting = false;
      return;
    }

    // 未登录 → 尝试用一次性演示账号登录真实游戏（与在右侧登录框里手点等效）。
    // 失败或不响应时不卡死：真实游戏登录框就在舞台上，用户可以直接在游戏里登录，这里继续等首页出现。
    if (!state.loginTried && Doc.querySelector('.online-login-card')) {
      state.loginTried = true;
      setStatus('正在用演示账号「' + DEMO_NAME + '」登录真实游戏…');
      const race = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error('timeout'); })]);
      let authOk = false, lastErr = null;
      try { await race(W.Online.login(DEMO_NAME, DEMO_PASS), 8000); authOk = true; } catch (e1) { lastErr = e1; }
      if (!authOk) {
        try { await race(W.Online.register(DEMO_NAME, DEMO_PASS), 8000); authOk = true; } catch (e2) { lastErr = e2; }
      }
      if (authOk) {
        try { await race(W.OnlineUI.enterGame(), 12000); } catch (e) {}
      } else {
        const msg = lastErr && (lastErr.message || lastErr.code) || lastErr;
        setStatus('自动登录未成功（' + msg + '）：请直接在右侧真实游戏里登录或注册，登录后会自动继续', 'err');
        if (lastErr && lastErr.code === 'DEVICE_REQUIRED') {
          setStatus('服务端未放行浏览器设备：请用 ALLOW_BROWSER_DEVICES=true node server/index.js 重启本地服务后刷新', 'err');
        }
      }
    }

    let homeOk = await waitFor(() => Doc.querySelector('#ui .classic-home') || Doc.querySelector('#ui .classic-page'), 5000);
    if (!homeOk) {
      // 等用户在真实游戏登录框里手动登录 / 等首页挂完
      homeOk = await waitFor(() => Doc.querySelector('#ui .classic-home') || Doc.querySelector('#ui .classic-page'), 180000, 400);
    }
    if (!homeOk) {
      setStatus('真实游戏已加载，但一直没进入首页（请在右侧游戏里登录，或刷新重试）', 'err');
      state.booting = false;
      return;
    }
    // 跳掉新手引导（演示账号用），关掉可能挡住画面的弹窗
    try { if (W.SfGuide && W.SfGuide.skip) W.SfGuide.skip(); } catch (e) {}
    try {
      // 新账号的引导气泡会跟着真实游戏同步反复出现；只在本工作台里隐藏它，不改游戏代码
      const st = Doc.createElement('style');
      st.textContent = '.sf-guide-view{display:none !important}';
      Doc.head.appendChild(st);
    } catch (e) {}
    await sleep(250);
    try { Doc.querySelectorAll('.classic-modal-overlay .modal-close').forEach((b) => b.click()); } catch (e) {}
    state.entered = true;
    state.booting = false;
    setStatus('真实游戏已就绪：右侧就是当前复刻版的真实界面', 'ok');
    if (state.pendingId) {
      const idx = state.flat.findIndex((x) => x.id === state.pendingId);
      state.pendingId = null;
      if (idx >= 0) selectItem(idx, true);
    }
  }

  /* ============================ 真实战斗回放 ============================ */
  function demoFighter(name, lv) {
    return {
      name: name, level: lv, power: 30, agility: 30, speed: 30, hp: 600, maxHp: 600,
      baseStats: { power: 30, agility: 30, speed: 30, hp: 600 },
      weapons: [{ id: 1, level: 5 }, { id: 5, level: 5 }],
      skills: [{ id: 6, level: 5 }, { id: 7, level: 5 }, { id: 12, level: 5 }, { id: 13, level: 5 },
        { id: 14, level: 5 }, { id: 15, level: 5 }, { id: 16, level: 5 }, { id: 17, level: 5 },
        { id: 18, level: 5 }, { id: 23, level: 5 }],
      gears: [], effects: {}, pets: [], isAI: false,
    };
  }

  function startDemoBattle(item, token) {
    const demo = item.demo || {};
    const me = demoFighter('演示松鼠', 30);
    const foe = demoFighter('野狼', 30);
    const rounds = (demo.rounds || []).map((r) => Object.assign({ isRound: 1 }, r));
    const lastRound = rounds[rounds.length - 1];
    const result = {
      winner: demo.winner === 1 ? 1 : 0,
      rounds: rounds,
      hpAfter: lastRound && Array.isArray(lastRound.hpAfter) ? lastRound.hpAfter.slice() : [me.hp, foe.hp],
      exp: demo.reward ? Number(demo.reward.exp) || 0 : 0,
    };
    ensureAudioPoke();
    let resolveDone;
    const rec = { token: token, done: null };
    rec.done = new Promise((r) => { resolveDone = r; });
    state.activeBattle = rec;
    setStatus('真实战斗中：' + (item.title || item.id) + '（SfFight 回放）', 'ok');
    const finish = () => {
      if (state.activeBattle === rec) {
        state.activeBattle = null;
        if (token === state.runToken) setStatus('真实游戏 · 回放结束，已回到主界面（重播可再看一遍）', 'ok');
      }
      resolveDone('end');
    };
    try {
      const p = W.Main.startBattle(foe, {
        fighter: me,
        result: result,
        cost: 0,
        region: 0,
        kind: 'challenge',
        useProps: false,
        skipChest: true,
        collectDrops: false,
        skipRecord: true,
        speedToggle: false,
        allowSkip: true,
        rewardFor: () => (demo.reward || { exp: 0, gold: 0 }),
        onEnd: finish,
        onError: () => {
          if (state.activeBattle === rec) {
            setStatus('战斗播放中断（素材/网络异常），可点「重播当前场景」重试', 'err');
            finish();
          }
        },
      });
      if (p && typeof p.catch === 'function') {
        p.catch((e) => {
          if (state.activeBattle === rec) {
            setStatus('无法开始真实战斗：' + (e && (e.message || e)), 'err');
            finish();
          }
        });
      }
    } catch (e) {
      setStatus('无法开始真实战斗：' + (e && (e.message || e)), 'err');
      finish();
    }
  }

  async function stopBattle() {
    const rec = state.activeBattle;
    if (!rec) return;
    try {
      const skip = Doc && Doc.querySelector('[aria-label="跳过战斗"]');
      if (skip) skip.dispatchEvent(new W.MouseEvent('click', { bubbles: true, cancelable: true }));
    } catch (e) {}
    const out = await Promise.race([rec.done, sleep(6000).then(() => 'timeout')]);
    if (out === 'timeout' && state.activeBattle === rec) {
      state.activeBattle = null;
      try { W.Main.showHome(); } catch (e) {}
    }
  }

  async function stopAnyBattle() {
    if (state.activeBattle) { await stopBattle(); return; }
    try {
      if (W && W.SfFight && W.SfFight.active && W.SfFight.active()) {
        const skip = Doc.querySelector('[aria-label="跳过战斗"]');
        if (skip) skip.dispatchEvent(new W.MouseEvent('click', { bubbles: true, cancelable: true }));
        await waitFor(() => !W.SfFight.active(), 6000);
      }
    } catch (e) {}
  }

  /* ============================ 场景执行 ============================ */
  function pollSfx() {
    try {
      const last = W && W.SfSfx && W.SfSfx.last && W.SfSfx.last();
      $('sfx-last').textContent = last ? ('游戏最近音效：' + last.file.replace(/^audio\//, '')) : '';
    } catch (e) {}
  }
  let sfxTimer = 0;
  function startSfxPoll() {
    clearInterval(sfxTimer);
    sfxTimer = setInterval(pollSfx, 350);
    pollSfx();
  }

  async function runCurrent() {
    const it = state.curItem;
    if (!it) return;
    if (!state.entered) { state.pendingId = it.id; setStatus('真实游戏启动中，就绪后自动演示：' + it.title); return; }
    const token = ++state.runToken;
    await stopAnyBattle();
    if (token !== state.runToken) return;
    ensureAudioPoke();
    startSfxPoll();
    if (it.mode === 'home') {
      setStatus('真实主界面（Main.showHome → playBgm("main")）', 'ok');
      try { W.UI.runAction('home'); } catch (e) { setStatus('回主界面失败：' + (e && e.message || e), 'err'); }
      return;
    }
    startDemoBattle(it, token);
  }

  function selectItem(idx, force) {
    if (idx < 0 || idx >= state.flat.length) return;
    const it = state.flat[idx];
    if (!force && it === state.curItem) { runCurrent(); return; }
    state.curIdx = idx;
    state.curItem = it;
    renderList();
    renderInfo(it);
    try { history.replaceState(null, '', '#' + state.sectionId + '/' + it.id); } catch (e) {}
    const active = document.querySelector('#item-list .item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
    runCurrent();
  }

  function step(delta) {
    if (!state.flat.length) return;
    selectItem((state.curIdx + delta + state.flat.length) % state.flat.length);
  }

  function goHomeScreen() {
    if (!state.entered) return;
    state.runToken++;
    stopAnyBattle().then(() => {
      try { W.UI.runAction('home'); } catch (e) {}
      setStatus('已回到真实主界面', 'ok');
    });
  }

  /* ============================ 控件 ============================ */
  $('btn-prev').addEventListener('click', () => step(-1));
  $('btn-next').addEventListener('click', () => step(1));
  $('btn-play').addEventListener('click', () => { if (state.curItem) selectItem(state.curIdx, true); });
  $('btn-home').addEventListener('click', goHomeScreen);
  window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === ' ') { e.preventDefault(); if (state.curItem) selectItem(state.curIdx, true); }
    else if (e.key === 'r' || e.key === 'R') goHomeScreen();
  });

  /* ============================ 启动 ============================ */
  function init() {
    renderTabs();
    const h = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    let itemId = null;
    if (h.includes('/')) {
      const parts = h.split('/');
      if (CAT.sections.some((s) => s.id === parts[0])) state.sectionId = parts[0];
      itemId = parts[1] || null;
    }
    renderTabs();
    const sec = CAT.sections.find((s) => s.id === state.sectionId);
    if (sec && sec.items && sec.items.length) {
      let idx = itemId ? sec.items.findIndex((x) => x.id === itemId) : 0;
      if (idx < 0) idx = 0;
      state.curIdx = idx;
      state.curItem = sec.items[idx];
      renderList();
      renderInfo(sec.items[idx]);
      state.pendingId = sec.items[idx].id;
    } else {
      renderList();
      renderInfo(sec);
    }
    boot();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
