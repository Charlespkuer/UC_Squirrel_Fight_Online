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
