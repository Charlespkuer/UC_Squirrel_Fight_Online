
  function setRunStory(mode, id) {
    const box = mode === 'tower' ? tower() : endless();
    if (!box.run || !id) return null;
    box.run.story = String(id);

    const runId = String(id);
    if (runId === 'layer100') box.run.x00PreNo = Math.max(1, Math.floor(Number(box.run.x00PreNo) || 0));
    else if (runId === 'x00a') box.run.x00PreNo = Math.max(2, Math.floor(Number(box.run.x00PreNo) || 0));
    save();
    return box.run.story;
  }

  function clearRunStory(mode) {
    const box = mode === 'tower' ? tower() : endless();
    if (!box.run) return false;
    // 连「延迟一步」那一份一起清（`pendingStoryId` / 停留标记）——
    // 否则播完提示窗之后还会被反复交接，或者卡在「待播但界面不认」的状态里。
    const had = !!(box.run.story || box.run.pendingStory);
    delete box.run.story;
    delete box.run.pendingStory;
    delete box.run.pendingStoryHold;
    if (had) save();
    return had;
  }

  function clearRunStoryHold() {
    const run = endless().run;
    if (!run || !run.pendingStoryHold) return false;
    delete run.pendingStoryHold;
    save();
    return true;
  }

  // 待播槽优先于 run.story。播放完成后必须同时清除两项，避免反复拦截。
  function clearRunStoryPending(mode) {
    const box = mode === 'tower' ? tower() : endless();
    const run = box.run;
    if (!run) return false;
    const had = !!(run.pendingStory || run.pendingStoryHold);
    delete run.pendingStory;
    delete run.pendingStoryHold;
    if (had) save();
    return had;
  }

  function storySeenKey(id) {
    const key = String(id || '');
    if (!key) return '';
    return isHeroRun(endless().run) ? 'hero:' + key : key;
  }

  function storySeen(id) { return !!(endless().storySeen || {})[storySeenKey(id)]; }

  function markStorySeen(id) {
    if (!id) return false;
    const e = endless();
    e.storySeen = Object.assign({}, e.storySeen, { [storySeenKey(id)]: true });
    save();
    return true;
  }

  // 剧情模式开着吗（无尽首页左下角那颗按钮；挑战模式 = 关）。
  // 存档里存的是 `endless().storyOn`，默认 true（剧情模式）。
  function storyEnabled() { return endless().storyOn !== false; }

  function setStoryEnabled(on) {
    const e = endless();
    e.storyOn = !!on;
    save();
    return storyEnabled();
  }

  function markShopStoryShown(mode) {
    const box = mode === 'tower' ? tower() : endless();
    if (!box.run || !box.run.shop) return false;
    box.run.shop.storyShown = true;
    save();
    return true;
  }

  function setShopStoryPick(id) {
    const box = endless();
    if (!box.run || !box.run.shop || !id) return false;
    box.run.shop.storyPick = String(id);
    save();
    return true;
  }
  const LAYER_ENTRY_STORY = {
    20: 'gate20',
    30: 'layer30',
    40: 'layer40',
    90: 'layer90',
    95: 'layer95',
    100: 'layer100',
  };

  function layerEntryStory(layer) {
    return LAYER_ENTRY_STORY[Math.floor(Number(layer) || 0)] || null;
  }
  const OFFER_STORY_IDS = ['offer1', 'offer2', 'offer3', 'offer4', 'offer5'];

  function noteEntryStory(plan, layer) {
    if (!Array.isArray(plan) || !plan.length) return plan;

    if (Math.floor(Number(layer) || 0) % 100 === 0 && Number(layer) > 0) {
      plan[0].entryStory = 'x00stage';
      return plan;
    }

    const first = layerEntryStory(layer);
    for (const entry of plan) {
      if (entry && entry.kind === 'patrol' && entry.audience !== 'king') entry.patrolStory = true;
    }
    if (first && plan[0]) plan[0].entryStory = first;
    return plan;
  }

  // 入层剧情的判定集中在 TowerPlot.due。
  function isX00Plan(plan) {
    return !!(Array.isArray(plan) && plan.length && plan[0] && plan[0].entryStory === 'x00stage');
  }

  // 整百层的两段剧情每次到达都要播，进度只看本局。
  function x00BeforeFirst(run) {
    if (!run) return null;
    const pre = Math.max(0, Math.floor(Number(run.x00PreNo) || 0));
    if (pre <= 0) return 'layer100';
    if (pre === 1) return 'x00a';
    return null;
  }

  function nextEntryStory(run) {
    if (!run) return null;
    // 渴血之剑的剧情队列（获取 / 强制苏醒 / 彻底失活）：当前这段播完后按顺序接上。
    if (Array.isArray(run.storyQueue) && run.storyQueue.length) return run.storyQueue.shift();
    if (!isX00Plan(run.plan)) return null;
    const stage = Math.max(0, Math.floor(Number(run.x00stage) || 0));

    return stage <= 1 ? x00BeforeFirst(run) : null;
  }

  // 战斗、待选牌和待播剧情均优先于新入场剧情。
  function autoPlayStory(run) {
    if (!run) return null;
    if (typeof window === 'undefined' || !window.TowerPlot || !TowerPlot.due) return null;
    if (run.story || run.attempt || run.choices) return null;
    let id = null;
    try { id = TowerPlot.due(run); } catch (e) { id = null; }
    if (!id) return null;
    setRunStory('endless', id);
    // 巡视剧情可重复，进度必须按局记录。
    const patrolMeet = /^patrolMeet(\d*)$/.exec(id);
    if (id === 'patrolGate' || patrolMeet) {
      run.patrolStoryAt = Math.max(1, Math.floor(Number(run.layer) || 1));
      if (patrolMeet) run.patrolMeetNo = Math.max(1, Math.floor(Number(patrolMeet[1]) || 1));
      save();
    }
    if (run.plan && run.plan[0] && run.plan[0].entryStory === 'x00stage') {
      run.x00stage = Math.max(1, Math.floor(Number(run.x00stage) || 0));

      save();
    }
    return id;
  }

  // 开战前的查询不得建立战斗令牌或改动 run。
  function storyPendingForBattle(mode) {
    if (mode !== 'endless') return false;
    const run = endless().run;
    if (!run || run.attempt || run.choices || run.phase) return false;
    if (typeof window === 'undefined' || !window.TowerPlot) return false;
    if (!TowerPlot.script) return false;
    try {
      if (TowerPlot.pending(run) && TowerPlot.script(TowerPlot.pending(run))) return true;
    } catch (e) {  }
    // 延迟剧情仍要阻止开战，已播或未知的旧存档条目例外。
    if (run.pendingStoryId && TowerPlot.script(run.pendingStoryId) && !storySeen(run.pendingStoryId)) return true;
    if (run.pendingStoryHold) return true;
    try { return !!TowerPlot.due(run); } catch (e) { return false; }
  }

  // gate20b 仅首轮 20 层前且未播时触发，其余献祭从随机池选。
  function noteSacrificeStory(run) {
    if (!run) return null;
    const firstTime = !storySeen('gate20b') && D().cycleLayer(run.layer) <= 20;
    if (firstTime) return setRunStory('endless', 'gate20b');
    const pool = OFFER_STORY_IDS.filter((id) => !!id);
    const pick = pool[Math.floor(Math.random() * pool.length)] || pool[0];
    return setRunStory('endless', pick);
  }

  function noteSacrificeDoneStory(run) {
    if (!run || storySeen('gate20c')) return null;
    return setRunStory('endless', 'gate20c');
  }

  // 首次破碎由实际事件触发，先显示提示，再播剧情。
  function noteFirstMarkLostStory(run) {
    if (!run) return null;
    if (storySeen('layer31')) return null;
    run.pendingStory = 'layer31';
    run.pendingStoryHold = true;
    save();
    return run.pendingStory;
  }

  function notePatrolResultStory(run, won) {
    if (!run) return null;
    // patrolFailA/B 是 once:false，后半段必须依据 patrolFailStoryAt，不能查 storySeen。
    if (!won) run.patrolFailStoryAt = Math.max(1, Math.floor(Number(run.layer) || 1));
    return setRunStory('endless', won ? 'patrolWin' : 'patrolFailA');
  }

  // 只有本局挂过 patrolFailA 才能接 patrolFailB。
  function notePatrolTollDoneStory(run) {
    if (!run || !run.patrolFailStoryAt) return null;
    return setRunStory('endless', 'patrolFailB');
  }

  // 整百层段间剧情必须推进 x00stage，避免下一场前重播王庭剧情。
  function noteX00BetweenStory(run) {
    if (!run || !Array.isArray(run.plan)) return null;
    const last = run.plan.length - 1;
    const stage = Math.max(0, Math.floor(Number(run.x00stage) || 0));
    const justFought = Math.max(0, (Number(run.idx) || 0) - 1);
    if (justFought === 0 && stage < 2) {
      run.x00stage = 2;
      return setRunStory('endless', 'x00b');
    }
    if (justFought === 1 && stage < 3) {
      run.x00stage = 3;
      return setRunStory('endless', 'x00c');
    }
    if (justFought === last && stage < 4) {
      run.x00stage = 4;
      return setRunStory('endless', 'x00win');
    }
    return null;
  }
