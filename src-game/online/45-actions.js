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
