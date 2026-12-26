/* HD 版并入工作台 —— 选单、音频播放与全部演示场景
 * 只依赖 data.js 提供的 window.HD_SHOWCASE 目录；新增并入内容时：
 *   1) 在 data.js 追加 section / item（item.scene 填场景 key）
 *   2) 在本文件 SCENES 里加同名场景函数，返回 1170×690 的设计稿 HTML
 */
(function () {
  'use strict';

  const CAT = window.HD_SHOWCASE;
  const AUDIO_BASE = '../../audio/';
  const IMG = '../../images/';
  const SQ = IMG + 'ui/characters/squirrel-classic.png';
  const MASTER = IMG + 'ui/characters/master-classic.png';
  const skill = (n) => IMG + 'ui/icons/skill/skill-' + n + '.svg';
  const weapon = (n) => IMG + 'ui/icons/weapon/weapon-' + n + '.svg';
  const acorn = IMG + 'ui/icons/gold-acorn.svg';

  /* ============================ 场景零件 ============================ */
  const fightBg = (cls) => `
    <div class="bg-fight ${cls || ''}">
      <div class="sun"></div>
      <div class="cloud c1"></div><div class="cloud c2"></div>
      <div class="ground"></div>
      <div class="grass-tuft" style="left:120px"></div><div class="grass-tuft" style="left:420px"></div>
      <div class="grass-tuft" style="left:730px"></div><div class="grass-tuft" style="left:1040px"></div>
    </div>`;

  const hp = (side, name, lv, pct) => `
    <div class="hpbar ${side}">
      <span>${name}</span><span class="lv">${lv}</span>
      <div class="hp-track"><div class="hp-fill" style="width:${pct}%"></div></div>
    </div>`;

  const fighters = (o) => {
    o = o || {};
    const l = o.leftCls || 'sprite left idle';
    const r = o.rightCls || 'sprite right idle d2';
    return `
      ${hp('left', o.leftName || '松鼠大侠', o.leftLv || 'Lv.42', o.leftHp == null ? 100 : o.leftHp)}
      ${hp('right', o.rightName || '野狼', o.rightLv || 'Lv.40', o.rightHp == null ? 100 : o.rightHp)}
      <div class="vs">VS</div>
      <img class="${l}" src="${SQ}" alt="">
      <img class="${r}" src="${SQ}" alt="">
      <div class="name-tag left">${o.leftName || '松鼠大侠'}</div>
      <div class="name-tag right">${o.rightName || '野狼'}</div>`;
  };

  const badge = (skillNo, title, big) => `
    <div class="skill-badge ${big ? 'big' : ''}"><img src="${skill(skillNo)}" alt="">${title}</div>`;

  const sub = (text, top) => `<div class="skill-sub" ${top ? 'style="top:' + top + 'px"' : ''}>${text}</div>`;

  const dmg = (text, x, y, cls) => `<div class="dmg ${cls || ''}" style="left:${x}px;top:${y}px">${text}</div>`;

  const BURST_RAYS = Array.from({ length: 12 }, (_, i) =>
    `<span style="--r:${i * 30}deg"></span>`).join('');

  const DICE_FACES = {
    1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
  };
  const dice = (n) => {
    const on = DICE_FACES[n] || DICE_FACES[1];
    return `<div class="dice">${Array.from({ length: 9 }, (_, i) =>
      `<i class="${on.includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;
  };

  /* ============================ 场景实现 ============================ */
  const SCENES = {
    /* ---- 主界面 BGM ---- */
    home: () => `
      <div class="scene bg-home">
        <div class="hill h1"></div><div class="hill h2"></div>
        <div class="tree t2"></div><div class="tree t3"></div>
        <span class="home-sparkle" style="left:760px;top:96px;animation-delay:.2s">✦</span>
        <span class="home-sparkle" style="left:990px;top:210px;animation-delay:.9s">✦</span>
        <span class="home-sparkle" style="left:640px;top:52px;animation-delay:1.5s">✦</span>
        <div class="logo">
          <div class="t1">松鼠大战</div>
          <div class="t2">ONLINE · 主界面</div>
        </div>
        <div class="menu">
          <div class="menu-btn">开始游戏</div>
          <div class="menu-btn ghost">继续游戏</div>
          <div class="menu-btn">系统设置</div>
        </div>
        <img class="home-master" src="${MASTER}" alt="">
        <img class="home-squirrel" src="${SQ}" alt="">
        <div class="home-ver">演示场景 · 主界面 BGM（循环）</div>
      </div>`,

    /* ---- 战斗 BGM ---- */
    fight: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({})}
        <div class="skill-bar">
          <img src="${skill(1)}" alt=""><img src="${skill(9)}" alt=""><img src="${skill(16)}" alt="">
        </div>
      </div>`,

    /* ---- 胜利结算 ---- */
    win: () => `
      <div class="scene">
        ${fightBg('victory')}
        ${fighters({ rightCls: 'sprite right idle dead-fade' })}
        <div class="result-veil" style="animation-delay:.15s"></div>
        <div class="gold-sparks">
          <span style="left:300px;top:120px;animation-delay:.2s">✦</span>
          <span style="left:860px;top:90px;animation-delay:.7s">✦</span>
          <span style="left:560px;top:60px;animation-delay:1.1s">✦</span>
          <span style="left:980px;top:420px;animation-delay:.5s">✦</span>
        </div>
        <div class="result-banner" style="animation-delay:.15s">胜 利！</div>
        <div class="result-card">
          <h3>战斗结算</h3>
          <div class="result-row"><span>获得经验</span><b>+120</b></div>
          <div class="result-row"><span>金松果</span><b>+30</b></div>
          <div class="result-row"><span>战利品</span><b>蓝碎片 ×2</b></div>
        </div>
      </div>`,

    /* ---- 失败结算 ---- */
    lose: () => `
      <div class="scene">
        ${fightBg('defeat')}
        ${fighters({ leftCls: 'sprite left idle dead-fade', rightHp: 62 })}
        <div class="result-veil" style="animation-delay:.15s"></div>
        <div class="result-banner lose" style="animation-delay:.15s">失 败…</div>
        <div class="result-card">
          <h3>再战一场</h3>
          <div class="result-row"><span>提示</span><b>调整装备 / 幻兽编队后再试一次</b></div>
          <div class="result-row"><span>本场对手</span><b>野狼（Lv.40）</b></div>
        </div>
      </div>`,

    /* ---- 普通攻击 ---- */
    normal: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left lunge', rightCls: 'sprite right recoil' })}
        <div class="slash" style="animation-delay:.28s"></div>
        <div class="flash-hit" style="animation-delay:.3s"></div>
        ${dmg('-36', 780, 330)}
        ${sub('普通攻击 · normalAttack.wav', 640)}
      </div>`,

    /* ---- 武器攻击 ---- */
    weapon: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left lunge', rightCls: 'sprite right recoil' })}
        <img class="weapon-swing" src="${weapon(1)}" alt="">
        <div class="slash gold" style="animation-delay:.28s;border-top-color:#ffd84a;border-right-color:#fff3b0"></div>
        <div class="flash-hit" style="animation-delay:.3s"></div>
        ${dmg('-88', 760, 320, 'gold')}
        ${sub('近战武器攻击 · weaponAttack.wav', 640)}
      </div>`,

    /* ---- 投掷武器 ---- */
    throw: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left cast', rightCls: 'sprite right idle d2' })}
        <img class="projectile spin" src="${weapon(4)}" alt="">
        <div class="flash-hit" style="animation-delay:.72s"></div>
        ${dmg('-64', 790, 330)}
        ${sub('投掷武器 · throwWeapon.wav', 640)}
      </div>`,

    /* ---- 普通出手 Think (fthj) ---- */
    think: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left lunge', rightCls: 'sprite right recoil' })}
        <div class="think-bubble">?</div>
        <div class="slash" style="animation-delay:.32s"></div>
        <div class="flash-hit" style="animation-delay:.34s"></div>
        ${dmg('-42', 780, 330)}
        ${sub('普通出手（Think / effect_skill_11）· fthj.wav', 640)}
      </div>`,

    /* ---- 受击 ---- */
    hit: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right recoil' })}
        <div class="flash-hit"></div>
        ${dmg('-128', 760, 300, 'big')}
        ${sub('受击 · hit.wav（可与其它音效叠播）', 640)}
      </div>`,

    /* ---- 倒地 / 死亡 ---- */
    die: () => `
      <div class="scene">
        ${fightBg('defeat')}
        ${hp('left', '松鼠大侠', 'Lv.42', 100)}
        ${hp('right', '野狼', 'Lv.40', 0)}
        <div class="vs">VS</div>
        <img class="sprite left idle" src="${SQ}" alt="">
        <img class="sprite right die-pose" src="${SQ}" alt="">
        <div class="dead-overlay"></div>
        <div class="impact-word" style="left:640px;top:210px;color:#e6ecec;-webkit-text-stroke:2px #2c3434;animation-delay:.35s">倒地</div>
        ${sub('Die.wav · 血量归零倒地', 640)}
      </div>`,

    /* ---- 跑动 / 闪避 ---- */
    dodge: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left lunge', rightCls: 'sprite right dodge-dash' })}
        <img class="dodge-ghost" src="${SQ}" alt="">
        <img class="dodge-ghost" style="animation-delay:.12s" src="${SQ}" alt="">
        <div class="miss">闪避！MISS</div>
        ${sub('RunAround · runAround.wav', 640)}
      </div>`,

    /* ---- 装死 ---- */
    fakeDie: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right fake-die-pose' })}
        ${badge(6, '装死')}
        <span class="zzz" style="left:930px;top:340px;animation-delay:.4s">Z</span>
        <span class="zzz" style="left:960px;top:310px;animation-delay:.8s">Z</span>
        <span class="zzz" style="left:990px;top:280px;animation-delay:1.2s">Z</span>
        ${sub('武技 6 · 危机时刻保命', 190)}
      </div>`,

    /* ---- 龟甲术 ---- */
    guijia: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right idle d2' })}
        <div class="shield-ring hex"></div>
        ${badge(7, '龟甲术')}
        ${sub('1 级抵消 20% 伤害 · 每级 +5%', 190)}
        ${dmg('-20%', 1010, 360, 'green')}
      </div>`,

    /* ---- 暴击 / 奋力一击 ---- */
    crit: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left lunge', rightCls: 'sprite right recoil' })}
        <div class="star-ring"></div>
        <div class="burst">${BURST_RAYS}</div>
        <div class="impact-word" style="left:830px;top:180px">暴击 ×2!</div>
        ${badge(9, '奋力一击')}
        ${dmg('-512', 790, 300, 'big gold pop')}
        ${sub('武技 9 · 下一次攻击造成 2 倍伤害', 190)}
      </div>`,

    /* ---- 师父驾到 ---- */
    master: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right idle d2' })}
        <div class="beam"></div>
        <img class="sprite master" src="${MASTER}" alt="">
        ${badge(13, '师父驾到')}
        ${dmg('+24', 300, 300, 'green pop')}
        <div class="float-note" style="left:250px;top:380px;animation-delay:.4s">下次攻击必中</div>
        ${sub('武技 13 · 回复师父等级×4 血量', 190)}
      </div>`,

    /* ---- 小宇宙爆发 ---- */
    spiritOut: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right idle d2' })}
        <div class="aura-ring" style="left:170px"></div>
        <div class="aura-ring r2" style="left:170px"></div>
        <div class="aura-ring r3" style="left:170px"></div>
        ${badge(14, '小宇宙爆发')}
        <div class="float-note" style="left:120px;top:400px;animation-delay:.3s">属性 +1%</div>
        <div class="float-note" style="left:330px;top:430px;animation-delay:.55s">马上行动</div>
        ${sub('武技 14 · 属性值增加 1%（最少 +1）', 190)}
      </div>`,

    /* ---- 通灵召唤 ---- */
    tongling: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left cast', rightCls: 'sprite right recoil' })}
        <div class="portal"></div>
        <div class="ghost-head"></div>
        ${badge(15, '通灵召唤')}
        <div class="flash-hit" style="animation-delay:.85s"></div>
        ${dmg('-35%+7', 740, 310, 'big blue pop')}
        ${sub('武技 15 · 对手当前生命 35% + 7', 190)}
      </div>`,

    /* ---- 绝对防御 ---- */
    absDefense: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left lunge', rightCls: 'sprite right idle d2' })}
        <div class="shield-ring gold"></div>
        ${badge(16, '绝对防御', true)}
        <div class="float-note" style="left:900px;top:430px;animation-delay:.35s">反弹 40% 伤害</div>
        ${sub('武技 16 · 抵消 100% 伤害并反弹 40%', 190)}
      </div>`,

    /* ---- 来点松果 ---- */
    eatNut: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right idle d2' })}
        <img class="nut-fly" src="${acorn}" alt="">
        ${badge(17, '来点松果')}
        <div class="heal-plus" style="left:250px;top:330px;animation-delay:.7s">+20</div>
        ${sub('武技 17 · 补血 20 点，吃完马上行动', 190)}
      </div>`,

    /* ---- 吸铁大法 ---- */
    magnetic: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left cast', rightCls: 'sprite right idle d2' })}
        <img class="pull-weapon w1" src="${weapon(2)}" alt="">
        <img class="pull-weapon w2" src="${weapon(6)}" alt="">
        <img class="pull-weapon w3" src="${weapon(9)}" alt="">
        <div class="magnet-line" style="left:400px;top:360px;width:380px"></div>
        <div class="magnet-line" style="left:400px;top:300px;width:360px;transform:rotate(-12deg)"></div>
        ${badge(18, '吸铁大法')}
        ${dmg('-16', 790, 330)}
        ${sub('武技 18 · 10% 使对手不使用武器', 190)}
      </div>`,

    /* ---- 幸运一击 ---- */
    lucky: () => `
      <div class="scene">
        ${fightBg()}
        ${fighters({ leftCls: 'sprite left idle', rightCls: 'sprite right idle d2' })}
        <div class="result-veil" style="animation-delay:.1s"></div>
        ${dice(5)}
        ${badge(23, '幸运一击')}
        <div class="impact-word" style="left:270px;top:430px;font-size:46px;-webkit-text-stroke:2px #8a4a12;animation-delay:.5s">必中 · 随机 1–6 倍</div>
        ${dmg('×5', 820, 260, 'big gold pop')}
      </div>`,
  };

  /* ============================ 状态 ============================ */
  const $ = (id) => document.getElementById(id);
  const state = {
    sectionId: 'audio',
    itemById: new Map(),
    flat: [],          // 当前 section 的可播放项
    curIdx: -1,
    autoNext: false,
    muted: false,
    volume: 0.8,
    audio: null,
    pendingPlay: false,
    errTimer: 0,
  };

  // 展平 audio items，建索引
  for (const sec of CAT.sections) {
    for (const it of (sec.items || [])) {
      state.itemById.set(sec.id + '/' + it.id, { sec, item: it });
    }
  }

  /* ============================ 侧栏渲染 ============================ */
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
    $('brand-sub').textContent = '更新 ' + CAT.updated;
  }

  function renderList() {
    const host = $('item-list');
    host.innerHTML = '';
    const sec = CAT.sections.find((s) => s.id === state.sectionId);
    state.flat = sec.items || [];
    if (!state.flat.length) {
      const div = document.createElement('div');
      div.className = 'group-title';
      div.textContent = '该部分尚未并入，下面是计划清单';
      host.appendChild(div);
      state.pendingSection = sec;
      const active = state.curIdx >= 0 && state.curItem && state.curItem.sec === sec ? state.curItem.item.id : null;
      for (const p of sec.planned || []) {
        const row = document.createElement('div');
        row.className = 'item';
        row.innerHTML = `<span class="dot" style="background:#5a6462"></span><span class="name">${p}</span><span class="n">待办</span>`;
        host.appendChild(row);
      }
      return;
    }
    state.pendingSection = null;
    let lastGroup = '';
    let n = 0;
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
      btn.className = 'item' + (state.curItem && state.curItem.item === it ? ' active' : '');
      btn.dataset.idx = String(idx);
      btn.innerHTML = `<span class="dot ${it.merged === 'upgrade' ? 'upgrade' : ''}"></span>`
        + `<span class="name">${it.title}<small>${it.file} · ${it.scene} 场景</small></span>`
        + `<span class="n">${String(n).padStart(2, '0')}</span>`;
      btn.addEventListener('click', () => selectItem(idx));
      host.appendChild(btn);
    });
  }

  function selectSection(id) {
    if (state.sectionId === id) return;
    state.sectionId = id;
    renderTabs();
    const sec = CAT.sections.find((s) => s.id === id);
    if (sec.items && sec.items.length) {
      renderList();
      const keep = state.curItem && state.curItem.sec === sec ? state.curItem.item.id : sec.items[0].id;
      const idx = sec.items.findIndex((x) => x.id === keep);
      selectItem(idx < 0 ? 0 : idx);
    } else {
      stopAudio();
      state.curItem = null;
      renderList();
      showPending(sec);
    }
  }

  /* ============================ 场景与信息 ============================ */
  const stageInner = $('stage-inner');
  const stage = $('stage');
  const badgeEl = $('stage-badge');

  function fitStage() {
    const w = stage.clientWidth;
    const k = w / 1170;
    stageInner.style.transform = 'scale(' + k + ')';
  }
  window.addEventListener('resize', fitStage);

  let curSceneKey = '';
  function setScene(sceneKey) {
    curSceneKey = sceneKey;
    const fn = SCENES[sceneKey];
    stageInner.innerHTML = fn ? fn() : '<div class="scene" style="display:grid;place-items:center;color:#8fa39a">场景待实现：' + sceneKey + '</div>';
    // 重新挂载 = 所有 CSS 动画从头播
  }

  function showInfo(item) {
    const mergedTag = item.merged === 'upgrade'
      ? '<span class="tag upgrade">升级替换</span>'
      : '<span class="tag">本次新增</span>';
    $('info').innerHTML = `
      <h2>${item.title}${mergedTag}</h2>
      <div class="meta">
        <span>文件 <b>audio/${item.file}</b></span>
        <span>演示场景 <b>${item.scene}</b></span>
        <span>时长 <b>${item.duration}</b></span>
        <span>大小 <b>${item.size}</b></span>
        <span>并入状态 <b>已写入 audio/</b></span>
      </div>
      <p class="desc">${item.desc}</p>
      ${item.mergedNote ? `<p class="desc" style="color:#ffe08a">${item.mergedNote}</p>` : ''}
      <code class="trigger">${item.trigger}</code>
      <div id="audio-error" class="audio-error"></div>`;
  }

  function showPending(sec) {
    stageInner.innerHTML = `
      <div class="scene" style="background:linear-gradient(160deg,#1c2a24,#12181a);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:18px;color:#cfe0d4">
        <div style="font-size:84px;opacity:.6">${sec.icon || '✦'}</div>
        <div style="font-size:34px;font-weight:800;color:#fff7e6">${sec.title}</div>
        <div style="font-size:20px;color:#9fb0a8">待并入 · 场景将在并入后出现在这里</div>
      </div>`;
    badgeEl.innerHTML = `<b>${sec.title}</b><small>待并入</small>`;
    $('info').innerHTML = `
      <h2>${sec.title}<span class="tag pending">待并入</span></h2>
      <p class="desc">${sec.summary || ''}</p>
      <ul class="planned">${(sec.planned || []).map((p) => '<li>' + p + '</li>').join('')}</ul>`;
    $('time').textContent = '— / —';
    $('progress-fill').style.width = '0%';
    $('btn-auto').classList.remove('on');
    $('btn-auto').textContent = '连播：关';
  }

  /* ============================ 音频 ============================ */
  function ensureAudio() {
    if (state.audio) return state.audio;
    const a = new Audio();
    a.preload = 'auto';
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('durationchange', onTime);
    a.addEventListener('ended', onEnded);
    a.addEventListener('error', onAudioError);
    state.audio = a;
    return a;
  }

  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    const m = Math.floor(t / 60), s = Math.floor(t % 60);
    return m + ':' + String(s).padStart(2, '0');
  }

  function onTime() {
    const a = state.audio; if (!a) return;
    const d = isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
    $('progress-fill').style.width = d ? Math.min(100, (a.currentTime / d) * 100) + '%' : '0%';
    $('time').textContent = fmt(a.currentTime) + ' / ' + fmt(d);
  }

  function onAudioError() {
    const el = $('audio-error');
    if (el) el.textContent = '音频加载失败：' + (state.curItem ? 'audio/' + state.curItem.item.file : '');
  }

  function onEnded() {
    if (!state.curItem) return;
    if (state.autoNext && !state.curItem.item.loop && state.flat.length) {
      setTimeout(() => {
        if (state.autoNext) selectItem((state.curIdx + 1) % state.flat.length);
      }, 450);
    }
  }

  function stopAudio() {
    const a = state.audio;
    if (a) { a.pause(); try { a.currentTime = 0; } catch (e) {} }
    $('progress-fill').style.width = '0%';
  }

  function playCurrent() {
    if (!state.curItem) return;
    const it = state.curItem.item;
    const a = ensureAudio();
    a.pause();
    a.src = AUDIO_BASE + it.file;
    a.loop = !!it.loop;
    a.volume = state.muted ? 0 : state.volume;
    try { a.currentTime = 0; } catch (e) {}
    const p = a.play();
    if (p && p.catch) {
      p.catch(() => {
        // 浏览器自动播放策略：需要用户手势；点击重播按钮即可
        const el = $('audio-error');
        if (el) el.textContent = '点击页面任意处或「重播」开始播放（浏览器要求用户手势）。';
      });
    }
  }

  let lastItemClick = 0;
  function selectItem(idx) {
    if (idx < 0 || idx >= state.flat.length) return;
    const it = state.flat[idx];
    state.curIdx = idx;
    state.curItem = { sec: CAT.sections.find((s) => s.id === state.sectionId), item: it };
    renderList();
    setScene(it.scene);
    showInfo(it);
    badgeEl.innerHTML = `<b>${it.title}</b><small>audio/${it.file} · 场景 ${it.scene}</small>`;
    $('btn-auto').classList.toggle('on', state.autoNext);
    playCurrent();
    try { history.replaceState(null, '', '#' + state.sectionId + '/' + it.id); } catch (e) {}
    // 让当前项滚进视野
    const active = document.querySelector('#item-list .item.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  function replayCurrent() {
    if (!state.curItem) return;
    setScene(state.curItem.item.scene);
    playCurrent();
  }

  function step(delta) {
    if (!state.flat.length) return;
    const next = (state.curIdx + delta + state.flat.length) % state.flat.length;
    selectItem(next);
  }

  /* ============================ 控件 ============================ */
  $('btn-prev').addEventListener('click', () => step(-1));
  $('btn-next').addEventListener('click', () => step(1));
  $('btn-play').addEventListener('click', replayCurrent);
  $('btn-auto').addEventListener('click', () => {
    state.autoNext = !state.autoNext;
    $('btn-auto').classList.toggle('on', state.autoNext);
    $('btn-auto').textContent = '连播：' + (state.autoNext ? '开' : '关');
  });
  $('volume').addEventListener('input', (e) => {
    state.volume = Math.min(1, Math.max(0, Number(e.target.value) / 100));
    if (state.audio) state.audio.volume = state.muted ? 0 : state.volume;
  });
  $('btn-mute').addEventListener('click', toggleMute);
  function toggleMute() {
    state.muted = !state.muted;
    $('btn-mute').textContent = state.muted ? '🔇' : '🔊';
    if (state.audio) state.audio.volume = state.muted ? 0 : state.volume;
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === ' ') { e.preventDefault(); replayCurrent(); }
    else if (e.key === 'm' || e.key === 'M') toggleMute();
  });

  /* ============================ 启动 ============================ */
  function boot() {
    fitStage();
    renderTabs();
    renderList();
    // 支持 #audio/main_bg 深链
    let sectionId = null, itemId = null;
    const h = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    if (h.includes('/')) { sectionId = h.split('/')[0]; itemId = h.split('/')[1]; }
    if (sectionId && CAT.sections.some((s) => s.id === sectionId)) state.sectionId = sectionId;
    renderTabs();
    const sec = CAT.sections.find((s) => s.id === state.sectionId);
    if (sec && sec.items && sec.items.length) {
      renderList();
      let idx = itemId ? sec.items.findIndex((x) => x.id === itemId) : 0;
      if (idx < 0) idx = 0;
      // 首次进入不自动播音（浏览器会拦截），先摆好场景；点击任意项或重播即响
      state.curIdx = idx;
      state.curItem = { sec, item: sec.items[idx] };
      renderList();
      setScene(sec.items[idx].scene);
      showInfo(sec.items[idx]);
      badgeEl.innerHTML = `<b>${sec.items[idx].title}</b><small>audio/${sec.items[idx].file} · 场景 ${sec.items[idx].scene}</small>`;
      const a = ensureAudio();
      a.src = AUDIO_BASE + sec.items[idx].file;
      a.volume = state.volume;
      history.replaceState(null, '', '#' + sec.id + '/' + sec.items[idx].id);
      // 首次手势后再播
      const once = () => { if (state.curItem && state.audio && state.audio.paused && !state.audio.ended) playCurrent(); window.removeEventListener('pointerdown', once); };
      window.addEventListener('pointerdown', once);
    } else {
      selectSection(state.sectionId);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
