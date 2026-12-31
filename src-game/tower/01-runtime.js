  // 联机版状态存 TowerLocal，战斗走本机 Sim；奖励由服务端 claimEndlessTower 发。
  const ONLINE = typeof window !== 'undefined' && !!window.__SSDZ_ONLINE__;
  const S = () => (ONLINE && window.TowerLocal ? window.TowerLocal.state() : State.state());
  const save = () => {
    if (ONLINE && window.TowerLocal) { window.TowerLocal.save(); return; }
    State.save();
  };
  const UNLOCK_STAGES = 18;
  const ENDLESS_UNLOCK_LEVEL = 20;

  // 奖励由服务端 claimEndlessTower 发放，本机只计算累计额度预览。
  function onlineWeekState() {
    const tr = (typeof window !== 'undefined' && window.TowerRewards) || null;
    const week = mondayKey();
    const cap = tr && typeof tr.capForWeek === 'function'
      ? tr.capForWeek(week)
      : Math.max(1, Math.floor(Number(tr && tr.WEEK_CAP) || 10));
    const s = S();
    const box = (s && s.towerWeek && typeof s.towerWeek === 'object') ? s.towerWeek : {};
    const start = String((tr && tr.START_WEEK) || '');
    const counted = !start || String(box.week || '') >= start;
    const used = counted ? Math.max(0, Math.min(cap, Math.floor(Number(box.tickets) || 0))) : 0;
    return { week, used, cap, left: Math.max(0, cap - used) };
  }

  function unlocked() {
    for (let id = 1; id <= UNLOCK_STAGES; id++) {
      if (!State.stageProgress(id).passed) return { ok: false, msg: '通关前 ' + UNLOCK_STAGES + ' 关后解锁挑战塔。' };
    }
    return { ok: true };
  }

  // 联机版村庄无尽塔的等级门槛：20 级。只读，不写存档。
  function endlessUnlocked() {
    const level = Math.max(1, Math.floor(Number(State.state() && State.state().level) || 1));
    if (level < ENDLESS_UNLOCK_LEVEL) {
      return {
        ok: false, level, need: ENDLESS_UNLOCK_LEVEL,
        msg: '无尽塔 ' + ENDLESS_UNLOCK_LEVEL + ' 级解锁（当前 ' + level + ' 级）。',
      };
    }
    return { ok: true, level, need: ENDLESS_UNLOCK_LEVEL };
  }
