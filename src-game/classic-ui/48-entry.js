  // 联机版只有经典界面（State.UIMODES 也只有 classic）。保留 currentUiMode /
  // applyUiMode 两个兼容入口给 main.js 和存档载入用，不再提供切换 UI。
  const UI_MODE_LSKEY = 'ssdz_ui_mode';
  // 当前模式：优先读存档；存档还没载入（标题画面）时退回 localStorage。
  function currentUiMode() {
    try {
      if (window.State && State.settings && State.state && State.state()) {
        const m = State.settings().uiMode;
        if (m) return m;
      }
    } catch (e) {}
    try { return localStorage.getItem(UI_MODE_LSKEY) === 'modern' ? 'modern' : 'classic'; }
    catch (e) { return 'classic'; }
  }

  function applyUiMode() {
    const m = 'classic';
    try { document.documentElement.setAttribute('data-ui-mode', m); } catch (e) {}
    try { localStorage.setItem(UI_MODE_LSKEY, m); } catch (e) {}
    return m;
  }

  // 布局高度：菜单页按 920:560 参考比例（= 1170×712.174），战斗/首页场景按 690。
  // 这条判据原先硬编码在 main.js 的 fitCanvas 里；提到展示层之后，
  function layoutHeight(W, H) {
    // 经典模式的村庄页与状态页都是原版 320×196 的整页，必须按原版比例给高度：
    if (currentUiMode() === 'classic' && window.SfUiMain) return W * 196 / 320;
    return $('#ui .classic-page') ? W * 560 / 920 : H;
  }

  function smokeSelectors() {

    return { panel: '#ui .panel, #ui .classic-page, #ui .classic-modal, #ui .ssfight-sub, #ui .ssfight-view, #ui section[aria-label="松鼠挑战"], #ui section[aria-label="松鼠状态"], #ui section[aria-label="松鼠消息"]', close: '#ui .panel-close' };
  }
  // 启动即落一次模式：此时存档还没载入，用 localStorage 兜底；存档载入后 main.js 会再落一次。
  applyUiMode(currentUiMode());

  window.UI={...legacy,renderHome,drawHomeHud,drawActor,runAction,currentScreen:()=>screen,refreshHome,renderNumbers,refreshHeader,openHeroPage,
    currentUiMode,applyUiMode,UI_MODE_LSKEY,layoutHeight,smokeSelectors,
    classic:{page,modal,notice,btn,bind,mountVectorButton,inlineSvgIcon,icon,goldIcon,propIconSrc,gearIconSrc,statsHtml,portrait,resultModal,stageResult,home,toast,num,setNum,upgradeReward,upsHtml,pickupResult,promptLevelUpChoices,showLevelUps,wsChoiceDialog,openSupportModal,maybeSupportPrompt,supportPanelHtml,copyText,supportMeta,wireSystemFeedback,focusBagProp,
      // 帮助页的词条：`help('gems')` 直接开到那条并高亮；`helpTerm('gems')` 取文案/标题，
      // 别的地方要引用帮助内容时走这两个，不要再抄一份文字。
      help:openHelp,helpTerm,openHeroPage,
      // 图鉴的数据画格子（原版那两个 tab 的图标是运行时 `attachMovie` 的库元件，素材库里没有），
      // 详情页用的还是复刻这一套（版式已对照原版截图核过），只是入口改成原版页里的格子。
      catalogInfo, openItem, wsIconOf, openRankShop,

      dailyData,

      activityRowsHtml, bindActivityRows,

      installTabVectors, syncTabVectors, setHomeLabel, wirePopTaps, mountClassicBack: mountRankShopBack, destroyClassicBack: destroyRankShopBack,

      catalogItems: allItems,

      weaponName:(id)=>{const v=weaponsMap.getValue(Number(id));return v?v.name:('武器'+id);},
      skillName:(id)=>{const v=skillsMap.getValue(Number(id));return v?v.name:('技能'+id);},
      gearName:(id)=>{const v=gearMap.getValue(Number(id));return v?v.name:('装备'+id);},

      stageFight, stageConfirm, stageRevivePrompt, stageTypeAvailable, towerEntryHtml},
    weaponIcon:(id,size)=>'<img class="icon" width="'+(size||56)+'" height="'+(size||56)+'" src="'+atlasIcon('weapon',id)+'">',
    skillIcon:(id,size)=>'<img class="icon" width="'+(size||56)+'" height="'+(size||56)+'" src="'+atlasIcon('skill',id)+'">',
    propIcon:(id,size)=>'<img class="icon" width="'+(size||56)+'" height="'+(size||56)+'" src="'+atlasIcon('prop',id)+'">'};
