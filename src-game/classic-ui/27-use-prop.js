  function openClassicUseProp(id, base, mode, backMode) {
    let handle = null;
    let using = false;
    let stale = false;
    // 素材失败时才回退 DOM；用户已经离开背包 / 又被另一个道具弹窗替代时不要回退，
    // 否则异步回来会把 DOM 弹窗盖到后来进入的页面上（经典页生命周期的老坑）。
    const canFallback = () => {
      const page = document.querySelector('.classic-page[data-screen="bag"]');
      return !!(!stale && page && page.isConnected && !(window.SfPropUse && SfPropUse.active())
        && UI.currentUiMode && UI.currentUiMode() === 'classic');
    };
    const fallback = () => { if (canFallback()) openProp(id, mode, { forceDom: true }); };
    const useOne = async () => {
      if (using || !handle) return;
      using = true;
      let r = null;
      try { r = await StateCall('useProp', id); }
      catch (e) {
        using = false;
        if (window.__errs) window.__errs.push('prop use: ' + (e && e.message));
        toast('使用失败');
        return;
      }
      if (!r) { using = false; return; }
      if (!r.ok && r.needsUnfreezeConfirm) {
        const ok = await confirmUnfreezeUse(r.preview);
        if (!ok) { using = false; return; }
        try { r = await StateCall('useProp', id, 'confirm'); }
        catch (e) {
          using = false;
          if (window.__errs) window.__errs.push('prop use: ' + (e && e.message));
          toast('使用失败');
          return;
        }
      }
      using = false;
      if (!r) return;
      if (!r.ok && r.needsFruitChoice) { handle.close(); fruitChoiceDialog(r); return; }
      if (!r.ok && r.needsBlackChoice) { handle.close(); blackCardDialog(r); return; }
      if (!r.ok && r.needsBlackGearChoice) { handle.close(); blackGearBoxDialog(r); return; }
      // 属性书不是普通「使用」：State.useProp(37) 需要 8 点分配参数，直接调用只会得到
      // needsAllocation。经典背包的 4886 使用窗必须把玩家接到分配弹窗，否则点了没反应。
      if (!r.ok && r.needsAllocation) { handle.close(); allocateAttributes(); return; }

      if (window.SfGuide && SfGuide.onPropUsed && SfGuide.onPropUsed(id, base.name, r, handle)) return;
      if (!r.ok) { toast(r.msg || '使用失败'); return; }
      announcePropResult(r);
      if (showUseLevelUps(r, () => openBag(backMode, bagPage))) { handle.close(); return; }
      if (id === 1 || id === 2) {
        try { handle.sync(); } catch (e) {}
        try { refreshHeader(); } catch (e) {}
        return;
      }
      handle.close();
      openBag(backMode, bagPage);
    };
    SfPropUse.open(id, {
      onUse: useOne,
      onCancel: () => openBag(backMode, bagPage),
      onStale: () => { stale = true; },
    }).then((h) => {
      if (!h) { fallback(); return; }
      handle = h;

      if (window.SfGuide && SfGuide.onPropDetail) {
        try { SfGuide.onPropDetail(id, mode); } catch (e) {}
      }
    }).catch((e) => {
      if (window.__errs) window.__errs.push('prop use open: ' + (e && e.message));
      fallback();
    });
  }
