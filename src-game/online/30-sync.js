  async function syncState() {
    const owner = Net.sessionId;
    const before = S.rev;
    const out = await Net.get('/api/state');
    ensureSession(owner);
    if (before !== S.rev && out && out.rev > 0 && out.rev < S.rev) return out;
    return adoptState(out);
  }

  // 首页 SVG 的素材（timeline/tags/textfields）与登录后的 /api/state 互不依赖：
  // 先发出去，等主页挂载时就只差装备包了。
  function prefetchHomeBundle() {
    try {
      if (window.SfRender && SfRender.load) {
        const p = SfRender.load();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) {}
  }

  let lastResyncAt = null;
  function markResync() {
    if (!S.ready || S.resyncPending) return;
    // 弱网抖动会连着报错：2 秒内只拉一次整档，否则每次失败都重下 ~3 KB 还会闪界面。
    const now = intervalNow();
    if (lastResyncAt != null && now >= lastResyncAt && now - lastResyncAt < 2000) return;
    lastResyncAt = now;
    S.resyncPending = true;
    const owner = Net.sessionId;
    Promise.resolve().then(async () => {
      if (owner !== Net.sessionId) return;
      try { await syncState(); }
      catch (e) { if (owner === Net.sessionId) toast('同步失败：' + errText(e)); }
      finally { if (owner === Net.sessionId) S.resyncPending = false; }
    });
  }

  function resetSync() {
    S.resyncPending = false;
    lastResyncAt = null;
    S.pendingPredict = 0;
  }
