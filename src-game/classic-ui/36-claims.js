  function bindActivityRows(root, data, rerender) {
    const d = data.d, tribute = data.tribute, quests = data.quests;
    $('[data-action="claim-gift"]', root) && $('[data-action="claim-gift"]', root).addEventListener('click', async () => {
      if (d.claimed) return;
      const r = await StateCall('claimDaily');
      toast(r && r.msg);
      rerender();
    });

    $('[data-action="claim-tribute"]', root) && $('[data-action="claim-tribute"]', root).addEventListener('click', () => {
      if (!tribute.count || !tribute.claimable) return;
      if (window.ClassicExtras && ClassicExtras.claimTribute) ClassicExtras.claimTribute(rerender, { silent: true });
    });
    quests.forEach((q) => {
      const b = $('[data-action="quest' + q.index + '"]', root);
      if (b) b.addEventListener('click', async () => {
        if (!q.done || q.claimed) return;
        // 联机版直接走服务端动作，等 patch 回来再重画；单机沿用本地 State。
        const r = (window.__SSDZ_ONLINE__ && window.StateCall)
          ? await StateCall('claimQuest', q.index)
          : State.claimQuest(q.index);
        toast(r && r.msg);
        // 任务奖励里的经验可能升级：升级奖励弹窗要接在这里，不能只弹一句 toast。
        if (r && Array.isArray(r.ups) && r.ups.length) showLevelUps(r.ups, rerender);
        else rerender();
      });
    });
  }
