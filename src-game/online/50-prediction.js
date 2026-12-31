  function sameResult(a, b) {
    if (a == null && b == null) return true;
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
  }

  // 预测动作（sync）：本地先算（页面照旧同步拿返回值），再发给服务端确认。
  // 服务端回 patch 是正常现象：patch 是「服务端动作前后」的 diff，不是「和客户端不一致」。
  // · 先比服务端返回值与本地预测值，不一致才认为分叉 → 整档重同步；
  function predict(name, args, localResult) {
    if (!S.ready) return localResult;
    S.pendingPredict += 1;
    enqueue(async (owner) => {
      try {
        const out = await sendPost('/api/action', { name, args, rev: S.rev }, { idem: true }, owner);
        if (owner !== Net.sessionId) return;
        // 重试时即使版本没变也要比对结果，服务端拒绝的动作可能已在本地预测成功。
        const patch = acceptRevision(out) ? out.patch : null;
        // 这两个动作在战斗播放期间也会发生，而且本地状态可能已经领先于服务端
        if (name === 'setTutorialStep') {
          if (!patch) return;
          const set = Object.assign({}, patch.set || {});
          delete set.tutorial;
          applyPatch({ set, del: (patch.del || []).filter(key => key !== 'tutorial') });
          return;
        }
        if (name === 'markMessagesSeen') {
          // 消息红点记账：本地已把 `msgSeenAt` 推到最新，服务端 patch 就是同一个值。
          if (patch) applyPatch(patch);
          return;
        }
        if (!sameResult(out.result, localResult)) {
          if (window.__errs) window.__errs.push('online: sync 分叉 ' + name);
          markResync();
          return;
        }
        // 本地预测已经把镜像改对了；只有在队列里没有后续预测（`pendingPredict <= 1`）
        // 时才把 patch 落下来补 housekeeping 字段，避免回滚玩家刚做的下一步操作。
        if (patch && S.pendingPredict <= 1) applyPatch(patch);
      } catch (e) {
        if (owner !== Net.sessionId) return;
        if (!e || e.code !== 'CONFLICT') {
          if (S.ready) markResync();
          toast('同步失败：' + errText(e));
        }
      } finally {
        if (owner === Net.sessionId) S.pendingPredict = Math.max(0, S.pendingPredict - 1);
      }
    });
    return localResult;
  }
