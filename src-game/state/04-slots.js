  // 存档里的本机偏好；缺字段/坏值一律回落到默认值。
  function normalizeSettings(raw) {
    const st = object(raw) ? raw : {};
    const volume = Number(st.volume);
    return {
      volume: Number.isFinite(volume) && st.volume !== null && st.volume !== '' ? Math.max(0, Math.min(1, volume)) : 1,
      muted: st.muted === true,
      resolution: RESOLUTION_KEYS.includes(String(st.resolution)) ? String(st.resolution) : 'auto',
      fullscreen: st.fullscreen === true,
      // 安卓沉浸模式：默认隐藏状态栏（桌面/网页没有这个开关的实际效果）；
      // 显式关闭过才保持 false。旧档没有这个字段时按 true 迁移，解决状态栏常驻。
      hideStatusBar: st.hideStatusBar !== false,

      showSkip: st.showSkip !== false,
      backgroundRun: st.backgroundRun === true,
      sfxEnabled: st.sfxEnabled !== false,
      uiMode: UIMODE_KEYS.includes(String(st.uiMode)) ? String(st.uiMode) : 'classic',
    };
  }
  // 当前偏好（没有存档时给默认值，读到的对象就是存档里的那一份）。
  function settings() {
    if (!S) return normalizeSettings(null);
    if (!object(S.settings)) S.settings = normalizeSettings(null);
    return S.settings;
  }

  function setSettings(patch) {
    const st = settings();
    if (object(patch)) for (const key of Object.keys(patch)) st[key] = patch[key];
    S.settings = normalizeSettings(st);
    save();
    return S.settings;
  }

  function readUiModePref() {

    if (ONLINE) return 'classic';
    try {
      const v = localStorage.getItem(UI_MODE_KEY);
      return SAVE_SLOTS.includes(String(v)) ? String(v) : null;
    } catch (e) { return null; }
  }
  function writeUiModePref(mode) {
    if (!SAVE_SLOTS.includes(String(mode))) return;
    try { localStorage.setItem(UI_MODE_KEY, String(mode)); } catch (e) {}
  }

  function rememberUiMode() {
    const mode = (S && object(S.settings) && validSaveMode(S.settings.uiMode))
      ? String(S.settings.uiMode) : slotMode();
    if (S) {
      S.settings = normalizeSettings(S.settings);
      S.settings.uiMode = mode;
    }
    saveMode = mode;
    writeUiModePref(mode);
    return mode;
  }
  function validSaveMode(mode) { return SAVE_SLOTS.includes(String(mode)); }
  // 旧档没有槽位标记时，按存档里的 settings.uiMode 认领。
  function playerMode(raw) {
    try { return normalizeSettings(object(raw) ? raw.settings : null).uiMode; }
    catch (e) { return 'classic'; }
  }

  function explicitPlayerMode(raw) {
    const m = object(raw) && object(raw.settings) ? String(raw.settings.uiMode) : '';
    return validSaveMode(m) ? m : null;
  }
  function slotMode() { return validSaveMode(saveMode) ? saveMode : DEFAULT_SAVE_SLOT; }
  function otherMode(mode) { return mode === 'modern' ? 'classic' : 'modern'; }

  function blackGearEnabled() { return slotMode() === 'classic'; }
  function isBlackGearId(id) {
    const gi = gearInst(Number(id));
    return !!gi && Number(gi.quality) === 5;
  }
  function isBlackPropId(id) { return BLACK_PROP_IDS.includes(Number(id)); }

  function canSocketGem(gear) {
    if (!gear) return false;
    // 原始存档实例只有 id/orange，没有 quality；必须经 gearQuality 把 q4/q5 也从 gearMap 读出来。
    const q = gearQuality(gear);
    return gear.orange === true || q === 4 || q === 5 || isBlackGearId(gear.id);
  }

  function stripModernBlackContent(slot) {
    if (!slot || !object(slot) || !object(slot.settings) || slot.settings.uiMode !== 'modern') return slot;
    slot.gears = (Array.isArray(slot.gears) ? slot.gears : []).filter((g) => !isBlackGearId(g && g.id));
    if (object(slot.props)) for (const id of BLACK_PROP_IDS) delete slot.props[id];
    slot.blackCardsWeek = { week: '', count: 0 };
    slot.blackTowerLayer = 0;
    slot.blackBox100 = false;
    if (slot.chestPending && object(slot.chestPending.reward)) {
      const rw = slot.chestPending.reward;
      if ((rw.kind === 'prop' && isBlackPropId(rw.id)) || (rw.kind === 'gear' && isBlackGearId(rw.id))) {
        slot.chestPending = null;
      }
    }
    return slot;
  }
  function stripDualFields(raw) {
    // 跳过键而不是 copy 后 delete：delete 会把对象打成字典模式，后续读档/序列化都会变慢。
    const src = object(raw) ? raw : {};
    const out = {};
    for (const key of Object.keys(src)) {
      if (key === '__dualMode' || key === '__dualOther' || key === '__dualSaves') continue;
      out[key] = src[key];
    }
    return out;
  }
  function normalizeSlot(raw) {
    if (!object(raw)) return null;
    const slot = normalizeSave(stripDualFields(raw));
    delete slot.__dualMode;
    delete slot.__dualOther;
    delete slot.__dualSaves;
    return slot;
  }
  // 双槽存档的槽位：顶层永远是当前写出的界面（旧工具/测试直接改顶层字段也有效），
  // 另一界面只存在 `__dualOther` 里。兼容短暂出现过的 `__dualSaves` 旧格式。
  function dualSlots(raw) {
    if (!object(raw) || (!object(raw.__dualOther) && !object(raw.__dualSaves))) return null;
    const top = normalizeSlot(raw);
    if (!top) return null;
    const topMode = explicitPlayerMode(raw) || (validSaveMode(raw.__dualMode) ? String(raw.__dualMode) : null)
      || playerMode(raw) || slotMode();
    const slots = { [topMode]: top };
    if (object(raw.__dualOther)) {
      const other = normalizeSlot(raw.__dualOther);
      if (other) slots[otherMode(topMode)] = other;
    } else if (object(raw.__dualSaves)) {
      const old = raw.__dualSaves;
      for (const mode of SAVE_SLOTS) {
        if (mode === topMode) continue;
        const slot = normalizeSlot(old[mode]);
        if (slot) slots[mode] = slot;
      }
    }
    return { slots, topMode };
  }
  // 读一条双槽存档；返回 true=当前界面有进度，false=当前界面没有（但另一槽可能已放进 otherSlot）。
  function applyDualPayload(raw) {
    const dual = dualSlots(raw);
    if (!dual) return null;
    let mode = readUiModePref();
    if (!validSaveMode(mode)) mode = dual.topMode;
    if (!validSaveMode(mode)) mode = DEFAULT_SAVE_SLOT;
    let target = dual.slots[mode];
    let other = dual.slots[otherMode(mode)] || null;
    // 当前界面槽位不见了、另一界面还有档：直接载入另一槽，不要停在标题页。
    // 旧行为是 S=null（显示标题/新开局），玩家会看到「初始存档」；下一次启动
    // 「在初始存档与有进度的存档之间横跳」。只有两槽都没有档时才返回 false。
    if (!target && other) {
      mode = otherMode(mode);
      target = other;
      other = null;
    } else if (target && other && isFreshPayload(target) && !isFreshPayload(other)) {
      // 当前槽是 1 级空档、另一槽却是有进度的档：优先把进度救出来。
      // 看到的是「初始存档」；下一次界面偏好变化又可能读回另一槽 —— 横跳。
      const oldTarget = target;
      mode = otherMode(mode);
      target = other;
      other = oldTarget;
    }
    saveMode = mode;
    writeUiModePref(mode);
    otherSlot = other;
    if (!target) { S = null; return false; }
    S = target;
    S.settings = normalizeSettings(S.settings);
    S.settings.uiMode = mode;
    return true;
  }

  function applyLegacyPayload(raw) {
    const legacy = normalizeSlot(raw);
    if (!legacy) return false;
    const explicit = explicitPlayerMode(raw);
    const pref = readUiModePref();
    const legacyMode = explicit || pref || DEFAULT_SAVE_SLOT;
    legacy.settings = normalizeSettings(legacy.settings);
    legacy.settings.uiMode = legacyMode;
    if (!validSaveMode(pref)) {
      saveMode = legacyMode;
      writeUiModePref(legacyMode);
      otherSlot = null;
      S = legacy;
      return true;
    }
    saveMode = pref;
    writeUiModePref(pref);

    saveMode = pref;
    legacy.settings.uiMode = pref;
    otherSlot = null;
    S = legacy;
    return true;
  }
  function adoptPayload(raw, opts) {
    if (!object(raw)) return false;
    const dual = applyDualPayload(raw);
    const ok = dual === null ? applyLegacyPayload(raw) : dual;
    // 上次开箱开出来、还没点「确定领取」就关掉游戏的那一包：进游戏时直接入账，
    // 导入路径会先 `deferSettle` —— 等校验/写盘都成功后由文件载入统一结算，
    if (!(opts && opts.deferSettle)) settlePendingChest();
    return ok;
  }
  // 当前界面 + 另一界面两份进度一起序列化；顶层仍是当前进度的原始字段，
  function savePayload() {
    if (!S) return S;
    clampPermanentStats();
// 所有写盘/镜像/导出都走这里；直接修改状态及未激活的另一槽也不能绕过上限。
    trimBattleHistory(S);
    if (otherSlot) trimBattleHistory(otherSlot);
    const mode = rememberUiMode();
    S.settings = normalizeSettings(S.settings);
    S.settings.uiMode = mode;
    // 跳过双槽键而不是 copy 后 delete：delete 会把对象打成字典模式，紧接着的序列化会变慢。
    const out = {};
    for (const key of Object.keys(S)) {
      if (key === '__dualMode' || key === '__dualOther' || key === '__dualSaves') continue;
      out[key] = S[key];
    }
    out.__dualMode = mode;
    if (otherSlot) {
      otherSlot.settings = normalizeSettings(otherSlot.settings);
      otherSlot.settings.uiMode = otherMode(mode);
      out.__dualOther = otherSlot;
    }
    return out;
  }
  // 当前进度的完整双槽快照（字符串）。导入失败时用它把内存恢复原样，
  // 不依赖磁盘/浏览器里那份是否已经被写到一半。
  function exportPayload() {
    try { return S ? JSON.stringify(savePayload()) : ''; } catch (e) { return ''; }
  }
  // 把之前导出的快照重新载入内存。只做校验与解析，不写盘。
  // `opts.deferSettle`：联机版的开箱动作（begin/confirm）在服务端跑时
  // 必须保留 `chestPending`，否则每次动作前的读档都会先把金宝箱结果自动入账，
  function restorePayload(raw, opts) {
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return adoptPayload(parsed, opts);
    } catch (e) { return false; }
  }
  // 导入前把一份存档载入内存并生成规范化后的待写盘正文。
  // 调用方必须用它做成功提示与写后核对，不能拿原始 JSON 的顶层字段冒充。
  // 失败时不改内存；成功后若写盘失败，调用方用 `restorePayload` 回滚。
  function prepareImport(raw) {
    let parsed;
    try {
      // iOS/Windows 上手工转存的文件可能带 UTF-8 BOM；JSON.parse 不认。
      const text = typeof raw === 'string' ? raw.replace(/^\uFEFF/, '') : raw;
      parsed = typeof text === 'string' ? JSON.parse(text) : text;
    } catch (e) { return { ok: false, msg: '这个文件不是合法的 JSON' }; }
    if (!object(parsed) || Array.isArray(parsed)) return { ok: false, msg: '这不是一个存档对象' };
    const before = { S, otherSlot, saveMode };
    const beforePref = readUiModePref();
    const rollback = () => {
      S = before.S; otherSlot = before.otherSlot; saveMode = before.saveMode;
      try {
        if (beforePref) writeUiModePref(beforePref);
        else localStorage.removeItem(UI_MODE_KEY);
      } catch (e) {}
    };
    try {
      const loaded = adoptPayload(parsed, { deferSettle: true });
      if (!loaded) {
        rollback();
        return { ok: false, msg: '存档里没有当前界面可载入的进度' };
      }

      settlePendingChest({ save: false });
      S.savedAt = Date.now();
      const name = String(S.name || '小松鼠');
      const level = Math.max(1, Number(S.level) || 1);
      const mode = slotMode();
      let payload = '';
      try { payload = JSON.stringify(savePayload()); } catch (e) { payload = ''; }
      if (!payload) {
        rollback();
        return { ok: false, msg: '无法生成要写入的存档' };
      }
      return { ok: true, name, level, mode, payload };
    } catch (e) {
      rollback();
      return { ok: false, msg: '导入存档时出错：' + String((e && e.message) || e) };
    }
  }
  // 把一份存档里不会随时间/读档顺序变化的进度字段抽成指纹。
  function importFingerprint(raw) {
    let v;
    try { v = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return ''; }
    if (!object(v)) return '';
    const arr = (x) => (Array.isArray(x) ? x.slice() : []);
    const sortedProps = (x) => {
      const out = {};
      if (object(x)) for (const key of Object.keys(x).sort()) out[key] = x[key];
      return out;
    };
    const slot = (x) => ({
      name: String(x.name || ''), level: Number(x.level) || 1,
      exp: Number(x.exp) || 0, reborn: Number(x.reborn) || 0, allWins: Number(x.allWins) || 0,
      power: Number(x.power) || 0, agility: Number(x.agility) || 0,
      speed: Number(x.speed) || 0, maxHp: Number(x.maxHp) || 0,
      energy: Number(x.energy) || 0, maxEnergy: Number(x.maxEnergy) || 0,
      goldPoint: Number(x.goldPoint) || 0, goldCup: Number(x.goldCup) || 0, integral: Number(x.integral) || 0,
      weapons: arr(x.weapons), skills: arr(x.skills), props: sortedProps(x.props),
      stages: sortedProps(x.stages),
      gears: arr(x.gears).map((g) => [Number(g && g.id) || 0, String((g && g.key) || ''),
        !!(g && g.used), Number(g && g.attr) || 0, arr(g && g.ext), g && g.gem ? [g.gem.id, 0] : null]),
      uiMode: object(x.settings) ? String(x.settings.uiMode || '') : '',
    });
    return JSON.stringify({
      slot: slot(v),
      other: object(v.__dualOther) ? slot(v.__dualOther) : null,
    });
  }
  // 写盘后核对：真正读回来的当前槽位必须和 `prepareImport` 载入的是同一份。
  function verifyImport(prepared) {
    if (!prepared || !S) return false;
    const want = importFingerprint(prepared.payload);
    if (!want) return false;
    return want === importFingerprint(savePayload());
  }

  function switchMode(mode) {

    if (ONLINE) return { ok: false, mode: 'classic', changed: false, created: false };
    const m = String(mode);
    if (!validSaveMode(m)) return { ok: false, mode: slotMode(), changed: false, created: false };
    if (m === slotMode()) return { ok: true, mode: m, changed: false, created: false };
    if (!S) {
      saveMode = m;
      writeUiModePref(m);
      return { ok: true, mode: m, changed: true, created: false };
    }
    save();
    const old = S;
    if (otherSlot) {
      const target = normalizeSlot(otherSlot);
      S = target;
      otherSlot = old;
      saveMode = m;
      writeUiModePref(m);
      S.settings = normalizeSettings(S.settings);
      S.settings.uiMode = m;
      settlePendingChest({ save: false });
      save();
      try { if (window.UI && UI.applyUiMode) UI.applyUiMode(m); } catch (e) {}
      return { ok: true, mode: m, changed: true, created: false };
    }
    saveMode = m;
    otherSlot = old;
    writeUiModePref(m);
    newGame((old && old.name) || '小松鼠', { uiMode: m });
    return { ok: true, mode: m, changed: true, created: true };
  }
  function activeUiMode() { return slotMode(); }
  function hasModeSave(mode) {
    const m = validSaveMode(mode) ? String(mode) : slotMode();
    return m === slotMode() ? !!S : !!otherSlot;
  }

  function resolutionHeight(key) {
    const row = RESOLUTIONS.find((r) => r.key === String(key));
    return row ? row.height : 0;
  }

  function debugOn(key) {
    try { return !!(window.Debug && window.Debug.enabled && window.Debug.enabled(key)); } catch (e) { return false; }
  }

  if (typeof window !== 'undefined') window.debugOn = debugOn;
