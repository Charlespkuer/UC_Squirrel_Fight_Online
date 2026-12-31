  function openVillageScene(key, fallbackAction) {

    if (window.SfGuide) { try { SfGuide.onPage(key); } catch (e) {} }
    if (currentUiMode() === 'classic' && window.SfVillage) {
      stopPageWarm();
      $('#ui').innerHTML = '<section class="classic-home ssfight-home" aria-label="松鼠村庄·' + key + '"></section>';
      // 从塔页（#ui 按 690 高）回来时，这里必须重新按原版 320×196 量一次；
      // 否则地点页的 SVG 只按高度铺满，左右会各空一条。
      if (window.Main && Main.resizeLayout) Main.resizeLayout();
      const box = $('#ui .ssfight-home');
      if (box) {
        SfVillage.open(box, key).catch((e) => {
          if (window.__errs) window.__errs.push('SfVillage(' + key + '): ' + e.message);
          fallbackAction();
        });
        return;
      }
    }
    fallbackAction();
  }
  function villageBuildingLock(key, label) {
    if (!(window.State && State.buildingUnlocked) || State.buildingUnlocked(key)) return '';
    return label + '需要达到 ' + (State.buildingUnlockLevel ? State.buildingUnlockLevel(key) : '') + ' 级才能使用。';
  }
  function villageAltar() {
    const lock = villageBuildingLock('altar', '祭坛');
    if (lock) { notice(lock); return; }
    openVillageScene('village-altar', () => fallback('arena'));
  }
  function villageBeast() {
    const lock = villageBuildingLock('beast', '幻兽牧场');
    if (lock) { notice(lock); return; }
    openVillageScene('village-beast', () => openMerge());
  }
  function villageMiracle() {
    const lock = villageBuildingLock('miracle', '神迹');
    if (lock) { notice(lock); return; }
    openVillageScene('village-miracle', () => fallback('lottery'));
  }
  // 村庄「征战」：联机版进原版 3437 四人组队副本；离线没有服务端撮合，只给说明。
  function villageWar() {
    // 35 级引导的「去村庄参加征战」到这里算完成；否则从征战页回来还会再弹。
    if (window.SfGuide) { try { SfGuide.onPage('village-war'); } catch (e) {} }
    // 征战恢复原版作用：四人组队副本（原版 `joinCopy.do` → 服务端凑人 → 掷骰分赃）。
    if (window.Online && window.Online.ready && window.OnlineUI && OnlineUI.campaignPage) {
      OnlineUI.campaignPage();
      return;
    }
    const S = State.state();
    const levelNeed = Number(State.WAR_UNLOCK_LEVEL) || 35;
    if (Number(S && S.level) < levelNeed) { notice('征战需要达到 ' + levelNeed + ' 级才能使用。'); return; }
    // 单机版（没有联机层）里征战没有服务端撮合，明确说明而不是弹两座塔。
    notice('征战是四人组队副本，需要连上服务器才能报名（单机版无法撮合队友）。');
  }
  function openVillage() {

    if (currentUiMode() === 'classic' && window.SfUiMain && SfUiMain.mountVillage) {
      stopPageWarm();
      if (window.SfVillage) { try { SfVillage.destroy(); } catch (e) {} }
      $('#ui').innerHTML = '<section class="classic-home ssfight-home sf-wait-village" aria-label="松鼠村庄"></section>';
      // 同 openVillageScene：从塔页回来时先把 #ui 的高度切回村庄页，
      // 再异步挂 SVG；不然村庄立绘会按 690 高算宽度，左右出现黑边。
      if (window.Main && Main.resizeLayout) Main.resizeLayout();
      const box = $('#ui .ssfight-home');
      if (box) {
        setWaitArt(box, 'bitmap/7041_0.hd.webp');
        SfUiMain.mountVillage(box).then(() => {
          box.classList.remove('sf-wait-village');
        }).catch((e) => {
          box.classList.remove('sf-wait-village');
          if (window.__errs) window.__errs.push('mountVillage: ' + e.message);
          toast('村庄页加载失败，请刷新后重试。');
        });
        return;
      }
    }
    toast('村庄页还没加载，请刷新后再试。');
  }
