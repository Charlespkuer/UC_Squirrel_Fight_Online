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
