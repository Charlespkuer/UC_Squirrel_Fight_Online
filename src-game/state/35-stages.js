  function stageProgress(stageId) {
    return clone(S.stages[stageId] || { npcIndex: 1, passed: false });
  }
  function setStageProgress(stageId, prog) {
    stageId = Number(stageId);
    if (!npcOf(stageId, 1) || !object(prog)) return false;
    const previous = stageProgress(stageId);
    const total = GData.stageEnemyCount ? GData.stageEnemyCount(stageId) : 3;
    const passed = previous.passed || prog.passed === true;
    S.stages[stageId] = { npcIndex: passed ? total : Math.min(total, Math.max(previous.npcIndex, integer(prog.npcIndex, 1, 1))), passed };
    save();
    return true;
  }
  function npcOf(stageId, npcIndex) {
    stageId = Number(stageId); npcIndex = Number(npcIndex);
    // 超级大关（19-36）：字典里没有这三扇门的 NPC，按同星级「大侠」模板生成，
    if (stageId >= 19 && stageId <= 36) {
      if (npcIndex !== 1) return null;
      const star = ((stageId - 19) % 6) + 1;
      const gate = Math.floor((stageId - 19) / 6);
      const templateStage = [1, 7, 13][gate] + (star - 1);
      const base = npcOf(templateStage, 3);
      if (!base) return null;
      const hp = GData.stageNpcHp(stageId, 1);
      const name = String(base.name || '').replace(/^\d+星/, '');
      return Object.assign({}, base, {
        id: 's' + stageId, name: '超级' + name, stageId: String(stageId), npcIndex: '1',
        isBoss: 'true', hp: String(hp),
      });
    }
    let found = null;
    npcsMap.each((k, v) => {
      const actualStage = Number(v.id) === 127 ? 10 : Number(v.stageId);
      if (actualStage === stageId && Number(v.npcIndex) === npcIndex) found = actualStage === Number(v.stageId) ? v : Object.assign({}, v, { stageId: String(actualStage) });
    });
    const hp = found && GData.stageNpcHp(stageId, npcIndex);
    if (found && hp) found = Object.assign({}, found, { hp: String(hp) });
    return found;
  }

  function highestStageId() {
    let highest = 1;
    for (const id of Object.keys(S.stages)) if (S.stages[id].passed) highest = Math.max(highest, Number(id) + 1);
    return highest;
  }
  function stageRun(stageId) { return S.stageRuns && S.stageRuns[stageId] ? clone(S.stageRuns[stageId]) : null; }
  function stageAccess(stageId) {
    stageId = Number(stageId);
    if (!Number.isInteger(stageId) || !npcOf(stageId, 1)) return { ok: false, msg: '没有这个关卡。' };
    if (S.level < 5) return { ok: false, msg: '5级才有资格挑战我们盖世五侠哦！加油吧!' };
    if (stageId > highestStageId() && !stageRun(stageId)) return { ok: false, msg: '请先通过前面关卡。' };
    return { ok: true };
  }
  function stageReward(stageId) {
    const count = GData.stageEnemyCount ? GData.stageEnemyCount(stageId) : 3;
    let exp = 0;
    for (let i = 1; i <= count; i++) exp += GData.stageNpcExp(stageId, i);
    const gold = (GData.isSuperStage && GData.isSuperStage(stageId) ? 35 : 25) * (GData.STAGE_GOLD_MULT || 1);
    return { exp, gold };
  }
  // 关卡连战里「先上阵」的徒弟：原版 `fightType == 6` 时服务端把左方设成徒弟，
  function stagePrentice() {
    const list = (Array.isArray(S.prentices) ? S.prentices : []).filter((p) => p && p.name);
    if (!list.length) return null;
    let best = list[0], bestLevel = Number(best.level) || 0;
    for (let i = 1; i < list.length; i++) {
      const lv = Number(list[i].level) || 0;
      if (lv > bestLevel) { best = list[i]; bestLevel = lv; }
    }
    return best;
  }
  // 把徒弟快照变成可交给 `Main.startBattle({ fighter })` 的玩家侧面板。
  // 三维/武器/技能沿用收徒时保存的快照；装备补 `wears` 供经典战斗立绘使用。
  function stagePrenticeFighter() {
    const row = stagePrentice();
    if (!row) return null;
    const full = ensureFriendLoadout(row) || row;
    const level = Math.max(1, Math.min(MAX_PLAYER_LEVEL, integer(full.level, 1, 1)));
    let power = Number(full.power) || 0, agility = Number(full.agility) || 0;
    let speed = Number(full.speed) || 0, hp = Number(full.hp) || 0;
    if (!power || !agility || !speed || !hp) {
      const roll = genAI(level, '', { levelJitter: 0 });
      power = power || roll.power; agility = agility || roll.agility;
      speed = speed || roll.speed; hp = hp || roll.hp;
    }
    const weapons = (full.weapons || []).map((w) => typeof w === 'string' ? weaponInst(w) : w).filter(Boolean);
    const skills = (full.skills || []).map((v) => typeof v === 'string' ? skillInst(v) : v).filter(Boolean);
    // ⚠ 必须把 `gears` 一起交出去（哪怕是空数组）。
    const gears = normalizeFoeGears(full.gears || []);
    return {
      name: full.name, level, power, agility, speed, hp: Math.max(1, Math.round(hp)), maxHp: Math.max(1, Math.round(hp)),
      baseStats: { power, agility, speed, hp },
      weapons, skills, gears,
      effects: {}, masterLevel: S.level,
      isPrentice: true,
    };
  }
  let stageAttemptSeq = 0;
  function beginStageBattle(stageId) {
    stageId = Number(stageId);
    const access = stageAccess(stageId);
    if (!access.ok) return access;
    S.stageRuns = S.stageRuns || {};
    let run = S.stageRuns[stageId];
    if (run && run.attempt) return { ok: false, msg: '这场战斗尚未结束。' };
    if (run && run.needsRevive && run.revives >= 2) return { ok: false, msg: '本轮已用完2次复活机会，请结束本轮后重新挑战。' };
    const costsBook = !run || run.needsRevive;
    if (costsBook && !debugOn('noStageCost')) {
      if (!(S.props[23] > 0)) return { ok: false, needsBook: true, msg: '挑战书不足，快去商店中购买吧！' };
      S.props[23]--;
    }
    let reviving = false;
    if (!run) run = S.stageRuns[stageId] = { npcIndex: 1, revives: 0, needsRevive: false, masterOnly: false };
    else if (run.needsRevive) { reviving = true; run.revives++; run.needsRevive = false; }

    const prentice = !run.masterOnly && !reviving ? stagePrentice() : null;
    run.attempt = 'stage_' + Date.now() + '_' + (++stageAttemptSeq);
    save();
    return { ok: true, npcIndex: run.npcIndex, token: run.attempt,
      role: prentice ? 'prentice' : 'master', prentice: prentice ? prentice.name : null };
  }
  function interruptStageBattle(stageId, token) {
    const run = S.stageRuns && S.stageRuns[stageId];
    if (!run || run.attempt !== token) return false;
    delete run.attempt;
    save();
    return true;
  }

  // 徒弟战败：不扣复活、不结束本轮，只收掉 attempt 并标记师父接手。
  // foeRatio = 徒弟打完后对手的剩余血量比例；师父接手同一名对手，玩家侧仍是满血。
  function stagePrenticeLost(stageId, token, foeRatio) {
    const run = S.stageRuns && S.stageRuns[stageId];
    if (!run || run.attempt !== token) return false;
    delete run.attempt;
    run.masterOnly = true;
    delete run.carryHp;
    if (foeRatio != null && Number.isFinite(Number(foeRatio))) run.foeCarryHp = Math.max(0, Math.min(1, Number(foeRatio)));
    else delete run.foeCarryHp;
    save();
    return true;
  }
  function finishStageBattle(stageId, token, win, carryRatio) {
    stageId = Number(stageId);
    const run = S.stageRuns && S.stageRuns[stageId];
    if (!run || run.attempt !== token) return { ok: false };
    delete run.attempt;
    // 每场结算后对手血量都不再保留：打赢进入下一名对手，打输复活也是满血重打。
    delete run.foeCarryHp;
    if (!win) {
      run.needsRevive = true;
      delete run.carryHp;
      save();
      return { ok: true, win: false, complete: false, exp: 0, gold: 0, ups: [], run: stageRun(stageId) };
    }
    const fightExp = GData.stageNpcExp(stageId, run.npcIndex);
    const total = GData.stageEnemyCount ? GData.stageEnemyCount(stageId) : 3;
    const complete = run.npcIndex === total;
    const old = stageProgress(stageId);
    const nextNpc = Math.min(total, run.npcIndex + 1);
    S.stages[stageId] = { npcIndex: Math.max(old.npcIndex, nextNpc), passed: old.passed || complete };
    if (complete) {
      delete S.stageRuns[stageId];

      noteChallengeClear(stageId);
    }
    else {
      run.npcIndex = nextNpc;
      if (Number.isFinite(carryRatio)) run.carryHp = Math.max(0, Math.min(1, carryRatio));
    }
// 螳螂(1-6) 白为主 / 仙鹤(7-12) 绿为主 / 熊猫(13-18) 蓝为主（蓝为上限）。
    const star = GData.stageStar(stageId);
    const frag = GData.STAGE_FRAGMENT;
    let drop = null;
    if (Math.random() < GData.stageChallengeFragmentChance(star)) {
      const superStage = !!(GData.isSuperStage && GData.isSuperStage(stageId));

      const base = superStage ? 26 : 24 + Math.floor((stageId - 1) / 6);
      const up = superStage ? 0 : star >= 5 ? 2 : star >= 3 ? 1 : 0;
      const step = Math.min(base + up, 26);
      let id = up > 0 && Math.random() >= frag.tierUp ? step : base;
      // 只动「蓝」这一档，螳螂的白/绿基础掉落完全不变。
      if (id === 26 && Math.random() >= Number(GData.BLUE_SHARD_DROP_MUL)) id = base === 26 ? 0 : base;
      if (id) {
        const count = GData.stageFragmentCount();
        S.props[id] = (S.props[id] || 0) + count;
        drop = { id, count, name: propMap.getValue(id).name };
      }
    }
    const gold = complete ? stageReward(stageId).gold : 0;

    let goldBuff = false;
    if (gold > 0 && activeBuildingBuff('stageGold')) {
      const rate = buildingDoubleRate('altar', 'stageGold');
      if (rate > 0 && Math.random() * 100 < rate) goldBuff = true;
    }
    addGold(gold * (goldBuff ? 2 : 1));
    const gem = complete ? rollGemDrop(10) : null;
    // 金宝箱不再从超级关循环掉落：原版只在 71~90 级每级发 1 个，
    // 这里同样只保留升级产出，否则「总属性点」会重新变成无上限。
    // 返回值里的 `chest` 字段保留给界面/回归读（现在恒为 null）。
    const chest = null;
    const ups = gainExp(fightExp);
    save();
    return { ok: true, win: true, complete, drop, gem, chest, ups, run: stageRun(stageId), exp: fightExp,
      gold: gold * (goldBuff ? 2 : 1), goldBase: gold, goldBuff: goldBuff };
  }
  function abandonStageRun(stageId) {
    if (!S.stageRuns || !S.stageRuns[stageId] || S.stageRuns[stageId].attempt) return false;
    delete S.stageRuns[stageId];
    save();
    return true;
  }
  // 弃赛只清赛事局面：报名费已在 arenaJoin 扣掉，这里不退也不结算。
  function abandonArenaRun() {
    if (!S.classicArenaRun) return false;
    delete S.classicArenaRun;
    save();
    return true;
  }
