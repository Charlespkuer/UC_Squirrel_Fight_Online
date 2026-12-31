  function normalizeEndlessProgress(run) {
    run.coins = savedCount(run.coins);
    run.grantedSkills = (Array.isArray(run.grantedSkills) ? run.grantedSkills : [])
      .map((id) => Number(String(id).split(':')[0]))
      .filter((id, i, arr) => id > 0 && arr.indexOf(id) === i && skillsMap.getValue(id));
    run.score = savedCount(run.score);
    run.bestLayer = savedCount(run.bestLayer);
    run.killPower = Math.max(0, Number(run.killPower) || 0);
    run.winMaxHp = Math.max(0, Number(run.winMaxHp) || 0);
    run.achievements = Array.isArray(run.achievements) ? run.achievements.slice(0, 40) : [];
    run.scoreLog = Array.isArray(run.scoreLog) ? run.scoreLog.slice(-60) : [];
    run.statPeaks = Object.assign({}, run.statPeaks || {});
    const pending = Array.isArray(run.pendingToasts) ? run.pendingToasts.slice(0, 12) : [];
    run.pendingToasts = pending.filter((item) => !(item && typeof item === 'object'));
    run.pendingAchievements = (Array.isArray(run.pendingAchievements) ? run.pendingAchievements.slice(0, 12) : [])
      .concat(pending.filter((item) => item && typeof item === 'object'));
    if (run.pendingAchievements.length > 12) run.pendingAchievements.splice(0, run.pendingAchievements.length - 12);
    run.deathSaves = savedCount(run.deathSaves);
    run.reviveCount = savedCount(run.reviveCount);
    run.reviveTierPaid = Math.max(0, Number(run.reviveTierPaid) || 0);
    run.bonusPower = Math.max(0, Number(run.bonusPower) || 0);
    run.winStatPower = Math.max(0, Number(run.winStatPower) || 0);
    run.winStatAgility = Math.max(0, Number(run.winStatAgility) || 0);
    run.winStatSpeed = Math.max(0, Number(run.winStatSpeed) || 0);
    run.winTakenMul = Math.max(0, Number(run.winTakenMul) || 0);
    run.rarityBoost = savedCount(run.rarityBoost);
    run.lostMarks = Array.isArray(run.lostMarks) ? run.lostMarks.slice(-20) : [];
    run.noEnvRoll = run.noEnvRoll === true;
    run.noEnvGain = run.noEnvGain === true;
    run.lastSacrifice = run.lastSacrifice && typeof run.lastSacrifice === 'object' ? run.lastSacrifice : null;
    run.instantIds = Array.isArray(run.instantIds)
      ? run.instantIds.filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, count: Math.max(1, Math.floor(Number(x.count) || 1)) }))
      : [];
    run.hpAbs = Math.max(0, Math.round(Number(run.hpAbs) || 0));
    run.repeatAt = Number(run.repeatAt) >= 0 ? Number(run.repeatAt) : -1;
    run.refMaxHp = Math.max(0, Math.round(Number(run.refMaxHp) || 0));
    // 同一大侠多次命中的削弱可以并存，跨层由 advanceLayer 清空。
    run.debuffs = Array.isArray(run.debuffs) ? run.debuffs.filter(d => d && typeof d === 'object') : [];
  }
