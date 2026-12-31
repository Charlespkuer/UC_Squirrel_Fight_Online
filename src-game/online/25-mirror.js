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
