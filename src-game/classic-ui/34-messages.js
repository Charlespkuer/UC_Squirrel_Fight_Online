  function openMessages(tab, pg) {
    tab = typeof tab === 'string' ? tab : 'messages'; pg = pg || 0;
    if (!window.SfMessage || !SfMessage.open) { toast('消息页还没加载，请刷新后再试。'); return; }
    screen = 'message'; activePortrait = null;
    $('#ui').innerHTML = '<section class="classic-home ssfight-home" aria-label="松鼠消息"></section>';
    const box = $('#ui .ssfight-home');
    if (!box) { toast('消息页加载失败，请刷新后再试。'); return; }
    SfMessage.open(box, tab, pg + 1).then(() => {
      if (screen === 'message' && window.SfGuide) { try { SfGuide.onPage('message'); } catch (e) {} }
    }).catch((e) => {
      if (window.__errs) window.__errs.push('SfMessage: ' + (e && e.message));
      toast('消息页加载失败，请刷新后重试。');
    });
  }


  function openFriends() {
    if (!window.SfChallenge || !SfChallenge.openAt) { toast('好友页还没加载，请刷新后再试。'); return; }
    SfChallenge.openAt('friends');
    openChallenge();
  }
