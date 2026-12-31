  function toast(msg) {
    try {
      if (typeof window.toast === 'function') { window.toast(msg); return; }
      if (window.UI && UI.toast) { UI.toast(msg); return; }
    } catch (e) {}
    console.warn('[online]', msg);
  }

  function errText(e) {
    if (!e) return '未知错误';
    const msg = String(e.message || '');
    // `AUTH` 既可能是「会话过期」，也可能是「账号或密码不对」——后者要原样显示，
    // 否则登录页永远只会说一句「登录已失效」，玩家不知道该改什么。
    if (e.code === 'AUTH') return /失效|过期|重新登录/.test(msg) ? '登录已失效，请重新登录' : (msg || '账号或密码不对');
    if (e.code === 'NETWORK' || e.status === 0) return msg || '连不上服务器';
    return msg || String(e.code || e);
  }
