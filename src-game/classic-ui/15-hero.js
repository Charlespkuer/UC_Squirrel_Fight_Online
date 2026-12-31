  function heroAppearanceSlots(hero) {
    const slots = [0, 0, 0, 0];
    for (const raw of (Array.isArray(hero.appearance) ? hero.appearance : [])) {
      const item = (raw && typeof raw === 'object') ? raw : { id: Number(raw) };
      const id = Number(item.id);
      if (!(id > 0)) continue;
      const type = Number.isFinite(Number(item.type)) ? Number(item.type)
        : (State.gearPart ? State.gearPart(id) : (State.gearInst(id) || {}).type);
      if (Number.isInteger(type) && type >= 0 && type <= 3 && !slots[type]) slots[type] = id;
    }
    return slots;
  }
  function heroStatusFields(hero) {
    const setup = hero.mode === 'setup', picks = heroPickRefs(hero);
    const allocation = setup && typeof hero.statState === 'function' ? hero.statState() : null;
    const pool = Math.max(0, Number(allocation && allocation.pool) || 0);
    const stats = heroSourceStats(hero), hp = hero.hp || {};
    const max = setup ? HERO_PICK_LIMIT : Math.max(1, Number(hp.maxHp) || stats.maxHp);
    const value = setup ? picks.length : Math.max(0, Number(hp.hp) || 0);
    const ready = picks.length === HERO_PICK_LIMIT && pool === 0;
    const coins = Math.max(0, Number(hero.coins) || 0);
    let action = btn(setup ? '开始冒险' : '铸币修炼', setup ? 'hero-start' : 'hero-train', 'gold');
    if (setup ? !ready : coins <= 0) action = action.replace('<button', '<button disabled');

    const lines = setup
      ? '<dt>武技：</dt><dd>' + picks.length + '/' + HERO_PICK_LIMIT + '</dd>' +
        '<dt>四维分配：</dt><dd>' + (pool ? '余' + pool + '点' : '已分配') + '</dd>' +
        '<dt>外观装备：</dt><dd>' + heroAppearanceSlots(hero).filter(Boolean).length + ' 件</dd>'
      : '<dt>累计胜利：</dt><dd>' + Math.max(0, Number(hero.wins) || 0) + '</dd>' +
        '<dt>当前铸币：</dt><dd>' + coins + '</dd>';
    const exp = setup ? '' : '<div class="status-exp"><span class="home-exp-label">生命</span>' +
      '<div class="exp-meter"><i style="width:' + Math.max(0, Math.min(100, value / max * 100)) + '%"></i><span>' + value + '/' + max + '</span></div></div>';
    return exp + '<dl class="status-lines">' + lines + '</dl><div class="status-buttons">' +
      btn('外观装备', 'hero-gear', 'gold', true) + action + '</div>';
  }
  function heroOwnedMap(hero) {
    const map = new Map();
    for (const it of heroPickRefs(hero)) map.set(heroPickKey(it), { kind: it.kind, id: it.id, level: 5 });
    for (const it of heroRefItems(hero)) map.set(heroPickKey(it), {
      kind: it.kind, id: it.id, level: it.level, name: it.name, ref: it.ref });
    return map;
  }
  function heroPageOpen(hero, opts, state) {
    const o = opts || {};
    const tab = state.tab || 'status';
    const context = { hero, state, redraw: () => heroPageOpen(hero, o, state) };
    const p = tab === 'status' ? openStatusDom(context)
      : openCatalog(tab === 'weapons' ? 'weapon' : 'skill', state.pages[tab === 'weapons' ? 'weapon' : 'skill'], context);
    const back = $('[data-action="home"]', p);
    if (back) {
      back.onclick = (ev) => { if (ev && ev.preventDefault) ev.preventDefault(); if (hero.onBack) hero.onBack(); else home(); };
    }
    $$('.classic-tabs .uc-tab', p).forEach((b) => {
      const key = b.dataset && b.dataset.action;
      if (key !== 'status' && key !== 'weapons' && key !== 'skills') return;
      b.onclick = () => {
        if (key === state.tab) return;
        state.tab = key;
        heroPageOpen(hero, o, state);
      };
    });
    $$('[data-hero-stat]', p).forEach((b) => {
      b.onclick = () => {
        if (!hero.onAdjustStat) return;
        const parts = String(b.dataset.heroStat || '').split(':');
        const out = hero.onAdjustStat(parts[0], parts[1]);
        if (out && out.ok === false) { toast(out.msg || '无法调整。'); return; }
        heroPageOpen(hero, o, state);
      };
    });
    const start = $('[data-action="hero-start"]', p);
    if (start) {
      start.onclick = () => {
        if (start.disabled) {
          const picks = heroPickRefs(hero).length;
          toast(picks < HERO_PICK_LIMIT ? ('还需点亮 ' + (HERO_PICK_LIMIT - picks) + ' 个武技。') : '先把可分配点分配完。');
          return;
        }
        if (hero.onStart) hero.onStart();
      };
    }
    const gear = $('[data-action="hero-gear"]', p);
    if (gear) gear.onclick = () => {
      if (hero.onEquip) openHeroGears(0, context);
      else if (hero.onGears) hero.onGears();
    };
    const train = $('[data-action="hero-train"]', p);
    if (train) train.onclick = () => openHeroTrainModal(hero, () => heroPageOpen(hero, o, state));
    const log = $('[data-action="hero-log"]', p);
    if (log) log.onclick = () => {
      const lines = (Array.isArray(hero.log) ? hero.log : []).slice(-20).reverse();
      modal('成长记录', '<p>累计胜利 ' + Math.max(0, Number(hero.wins) || 0) + ' 场 · 巡逻胜利 ' +
        Math.max(0, Number(hero.patrolWins) || 0) + ' 场 · 不占上限 ' + Math.max(0, Number(hero.uncapped) || 0) + ' 项</p>' +
        (lines.length ? '<ol>' + lines.map(line => '<li>' + esc(line) + '</li>').join('') + '</ol>' : '<p>每场胜利后获得一次勇者成长。</p>'),
        [{ label: '返回', cls: 'muted' }], { small: true });
    };
    const blade = $('[data-action="hero-blade"]', p);
    if (blade) blade.onclick = () => {
      const info = hero.blade;
      modal('勇者之剑', '<p>' + (info ? '破镜 ×' + Math.max(0, Number(info.stacks) || 0) + '：魔王·镜的力量 −' +
        Math.round(Number(info.powerCut) * 100) + '%、生命上限 −' + Math.round(Number(info.hpCut) * 100) + '%。' :
        '击败巡逻魔王后，断锋会在镜中回应你。') + '</p>', [{ label: '返回', cls: 'muted' }], { small: true });
    };
    const canvas = $('.status-character', p);
    if (canvas) portrait(canvas, { still: true });
    return p;
  }
