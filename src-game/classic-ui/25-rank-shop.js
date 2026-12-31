  let selectedRankGood = 0;

  function destroyRankShopBack(page) {
    const view = page && page.__rankBackView;
    if (page) page.__rankBackView = null;
    if (view) { try { view.destroy(); } catch (e) {} }
  }

  function mountRankShopBack(page, onBack) {
    const host = document.createElement('div');
    host.className = 'rank-shop-back';
    host.style.visibility = 'hidden';
    page.appendChild(host);
    const fallback = () => {
      if (!page.isConnected || $('.rank-shop-fallback-footer', page)) return;
      if (host.parentNode) host.remove();
      const foot = document.createElement('footer');
      foot.className = 'page-footer rank-shop-fallback-footer';
      foot.innerHTML = btn('返回', 'rank-shop-fallback', 'gold', true);
      page.appendChild(foot);
      const b = $('[data-action="rank-shop-fallback"]', foot);
      if (b) b.onclick = onBack;
      if (b && window.SfUiFeedback) SfUiFeedback.bind(b);
    };
    const mount = () => {
      if (!window.SfRender || !SfRender.mountSymbol) { fallback(); return; }
      SfRender.mountSymbol(host, '3911', { frame: 1, label: '返回' }).then((view) => {
        if (!page.isConnected || !view || !view.g) { if (view) { try { view.destroy(); } catch (e) {} } fallback(); return; }
        let box = null;
        try { box = view.g.getBBox(); } catch (e) { box = null; }
        if (!box || !(box.width > 0) || !(box.height > 0)) {
          try { view.destroy(); } catch (e) {}
          fallback();
          return;
        }
        // 3911 的本地画稿不以 (0,0) 为左上角（实测 bbox 约 -54.8,-9.95,107.4×29.45）。
        // 宿主位置要把 bbox 的负偏移补回去，否则整颗键会往右下跑、还被舞台裁掉。
        view.g.setAttribute('viewBox', box.x + ' ' + box.y + ' ' + box.width + ' ' + box.height);
        host.style.left = ((160.3 + box.x) / 320 * 100).toFixed(4) + '%';
        host.style.top = ((175.5 + box.y) / 196 * 100).toFixed(4) + '%';
        host.style.width = (box.width / 320 * 100).toFixed(4) + '%';
        host.style.height = (box.height / 196 * 100).toFixed(4) + '%';
        host.style.visibility = '';
        page.__rankBackView = view;
        view.g.style.pointerEvents = 'auto';
        view.g.style.cursor = 'pointer';
        view.g.setAttribute('role', 'button');
        view.g.setAttribute('tabindex', '0');
        view.g.setAttribute('aria-label', '返回');
        view.g.style.outline = 'none';
        if (window.SfUiFeedback) SfUiFeedback.bind(view.g, { shell: host });
        const hover = (on) => { try { view.gotoAndStop(on ? 2 : 1); } catch (e) {} };
        view.g.addEventListener('pointerenter', () => hover(true));
        view.g.addEventListener('pointerleave', () => hover(false));
        const fire = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } onBack(); };
        view.g.addEventListener('click', fire);
        view.g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fire(e); });
      }).catch(() => fallback());
    };
    if (window.SfRender && SfRender.loadExtra) {
      SfRender.loadExtra('tags-challenge.json').catch(() => {}).then(mount);
    } else {
      mount();
    }
  }

  function openRankShop(pg, origin) {
    const CE = window.ClassicExtras;

    const backTo = origin === 'shop' ? 'shop' : 'ladder';

    destroyRankShopBack(document.querySelector('.rank-shop-page'));
    if (!CE || !CE.rankGoodsList) { toast('金杯商店数据未就绪'); return; }
    const goods = CE.rankGoodsList();
    const total = Math.max(1, Math.ceil(goods.length / 6));
    const pgNo = Math.max(0, Math.min(Number(pg) || 0, total - 1));
    const shown = goods.slice(pgNo * 6, pgNo * 6 + 6);
    if (!shown.some((g) => String(g.id) === String(selectedRankGood))) selectedRankGood = shown[0] ? shown[0].id : 0;
    const S = State.state();
    const iconOf = (g, selected) => icon(g.type === '2' ? 'gear' : 'prop', g.goodsId, false, selected);

    const CUP_ICON = atlasIcon('prop', 40);
    const priceMarkup = (g, detail) => {
      const cup = Math.max(0, Number(g.cup) || 0), gold = Math.max(0, Number(g.gold) || 0);
      const cls = detail ? 'rank-price rank-price-detail' : 'item-caption rank-caption rank-price';
      return '<span class="' + cls + '" role="img" aria-label="售价 ' + cup + ' 金杯、' + gold + ' 金松果">' +
        '<span class="rank-price-part"><b>' + cup + '</b><img class="rank-price-art" src="' + CUP_ICON + '" alt=""></span>' +
        '<span class="rank-price-part"><b>' + gold + '</b><img class="rank-price-art" src="' + GOLD_ICON + '" alt=""></span>' +
        '</span>';
    };
    const limitText = (g) => {
      const lim = CE.rankLimitInfo ? CE.rankLimitInfo(g) : { account: false, monthly: false, limit: Number(g.timesLimit) || 0, bought: Number((S.rankPurchases || {})[g.id]) || 0 };
      if (!(lim.limit > 0)) return '不限兑换次数';
      if (lim.stat) return '力/敏/速/血共用累计额度 ' + lim.limit + ' 次（已兑 ' + lim.bought + '，剩 ' + lim.remaining + '）';
      return (lim.monthly ? '每月限兑 ' : lim.account ? '账号限购 ' : '本周限兑 ') + lim.limit + ' 次（已' + (lim.account ? '购 ' : '兑 ') + lim.bought + '）';
    };
    const detailMarkup = (g) => {
      if (!g) return '<h3>金杯商店</h3><div class="bag-description">本周还没有可兑换的奖励。</div>';
      return '<h3>' + esc(g.name) + '</h3>' +
        '<div class="bag-description">' + esc(g.remark || '') + '</div>' +
        '<div class="bag-item-meta">售价 ' + priceMarkup(g, true) + '<br>' +
          '积分要求 ' + (Number(g.integral) || 0) + '<br>' +
          limitText(g) + '</div>' +
        '<div class="rank-wallet">当前：金杯 ' + (Number(S.goldCup) || 0) + '　金松果 ' + (Number(S.goldPoint) || 0) +
          '　积分 ' + (Number(S.integral) || 0) + '</div>';
    };
    const cells = shown.map((g) => {
      const on = String(g.id) === String(selectedRankGood);
      return '<button class="catalog-cell' + (on ? ' selected' : '') + '" data-rank-good="' + g.id + '" aria-label="' +
        esc(g.name) + '，' + (Number(g.cup) || 0) + ' 金杯 + ' + (Number(g.gold) || 0) + ' 金松果" aria-pressed="' + on + '">' +
        '<span class="item-icon">' + iconOf(g, on) + '</span>' + priceMarkup(g, false) + '</button>';
    }).join('') + Array.from({ length: 6 - shown.length }, () =>
      '<div class="catalog-cell empty-slot" aria-hidden="true"><span class="item-icon"></span></div>').join('');
    const content = '<div class="bag-layout"><div class="catalog-grid bag-grid">' + cells +
      '</div><aside class="bag-detail" aria-live="polite">' +
      detailMarkup(shown.find((g) => String(g.id) === String(selectedRankGood)) || shown[0]) + '</aside></div>' +
      (pgNo ? '<div class="page-arrow prev">' + btn('‹', 'rank-prev', 'arrow') + '</div>' : '') +
      (pgNo < total - 1 ? '<div class="page-arrow bag-next">' + btn('›', 'rank-next', 'arrow') + '</div>' : '');
    const p = page('bag', 'shop', content, {
      cls: 'classic-bag-board shop-board rank-shop-board',
      pageClass: 'rank-shop-page',
      counter: (pgNo + 1) + '/' + total,

      noFooter: true,
    });
    wirePopTaps(p, { tabs: true, cells: true, arrows: true });
    fitDetailDescription(p);
    const leave = () => {
      destroyRankShopBack(p);
      if (backTo === 'shop') {
        try { UI.runAction('shop'); } catch (e) { home(); }
      } else if (window.SfChallenge && SfChallenge.goArenaPage) {
        SfChallenge.goArenaPage('menu');
      } else {
        home();
      }
    };
    mountRankShopBack(p, leave);
    const select = (id) => {
      selectedRankGood = id;
      const g = shown.find((x) => String(x.id) === String(id));
      for (const cell of $$('[data-rank-good]', p)) {
        const on = String(cell.dataset.rankGood) === String(id);
        // ⚠ 每一格用自己的商品图标；以前这里用了当前选中的 `g`，鼠标扫过一格
        const own = shown.find((x) => String(x.id) === String(cell.dataset.rankGood));
        cell.classList.toggle('selected', on);
        cell.setAttribute('aria-pressed', String(on));
        $('.item-icon', cell).innerHTML = own ? iconOf(own, on) : '';
        if (window.SfUiFeedback) SfUiFeedback.bind(cell, { selected: on });
      }
      $('.bag-detail', p).innerHTML = detailMarkup(g);
      fitDetailDescription(p);
    };
    $$('[data-rank-good]', p).forEach((b) => {

      b.addEventListener('pointerenter', () => select(String(b.dataset.rankGood)));
      b.onclick = () => {
        const id = b.dataset.rankGood;
        const choose = () => {
          select(String(id));
          const g = shown.find((x) => String(x.id) === String(id));
          if (g && CE.rankBuy) CE.rankBuy(g.id, () => { try { openRankShop(pgNo, backTo); } catch (e) {} });
        };
        if (window.SfUiFeedback) SfUiFeedback.tap(b, choose, { delay: 0, press: false });
        else choose();
      };
    });
    wirePopTaps(p, {});
    $('[data-action="rank-prev"]', p) && $('[data-action="rank-prev"]', p).addEventListener('click', (e) => popTap(e.currentTarget, () => openRankShop(pgNo - 1, backTo)));
    $('[data-action="rank-next"]', p) && $('[data-action="rank-next"]', p).addEventListener('click', (e) => popTap(e.currentTarget, () => openRankShop(pgNo + 1, backTo)));
    return p;
  }
