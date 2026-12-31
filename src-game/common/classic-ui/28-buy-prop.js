  /** 经典商店购买窗（4886 f2）。素材失败时回退到原来的 DOM 详情，不能让商品点不开。 */
  function openClassicBuyProp(id, base, mode, backMode) {
    const pageAtOpen = document.querySelector('.classic-page[data-screen="shop"]');
    const status = State.purchaseStatus(id);
    let stale = false;
    SfPropUse.openBuy(id, {
      desc: base.remark || '',
      stock: status.remaining,
      max: Math.max(1, Math.min(50, status.remaining || 1)),
      onBuy: (qty, h) => {
        const r = State.buyProp(id, qty);
        if (!r.ok) {
          toast(r.msg);
          if (h && h.setReason) h.setReason(r.msg);
          return false;
        }
        toast(r.msg);
        refreshHeader();
        /* 每日可买多件的商品买一件后留在购买窗继续买（只有「取消」才回商店）；
         * 限购 1 件的仍买完关窗。 */
        const next = State.purchaseStatus(id);
        if (h && h.sync) h.sync({ stock: next.remaining });
        if (next.remaining <= 0 && h && h.setReason) h.setReason('今日已经卖完了，明天再来。');
        return status.limit <= 1;
      },
      onClose: () => {
        if (!stale && pageAtOpen && pageAtOpen.isConnected && pageAtOpen.dataset.screen === 'shop') openBag(true, bagPage);
      },
      onStale: () => { stale = true; },
    }).then((h) => {
      if (h) {
        if (window.SfGuide && SfGuide.onPropDetail) {
          try { SfGuide.onPropDetail(id, mode); } catch (e) {}
        }
        return;
      }
      /* 素材没挂出来，或玩家已经离开商店：只有还停在原商店页时才回退 DOM。 */
      if (!stale && pageAtOpen && pageAtOpen.isConnected && pageAtOpen.dataset.screen === 'shop') {
        openProp(id, mode, { forceDom: true });
      }
    }).catch((e) => {
      if (window.__errs) window.__errs.push('shop buy window: ' + (e && e.message));
      if (!stale && pageAtOpen && pageAtOpen.isConnected && pageAtOpen.dataset.screen === 'shop') {
        openProp(id, mode, { forceDom: true });
      }
    });
  }
  function openClassicInfoProp(id, base, mode, backMode) {
    const pageAtOpen = document.querySelector('.classic-page');
    let stale = false;
    SfPropUse.openInfo(id, {
      onClose: () => {
        if (!stale && pageAtOpen && pageAtOpen.isConnected) openBag(backMode, bagPage);
      },
    }).then((h) => {
      if (!h && !stale && pageAtOpen && pageAtOpen.isConnected) openProp(id, mode, { forceDom: true });
    }).catch((e) => {
      if (window.__errs) window.__errs.push('prop info window: ' + (e && e.message));
      if (!stale && pageAtOpen && pageAtOpen.isConnected) openProp(id, mode, { forceDom: true });
    });
  }
