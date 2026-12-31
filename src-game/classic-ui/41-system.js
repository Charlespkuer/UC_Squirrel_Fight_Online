  function openSystem() {
    if (window.OnlineUI && OnlineUI.settingsPage) return OnlineUI.settingsPage();
    toast('设置页还没加载，请刷新后再试。');
  }
