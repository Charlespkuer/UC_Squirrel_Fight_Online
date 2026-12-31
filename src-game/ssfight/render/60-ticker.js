  function startTicker(fps) {
    // ⚠ 这里不能清注册表：mount 是先建完整棵实例树（全部注册）再启节拍的，
    if (ticker) clearInterval(ticker);
    const ms = Math.max(16, 1000 / (fps || 14));
    ticker = setInterval(() => {
// timeline; otherwise Android keeps timers running but every clip stalls.
      const runInBackground = !!(window.Main && Main.settings && Main.settings().backgroundRun);
      if (typeof document !== 'undefined' && (document.hidden || pageBlurred) && !runInBackground) return;
      tickCount++;
      for (const view of [...views]) {
        if (!view.root || !view.root.isConnected) {
          view.live.clear(); views.delete(view); continue;
        }

        if (view.__visible === undefined || tickCount % 10 === 0) view.__visible = rootVisible(view.root);
        if (view.__visible === false) continue;
        for (const c of [...view.live]) {

          if (c.__pinFrame != null) {
            if (c.frame !== c.__pinFrame) { c.frame = c.__pinFrame; try { c.showFrame(); } catch (e) {} }
            continue;
          }
          if (!c.playing || c.frames.length < 2) continue;
          if (!c.g.isConnected) { unregisterDeep(c); continue; }

          const st = c.g.style;
          if (st && (st.visibility === 'hidden' || st.display === 'none')) {
            c.frame = (c.frame + 1) % c.frames.length;
            continue;
          }
          c.frame = (c.frame + 1) % c.frames.length;
          try { c.showFrame(); } catch (e) {}
        }
        // 每拍结束后的视图钩子：页面用它把"必须压在角色上面的装备骨"重新提到末尾
        if (typeof view.onTick === 'function') { try { view.onTick(); } catch (e) {} }
      }
      if (!views.size) stopTicker();
    }, ms);
  }
