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
