  // 本地传输可用时以 save/progress.json 为准，否则回退 localStorage。
  const SAVE_URL = '__save';
  const LEGACY_KEY = SAVE_KEY;                       // 旧的 localStorage 存档键
  const fileState = { available: false, transportReady: false, checked: false, code: 0, fileAt: 0, fileExists: false, fileLevel: 0, fileReborn: 0, fileBackup: false, lastProbe: 0, error: '', reason: '', lastWrite: 0, lastLoad: 0, lastRead: 0, lastReadErr: '', conflict: false, dirty: false, freshLocal: false, forceWrite: false, path: 'save/progress.json' };
  let fileTimer = 0;
  let saveRevision = 0;
  let fileLoadGeneration = 0;
  let fileWriteTail = Promise.resolve();
  function queueFileWrite(write) {
    const task = fileWriteTail.then(write, write);
    fileWriteTail = task.catch(() => {});
    return task;
  }

  function payloadMaxLevel(obj) {
    if (!object(obj)) return 0;
    let lv = Math.max(0, integer(obj.level, 0, 0));
    if (object(obj.__dualOther)) lv = Math.max(lv, Math.max(0, integer(obj.__dualOther.level, 0, 0)));
    if (object(obj.__dualSaves)) {
      for (const slot of Object.values(obj.__dualSaves)) {
        if (object(slot)) lv = Math.max(lv, Math.max(0, integer(slot.level, 0, 0)));
      }
    }
    return lv;
  }
  // 旧转生档的低等级凭证：历史版本转生果会 `reborn++` 并降回 1 级。
  function payloadReborn(obj) {
    if (!object(obj)) return 0;
    return Math.max(0, integer(obj.reborn, 0, 0));
  }
  // 这是不是「刚建的新档」——只有 1 级、没打过一场、没通关过、也不是转生。
  // 用它挡住「浏览器里的 1 级空档覆盖磁盘上几十级的正式存档」。
  // ⚠ 不能只看等级：旧转生档会把等级降回 1（`reborn > 0`），那是合法存档；
  function isFreshPayload(obj) {
    if (!object(obj)) return false;
    if (payloadMaxLevel(obj) > 1) return false;
    if (Math.max(0, integer(obj.reborn, 0, 0)) > 0) return false;
    if (Math.max(0, integer(obj.allWins, 0, 0)) > 0) return false;
    if (object(obj.stages) && Object.keys(obj.stages).length) return false;
    return true;
  }

  let transportAnnounced = false;
  // 存档读写通道：默认走本地服务器的 /__save；宿主（Tauri 等）可以替换成自己的实现。
  let saveTransport = null;

  const fmtTime = (ts) => {
    if (!ts) return '—';
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, '0');
    return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  };

  function storageMode() { return !testMode && fileState.available ? 'file' : 'local'; }
  function forgetLegacy() {
    try { localStorage.removeItem(LEGACY_KEY); localStorage.removeItem(LEGACY_KEY + '_sync'); localStorage.removeItem(LEGACY_KEY + '_base'); localStorage.removeItem(LEGACY_KEY + '_pending'); } catch (e) {}
  }
  // 浏览器兜底档是不是「更新且等级不低于文件里这份」——换机器/双机同步后本机没跟上时，
  // 它就是玩家真正的最新进度，不能当成残留垃圾悄悄删掉（交给 fileWrite 的冲突保护处理）。
  function localSaveWorthKeeping(fileAt) {
    const local = localSaveMeta();
    if (!local) return false;
    if (local.pending && local.base === Number(fileAt)) return true;
    const fileLevel = (S && S.level) || 1;
    return local.savedAt > (Number(fileAt) || 0) + 1000 && local.level >= fileLevel;
  }
  // 收口：只有在「那份浏览器兜底档已经冗余」时才删它。
  // 读档、写档、后台补写所有路径都走这里，避免某一条路径把玩家更新的兜底档悄悄删掉。
  function forgetLegacyIfRedundant(fileAt) {
    if (localSaveWorthKeeping(fileAt)) return false;
    forgetLegacy();
    return true;
  }
  // 同步镜像：文件存档模式下，除防抖写盘之外再在 localStorage 存一份当前进度。
  // 整条链是异步的，进程被系统回收时可能只跑了一半 —— 玩家看到的就是
  // 「有时候退出会存档，有时候不会」。localStorage 是同步写，随进程一起持久化。
  function writeMirror() {
    try {
      if (typeof localStorage === 'undefined' || !S) return false;
      // 只有「旧兜底档等级更高」时才让路：那种档是另一台机器/同步服务留下的，
      // 要留给玩家手动导入。同级（正常连点几下）照写，否则文件一直写失败时镜像会停旧。
      const old = localSaveMeta();
      const fileAt = Number(fileState.fileAt) || 0;
      const payload = savePayload();
      if (old && old.savedAt > fileAt + 1000 && old.level > payloadMaxLevel(payload)) return false;
// 只探到 mtime、尚未读过文件时，不能把兜底档冒认为基于该文件的新进度。
      const base = !fileState.lastRead && fileState.fileExists ? (old && old.base != null ? old.base : '') : fileAt;
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      localStorage.setItem(SAVE_KEY + '_base', String(base));
      localStorage.setItem(SAVE_KEY + '_pending', '1');
      return true;
    } catch (e) { return false; }
  }
  // 宿主替换存档通道（Tauri 里用 Rust 端命令读写文件）。
  function setSaveTransport(t) {
    saveTransport = t && typeof t.probe === 'function' ? t : null;
    if (saveTransport && saveTransport.path) fileState.path = saveTransport.path;
    fileState.checked = false;
    fileState.available = false;
    // 移动端 `window.__TAURI__` 是异步注入的：启动早期 `fileLoad()` 可能已经因为
    // · 已经有存档文件 → 不抢写，让 Main 的 retryFileSave 读文件并重载；
    // 这里不能直接 fileLoad：玩家可能已经在本地档上操作，读文件顶掉会丢进度。
    if (saveTransport) {

      if (!transportAnnounced) {
        transportAnnounced = true;
        try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('ssdz-save-transport-ready')); } catch (e) {}
      }
      setTimeout(() => {
        if (!saveTransport) return;
        void fileProbe().then((ok) => {
          if (!ok || !S || fileState.fileAt > 0) return;
          scheduleFileWrite();
        }).catch(() => {});
      }, 0);
    }
  }
  const isFileProtocol = () => typeof location !== 'undefined' && location.protocol === 'file:';
  // 浏览器 localStorage 里有没有兜底存档（boot 判断「能不能回落」时用，不改动内存状态）。
  function hasLocalSave() {
    try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  }

  function localSaveMeta() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!object(parsed)) return null;
      const baseRaw = localStorage.getItem(SAVE_KEY + '_base');
      const base = baseRaw == null || baseRaw === '' ? null : Number(baseRaw);
      return {
        level: Math.max(1, payloadMaxLevel(parsed)),
        savedAt: Number(parsed.savedAt) || 0,
        base: Number.isFinite(base) ? base : null,
        pending: localStorage.getItem(SAVE_KEY + '_pending') === '1',
      };
    } catch (e) { return null; }
  }
  // 探一次存档通道在不在，并把「为什么不可用」记下来给界面显示。
  // 注意：只探「通道在不在」——读文件本身成功还是失败由 fileState.lastRead / lastReadErr 单独记，
  // 否则界面会把「连不上服务器」和「服务器没有存档接口」混成一句含糊的话。
  async function fileProbe() {
    if (testMode) { fileState.checked = true; fileState.available = false; fileState.code = 0; fileState.reason = '自检档不写正式存档'; return false; }
    fileState.code = 0;
    if (saveTransport) {
      try {
        const meta = await saveTransport.probe();
        fileState.available = !!meta.ok;
// 区分「通道坏了」和「通道好用、只是还没有存档文件」——
        fileState.transportReady = !!meta.ok;
        fileState.fileAt = Number(meta.savedAt) || 0;
        fileState.fileExists = meta.exists === true || fileState.fileAt > 0;
        fileState.fileLevel = Math.max(0, integer(meta.maxLevel != null ? meta.maxLevel : meta.level, 0, 0));
        fileState.fileReborn = Math.max(0, integer(meta.reborn, 0, 0));
        fileState.fileBackup = !!meta.backup;
        fileState.reason = fileState.available ? '' : (meta.msg || '存档通道不可用');
        fileState.error = '';
      } catch (e) {
        fileState.available = false;
        fileState.transportReady = false;
        fileState.reason = '存档通道出错：' + String((e && e.message) || e);
        fileState.error = fileState.reason;
      }
      fileState.checked = true;
      return fileState.available;
    }
    if (typeof fetch !== 'function') { fileState.checked = true; fileState.available = false; fileState.reason = '这个环境没有 fetch，无法读写存档文件'; return false; }
    if (isFileProtocol()) {
      fileState.checked = true; fileState.available = false;
      fileState.reason = '页面是 file:// 打开的，浏览器不允许写文件。请用启动器打开游戏（Windows：squirrel_fight.exe 或 scripts/启动游戏.cmd；macOS：scripts/启动游戏.command；也可以 node scripts/serve.js）。';
      return false;
    }
    try {
      const res = await fetch(SAVE_URL + '?meta=1', { cache: 'no-store' });
      if (!res.ok) {
        fileState.code = res.status;
        fileState.reason = res.status === 404
          ? '服务器没有 /__save 接口（HTTP 404）：可能是 python3 -m http.server、旧版 serve.js，或页面来自别的静态托管。'
          : '服务器返回 HTTP ' + res.status;
        throw new Error(fileState.reason);
      }
      const info = await res.json();
      fileState.available = !!info.ok;
      fileState.fileAt = Number(info.savedAt) || 0;
      fileState.fileExists = info.exists === true || fileState.fileAt > 0;
      fileState.fileLevel = Math.max(0, integer(info.maxLevel != null ? info.maxLevel : info.level, 0, 0));
      fileState.fileReborn = Math.max(0, integer(info.reborn, 0, 0));
      fileState.fileBackup = !!info.backup;
      fileState.reason = fileState.available ? '' : (info.msg || '服务器关闭了存档写入（--no-save？）');
      fileState.error = '';
      if (info.path) fileState.path = info.path;
    } catch (e) {
      fileState.available = false;
      if (!fileState.reason) fileState.reason = '连不上本地服务器：' + String((e && e.message) || e);
      fileState.error = fileState.reason;
    }
    fileState.checked = true;
    return fileState.available;
  }
  // 读主存档：文件优先，没有文件就把 localStorage 里的老档迁进去。
  async function fileLoad(request) {
    const generation = ++fileLoadGeneration;
    const current = () => generation === fileLoadGeneration && !(request && request.cancelled);
    if (!fileState.available) await fileProbe();
    if (!current() || !fileState.available) return false;
    fileState.lastRead = 0;
    fileState.lastReadErr = '';
    try {
      const info = saveTransport ? await saveTransport.read() : await (await fetch(SAVE_URL, { cache: 'no-store' })).json();
// 超时退回本地档后，迟到的旧读不能再改内存、镜像或读档确认状态。
      if (!current()) return false;
      fileState.fileAt = Number(info.savedAt) || 0;
      fileState.fileLevel = Math.max(fileState.fileLevel, Math.max(0, integer(info.maxLevel, 0, 0)));
      fileState.fileReborn = Math.max(fileState.fileReborn, Math.max(0, integer(info.reborn, 0, 0)));
      fileState.fileBackup = !!info.backup || !!info.recoveredFrom;
      if (info.exists && info.data) {
        let parsed = typeof info.data === 'string' ? JSON.parse(info.data) : info.data;
        if (!object(parsed)) throw new Error('存档内容不是对象');

        const local = localSaveMeta();
        if (local && local.base === fileState.fileAt && local.level >= payloadMaxLevel(parsed)
          && (local.pending || local.savedAt > fileState.fileAt + 1500)) {
          const mirror = JSON.parse(localStorage.getItem(SAVE_KEY));
          if (object(mirror)) parsed = mirror;
        }
        fileState.fileLevel = Math.max(fileState.fileLevel, payloadMaxLevel(parsed));
        fileState.fileReborn = Math.max(fileState.fileReborn, payloadReborn(parsed));
        const loaded = adoptPayload(parsed);
        fileState.lastLoad = Date.now();
        fileState.lastRead = fileState.fileAt || Date.now();
        if (!loaded) {
          // 文件是另一界面的槽位，当前界面还没有独立存档：不把别的界面进度顶进来，
          fileState.lastReadErr = '当前界面还没有独立存档';
          fileState.conflict = false;
          return false;
        }
        syncDailyStats();
        // 「存档文件更新，已跳过写入」永久挡住 —— 表现在玩家身上就是「打了半天进度没保存」。
        S.savedAt = fileState.fileAt || Number(parsed.savedAt) || Date.now();
// 文件是主存档，旧的浏览器兜底档就此退休；
        forgetLegacyIfRedundant(fileState.fileAt);
        fileState.conflict = false;
        if (battlePayloadNeedsTrim(parsed)) save();
        return true;
      }
      if (load()) {
        await fileWrite(true);
        return current();
      }
      return false;
    } catch (e) {
      if (!current()) return false;
      fileState.lastReadErr = String((e && e.message) || e);
      fileState.error = fileState.lastReadErr;
      return false;
    }
  }
  // 读存档文件的元信息（savedAt / exists）。1.2 秒内复用上一次结果：
  async function probeMeta(force) {
    const now = Date.now();
    if (!force && fileState.lastProbe && now - fileState.lastProbe < 1200) {
      return { savedAt: fileState.fileAt, exists: fileState.fileExists, maxLevel: fileState.fileLevel, reborn: fileState.fileReborn, backup: fileState.fileBackup };
    }
    const meta = saveTransport ? await saveTransport.probe()
      : await (await fetch(SAVE_URL + '?meta=1', { cache: 'no-store' })).json();
    fileState.lastProbe = now;
    fileState.fileAt = Number(meta.savedAt) || fileState.fileAt;
    fileState.fileExists = meta.exists === true || fileState.fileAt > 0;
    fileState.fileLevel = Math.max(fileState.fileLevel, Math.max(0, integer(meta.maxLevel != null ? meta.maxLevel : meta.level, 0, 0)));
    fileState.fileReborn = Math.max(fileState.fileReborn, Math.max(0, integer(meta.reborn, 0, 0)));
    fileState.fileBackup = !!meta.backup;
    return meta;
  }
  // 把当前进度写进 save/progress.json（force=true 时不检查「文件是否更新」）。
  // 防「1 级空档覆盖正式存档」：iOS 换包/桥接迟到时，启动可能先走浏览器兜底档，
  // iOS 的 `save_write` 没有 —— 这就是「存档在初始档与有进度的档之间横跳」的来源之一。
  function fileWrite(force, options) {
    const allowFreshOverwrite = fileState.forceWrite === true;
    fileState.forceWrite = false;
    return queueFileWrite(() => writeCurrentFile(force, allowFreshOverwrite, options || {}));
  }
  async function writeCurrentFile(force, allowFreshOverwrite, options) {
    if (testMode) return { ok: false, msg: '自检档不写正式存档' };
    if (options.background && !fileState.dirty) return { ok: true, msg: '存档没有变化' };
    fileState.dirty = true;
    if (!fileState.available) await fileProbe();
    if (!fileState.available) return { ok: false, msg: '存档写入不可用：' + (fileState.reason || '未知原因') };
    try {
      const meta = await probeMeta(!!force || allowFreshOverwrite);
      const fileAt = Number(meta.savedAt) || 0;
      const localAt = (S && S.savedAt) || 0;
      const writtenRevision = saveRevision;
      const payload = savePayload();
      const body = JSON.stringify(payload);
      const incomingMax = payloadMaxLevel(payload);
      const fileLevel = Math.max(fileState.fileLevel, Math.max(0, integer(meta.maxLevel != null ? meta.maxLevel : meta.level, 0, 0)));
      // 本次启动还没读过文件（iOS 原生桥晚到最常见）：磁盘上又已经是正式进度时，
      // 先别写。否则页面按兜底档/旧状态跑出来的存档会盖掉还没读进来的正式档。
      if (!allowFreshOverwrite && !fileState.lastRead && fileState.fileExists && fileLevel >= 5) {
        fileState.conflict = true;
        return { ok: false, conflict: true, msg: '本次启动还没有成功读取磁盘存档，已暂缓写入（避免覆盖正式进度）' };
      }
// 存档文件里已有别的进度（新浏览器 / 换了机器第一次打开）：不覆盖，先让玩家决定
      if (!allowFreshOverwrite && meta.exists && fileState.freshLocal && fileAt > 0) {
        fileState.conflict = true; fileState.fileAt = fileAt;
        return { ok: false, conflict: true, msg: '存档文件里已有进度（' + fmtTime(fileAt) + '），没有覆盖' };
      }
      // 新档比磁盘档低 = 多半是旧兜底档/初始档回来了，拒绝覆盖。
      // 唯一合法的降级是旧转生档（reborn 增加）；1 级档玩到 2 级再写回去同样会被这里拦住。
      const incomingReborn = payloadReborn(payload);
      if (!allowFreshOverwrite && incomingMax < fileLevel && incomingReborn <= fileState.fileReborn) {
        fileState.conflict = true;
        const what = isFreshPayload(payload) ? '全新的 1 级空档' : (incomingMax + ' 级旧档');
        return { ok: false, conflict: true, msg: '存档文件里已有 ' + fileLevel + ' 级进度，已拒绝用' + what + '覆盖' };
      }
      if (!force && !allowFreshOverwrite && fileAt > localAt + 1000) {
        fileState.conflict = true; fileState.fileAt = fileAt;
        return { ok: false, conflict: true, msg: '存档文件更新（' + fmtTime(fileAt) + '），已跳过写入' };
      }
      const out = saveTransport ? await saveTransport.write(body, { force: allowFreshOverwrite })
        : await (await fetch(SAVE_URL + (allowFreshOverwrite ? '?force=1' : ''), { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: !!options.keepalive })).json();
      if (!out || out.ok !== true) throw new Error((out && out.msg) || '写入失败');
      fileState.fileAt = Number(out.savedAt) || Date.now();
      fileState.fileExists = true;
      fileState.lastProbe = Date.now();
      fileState.lastWrite = Date.now();

      if (!fileState.lastRead) fileState.lastRead = fileState.fileAt;
      fileState.conflict = false;
      fileState.dirty = saveRevision !== writtenRevision;
      fileState.error = '';
      fileState.freshLocal = false;
      // 写成功 = 磁盘上现在就是这份档，等级/转生次数都以它为准确值。
      // 不能保留旧的 40 级水位：转生后合法回到 1 级，下一笔 2 级存档会
      fileState.fileLevel = incomingMax;
      fileState.fileReborn = incomingReborn;
      if (fileState.dirty) writeMirror();
      else {
        let confirmedMirror = false;
        try { confirmedMirror = localStorage.getItem(SAVE_KEY) === body; } catch (e) {}
        if (confirmedMirror) forgetLegacy();
        else forgetLegacyIfRedundant(fileState.fileAt);
      }
      return { ok: true, msg: '已写入 ' + fileState.path, fileAt: fileState.fileAt };
    } catch (e) {
      fileState.error = String((e && e.message) || e);
      return { ok: false, msg: '写入存档失败：' + fileState.error };
    }
  }

  function fileWriteNow() { return fileWrite(true); }
  // 存档文件的信息（系统页显示用）。
  // 安卓/桌面安装版的 Tauri 存档通道是否存在。导入存档必须走它，
  // 不能 fetch('/__save') —— tauri.localhost 没有那个 HTTP 接口。
  function hasFileTransport() { return !!saveTransport; }
  // 读当前磁盘存档原文（给“导入前备份”用）；没有通道返回 null。
  async function readFileRaw() {
    if (!saveTransport) return null;
    try { const info = await saveTransport.read(); return info && info.data ? String(info.data) : null; }
    catch (e) { return null; }
  }
  // 用导入的 JSON 原文覆盖正式存档（安装版/安卓走原生通道，带备份由调用方做）。
  function importFileRaw(raw) {
    return queueFileWrite(() => writeImportedFile(raw));
  }
  async function writeImportedFile(raw) {
    if (!saveTransport) return { ok: false, msg: '没有可用的存档通道' };
    try {
      let body = String(raw);
      const parsed = JSON.parse(body.replace(/^\uFEFF/, ''));
      if (battlePayloadNeedsTrim(parsed)) {
        for (const slot of [parsed, parsed.__dualOther,
          ...SAVE_SLOTS.map((mode) => object(parsed.__dualSaves) && parsed.__dualSaves[mode])]) {
          if (object(slot)) trimBattleHistory(slot);
        }
        body = JSON.stringify(parsed);
      }
      const out = await saveTransport.write(body, { force: true });
      // 必须明确拿到 ok:true。iOS 的旧问题就是命令返回了空对象/非预期结果，
      if (!out || out.ok !== true) return { ok: false, msg: (out && out.msg) || '原生存档通道没有确认写入成功' };
// force 导入允许合法降级；后续普通保存不能继续拿导入前的高等级水位拦新档。
      fileState.fileAt = Number(out.savedAt) || fileState.fileAt;
      fileState.fileExists = true;
      fileState.fileLevel = payloadMaxLevel(parsed);
      fileState.fileReborn = payloadReborn(parsed);
      fileState.freshLocal = false;
      fileState.lastProbe = Date.now();
      fileState.lastWrite = Date.now();
      fileState.conflict = false;
      fileState.error = '';
// 显式导入已成为主档，即使 mtime 恰与旧 base 同毫秒，也不能再恢复旧镜像。
      forgetLegacy();
      return { ok: true, savedAt: Number(out.savedAt) || 0 };
    } catch (e) {
      return { ok: false, msg: (e && e.message) || String(e) };
    }
  }
  function fileInfo() {
    return {
      mode: storageMode(), available: fileState.available, checked: fileState.checked,
      transportReady: fileState.transportReady,
      conflict: fileState.conflict, fileAt: fileState.fileAt, localAt: (S && S.savedAt) || 0,
      fileLevel: fileState.fileLevel, fileReborn: fileState.fileReborn, fileBackup: fileState.fileBackup, fileExists: fileState.fileExists,
      code: fileState.code,
      lastWrite: fileState.lastWrite, lastLoad: fileState.lastLoad,
      lastRead: fileState.lastRead, lastReadErr: fileState.lastReadErr,
      error: fileState.error,
      dirty: fileState.dirty, path: fileState.path, reason: fileState.reason,
    };
  }
  function fileLoadedThisBoot() { return fileState.lastRead > 0; }

  function scheduleFileWrite() {
    if (!S || (storageMode() !== 'file' && !saveTransport) || typeof setTimeout !== 'function') return;
    fileState.dirty = true;
    if (fileTimer) clearTimeout(fileTimer);
    fileTimer = setTimeout(() => { fileTimer = 0; void fileWrite(false, { background: true }); }, 400);
  }
  function flushFileWrite() {
    rememberUiMode();
    if (fileTimer) { clearTimeout(fileTimer); fileTimer = 0; }
    if (!S) return;
    // 先把同步镜像写掉：这一步不依赖 WebView 的异步桥（安卓上 onPause 之后的
    if (!fileState.dirty) return;
    if (storageMode() === 'file' || saveTransport) writeMirror();
    if (storageMode() !== 'file' && !saveTransport) return;
    // 与防抖/立即保存共用队列、冲突保护和成功确认；隐藏事件重复到达也不并发写盘。
    return fileWrite(false, { background: true, keepalive: true });
  }
  // 原生壳（Android MainActivity.onPause）通过这个入口在切后台时立刻刷盘。
  // 不能只依赖 pagehide：Tauri Android WebView 在按 Home/被系统回收时不一定派发。
  try { if (typeof window !== 'undefined') window.__ssdzFlushSave = flushFileWrite; } catch (e) {}
  if (typeof window !== 'undefined' && window.addEventListener) {
    // 不重复绑定 beforeunload，避免切后台时重复写盘。
    window.addEventListener('pagehide', flushFileWrite);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushFileWrite(); });
    }
  }
