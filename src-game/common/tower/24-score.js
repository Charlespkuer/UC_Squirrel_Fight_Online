  function settleScore(run, out) {
    const e = endless();
    if (isHeroRun(run)) {
      e.heroBest = Math.max(e.heroBest, run.score); e.heroWeekBest = Math.max(e.heroWeekBest, run.score);
      e.heroBestLayer = Math.max(e.heroBestLayer, run.bestLayer);
      out.best = e.heroBest; out.weekBest = e.heroWeekBest;
    } else {
      e.best = Math.max(e.best, run.score); e.weekBest = Math.max(e.weekBest, run.score);
      e.bestLayer = Math.max(e.bestLayer, run.bestLayer); out.best = e.best; out.weekBest = e.weekBest;
    }
  }

  function addScore(run, points, tag) {
    const pts = Math.max(0, Math.round(Number(points) || 0));
    if (!run || !pts) return 0;
    run.score = Math.max(0, Math.floor(Number(run.score) || 0)) + pts;
    if (tag) {
      run.scoreLog = Array.isArray(run.scoreLog) ? run.scoreLog : (run.scoreLog = []);
      run.scoreLog.push({ tag: tag, points: pts, layer: Math.max(1, Number(run.layer) || 1) });
      if (run.scoreLog.length > 60) run.scoreLog.splice(0, run.scoreLog.length - 60);
    }
    return pts;
  }

  // 记录一条隐藏成就。同一 key 只记一次，所以「可重复」是靠调用方给递增的 key
  // 顺带推进「待界面显示」的队列（成就提示在 explore 的所有路径上统一取出）。
  function markAchievement(run, key, name, points, earnedPoints) {
    if (!run) return null;
    run.achievements = Array.isArray(run.achievements) ? run.achievements : (run.achievements = []);
    if (run.achievements.some((a) => a.key === key)) return null;
    const item = { key: key, name: name, points: Math.max(0, Math.round(Number(points) || 0)),
      layer: Math.max(1, Number(run.layer) || 1) };
    const history = run.mode === 'endless' ? ensureRunStats(run).achievements : null;
    run.achievements.push(item);
    if (history && !history.some((a) => a.key === key)) history.push(Object.assign({}, item, {
      earnedPoints: earnedPoints == null ? item.points : Math.max(0, Math.round(Number(earnedPoints) || 0)) }));
    if (run.achievements.length > 40) run.achievements.splice(0, run.achievements.length - 40);
    run.pendingAchievements = Array.isArray(run.pendingAchievements) ? run.pendingAchievements : (run.pendingAchievements = []);
    run.pendingAchievements.push(item);
    if (run.pendingAchievements.length > 12) run.pendingAchievements.splice(0, run.pendingAchievements.length - 12);
    return item;
  }

  // 取出待显示的成就（对象）并清空队列。与 `takeRunToasts` 的字符串队列分开：
  // 老档兼容：`pendingToasts` 里残留的成就对象也一并收走，字符串留在原队列。
  function takeAchievementToasts(run) {
    run = run || endless().run;
    if (!run) return [];
    const out = (Array.isArray(run.pendingAchievements) ? run.pendingAchievements.slice() : [])
      .filter((item) => item && typeof item === 'object');
    run.pendingAchievements = [];
    if (Array.isArray(run.pendingToasts) && run.pendingToasts.some((item) => item && typeof item === 'object')) {
      const keep = [];
      for (const item of run.pendingToasts) {
        if (item && typeof item === 'object') out.push(item);
        else keep.push(item);
      }
      run.pendingToasts = keep;
    }
    return out;
  }

  function scoreBuffAcquire(run, buff) {
    if (!run || run.mode !== 'endless' || !buff) return 0;
    return addScore(run, D().buffScore(buff.rarity), '获得增益·' + buff.name);
  }

  function checkStatAchievements(run, agg) {
    if (!run || run.mode !== 'endless' || !agg) return [];
    const got = [];
    const peaks = run.statPeaks = Object.assign({}, run.statPeaks || {});
    const NAMES = { powerMul: '攻击', agilityMul: '敏捷', speedMul: '速度', maxHpMul: '生命上限' };
    for (const [field, label] of Object.entries(NAMES)) {
      const before = Math.max(0, Number(peaks[field]) || 0);
      const pct = Math.max(0, Number(agg[field]) || 0);
      if (pct > before) peaks[field] = pct;
      const after = Number(peaks[field]) || 0;
      for (const m of D().SCORE.statMilestones) {
        if (!(before < m.at && after >= m.at)) continue;
        const key = 'stat:' + field + ':' + Math.round(m.at * 100);
        const item = markAchievement(run, key, '超凡入圣 · ' + label + ' +' + Math.round(m.at * 100) + '%', m.points);
        if (item) { addScore(run, m.points, '隐藏成就·' + item.name); got.push(item); }
      }
    }
    return got;
  }
