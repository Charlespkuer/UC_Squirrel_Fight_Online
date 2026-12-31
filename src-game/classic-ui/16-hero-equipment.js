  function heroGearListOf(hero) {
    if (hero && Array.isArray(hero.gearList) && hero.gearList.length) return hero.gearList;
    const rows = [];
    if (!window.gearMap || typeof gearMap.each !== 'function' || !State.gearInst) return rows;
    gearMap.each((key, row) => {
      const id = Number(row && row.id != null ? row.id : key);
      const gear = State.gearInst(id);
      if (!gear || !Number.isInteger(Number(gear.type))) return;
      rows.push({ id, name: gear.name || ('装备 ' + id), type: Number(gear.type),
        quality: Math.max(0, Math.min(5, Number(gear.quality) || 0)), setId: Number(gear.setId) || 0 });
    });
    rows.sort((a, b) => (b.quality - a.quality) || (a.setId - b.setId) || (a.type - b.type) || (a.id - b.id));
    return rows;
  }

  function heroGearPic(g) {
    const part = ['头', '拳', '衣', '鞋'][Number(g && g.type)] || '装';
    return '<i class="hero-gear-glyph" aria-hidden="true">' + part + '</i>' +
      '<img alt="" src="' + gearIconSrc(g && g.id) + '" ' +
      'onerror="this.style.display=\'none\';this.parentNode.classList.add(\'missing\')">';
  }

  function repaintHeroStatusAppearance(hero) {
    if (!hero) return;
    const canvas = $('.status-character');
    if (canvas) portrait(canvas, { still: true });
    const count = heroAppearanceSlots(hero).filter(Boolean).length;
    $$('.status-lines dt').forEach((dt) => {
      if (String(dt.textContent || '').indexOf('外观装备') < 0) return;
      const dd = dt.nextElementSibling;
      if (dd) dd.textContent = count + ' 件';
    });
  }

  function openHeroGears(pg, context) {
    const hero = context && context.hero;
    if (!hero) return null;
    const list = heroGearListOf(hero);
    if (!list.length) { notice('装备字典还没有加载。'); return null; }
    const total = Math.max(1, Math.ceil(list.length / 6));
    const page = Math.max(0, Math.min(total - 1, Number(pg) || 0));
    const slotNames = ['头部', '手部', '身体', '脚部'];
    const byId = new Map(list.map((g) => [Number(g.id), g]));
    const slots = heroAppearanceSlots(hero);
    const slotLabel = (g, fallback) => g
      ? '<span class="gear-slot-name q' + Number(g.quality || 0) + '">' + esc(g.name) + '</span>'
      : '<span class="gear-empty">' + fallback + '</span>';
    const slotCell = (part) => {
      const id = Number(slots[part]) || 0, g = id ? byId.get(id) : null;
      return '<button class="catalog-cell" data-hero-gear-slot="' + part + '"' + (g ? '' : ' disabled') +
        ' aria-label="' + slotNames[part] + '：' + (g ? esc(g.name) : '未穿戴') + '">' +
        '<span class="item-icon">' + (g ? heroGearPic(g) : '') + '</span>' + slotLabel(g, slotNames[part]) + '</button>';
    };
    const card = (g) => {
      const id = Number(g.id), used = Number(slots[Number(g.type)]) === id;
      return '<button class="catalog-cell' + (used ? ' selected' : '') + '" data-hero-gear-card="' + id + '"' +
        ' data-gear-type="' + Number(g.type) + '" aria-pressed="' + (used ? 'true' : 'false') + '"' +
        ' title="' + esc(g.name + (g.setLabel ? ' · ' + g.setLabel : '') + ' · ' + (['普通', '优秀', '杰出', '卓越', '传说', '黑色'][g.quality] || '') + '装 · ' + (['头部', '手部', '身体', '脚部'][g.type] || '') + ' · 仅外观') + '">' +
        '<span class="item-icon">' + heroGearPic(g) + (used ? '<span class="equipped-check">✓</span>' : '') + '</span>' +
        '<span class="item-caption q' + Number(g.quality || 0) + '">' + esc(g.name) + '</span></button>';
    };
    const shown = list.slice(page * 6, page * 6 + 6);
    const content = '<p class="gear-note">全部装备均可选；每套四件齐全，仅改变造型，所有属性 0 加成。</p>' +
      '<div class="gear-layout"><div class="gear-slots">' + [0, 1, 2, 3].map(slotCell).join('') + '</div>' +
      '<div class="gear-list">' + shown.map(card).join('') +
        Array.from({ length: 6 - shown.length }, () => '<div class="catalog-cell empty-slot" aria-hidden="true"><span class="item-icon"></span></div>').join('') +
      '</div></div>' +
      '<span class="gear-capacity">共 ' + list.length + ' 件　' + (page + 1) + '/' + total + '</span>' +
      (page > 0 ? '<div class="page-arrow prev">' + btn('‹', 'prev', 'arrow') + '</div>' : '') +
      (page < total - 1 ? '<div class="page-arrow">' + btn('›', 'next', 'arrow') + '</div>' : '');
    const m = modal('外观装备', content, [{ label: '返回', cls: 'gold', run: () => { if (context.redraw) context.redraw(); } }]);
    if (!m || !m.element) return m;
    installVectorChrome(m.element);
    m.element.classList.add('gear-overlay', 'hero-gear-overlay');
    const box = $('.classic-modal', m.element);
    if (box) box.classList.add('gear-modal', 'hero-gear-modal');
    const slotsHost = $('.gear-slots', m.element);
    const paintSlots = () => {
      if (!slotsHost) return;
      slotsHost.innerHTML = [0, 1, 2, 3].map(slotCell).join('');
      $$('[data-hero-gear-slot]', slotsHost).forEach((b) => {
        b.onclick = () => {
          const part = Number(b.dataset.heroGearSlot);
          if (!(Number(slots[part]) > 0)) return;
          slots[part] = 0;
          applySlots();
        };
      });
    };
    const sync = () => {
      paintSlots();
      $$('[data-hero-gear-card]', m.element).forEach((b) => {
        const id = Number(b.dataset.heroGearCard), type = Number(b.dataset.gearType);
        const used = Number(slots[type]) === id;
        b.classList.toggle('selected', used);
        b.setAttribute('aria-pressed', used ? 'true' : 'false');
        const icon = $('.item-icon', b);
        if (!icon) return;
        let check = $('.equipped-check', icon);
        if (used && !check) icon.insertAdjacentHTML('beforeend', '<span class="equipped-check">✓</span>');
        else if (!used && check) check.remove();
      });
    };
    const applySlots = () => {
      const next = slots.slice();
      let out;
      if (typeof hero.onEquip === 'function') out = hero.onEquip(next);
      else if (hero.mode === 'setup') { hero.appearance = next.slice(); out = { ok: true, appearance: next.slice() }; }
      else out = { ok: false, msg: '外观保存失败。' };
      if (!out || out.ok === false) {
        toast((out && out.msg) || '外观保存失败。');
        const old = heroAppearanceSlots(hero);
        for (let i = 0; i < 4; i++) slots[i] = old[i];
        sync();
        return;
      }
      if (out.appearance) hero.appearance = out.appearance;
      else if (hero.mode === 'setup') hero.appearance = next.slice();
      sync();
      repaintHeroStatusAppearance(hero);
    };
    paintSlots();
    $$('[data-hero-gear-card]', m.element).forEach((b) => {
      b.onclick = () => {
        const id = Number(b.dataset.heroGearCard), type = Number(b.dataset.gearType);
        if (!(id > 0) || !Number.isInteger(type)) return;
        slots[type] = Number(slots[type]) === id ? 0 : id;
        applySlots();
      };
    });
    $('[data-action="prev"]', m.element) && $('[data-action="prev"]', m.element).addEventListener('click', () => { m.close(); openHeroGears(page - 1, context); });
    $('[data-action="next"]', m.element) && $('[data-action="next"]', m.element).addEventListener('click', () => { m.close(); openHeroGears(page + 1, context); });
    return m;
  }

  // 现代勇者页入口：返回 { refresh } 方便换外观层重画时保留当前页签。
  function openHeroPage(hero, opts) {
    if (!hero) return null;
    const state = { tab: (opts && opts.tab) || 'status', pages: { weapon: 0, skill: 0 } };
    const ctrl = {
      refresh: () => { ctrl.element = heroPageOpen(hero, opts || {}, state); return ctrl.element; },
      tab: () => state.tab,
      element: null,
    };
    ctrl.element = heroPageOpen(hero, opts || {}, state);
    return ctrl;
  }

  function openHeroTrainModal(hero, refresh) {
    const refs = heroRefItems(hero).filter((it) => it.level < 15 && !(it.kind === 'skill' && [6, 13].includes(it.id)));
    if (!refs.length) { toast('没有可修炼的武技。'); return; }
    const coins = Math.max(0, Math.floor(Number(hero.coins) || 0));
    if (coins <= 0) { toast('铸币不足（需要 1 枚）。'); return; }
    const rows = refs.map((it) => {
      const maxed = it.level >= 15;
      return '<button type="button" class="hero-train-row" data-hero-train-ref="' + esc(it.ref) + '"' + (maxed ? ' disabled' : '') + '>' +
        '<span class="hero-train-icon">' + icon(it.kind, it.id, false, false, it.level > 10) + '</span>' +
        '<span class="hero-train-name"><b>' + esc(it.name) + '</b><em>' + heroLevelText(it.level) + ' → ' +
          heroLevelText(Math.min(15, it.level + 1)) + '~' + heroLevelText(Math.min(15, it.level + 3)) + '</em></span>' +
        '<span class="hero-train-cost">1 铸币<br><i>+1~3 级</i></span></button>';
    }).join('');
    const m = modal('铸币修炼', '<div class="hero-train-panel"><p>选择一门武技，必定提升 <b>1~3</b> 个小级（封顶真5）。' +
      '当前铸币 <b class="gold-text">' + coins + '</b> 枚。</p><div class="hero-train-list">' + rows + '</div></div>',
      [{ label: '返回', cls: 'muted' }], { small: true });
    if (m && m.element) {
      m.element.classList.add('hero-train-modal');
      m.element.querySelectorAll('[data-hero-train-ref]').forEach((b) => {
        b.onclick = () => {
          const out = hero.onCoinTrain ? hero.onCoinTrain(b.dataset.heroTrainRef) : { ok: false, msg: '铸币修炼暂不可用。' };
          m.close();
          if (!out || !out.ok) { modal('铸币修炼', '<p>' + esc((out && out.msg) || '修炼失败。') + '</p>', [{ label: '返回', cls: 'muted', run: refresh }], { small: true }); return; }
          refresh();
          toast(out.msg + '，剩余 ' + Math.max(0, Number(out.left) || 0) + ' 枚铸币。');
          openHeroTrainModal(hero, refresh);
        };
      });
    }
  }
