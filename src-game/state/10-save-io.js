  // 把 S.props 里超过上限的数量收口（save 前统一调用）。
  function clampProps() {
    if (!S || !object(S.props)) return;
    for (const id of Object.keys(S.props)) {
      const count = Number(S.props[id]);
      if (!Number.isFinite(count)) { delete S.props[id]; continue; }
      if (count > PROP_HARD_CAP) S.props[id] = PROP_HARD_CAP;
      else if (count < 0) delete S.props[id];
    }
  }
  function save() {
    try {
      if (!S) return false;
      // 本地不落盘：进度只由服务端 `POST /api/action` 写库。
      // 这里仍然做收口（道具上限/永久属性上限），只是不写任何存储。
      if (ONLINE) { clampProps(); clampPermanentStats(); return true; }
      clampProps();
      clampPermanentStats();
      S.savedAt = Date.now();
      saveRevision++;
      if (storageMode() === 'file' || saveTransport) {
        fileState.dirty = true;
        writeMirror();
        scheduleFileWrite();
        return true;
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify(savePayload()));
      return true;
    } catch (e) { return false; }
  }
  // 读浏览器里的存档（现在只在「没有本地服务器」或自检档时使用）。
  function load() {
    // 没有本地存档可读：进游戏走 `Net.get('/api/state')`。
    if (ONLINE) return false;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!object(parsed)) return false;
        if (!adoptPayload(parsed)) return false;
        syncDailyStats();
        if (battlePayloadNeedsTrim(parsed)) save();
        return true;
      }
    } catch (e) {}
    return false;
  }
