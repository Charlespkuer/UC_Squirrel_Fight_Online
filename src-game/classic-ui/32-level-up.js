  // 到 WS_LEVELS 的等级时发一组候选（最多 3 个），必须在弹窗里选一个才继续。
  let wsRandomPending = false;
  function wsChoiceDialog() {
    if (typeof State.pendingWS !== 'function' || State.pendingWS() <= 0) return null;
    if ($$('.classic-modal-overlay').some(o => o.querySelector('.ws-choice-box'))) return null;
    const list = State.currentWSChoices();
    if (!list.length) {
      // 刚升级时服务端补丁可能还没落到镜像：先等一拍再随机，否则会把本该由玩家选的组吞掉。
      if (!wsRandomPending) {
        wsRandomPending = true;
        setTimeout(() => {
          const sync = (window.Online && Online.ready && typeof Online.syncState === 'function')
            ? Promise.resolve(Online.syncState()).catch(() => {}) : Promise.resolve();
          sync.then(() => {
            wsRandomPending = false;
            let now = [];
            try { now = State.currentWSChoices() || []; } catch (e) { now = []; }
            if (now.length) { promptLevelUpChoices(); return; }
            if (!State.pendingWS || State.pendingWS() <= 0) return;
            StateCall('chooseWSRandom').then(() => {
              promptLevelUpChoices();
            }, e => { toast(e && e.message || '选择失败，请重试'); });
          });
        }, 1200);
      }
      return null;
    }
    const card = (c, i) => '<button type="button" class="ws-choice" data-ws-pick="' + i + '">' +
      '<span class="item-icon">' + icon(c.kind, c.id) + '</span>' +
      '<b class="ws-choice-name">' + esc(c.name) + '</b>' +
      '<span class="ws-choice-kind">' + (c.kind === 'weapon' ? '武器' : '技能') + (c.type ? ' · ' + esc(c.type) : '') + '</span>' +
      '<span class="ws-choice-desc">' + esc(c.remark || '—') + '</span></button>';
    const body = '<div class="ws-choice-box"><p class="free-point-tip">升级奖励：从下面' + list.length + ' 个里选一个学会（' +
      (State.pendingWS() > 1 ? '还有 ' + (State.pendingWS() - 1) + ' 组在后面等着' : '最后一组') + '）。</p>' +
      '<div class="ws-choice-row' + (list.length < 3 ? ' few' : '') + '">' + list.map(card).join('') + '</div></div>';
    const m = modal('选择武器或技能', body, [
      { label: State.pendingWS() > 1 ? '全部随机' : '随便来一个', cls: 'muted', close: false, run: async () => {
        if (wsRandomPending) return;
        wsRandomPending = true;
        const controls = $$('button', m.element);
        controls.forEach(b => { b.disabled = true; });
        try {
          const r = await StateCall('chooseWSRandom');
          if (r && r.ok) refresh();
          else toast(r && r.msg || '选择失败');
        } catch (e) { toast(e && e.message || '选择失败，请重试'); }
        finally {
          wsRandomPending = false;
          controls.forEach(b => { b.disabled = false; });
        }
      } },
    ], { small: true, locked: true });
    m.element.classList.add('ws-choice-dialog');
    const sig = (rows) => (rows || []).map((c) => c && c.kind + ':' + c.id).join(',');
    let currentSig = sig(list);
    const refresh = () => {
      if (State.pendingWS() > 0 && State.currentWSChoices().length) {
        const next = State.currentWSChoices();
        m.element.querySelector('.modal-body').innerHTML = '<div class="ws-choice-box"><p class="free-point-tip">升级奖励：从下面' + next.length + ' 个里选一个学会（' +
          (State.pendingWS() > 1 ? '还有 ' + (State.pendingWS() - 1) + ' 组在后面等着' : '最后一组') + '）。</p>' +
          '<div class="ws-choice-row' + (next.length < 3 ? ' few' : '') + '">' + next.map(card).join('') + '</div></div>';
        currentSig = sig(next);
        bindPicks();
        return;
      }
      m.close();
      promptLevelUpChoices();
    };
    function bindPicks() {
      $$('[data-ws-pick]', m.element).forEach(b => b.addEventListener('click', () => {
        const c = State.currentWSChoices()[Number(b.dataset.wsPick)];
        if (!c) return;
        const r = State.chooseWS(c.kind, c.id);
        if (r.ok) toast('学会了【' + r.name + '】');
        else toast(r.msg || '选择失败');
        refresh();
      }));
    }
    bindPicks();
    // 另一个窗口/补弹看门狗把待选组结算掉、或候选被服务端刷新时，别让旧弹窗留在屏幕上点不动。
    const guard = setInterval(() => {
      try {
        if (!m.element || !m.element.isConnected) { clearInterval(guard); return; }
        if (typeof State.pendingWS !== 'function') return;
        if (State.pendingWS() <= 0) { clearInterval(guard); m.close(); promptLevelUpChoices(); return; }
        const now = State.currentWSChoices();
        if (!now.length || sig(now) !== currentSig) { clearInterval(guard); m.close(); promptLevelUpChoices(); }
      } catch (e) {}
    }, 1000);
    if (guard && typeof guard.unref === 'function') guard.unref();
    return m;
  }

  function battleUiBusy() {
    try {
      if (window.Main && typeof Main.isBattle === 'function' && Main.isBattle()) return true;
      return !!(document.querySelector && document.querySelector('[aria-label="跳过战斗"],[aria-label="切换战斗速度"]'));
    } catch (e) { return false; }
  }
  // 升级奖励的统一入口：必选的「三选一」优先，其次 30 级支持作者提示。
  function promptLevelUpChoices() {
    if($('.ws-choice-dialog'))return null;
    // 升级奖励弹窗自己会接三选一；它开着时不要在外面再叠一层。
    if (window.SfLevelUp && typeof SfLevelUp.isOpen === 'function' && SfLevelUp.isOpen()) return null;
    // 战斗中、战果页和未收起的升级页都不能叠三选一；等它们收掉后由看门狗补弹。
    if (battleUiBusy()) return null;
    if (window.SfFightResult && typeof SfFightResult.isOpen === 'function' && SfFightResult.isOpen()) return null;
    if (document.querySelector && document.querySelector('#ui .sf-levelup-view:not(.sf-levelup-bg-only)')) return null;
    // 任何别的经典弹窗还开着都不要叠新的升级弹窗；关掉后 `modal()` 会再调一次。
    if($('.classic-modal-overlay'))return null;
    if(typeof State.pendingWS==='function'&&State.pendingWS()>0){
      if (window.SfLevelUp && typeof SfLevelUp.sync === 'function') { SfLevelUp.sync(); return null; }
      return wsChoiceDialog();
    }
    if (State.supportPromptPending && State.supportPromptPending() && maybeSupportPrompt()) {

      const tick = () => {
        if ($('.classic-modal-overlay')) { setTimeout(tick, 120); return; }
        promptLevelUpChoices();
      };
      setTimeout(tick, 150);
      return null;
    }
    maybeSupportPrompt();

    if (window.SfLevelUp && SfLevelUp.releaseBackground) SfLevelUp.releaseBackground();
    return null;
  }

  // 武技三选一是存档里的待办（`wsPicks`），不是一次性弹窗：战斗清屏、换页、
  // 战果页把它顶掉后，只要还没选，回到可展示的页面就补弹；战斗中不弹。
  let pendingChoiceWatch = 0;
  function watchPendingChoices() {
    if (pendingChoiceWatch || typeof setInterval !== 'function') return;
    pendingChoiceWatch = setInterval(() => {
      try {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (typeof State === 'undefined' || typeof State.pendingWS !== 'function' || State.pendingWS() <= 0) return;
        if (document.querySelector('.ws-choice-dialog')) return;
        if (battleUiBusy()) return;
        if (window.SfFightResult && typeof SfFightResult.isOpen === 'function' && SfFightResult.isOpen()) return;
        if (document.querySelector('#ui .sf-levelup-view:not(.sf-levelup-bg-only)')) return;
        if (document.querySelector('.classic-modal-overlay')) return;
        if (!document.querySelector('#ui .classic-home, #ui .classic-page')) return;
        promptLevelUpChoices();
      } catch (e) {}
    }, 600);
    if (pendingChoiceWatch && typeof pendingChoiceWatch.unref === 'function') pendingChoiceWatch.unref();
  }
  watchPendingChoices();

  // 升级奖励的公共出口：任何拿到 `ups` 的流程都走这里。优先原版 7795 升级页，
  // 挂不出来就退回升级奖励卡弹窗 —— 不能因为素材/页面失败让玩家看不到属性增量。
  function showLevelUps(ups, onDone) {
    const list = (ups || []).filter(Boolean);
    if (!list.length) { if (onDone) onDone(); return false; }
    let closed = false, fallbackOpen = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      promptLevelUpChoices();
      if (onDone) onDone();
    };
    const fallback = () => {
      if (closed || fallbackOpen) return;
      fallbackOpen = true;
      modal('升级奖励', upsHtml(list), [{ label: '确定', run: finish }], { small: true });
    };
    if (currentUiMode() === 'classic' && window.SfLevelUp) {
      try { SfLevelUp.open(list, finish, fallback); return true; } catch (e) { fallback(); return true; }
    }
    fallback();
    return true;
  }
