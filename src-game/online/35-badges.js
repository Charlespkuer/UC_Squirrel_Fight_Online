  // 消息 NEW 红点（被动事件）
  // （好友验证、邮件、被真人挑战、被收徒/逐出、留言等）才亮。打开消息页只把普通消息标已读，
  // 留言板未读保留到进留言 tab 读完。
  // 红点不是实时需求：安卓后台唤醒一次主线程的代价比红点延迟更贵，60 秒足够。
  const BADGE_POLL_MS = 60000;
  let badgeTimer = null;
  let badgeInFlight = false;
  // 标已读的 POST 在途时暂停轮询：否则一个在提交前发出的 GET 回来会把刚清零的红点又点亮。
  let seenPending = 0;
  let badgeSeq = 0;

  function setBadge(out, at) {
    const unread = Math.max(0, Number(out && out.unread) || 0);
    const leave = Math.max(0, Number(out && out.leave) || 0);
    const requests = Math.max(0, Number(out && out.requests) || 0);
    const forumNew = Math.max(0, Number(out && out.forum) || 0);
    S.badge = {
      unread,
      leave,
      requests,
      forum: forumNew,
      total: Math.max(0, Number(out && out.total) || (unread + requests + forumNew)),
      at: Number(at) || Date.now(),
    };
    emit('badge', S.badge);
    return S.badge;
  }

  async function refreshBadge() {
    if (!S.ready) return S.badge;
    if (badgeInFlight || seenPending) return S.badge;
    if (typeof document !== 'undefined' && document.hidden) return S.badge;
    const owner = Net.sessionId;
    const seq = ++badgeSeq;
    badgeInFlight = true;
    try {
      const out = await Net.get('/api/messages/badge', { parallel: true, timeoutMs: 6000 });
      // `markMessagesSeen()` 在请求期间清过场 → 这份响应已经过期，不能把它又点亮。
      if (seq === badgeSeq) setBadge(out, Date.now());
    } catch (e) {
      // 红点失败不能打断游戏；下一次轮询再试。
    } finally {
      if (owner === Net.sessionId) badgeInFlight = false;
    }
    return S.badge;
  }

  async function markSeen(path, next) {
    if (!S.ready) return null;
    const owner = Net.sessionId;
    const seq = ++badgeSeq;
    seenPending++;
    setBadge(next, Date.now());
    try {
      const out = await Net.post(path, {});
      if (seq !== badgeSeq) return S.badge;
      return setBadge(out, Date.now());
    } catch (e) {
      if (seq === badgeSeq) setTimeout(() => { if (seq === badgeSeq) void refreshBadge(); }, 0);
      return null;
    } finally {
      if (owner === Net.sessionId) seenPending--;
    }
  }

  // 留言板未读保留到玩家进入留言 tab。
  function markMessagesSeen() {
    const { leave, forum } = S.badge;
    return markSeen('/api/messages/seen', { unread: leave, leave, requests: 0, forum, total: leave + forum });
  }

  function markForumSeen() {
    const { unread, leave, requests, total, forum } = S.badge;
    return markSeen('/api/forum/seen', { unread, leave, requests, forum: 0, total: Math.max(0, total - forum) });
  }

  function startBadgeWatch() {
    if (badgeTimer) return badgeTimer;
    // Node/vm 自检环境没有 setInterval：红点轮询是纯界面增强，不能因此让登录失败。
    if (typeof setInterval !== 'function') return null;
    void refreshBadge();
    badgeTimer = setInterval(() => { void refreshBadge(); }, BADGE_POLL_MS);
    return badgeTimer;
  }

  function stopBadgeWatch() {
    if (!badgeTimer) return;
    if (typeof clearInterval === 'function') clearInterval(badgeTimer);
    badgeTimer = null;
  }

  // 隐藏期间跳过轮询，回前台立刻补一次：安卓切后台再回来不该等满一个周期才亮红点。
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && S.ready) void refreshBadge();
    });
  }

  function emptyBadge() {
    return { unread: 0, leave: 0, requests: 0, forum: 0, total: 0, at: 0 };
  }

  function resetBadges() {
    stopBadgeWatch();
    badgeSeq++;
    badgeInFlight = false;
    seenPending = 0;
    S.badge = emptyBadge();
  }
