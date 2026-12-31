  const S = {
    ready: false,
    discovered: false,
    meta: null,
    rev: 0,
    summary: null,
    daily: null,
    season: '',
    serverTime: 0,
    drift: 0,
    alerts: [],
    actions: {},
    resyncPending: false,
    guardInstalled: false,
    // 主界面「消息」NEW 红点：服务端被动消息（好友验证 / 邮件 / 被挑战 / 师徒 / 留言）+ 论坛 NEW
    badge: emptyBadge(),
    // 已本地执行、还没收到服务端确认的 sync 动作数。用来判断服务端 patch 能不能安全落盘：
    // 队列里还有后续预测时，patch 会把它们刚改的字段回滚。
    pendingPredict: 0,
  };

  let serverMono = null;
  // 服务端时间锚：锚点的秒数来自服务端，之后只用单调时钟推进。
  // 不能写成 Date.now() + drift：玩家改系统时间会让 drift 失效，体力/倒计时都会跟着跳。
  function serverNowValue() {
    const now = monotonicNow();
    if (serverMono != null && now != null) return S.serverTime + Math.max(0, now - serverMono);
    // 没有单调时钟时不按本机时钟自增：宁可显示停在服务端时间，也不能让改手机时间多恢复。
    return S.serverTime || Date.now();
  }
  function anchorServerTime(value) {
    const t = Number(value);
    S.serverTime = Number.isFinite(t) && t > 0 ? t : Date.now();
    serverMono = monotonicNow();
    S.drift = S.serverTime - Date.now();
    if (typeof window !== 'undefined') window.__ssdzServerNow = serverNowValue;
  }

  function accountId() {
    return typeof Net.account === 'function' ? String((Net.account() || {}).accountId || '') : '';
  }
