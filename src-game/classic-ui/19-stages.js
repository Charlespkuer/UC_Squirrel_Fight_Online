  function openChallenge() {
    if (!window.SfChallenge || !SfChallenge.open) { toast('挑战页还没加载，请刷新后再试。'); return; }
    screen = 'challenge'; activePortrait = null;
    $('#ui').innerHTML = '<section class="classic-home ssfight-home sf-wait-main" aria-label="松鼠挑战"></section>';
    const box = $('#ui .ssfight-home');
    if (!box) { toast('挑战页加载失败，请刷新后再试。'); return; }
    setWaitArt(box, 'bitmap/3182_0.hd.webp');
    SfChallenge.open(box).then(() => {
      box.classList.remove('sf-wait-main');
      if (screen === 'challenge' && window.SfGuide) { try { SfGuide.onPage('challenge'); } catch (e) {} }
    }).catch((e) => {
      box.classList.remove('sf-wait-main');
      if (window.__errs) window.__errs.push('SfChallenge: ' + (e && e.message));
      toast('挑战页加载失败，请刷新后重试。');
    });
  }

  function originalFightResult(spec) {
    if (currentUiMode() !== 'classic' || !window.SfFightResult) return false;
    SfFightResult.open(spec).catch(error => toast('战果界面加载失败：' + error.message));
    return true;
  }

  function resultModal(win,rw,extra,onOk,loot) {
    if (originalFightResult({ kind: 'result', title: win ? '战斗胜利' : '再接再厉', win,
      exp: rw.exp, gold: rw.gold || 0, ups: rw.ups, note: extra || '',
      items: (loot && loot.items) || [],
      text: '经验 +' + rw.exp + '　金松果 +' + (rw.gold || 0) + '\n' + (extra || '') + '\n' + upsHtml(rw.ups),
      actions: [{label:'确定',dismiss:true,run:onOk||home},{label:'查看录像',run:()=>openMessages()}] })) return;
    modal('战斗结果','<div class="result-box"><div class="result-title '+(win?'win':'lose')+'">'+(win?'胜 利！':'再接再厉')+'</div><div class="result-lines">经验 +'+rw.exp+'　金松果 +'+(rw.gold||0)+'</div>'+ (extra?'<p>'+esc(extra)+'</p>':'')+upsHtml(rw.ups)+'</div>',[{label:'确定',run:onOk||home},{label:'查看录像',cls:'gold',run:()=>openMessages()}]);
  }
  const NPC_FILE={tl:'mantis',xh:'crane',xm:'panda'};


  function stageUpsHtml(ups) {
    if (!ups || !ups.length) return '';
    return '<div class="reward-stack">' + ups.map(function (u) {
      const gifts = (u.gifts || []).map(function (g) {
        return '<div class="reward-card gift"><span class="reward-icon">' + giftIcon(g.id) + '</span>' +
          '<span class="reward-text">' + esc(g.name) + ' ×' + esc(g.count) + '</span></div>';
      }).join('');
      const rows = statCardsHtml(u)
        + (u.reward ? '<div class="reward-card skill"><span class="reward-text">' + esc(u.reward) + '</span></div>' : '')
        + (u.wsChoice ? '<div class="reward-card skill ws-pick-card"><span class="reward-icon"><b class="reward-badge ws-badge">选</b></span><span class="reward-text">武器/技能 三选一</span></div>' : '')
        + (u.chest ? '<div class="reward-card gift"><span class="reward-icon">' + icon('prop', 90) + '</span><span class="reward-text">金宝箱 ×' + esc(u.chest) + '</span></div>' : '')
        + gifts;
      return '<div class="reward-panel"><div class="reward-level">升到 ' + esc(u.level) + ' 级</div>' +
        (rows ? '<div class="reward-row">' + rows + '</div>' : '') +
        '</div>';
    }).join('') + '</div>';
  }

  function npcImage(type, elite) {
    const file = NPC_FILE[type.anim];
    return '<img alt="' + esc(type.name) + '" src="images/ui/characters/' + file + (elite ? '-elite-card' : '-classic-card') + '.png">';
  }
  function openStages() {

    const row = (from) => '<div class="npc-select">' + GData.STAGE_TYPES.slice(from, from + 3).map((t, i) => {
      const idx = from + i;
      return (i ? '<span class="npc-arrow">➜</span>' : '') + '<div class="npc-card">' + npcImage(t, !!t.super) + btn('挑战他', 'type' + idx, stageTypeAvailable(idx) ? 'gold small' : 'muted small') + '</div>';
    }).join('') + '</div>';
    const content = row(0) + row(3) + '<div class="npc-description">5级可挑战盖世五侠。依次通过六种难度，才能挑战下一位高手。每轮连续击败3名敌人，收集装备碎片！<br>后三扇门是超级大关：每关只有 1 个敌人，推荐 30 级以上。</div>' + towerEntryHtml();
    const p=page('challenge','stages',content,{cls:'stages-scroll-board'});
    GData.STAGE_TYPES.forEach((_,i)=>{ const b=$('[data-action="type'+i+'"]',p); if(b) b.onclick=()=>openDifficulty(i); });
    $('[data-action="tower-entry"]',p) && $('[data-action="tower-entry"]',p).addEventListener('click',()=>openTowerEntry('tower'));
    $('[data-action="endless-entry"]',p) && $('[data-action="endless-entry"]',p).addEventListener('click',()=>openTowerEntry('endless'));
  }
  // 无尽挑战塔入口（关卡页下滑可见）：通关前 18 关解锁（与村庄「征战」同一门槛）。
  function towerEntryHtml() {
    if (window.__SSDZ_ONLINE__ || !window.Tower) return '';
    const lock=window.Tower?Tower.unlocked():{ok:false,msg:'数据加载中…'};
    if(!lock.ok)return '<div class="tower-entries"><div class="tower-entry locked"><b>无尽挑战塔</b><span>'+esc(lock.msg)+'</span></div></div>';
    const t=Tower.towerInfo(),e=Tower.endlessInfo();
    return '<div class="tower-entries">'+
      '<button class="tower-entry" data-action="tower-entry"><b>挑战塔</b><span>已通关 '+t.maxLayer+' 层 · 下一层 '+t.nextLayer+'</span><span class="tower-entry-meta">挑战书×1 → 金松果 '+t.gold+'</span></button>'+
      '<button class="tower-entry endless" data-action="endless-entry"><b>无尽模式</b><span>最高分 '+e.best+' · 最深 '+e.bestLayer+' 层</span><span class="tower-entry-meta">免门票 · 赢抽奖卷（现有 '+e.tickets+' 张）</span></button>'+
      '</div>';
  }
  function openTowerEntry(mode) {
    if (window.__SSDZ_ONLINE__) { notice('联机版没有挑战塔/无尽塔。'); return; }
    if ((!window.Tower || !window.TowerUI) && window.TowerLoader) {
      TowerLoader.ensure().then(() => openTowerEntry(mode)).catch(() => notice('无尽塔加载失败，请刷新后重试。'));
      return;
    }
    if(!window.Tower||!window.TowerUI)return;
    const lock=Tower.unlocked();
    if(!lock.ok){notice(lock.msg);return;}
    if(mode==='tower')TowerUI.openTower({from:'stages'});else TowerUI.openEndless({from:'stages'});
  }
  function stageTypeAvailable(t) {
    return [1,2,3,4,5,6].some(st=>State.stageAccess(t*6+st).ok);
  }

  function backToStages(t) {
    if (currentUiMode() === 'classic' && window.SfChallenge && SfChallenge.openAt) {
      // 页面还在树上就直接拨 tab，不要再 `openChallenge()` 重建整页 ——
      const live = SfChallenge.view && SfChallenge.view();
      if (live && live.root && live.root.isConnected) {
        try {
          if (Number.isFinite(t)) SfChallenge.openGateAt(t);
          else SfChallenge.showTab('gates');
        } catch (e) {}
        return;
      }
      SfChallenge.openAt('gates');
      UI.runAction('challenge');
      // ⚠ `openChallenge()` 会先把 `#ui` 换成新的 `.ssfight-home` —— 战斗期间
      if (!classicSsflight()) return;
      if (Number.isFinite(t)) {
        // 直接落到某一扇门的难度页：挂载是异步的，等它挂完再点进去。
        let tries = 0;
        const tick = () => {
          if (window.SfChallenge && SfChallenge.view && SfChallenge.view()) {
            try { SfChallenge.openGateAt(t); } catch (e) {}
            return;
          }
          if (tries++ < 60) setTimeout(tick, 60);
        };
        setTimeout(tick, 60);
      }
      return;
    }
    if (Number.isFinite(t)) openDifficulty(t); else openStages();
  }
  function openDifficulty(t) {
    const type=GData.STAGE_TYPES[t];
    if(!type)return;
    if(!stageTypeAvailable(t)){notice(State.stageAccess(t*6+1).msg);return;}
    const content='<img class="difficulty-portrait" alt="'+type.name+'" src="images/ui/characters/'+NPC_FILE[type.anim]+(type.super?'-elite-card':'-classic-card')+'.png"><h2 class="difficulty-title">请选择难度</h2><div class="difficulty-grid">'+[1,2,3,4,5,6].map(st=>{const id=t*6+st,passed=State.stageProgress(id).passed,run=State.stageRun(id);return '<div class="star-challenge"><div>★ '+st+(passed?'　✓':'')+'</div>'+btn(run?'继续挑战':'挑战他','star'+st,State.stageAccess(id).ok?'small':'small muted')+'</div>';}).join('')+'</div>';
    const p=page('challenge','stages',content,{homeLabel:'返回'});
    $('[data-action="home"]',p).onclick=openStages;
    [1,2,3,4,5,6].forEach(st=>$('[data-action="star'+st+'"]',p).onclick=()=>stageConfirm(t*6+st));
  }
  function stageConfirm(stageId) {
    const access=State.stageAccess(stageId);
    if(!access.ok){notice(access.msg);return;}
    if (stageRevivePrompt(stageId)) return;
    const S=State.state(),type=GData.stageTypeOf(stageId),run=State.stageRun(stageId),idx=run?run.npcIndex:1,npc=State.npcOf(stageId,idx),reward=State.stageReward(stageId);
    const exhausted=run&&run.needsRevive&&run.revives>=2;
    const cost=exhausted?'复活机会已用完':run?(run.needsRevive?'复活需1个挑战书':'不消耗挑战书'):'每轮1个挑战书';

    const dailyCount=State.challengeDailyCount?State.challengeDailyCount(stageId):0;
    const dailyPct=Math.round((GData.challengeDailyMul(dailyCount)-1)*100);
    const dailyHint='<br><span class="small-label">今日已通关本关 '+dailyCount+' 次：敌人全属性（力/敏/速/血）+'+
      (dailyPct>0?('+'+dailyPct+'%'):'+0%')+'（每通关一整次再 +10%，每日 0/12 点重置；只加这一关）</span>';
    const stagePrentice = !(run && (run.masterOnly || run.needsRevive)) ? State.stagePrentice() : null;
    const prenticeHint = stagePrentice
      ? '<br><span class="small-label">出战：徒弟「' + esc(stagePrentice.name) + '」先上阵；徒弟失败后师父再上阵（不消耗挑战书，也不占用复活次数）。</span>'
      : (run && run.masterOnly ? '<br><span class="small-label">本轮由师父上阵（徒弟已败下阵'+(Number.isFinite(run.foeCarryHp)?'，对手保留剩余血量':'')+'）。</span>' : '');
    const text='<div class="mission-guide"><img alt="向导" src="images/ui/characters/master-classic.png"><div>【消耗】：'+cost+'<br>【奖励】：每场经验 '+Array.from({length:GData.stageEnemyCount(stageId)},(_,k)=>GData.stageNpcExp(stageId,k+1)).join('/')+'<br>通关得金松果'+reward.gold+'，每场胜利有几率得碎片<br><span class="small-label">现有挑战书 '+(S.props[23]||0)+' 个</span></div></div><p class="mission-description">'+(GData.isSuperStage(stageId)?'超级大关：本关只有 1 个敌人。':'连续击败3名敌人，后两场战斗不回满血（继承剩余血量并回复25%）。')+'<br>当前对手：'+esc(npc.name)+'（'+idx+'/'+GData.stageEnemyCount(stageId)+'）<br>'+(run?'本轮已复活 '+run.revives+'/2 次。':type.recommend+'。')+prenticeHint+dailyHint+'</p>';
    const buttons=exhausted?[{label:'结束本轮',run:()=>stageAbandon(stageId)}]:[{label:run?(run.needsRevive?'复活再战':'继续战斗'):'开始战斗',run:()=>stageFight(stageId)}];
    buttons.push({label:run?'稍后继续':'返回',cls:'muted'});
    if (typeof originalFightResult === 'function' && originalFightResult({ kind: 'stage', title: '关卡挑战', win: true, text, actions: buttons })) return;
    modal('关卡挑战',text,buttons,{small:true});
  }
  function stageRevivePrompt(stageId) {
    if (typeof originalFightResult !== 'function') return false;
    const run = State.stageRun(stageId);
    if (!run || !run.needsRevive || run.revives >= 2) return false;
    return originalFightResult({
      kind: 'revive', title: '关卡复活',
      text: '你在本关挑战失败。可消耗 1 个挑战书复活并继续本轮。\n剩余复活次数：' + (2 - run.revives) + '。',
      actions: [{ label: '复活再战', run: () => stageFight(stageId) }, { label: '退出关卡', dismiss: true }],
    });
  }
  function stageAbandon(stageId) {
    if (typeof originalFightResult === 'function' && originalFightResult({ kind: 'stage', title: '结束本轮',
      text: '结束本轮后，下次需1个挑战书从第一名对手重新开始。已通关的记录会保留。',
      actions: [{label:'结束本轮',run:()=>{State.abandonStageRun(stageId);backToStages(Math.floor((stageId-1)/6));}},
        {label:'继续本轮',dismiss:true,run:()=>stageConfirm(stageId)}] })) return;
    notice('结束本轮后，下次需1个挑战书从第一名对手重新开始。已通关的记录会保留。',[
      {label:'结束本轮',run:()=>{State.abandonStageRun(stageId);backToStages(Math.floor((stageId-1)/6));}},
      {label:'继续本轮',cls:'gold',run:()=>stageConfirm(stageId)}
    ]);
  }

  // 「现在这一屏是原版渲染的经典页吗」：经典模式 + ssfight 渲染层在场。
  // 战斗起止"要不要换页"全靠它判断（见 `stageFight` 的 `keepScreen`）。
  function classicSsflight() {
    return !!(currentUiMode() === 'classic' && window.SfChallenge);
  }
  function stageFight(stageId) {
    // 关卡连战的胜负、经验、金松果、碎片、挑战书与复活次数都在服务端。
    // 服务端一次跑完 begin→simulate→finish，客户端只播结果。
    if (window.Online && window.Online.ready && window.Online.battle) {
      window.Online.battle.stage(stageId, { target: { tab: 'gates', refreshGateAt: Math.floor((Number(stageId) - 1) / 6), keepSub: true } });
      return;
    }
    const started=State.beginStageBattle(stageId);
    if(!started.ok){
      // 没有联机内核时的兜底（以及经典确认页的失败提示）：复活次数用完、或没书复活时必须能
      const run=State.stageRun(stageId);
      const blocked=!!run && (run.needsRevive===true || run.revives>=2);
      const actions=[];
      if(started.needsBook) actions.push({label:'购买',run:()=>openProp(23,true)});
      if(blocked) actions.push({label:'结束本轮',run:()=>stageAbandon(stageId)});
      actions.push({label:'返回',cls:'gold',run:()=>stageConfirm(stageId)});
      notice(started.msg,actions);
      return;
    }
    const npc=State.npcOf(stageId,started.npcIndex),type=GData.stageTypeOf(stageId);
    // 原版 `fightType == 6` 的关卡战斗：徒弟先上阵；徒弟失败后 state 7 再让师父接手。
    // 这里把徒弟快照作为 `fighter` 交给 Main.startBattle，战败时不结算、不扣复活。
    const prenticeFighter = started.role === 'prentice' ? State.stagePrenticeFighter() : null;
    const prenticeRole = !!(started.role === 'prentice' && prenticeFighter);
    const prevRun=State.stageRun(stageId),carryHp=prevRun&&Number.isFinite(prevRun.carryHp)?Math.min(1,prevRun.carryHp+0.25):undefined;
    // 徒弟战败后由师父接手同一名对手：对手的剩余血量按比例带进这一场。
    // maxHp 必须一起给出，否则 Sim 会把当前血量当成上限、血条显示成满血。
    const foeCarryHp=started.role==='master'&&prevRun&&Number.isFinite(prevRun.foeCarryHp)?prevRun.foeCarryHp:null;

    const dailyCount=State.challengeDailyCount?State.challengeDailyCount(stageId):0;
    const foe=GData.stageFoe(npc,stageId,type.anim,dailyCount);
    if(foeCarryHp!=null){
      const fullHp=Math.max(1,Math.round(Number(foe.maxHp||foe.hp)||1));
      foe.maxHp=fullHp;
      foe.hp=Math.max(1,Math.round(fullHp*foeCarryHp));
    }
    const gateType=Math.floor((stageId-1)/6);
    const backToStage=()=>backToStages(gateType);

    let heldPage=null;
    try { if (classicSsflight() && window.SfChallenge && SfChallenge.holdPageForBattle) heldPage=SfChallenge.holdPageForBattle(); } catch(e) {}
    const restoreStage=()=>{
      if (heldPage && window.SfChallenge && SfChallenge.resumePageAfterBattle) {

        const keepSub=!!(heldPage.sub&&heldPage.sub.host);
        try {
          if (SfChallenge.resumePageAfterBattle(heldPage,'gates',{keepSub})) {
            try {
              if (keepSub && SfChallenge.refreshGateAt) SfChallenge.refreshGateAt(gateType);
              else SfChallenge.openGateAt(gateType);
            } catch (e) {}
            return true;
          }
        } catch (e) {}
      }
      backToStage();
      return false;
    };
    const interrupted=()=>{State.interruptStageBattle(stageId,started.token);restoreStage();notice('战斗播放中断，本轮进度已保留。重新进入关卡即可继续。');};
    try { Promise.resolve(Main.startBattle(foe,{region:type.anim==='tl'?3:type.anim==='xh'?4:1,kind:'stage',useProps:false,hpRatio:carryHp,skipChest:true,fighter:prenticeFighter||undefined,

      keepScreen: classicSsflight(),
      onError:()=>State.interruptStageBattle(stageId,started.token),
      onEnd:(w,r)=>{
        restoreStage();

        if (prenticeRole && w !== 0) {
          const foeHp=r&&Array.isArray(r.hpAfter)?r.hpAfter[1]:null,foeCap=r&&Array.isArray(r.maxHp)?r.maxHp[1]:0;
          const foeRatio=Number.isFinite(foeHp)&&foeCap>0?Math.max(0,Math.min(1,foeHp/foeCap)):null;
          const ok = State.stagePrenticeLost(stageId, started.token, foeRatio);
          if (ok) stagePrenticeDefeat(stageId, npc, started.npcIndex, started.prentice);
          return;
        }
// 连战按剩余血量比例继承；缺字段时退化为 0，绝不能在这里抛错，
// 否则异常会冒到 Battle 的 onError，把玩家直接丢回主界面且丢掉战果。
        const hp=r&&Array.isArray(r.hpAfter)?r.hpAfter[0]:null,cap=r&&Array.isArray(r.maxHp)?r.maxHp[0]:0;
        const ratio=w===0&&Number.isFinite(hp)&&cap>0?Math.max(0,Math.min(1,hp/cap)):0;
        const rw=State.finishStageBattle(stageId,started.token,w===0,ratio);
        if(!rw.ok)return;
        stageResult(stageId,npc,started.npcIndex,rw);
      }
    })).catch(interrupted); } catch(error) { interrupted(); }
  }
