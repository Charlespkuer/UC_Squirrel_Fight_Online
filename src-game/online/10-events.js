  const bus = new Map();
  function on(evt, fn) {
    if (!bus.has(evt)) bus.set(evt, []);
    bus.get(evt).push(fn);
    return () => off(evt, fn);
  }
  function off(evt, fn) {
    const list = bus.get(evt) || [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
  function emit(evt, payload) {
    for (const fn of (bus.get(evt) || []).slice()) {
      try { fn(payload); } catch (e) { if (window.__errs) window.__errs.push('online ' + evt + ': ' + (e && e.message)); }
    }
  }
