  function debugGrantBuff(id) {
    const run = endless().run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    const buff = D().BUFF_BY_ID[id];
    if (!buff) return { ok: false, msg: '没有这个增益。' };
    const res = addBuff(run, id);
    save();
    return { ok: !!(res && res.ok), buff, res };
  }

  // 调试台：失去一条增益。`ref` 优先当 uid（精确移除那一条），否则按 id 取最后一条。
  function debugLoseBuff(ref) {
    const run = endless().run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    if (run.pendingPick && run.pendingPick.buffId === ref) {
      run.pendingPick = null;
      run.pickBuffIds = (run.pickBuffIds || []).filter((x) => x !== ref);
      dropPickBoost(run, ref);
      logBuff(run, ref, 'lose', { detail: '调试台取消待选取' });
      save();
      return { ok: true, id: ref, cancelledPick: true };
    }

    const hit = findRowRef(run, ref);
    if (hit) {
      const row = hit.row, list = hit.list, id = row.id;
      const removedStacks = Math.max(1, Math.floor(Number(row.stacks) || 1));
      list.splice(list.indexOf(row), 1);
      resetGrowth(run, id, removedStacks, row);
      syncSlotFree(run);
      run.pickBuffIds = (run.pickBuffIds || []).filter((x) => x !== id);
      run.permSlotIds = (run.permSlotIds || []).filter((x) => x !== id);
      dropPickBoost(run, id);
      if (run.pendingPick && run.pendingPick.buffId === id) run.pendingPick = null;
      logBuff(run, id, 'lose', { detail: '调试台失去' });
      save();
      return { ok: true, id, uid: row.uid };
    }

    for (const list of [run.permSlotIds || [], run.pickBuffIds || []]) {
      const i = (list || []).findIndex((b) => (typeof b === 'string' ? b === ref : b.id === ref));
      if (i >= 0) {
        const removed = list[i];
        const id = typeof removed === 'string' ? removed : removed.id;
        list.splice(i, 1);
        resetGrowth(run, id, 1);
        syncSlotFree(run);
        run.pickBuffIds = (run.pickBuffIds || []).filter((x) => x !== id);
        run.permSlotIds = (run.permSlotIds || []).filter((x) => x !== id);
        dropPickBoost(run, id);
        if (run.pendingPick && run.pendingPick.buffId === id) run.pendingPick = null;
        logBuff(run, id, 'lose', { detail: '调试台失去' });
        save();
        return { ok: true, id };
      }
    }
    return { ok: false, msg: '本局没有这个增益。' };
  }

  function debugResetStory() {
    const e = endless();
    const n = Object.keys(e.storySeen || {}).length;
    e.storySeen = {};
    if (e.run) {
      clearRunStory('endless');
      e.run.x00stage = 0;

      e.run.x00PreNo = 0;
      // 重置剧情时巡视进度也需归零。
      e.run.patrolMeetNo = 0;
      delete e.run.patrolStoryAt;
    }
    save();
    return { ok: true, cleared: n };
  }
