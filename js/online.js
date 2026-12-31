// 由 src-game/online/ 生成，改源文件后运行 node tools/build-game.cjs
(function () {
  'use strict';

  const Net = window.Net;
  const PREF_KEY = 'ssdz-online-settings';
  const PREF_FIELDS = ['volume', 'muted', 'resolution', 'fullscreen', 'hideStatusBar', 'showSkip', 'backgroundRun', 'sfxEnabled'];
  // 本页面会话里被改过的偏好键（localStorage 写入可能失败，adoptSave 时要用内存新值兜底）。
  const prefDirty = new Set();

  function localPreferences() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      const prefs = { uiMode: 'classic' };
      for (const key of PREF_FIELDS) if (raw && Object.prototype.hasOwnProperty.call(raw, key)) prefs[key] = raw[key];
      return prefs;
    } catch (e) { return { uiMode: 'classic' }; }
  }

  // 同参数连点在 250ms 内只上行一次，纯客户端去抖；真正的闸门在服务端
  // （/api/action 的 240 次/分 + 最小间隔、/api/battle 的 2 秒间隔），不依赖这个开关。
  const CLICK_GUARD_MS = 250;

  // 连点保护的两张表：`StateCall`（async 动作）与直接调 `State.<sync>` 各一张，
  // 避免同一 key 下 Promise 与同步结果互相串型。
  const clickGuard = new Map();
  const syncClickGuard = new Map();

  let actionSeq = 0;
  function newActionId() {
    try {
      if (typeof crypto !== 'undefined' && crypto && typeof crypto.randomUUID === 'function') {
        return 'act_' + crypto.randomUUID();
      }
    } catch (_) {}
    actionSeq += 1;
    return 'act_' + Date.now().toString(36) + '_' + actionSeq.toString(36) + '_' +
      Math.random().toString(36).slice(2, 10);
  }

  function sleep(ms) {
    if (typeof setTimeout !== 'function') return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function ensureSession(owner) {
    if (owner !== Net.sessionId) throw Object.assign(new Error('登录状态已切换，已取消旧操作'), { code: 'SESSION_CHANGED' });
  }

  // 动作编号只生成一次。战斗和拾取由服务端按对局键去重，只重试一次断网；普通写入不重试。
  async function sendPost(path, body, opts, owner) {
    const options = Object.assign({}, opts);
    if (options.idem) {
      options.idemKey = newActionId();
      body = Object.assign({}, body, { actionId: options.idemKey });
    }
    const retries = options.idem ? 2 : options.retryNetwork ? 1 : 0;
    for (let attempt = 0; ; attempt++) {
      ensureSession(owner);
      try {
        return await Net.post(path, body, options);
      } catch (e) {
        if (owner !== Net.sessionId || !e) throw e;
        if (e.code === 'CONFLICT') {
          const extra = e.body && e.body.error && e.body.error.extra;
          // 版本冲突只重新拉取权威存档，不能替玩家重做扣费动作。队列中的下一项须等同步完成。
          if (S.ready && extra && Number(extra.rev) > S.rev) {
            try { await syncState(); }
            catch (failure) { if (owner === Net.sessionId) toast('同步失败：' + errText(failure)); }
          } else if (!extra || extra.rev == null) markResync();
          throw e;
        }
        if (attempt >= retries) throw e;
        if (options.idem) {
          const transient = e.code === 'NETWORK' || e.status === 0 || e.status >= 500;
          if (!transient) throw e;
          await sleep(250 * (attempt + 1));
        } else if (e.code !== 'NETWORK' || !S.ready) throw e;
      }
    }
  }

  function monotonicNow() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : null;
  }

  function intervalNow() {
    const now = monotonicNow();
    return now == null ? Date.now() : now;
  }

  function guardClick(map, name, args, run) {
    let id;
    try { id = name + '\u0000' + JSON.stringify(args); } catch (e) { return run(); }
    const now = intervalNow();
    const prev = map.get(id);
    if (prev && now >= prev.at && now - prev.at < CLICK_GUARD_MS) return prev.value;
    const value = run();
    map.set(id, { at: now, value });
    if (map.size > 64) {
      for (const [k, v] of map) if (now < v.at || now - v.at >= CLICK_GUARD_MS) map.delete(k);
    }
    return value;
  }

  function resetClickGuards() {
    clickGuard.clear();
    syncClickGuard.clear();
  }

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

  function localState() { return window.State ? State.state() : null; }

  // 用服务端整档替换客户端镜像（读档/重连/分叉修复都走它）。
  function restoreMirror(save) {
    if (!window.State || !save) return false;
    // 联机镜像不能像单机读档那样把 `chestPending` 自动入账：
    // 服务端还留着 pending 等玩家「确认/领取」，客户端先结算会让界面以为箱子没了。
    // 真正的入账只由服务端 `confirmChest` 动作完成。
    const currentPrefs = window.State.settings ? window.State.settings() : null;
    const ok = State.restorePayload(save, { deferSettle: true });
    if (!ok) return false;
    const prefs = localPreferences();
    // 本页面改过的偏好优先于 localStorage：Safari 隐私模式等会让 setItem 失败，
    // 若 adoptSave 用旧 localStorage 覆盖内存新值，玩家刚点的开关会「被复原」。
    if (currentPrefs) {
      for (const key of prefDirty) {
        if (Object.prototype.hasOwnProperty.call(currentPrefs, key)) prefs[key] = currentPrefs[key];
      }
    }
    State.setSettings(prefs);
    return true;
  }

  function adoptSave(save) {
    if (!restoreMirror(save)) return false;
    emit('state', State.state());
    return true;
  }

  function applyPatch(patch) {
    if (!patch) return false;
    const s = localState();
    if (!s) return false;
    for (const [k, v] of Object.entries(patch.set || {})) if (k !== 'settings') s[k] = v;
    for (const k of patch.del || []) if (k !== 'settings') delete s[k];
    emit('state', s);
    return true;
  }


  function acceptRevision(out, replace) {
    const hasRev = Number.isSafeInteger(out.rev) && out.rev > 0;
    if (hasRev && (out.rev < S.rev || (out.duplicate && out.rev === S.rev))) return false;
    if (replace && !restoreMirror(out.save)) throw new Error('服务器存档无法载入，请重新同步');
    if (hasRev) S.rev = out.rev;
    if (out.summary) S.summary = out.summary;
    if (out.daily) S.daily = out.daily;
    return true;
  }

  function acceptResponse(out, opts) {
    if (!out) return out;
    const replace = out.save && !opts.preserveMirror;
    if (!acceptRevision(out, replace)) return Object.assign({}, out, { patch: null });
    if (opts.preserveMirror) {
      if (out.patch) applyPatch(out.patch);
      else if (out.save && typeof out.save === 'object' && !Array.isArray(out.save)) {
        const current = localState();
        if (!current) throw new Error('当前账号存档尚未就绪');
        const settings = current.settings;
        for (const key of Object.keys(current)) if (key !== 'settings' && !Object.prototype.hasOwnProperty.call(out.save, key)) delete current[key];
        for (const [key, value] of Object.entries(out.save)) if (key !== 'settings' && key !== '__proto__') current[key] = value;
        current.settings = settings;
        emit('state', current);
      }
    } else if (replace) emit('state', State.state());
    return out;
  }

  function adoptState(out) {
    if (!out || !Number.isSafeInteger(out.rev) || out.rev <= 0) throw new Error('服务器存档版本无效，请重新同步');
    // 读档会归一化每日状态，必须先校准时间。
    anchorServerTime(out.serverTime);
    if (!restoreMirror(out.save)) throw new Error('服务器存档无法载入，请重新同步');
    S.rev = out.rev;
    S.summary = out.summary || null;
    S.daily = out.daily || null;
    S.season = out.season || '';
    S.alerts = Array.isArray(out.alerts) ? out.alerts : [];
    emit('state', State.state());
    S.ready = true;
    emit('ready', out);
    return out;
  }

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

  // 队列里的每个动作：服务端按到达顺序执行，所以这里也只需 FIFO。
  let chain = Promise.resolve();

  function enqueue(task) {
    const owner = Net.sessionId;
    const next = chain.then(() => {
      ensureSession(owner);
      return task(owner);
    });
    chain = next.then(() => undefined, () => undefined);
    return next;
  }

  function resetActionQueue() {
    chain = Promise.resolve();
  }

  function post(path, body, options) {
    const opts = options || {};
    const account = opts.preserveMirror && accountId();
    return enqueue(async (owner) => {
      const payload = body && Object.prototype.hasOwnProperty.call(body, 'rev')
        ? Object.assign({}, body, { rev: S.rev }) : body;
      try {
        const raw = await sendPost(path, payload, opts, owner);
        ensureSession(owner);
        if (opts.preserveMirror && account !== accountId()) throw new Error('账号已切换，忽略上一账号的战斗响应');
        return acceptResponse(raw, opts);
      } catch (e) {
        if (owner === Net.sessionId && e && e.code === 'NETWORK') markResync();
        throw e;
      }
    });
  }

  // 权威动作（async）：等服务端算完，拿结果 + patch。
  // @returns {Promise<any>} 服务端里那次 `State.<name>()` 的返回值
  function call(name, ...args) {
    const key = String(name);
    if (!S.ready) return Promise.reject(new Error('还没有连上服务器'));
    return enqueue(async (owner) => {
      let out;
      try {
        out = await sendPost('/api/action', { name: key, args, rev: S.rev }, { idem: true }, owner);
        ensureSession(owner);
      } catch (e) {
        if (owner !== Net.sessionId) throw e;
        if (e && e.code === 'NETWORK' && S.ready) markResync();
        throw e;
      }
      if (acceptRevision(out) && out.patch) applyPatch(out.patch);
      emit('action', { name: key, result: out.result });
      return out.result;
    });
  }

  function sameResult(a, b) {
    if (a == null && b == null) return true;
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
  }

  // 预测动作（sync）：本地先算（页面照旧同步拿返回值），再发给服务端确认。
  // 服务端回 patch 是正常现象：patch 是「服务端动作前后」的 diff，不是「和客户端不一致」。
  // · 先比服务端返回值与本地预测值，不一致才认为分叉 → 整档重同步；
  function predict(name, args, localResult) {
    if (!S.ready) return localResult;
    S.pendingPredict += 1;
    enqueue(async (owner) => {
      try {
        const out = await sendPost('/api/action', { name, args, rev: S.rev }, { idem: true }, owner);
        if (owner !== Net.sessionId) return;
        // 重试时即使版本没变也要比对结果，服务端拒绝的动作可能已在本地预测成功。
        const patch = acceptRevision(out) ? out.patch : null;
        // 这两个动作在战斗播放期间也会发生，而且本地状态可能已经领先于服务端
        if (name === 'setTutorialStep') {
          if (!patch) return;
          const set = Object.assign({}, patch.set || {});
          delete set.tutorial;
          applyPatch({ set, del: (patch.del || []).filter(key => key !== 'tutorial') });
          return;
        }
        if (name === 'markMessagesSeen') {
          // 消息红点记账：本地已把 `msgSeenAt` 推到最新，服务端 patch 就是同一个值。
          if (patch) applyPatch(patch);
          return;
        }
        if (!sameResult(out.result, localResult)) {
          if (window.__errs) window.__errs.push('online: sync 分叉 ' + name);
          markResync();
          return;
        }
        // 本地预测已经把镜像改对了；只有在队列里没有后续预测（`pendingPredict <= 1`）
        // 时才把 patch 落下来补 housekeeping 字段，避免回滚玩家刚做的下一步操作。
        if (patch && S.pendingPredict <= 1) applyPatch(patch);
      } catch (e) {
        if (owner !== Net.sessionId) return;
        if (!e || e.code !== 'CONFLICT') {
          if (S.ready) markResync();
          toast('同步失败：' + errText(e));
        }
      } finally {
        if (owner === Net.sessionId) S.pendingPredict = Math.max(0, S.pendingPredict - 1);
      }
    });
    return localResult;
  }

  function installGuards() {
    if (S.guardInstalled || !window.State) return;
    if (!S.meta) {
      // 守卫依赖 `/api/meta` 的白名单；没有就先不装（否则会把整套 State 误锁或误放）。
      if (window.__errs) window.__errs.push('online: installGuards 在 meta 之前被调用，已跳过');
      return;
    }
    S.guardInstalled = true;
    const api = window.State;
    const setLocalSettings = api.setSettings;
    api.setSettings = function setOnlinePreferences(patch) {
      const settings = setLocalSettings.call(api, Object.assign({}, patch, { uiMode: 'classic' }));
      const prefs = {};
      for (const key of PREF_FIELDS) prefs[key] = settings[key];
      if (patch && typeof patch === 'object') {
        for (const key of Object.keys(patch)) if (PREF_FIELDS.includes(key)) prefDirty.add(key);
      }
      try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) {}
      return settings;
    };


    for (const [name, def] of Object.entries(S.actions)) {
      if (def.mode !== 'sync') continue;
      const orig = api[name];
      if (typeof orig !== 'function') continue;
      api[name] = function patchedSyncAction(...args) {
        return guardClick(syncClickGuard, name, args, () => predict(name, args, orig.apply(api, args)));
      };
    }

    // 2) async / local 动作：不许本地直调（async 必须 await Online.call）。
    for (const [name, def] of Object.entries(S.actions)) {
      if (def.mode !== 'async') continue;
      api[name] = function blockedAsyncAction() {
        const msg = 'online: State.' + name + ' 必须走 Online.call（含随机数，不能本地算）';
        if (window.__errs) window.__errs.push(msg);
        throw new Error(msg);
      };
    }

    // 3) 服务端专有：发奖 / 存档 IO 一律不准客户端碰。
    // ⚠ 这里只放「产生资源 / 写存档」的函数；`clampPermanentStats`、`normalizeSettings`、
    // `foeLoadout` 这类纯函数读路径天天在用，锁了会让面板直接崩。
    const noop = new Set(['save', 'markLocalFresh']);
    const list = (S.meta && S.meta.serverOnly) || [];
    for (const name of list) {
      if (!(name in api)) continue;
      if (noop.has(name)) { api[name] = function noopSave() {}; continue; }
      api[name] = function blockedServerOnly() {
        const msg = 'online: State.' + name + ' 是服务端专有';
        if (window.__errs) window.__errs.push(msg);
        throw new Error(msg);
      };
    }

    // 4) 读档/建档/切界面/导入导出：联机版一律禁用（存档只有服务端一份）。
    const disabled = ['newGame', 'switchMode', 'load', 'importFileRaw', 'readFileRaw', 'prepareImport',
      'verifyImport', 'exportPayload', 'fileProbe', 'fileLoad', 'fileWrite', 'fileWriteNow'];
    for (const name of disabled) {
      if (typeof api[name] !== 'function') continue;
      api[name] = function disabledInOnline() { return name === 'exportPayload' ? '' : false; };
    }
    // `save()` 变成纯内存写入（服务端才落库）。
    api.save = function saveNoop() {};

    // 5) 服务端时间锚：每日状态与体力/倒计时等客户端显示都用它，本机时钟只做兜底。
    window.__ssdzServerNow = serverNowValue;
  }

  // 未接入的 async 动作：把「按钮点了没反应」变成一句看得懂的话
  // 还没接完的地方会抛 `online: State.xxx 必须走 Online.call`；这里统一弹一条提示，
  let errorToastInstalled = false;
  function installErrorToast() {
    if (errorToastInstalled || typeof window.addEventListener !== 'function') return;
    errorToastInstalled = true;
    window.addEventListener('error', (e) => {
      const msg = String((e && e.message) || '');
      if (!/^online: /.test(msg)) return;
      const name = (msg.match(/State\.([A-Za-z_$][\w$]*)/) || [])[1] || '';
      toast('「' + (name || '这个功能') + '」还没接入服务器，这一版暂不可用。');
    });
  }

  let metaTask = null;
  function bootMeta() {
    if (metaTask) return metaTask;
    const task = (async () => {
      // ⚠ 一定要先探测，不能看 `Net.baseUrl()` 有没有值就跳过：
      // `net.js` 在加载时就会把安装包里的 `__SSDZ_ONLINE_API__`（通常是 https）填进 base，
      // 而云防火墙可能只放行 80 —— 那一跳会让 https 直接超时。
      if (!S.discovered) {
        await Net.discover();
        S.discovered = true;
      }
      const meta = await Net.meta();
      S.meta = meta;
      S.actions = meta.actions || {};
      S.season = meta.season || '';
      anchorServerTime(meta.serverTime);
      emit('meta', meta);
      return meta;
    })();
    metaTask = task.catch((e) => { metaTask = null; throw e; });
    return metaTask;
  }

  async function prepareSession(owner) {
    if (!S.meta) await bootMeta();
    ensureSession(owner);
    installGuards();
    installErrorToast();
    prefetchHomeBundle();
  }

  let authAttempt = 0;
  async function authenticate(path, body) {
    const attempt = ++authAttempt;
    const out = await Net.post(path, body, { auth: false });
    if (attempt !== authAttempt) throw new Error('已取消较早的登录');
    if (S.ready) clearSession();
    Net.setToken(out.token);
    Net.setAccount(out.profile ? out.profile.account : null);
    const owner = Net.sessionId;
    await prepareSession(owner);
    ensureSession(owner);
    const st = await syncState();
    ensureSession(owner);
    startBadgeWatch();
    emit('login', { profile: out.profile, state: st });
    return out;
  }

  const login = (name, password) => authenticate('/api/login', { name, password });
  const register = (name, password) => authenticate('/api/register', { name, password });
  const recover = (recoveryCode, password) => authenticate('/api/recover', { recoveryCode, password });

  async function resume() {
    if (!Net.restoreToken()) return null;
    const owner = Net.sessionId;
    await prepareSession(owner);
    ensureSession(owner);
    try {
      const [state, prof] = await Promise.all([
        Net.get('/api/state', { parallel: true }),
        Net.get('/api/profile', { parallel: true }),
      ]);
      ensureSession(owner);
      Net.setAccount(prof.profile.account);
      adoptState(state);
      startBadgeWatch();
      emit('login', { profile: prof.profile });
      return prof.profile;
    } catch (e) {
      if (owner === Net.sessionId && e && e.code === 'AUTH') Net.clearSession();
      throw e;
    }
  }

  function clearSession() {
    if (window.SfFight && SfFight.cancelOnlineChest) SfFight.cancelOnlineChest();
    Net.clearSession();
    S.ready = false;
    S.rev = 0;
    S.summary = null;
    S.daily = null;
    S.alerts = [];
    resetActionQueue();
    resetSync();
    resetClickGuards();
    resetBadges();
    emit('logout', null);
  }

  function logout() {
    return enqueue(async (owner) => {
      try { await Net.post('/api/logout', {}); }
      finally { if (owner === Net.sessionId) clearSession(); }
    });
  }

  function deleteAccount(password) {
    return enqueue(async (owner) => {
      const out = await Net.post('/api/account/delete', { password });
      ensureSession(owner);
      clearSession();
      return out;
    });
  }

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
})();
