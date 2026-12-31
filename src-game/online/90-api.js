  const Online = {
    get ready() { return S.ready; },
    get rev() { return S.rev; },
    get meta() { return S.meta; },
    get daily() { return S.daily; },
    get season() { return S.season; },
    get summary() { return S.summary; },
    get badge() { return S.badge; },
    get actions() { return S.actions; },
    get alerts() { return (S.alerts || []).slice(); },
    clearAlerts(ids) {
      const drop = new Set((Array.isArray(ids) ? ids : []).map(String));
      S.alerts = (S.alerts || []).filter((a) => !drop.has(String(a && a.id)));
    },
    get driftMs() { return S.drift; },
    serverNow: serverNowValue,
    on, off, emit,
    bootMeta, login, register, recover, resume, logout, deleteAccount, syncState, applyPatch, adoptSave,
    call, predict, markResync, installGuards, installErrorToast,

    refreshBadge, markMessagesSeen, markForumSeen,
    // 读接口的薄封装（不带动作语义）。页面读默认绕过写队列：
    // 弱网下一次慢 POST 不能把好友 / 师徒 / 邮箱的 GET 全堵在身后。
    get: (path, opts) => Net.get(path, Object.assign({ parallel: true }, opts)),
    post,
    del: (path, opts) => Net.del(path, opts),
    toast,
    errText,
  };

  window.Online = Online;
  if (window.addEventListener) window.addEventListener('ssdz-online-session-expired', event => {
    clearSession();
    if (window.OnlineUI) OnlineUI.showLogin('login', event && event.detail && event.detail.message);
  });

  // `StateCall(name, ...args)` — 页面调动作的统一入口
  // 联机版里 `async` 动作必须等服务端，返回的是 Promise；单机版是同步的。
  // 同一按钮/同一参数在 250ms 内只上行一次（客户端去抖）；服务端另有独立限流兜底。
  window.StateCall = function StateCall(name, ...args) {
    const key = String(name);
    if (!S.ready && window.__SSDZ_ONLINE__) {
      // 联机版没连上服务器时必须拒绝：本地跑一遍只会让页面显示"已发放"，
      // 服务端并不认这笔账，下一次同步就消失（抽奖/购买都踩过）。
      return Promise.reject(Object.assign(new Error('还没有连上服务器，请重新登录后再试。'), { code: 'OFFLINE' }));
    }
    return guardClick(clickGuard, key, args, () => {
      if (S.ready) return Online.call(key, ...args);
      const api = window.State;
      if (!api || typeof api[key] !== 'function') return Promise.reject(new Error('没有这个动作：' + key));
      try { return Promise.resolve(api[key](...args)); } catch (e) { return Promise.reject(e); }
    });
  };
