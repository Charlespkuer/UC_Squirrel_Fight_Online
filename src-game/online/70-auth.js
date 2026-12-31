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
