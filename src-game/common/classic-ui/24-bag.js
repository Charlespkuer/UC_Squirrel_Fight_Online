  const BAG_PAGE_SIZE = 6;
  const EXCHANGE_GEMS = [101, 102, 103, 104, 105, 106];
  const EXCHANGE_PROPS = [24, 25, 26, 45, 46, 51, ...EXCHANGE_GEMS];
  let bagPage = 0, selectedProp = 0, bagFocusProp = 0;

  function focusBagProp(id) { bagFocusProp = Number(id) || 0; }

  function bagItems(mode) {
    const items = [];
    const black = State.blackGearEnabled();
    const add = (id) => {
      const v = propMap.getValue(id);
      if (v) items.push({ ...v, id });
    };
    if (mode === 'exchange') {
      for (const id of EXCHANGE_PROPS) add(id);
      if (black) { add(77); add(78); }
      return items;
    }

    const shop = mode === true;
    propMap.each((key, v) => {
      const id = Number(key);
      if (!black && State.BLACK_PROP_IDS.includes(id)) return;
      if (shop ? v.buy === 'true' : State.bagCountOf(id) > 0) items.push({ ...v, id });
    });
    // 开完金宝箱后即使数量为零，也要保留领取结果的入口。
    if (!shop && State.chestState() && !items.some(it => it.id === 90)) add(90);
    return items.sort((a, b) => Number(b.id === 89) - Number(a.id === 89) || a.id - b.id);
  }

  function bagSlice(mode, requested, focus) {
    const items = bagItems(mode);
    const total = Math.max(1, Math.ceil(items.length / BAG_PAGE_SIZE));
    const index = focus ? items.findIndex(it => it.id === focus) : -1;
    const target = index >= 0 ? Math.floor(index / BAG_PAGE_SIZE) : Math.floor(Number(requested) || 0);
    const current = Math.max(0, Math.min(target, total - 1));
    const first = current * BAG_PAGE_SIZE;
    return { current, total, shown: items.slice(first, first + BAG_PAGE_SIZE) };
  }

  function bagItemLabel(it, shop) {
    return it.name + (shop ? '，' + it.price + '金松果' : '，拥有' + State.bagCountOf(it.id) + '个');
  }

  function bagCell(it, shop) {
    const selected = it.id === selectedProp;
    const caption = shop ? goldPrice(it.price, esc(it.name)) : State.bagCountOf(it.id);
    return '<button class="catalog-cell ' + (selected ? 'selected' : '') + '" data-prop="' + it.id +
      '" aria-label="' + esc(bagItemLabel(it, shop)) + '" aria-pressed="' + selected + '">' +
      '<span class="item-icon">' + icon('prop', it.id, false, selected) + '</span>' +
      '<span class="item-caption">' + caption + '</span></button>';
  }

  function bagDetail(it, mode) {
    if (!it) return '<h3>背包</h3><div class="bag-description">背包空空的，去商店看看吧！</div>';
    const shop = mode === true;
    const status = shop ? State.purchaseStatus(it.id) : null;
    const meta = shop
      ? '售价 ' + goldPrice(it.price) + '<br>今日剩余 ' + status.remaining + '/' + status.limit
      : '拥有 ' + State.bagCountOf(it.id) + ' 个' + (State.isBagCurrencyProp(it.id) ? '（货币，天梯赛获得；不能卖也不能使用）' : '');
    const sellPrice = !shop && mode !== 'exchange' && currentUiMode() !== 'classic' && State.propSellPrice
      ? State.propSellPrice(it.id) : 0;
    const sell = sellPrice > 0 && State.bagCountOf(it.id) > 0
      ? '<button type="button" class="uc-button small gold" data-sell-prop="' + it.id + '">卖出 +' + sellPrice + '</button>'
      : '';
    return '<h3>' + esc(it.name) + '</h3><div class="bag-description">' + esc(it.remark || '') +
      '</div><div class="bag-item-meta">' + meta + '</div>' + sell;
  }

  function openBag(mode, pg) {
    const exchange = mode === 'exchange', shop = mode === true;
    const focus = !shop && !exchange ? bagFocusProp : 0;
    const { current, total, shown } = bagSlice(mode, pg, focus);
    bagPage = current;
    if (focus) {
      bagFocusProp = 0;
      if (shown.some(it => it.id === focus)) selectedProp = focus;
    }
    const selected = shown.find(it => it.id === selectedProp) || shown[0];
    selectedProp = selected ? selected.id : 0;
    const blank = '<div class="catalog-cell empty-slot" aria-hidden="true"><span class="item-icon"></span></div>';
    const content = '<div class="bag-layout"><div class="catalog-grid bag-grid">' +
      shown.map(it => bagCell(it, shop)).join('') + blank.repeat(BAG_PAGE_SIZE - shown.length) +
      '</div><aside class="bag-detail" aria-live="polite">' + bagDetail(selected, mode) + '</aside></div>' +
      (current ? '<div class="page-arrow prev">' + btn('‹', 'prev', 'arrow') + '</div>' : '') +
      (current < total - 1 ? '<div class="page-arrow bag-next">' + btn('›', 'next', 'arrow') + '</div>' : '');
    const footer = shop ? {
      left: btn('每日抽奖', 'lottery', 'gold entry-pill'), right: btn('金杯商店', 'rank-shop', 'gold entry-pill')
    } : {};
    const p = page('bag', exchange ? 'exchange' : shop ? 'shop' : 'bag', content, {
      cls: 'classic-bag-board' + (shop ? ' shop-board' : ''), pageClass: shop ? 'shop-entries' : '',
      counter: (current + 1) + '/' + total, ...footer
    });
    wirePopTaps(p, { tabs: true, cells: true, footer: true, arrows: true });
    if (typeof installBagTabVectors === 'function') installBagTabVectors(p);
    wireBag(p, mode, current, total, shown);
    fitDetailDescription(p);
    fitEntryPills(p);
    // f7 引导依赖已挂载的格子。
    if (window.SfGuide) { try { SfGuide.onPage('bag'); } catch (e) {} }
  }

  function wireBag(p, mode, current, total, shown) {
    const cells = $$('[data-prop]', p);
    const detail = $('.bag-detail', p);
    function repaintDetail(it) {
      detail.innerHTML = bagDetail(it, mode);
      fitDetailDescription(p);
    }
    function selectProp(id) {
      if (!p.isConnected || id === selectedProp) return;
      const it = shown.find(item => item.id === id);
      if (!it) return;
      selectedProp = id;
      for (const cell of cells) {
        const on = +cell.dataset.prop === id;
        if (cell.classList.contains('selected') === on) continue;
        cell.classList.toggle('selected', on);
        cell.setAttribute('aria-pressed', String(on));
        $('.item-icon', cell).innerHTML = icon('prop', +cell.dataset.prop, false, on);
        if (window.SfUiFeedback) SfUiFeedback.bind(cell, { selected: on });
      }
      repaintDetail(it);
    }
    // 只刷新发起合成的背包。末页增减也会改变页码和翻页键，即使本页六格没动也须重建。
    function refreshBag() {
      const ui = $('#ui');
      if (!p.isConnected || !ui || !ui.contains(p)) return;
      const next = bagSlice(mode, current);
      if (next.total !== total || next.shown.length !== cells.length ||
          next.shown.some((it, i) => it.id !== +cells[i].dataset.prop)) {
        openBag(mode, next.current);
        return;
      }
      cells.forEach((cell, i) => {
        const it = next.shown[i];
        const caption = String(State.bagCountOf(it.id));
        const cap = $('.item-caption', cell);
        if (cap && cap.textContent !== caption) cap.textContent = caption;
        cell.setAttribute('aria-label', bagItemLabel(it, false));
      });
      repaintDetail(next.shown.find(it => it.id === selectedProp));
      refreshHeader();
    }
    for (const cell of cells) {
      const id = +cell.dataset.prop;
      cell.addEventListener('pointerenter', () => selectProp(id));
      cell.onclick = () => {
        const choose = () => {
          if (!p.isConnected) return;
          selectProp(id);
          if (mode !== true && currentUiMode() === 'classic' && window.SfCompose && SfCompose.isComposeProp(id)) {
            SfCompose.open(id, { onClose: refreshBag });
          } else openProp(id, mode);
        };
        if (window.SfUiFeedback) SfUiFeedback.tap(cell, choose, { delay: 0, press: false });
        else choose();
      };
    }
    if (currentUiMode() !== 'classic') detail.addEventListener('click', e => {
      const id = Number(e.target.dataset && e.target.dataset.sellProp);
      if (!id || !p.isConnected) return;
      const r = State.sellProp(id, 1);
      toast(r.msg);
      if (r.ok) openBag(mode, current);
    });
    const rank = $('[data-action="rank-shop"]', p);
    if (rank) rank.addEventListener('click', () => ClassicExtras.rankShop(0, 'shop'));
    for (const [key, step] of [['prev', -1], ['next', 1]]) {
      const arrow = $('[data-action="' + key + '"]', p);
      if (arrow) arrow.addEventListener('click', () => popTap(arrow, () => openBag(mode, current + step)));
    }
  }
