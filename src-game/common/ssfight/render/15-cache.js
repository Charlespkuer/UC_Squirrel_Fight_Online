  function cancelExtraRelease(file) {
    const timer = releaseTimers.get(file);
    if (!timer) return;
    releaseTimers.delete(file);
    if (timer.kind === 'idle') {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(timer.id);
    } else clearTimeout(timer.id);
  }

  function releaseExtra(file) {
    cancelExtraRelease(file);
    if (!bundle || !bundle.extraLists || !bundle.extraLists.has(file)) return false;
    bundle.extraLists.delete(file);
    if (bundle.extra) bundle.extra.delete(file);
    rebuildHash(true);
    return true;
  }

  /** 延后到空闲帧再释放：给离场动画 / 返回首页让出主线程；同一包再次 loadExtra 会取消。 */
  function queueExtraRelease(file, delayMs) {
    if (!bundle || !bundle.extraLists || !bundle.extraLists.has(file)) return false;
    cancelExtraRelease(file);
    const timer = setTimeout(() => {
      releaseTimers.delete(file);
      const run = () => {
        const hold = releaseTimers.get(file);
        if (!hold || hold.kind !== 'idle') return;
        releaseExtra(file);
      };
      if (typeof requestIdleCallback === 'function') {
        const idle = requestIdleCallback(run, { timeout: 2000 });
        releaseTimers.set(file, { kind: 'idle', id: idle });
      } else releaseExtra(file);
    }, Math.max(0, Number(delayMs) || 0));
    releaseTimers.set(file, { kind: 'timeout', id: timer });
    return true;
  }

  const warmedUrls = new Set();
  let prefetchGen = 0;
  let prefetchCtrl = null;
  function warmUrl(url, signal) {
    const u = String(url || '');
    if (!u || warmedUrls.has(u)) return Promise.resolve(!!u);
    if (typeof fetch !== 'function') return Promise.resolve(false);
    warmedUrls.add(u);
    return fetch(u, { cache: 'default', signal })
      .then((r) => (r && r.ok ? r.arrayBuffer().then(() => true) : false))
      .then((ok) => { if (!ok) warmedUrls.delete(u); return ok; }, () => { warmedUrls.delete(u); return false; });
  }
