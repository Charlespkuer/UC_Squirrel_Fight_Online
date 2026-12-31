  function newGame(name, opts) {
    const mode = validSaveMode(opts && opts.uiMode) ? String(opts.uiMode) : slotMode();
    saveMode = mode;
    writeUiModePref(mode);
    // 新角色：如果另一界面已经有进度，这一份要和它一起写进文件，不能当成"全新文件"挡住写入。
    fileState.freshLocal = !otherSlot;
    // 只有调试面板「彻底重置账号」这种玩家二次确认过的重置才允许主动把正式档降回 1 级；
    // 其它路径（启动回落、切界面、桥接迟到）一律走 fileWrite 的 1 级空档保护。
    fileState.forceWrite = !!(opts && opts.force);
    S = clone(GData.NEW_PLAYER);
    Object.assign(S, GData.initialStats());
    S.stageRuns = {};
    S.friends = [];
    // 昵称上限 7 个汉字（英文/数字按 1/3 计）；界面会先校验，这里再兜底截断，
    // 防止调试/脚本路径把超长名字写进存档。没有 `NicknameRules` 的测试环境退回旧行为。
    const rawName = typeof name === 'string' && name.trim() ? name.trim() : '小松鼠';
    const rules = typeof window !== 'undefined' && window.NicknameRules;
    S.name = rules && typeof rules.truncate === 'function'
      ? (rules.truncate(rawName, rules.MAX_UNITS) || '小松鼠')
      : rawName.slice(0, 20);
    S.newbieStartDate = localDate();
    S.debugClockOffset = 0;
    S.lastEnergyTs = Date.now();
    S.dailyStatsDate = localDate();
    S.props = { 1: 3, 2: 2, 28: 1 };
    S.settings = normalizeSettings(null);   // 新角色：音量/分辨率/全面屏的默认值也写进存档

    S.settings.uiMode = mode;
    try { if (window.UI && UI.applyUiMode) UI.applyUiMode(mode); } catch (e) {}
    const weaponId = opts && Number(opts.weaponId);
    if (Number.isSafeInteger(weaponId) && weaponsMap.getValue(weaponId)) {
      const level = Math.min(15, Math.max(1, integer(opts.weaponLevel, 1, 1)));
      S.weapons = [weaponId + ':' + level];
    }
    save();
  }
  function state() { return S; }

  const SPEED_UNLOCK_LEVEL = 10;
  const SKIP_UNLOCK_LEVEL = 20;
  const VIP_SKIP_UNLOCK_LEVEL = 10;
  function unlockedSpeed() { return !!S && Number(S.level) >= SPEED_UNLOCK_LEVEL; }
  function unlockedSkip() {
    if (!S) return false;
    const lv = Number(S.level) || 0;
    return lv >= (vipActive() ? VIP_SKIP_UNLOCK_LEVEL : SKIP_UNLOCK_LEVEL);
  }

  function skipButtonEnabled() {
    if (!S) return false;
    return settings().showSkip !== false && unlockedSkip();
  }

  function tickEnergy() {
    syncDailyStats();
    const now = nowMs();
    if (debugOn('infiniteEnergy')) { S.energy = S.maxEnergy; S.lastEnergyTs = now; return; }
    syncVipEnergyCap();
    tickVipDaily();
    const interval = ENERGY_INTERVAL / vipRegenMul();
    if (!Number.isFinite(S.lastEnergyTs) || S.lastEnergyTs <= 0 || S.lastEnergyTs > now) S.lastEnergyTs = now;
    if (S.energy >= S.maxEnergy) { S.lastEnergyTs = now; return; }
    const gain = Math.floor((now - S.lastEnergyTs) / interval);
    if (gain > 0) {
      S.energy = Math.min(S.maxEnergy, S.energy + gain);
      S.lastEnergyTs = S.energy === S.maxEnergy ? now : S.lastEnergyTs + gain * interval;
      save();
    }
  }
  function energyCountdown() {
    tickEnergy();
    if (S.energy >= S.maxEnergy) return '';

    const interval = ENERGY_INTERVAL / vipRegenMul();
    const remain = Math.max(0, interval - (nowMs() - S.lastEnergyTs));
    const m = Math.floor(remain / 60000), s = Math.floor((remain % 60000) / 1000);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // 批量使用道具（目前只对药剂有意义）：一次用 count 个，返回合并结果。
  // count 传 'all' 就用背包里全部（受硬上限 999 限制）。
  function usePropMany(id, count) {
    id = parseInt(id);
    const held = S.props[id] || 0;
    if (held <= 0) return { ok: false, msg: '没有该道具', used: 0 };
    let want = count === 'all' ? held : Math.max(1, Math.floor(Number(count) || 1));
    want = Math.min(want, held);
    if (id !== 1 && id !== 2) {
      const one = useProp(id);
      return { ok: one.ok, used: one.ok ? 1 : 0, msg: one.msg };
    }
    let used = 0, stopMsg = '';
    for (let i = 0; i < want; i++) {
      const r = useProp(id);
      if (!r.ok) { stopMsg = r.msg; break; }
      used++;
    }
    const name = (propMap.getValue(id) || {}).name || '药剂';
    return {
      ok: used > 0, used,
      msg: used ? '使用 ' + name + ' ×' + used + '　体力 ' + S.energy + '/' + S.maxEnergy + '（上限 ' + ENERGY_HARD_CAP + '）'
        : (stopMsg || '无法使用'),
    };
  }
  function energyHardCap() { return ENERGY_HARD_CAP; }
