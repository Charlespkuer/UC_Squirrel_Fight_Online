  function upsHtml(ups) {
    const list = (ups || []).filter(Boolean);
    return list.length ? '<div class="reward-stack">' + upgradeReward(list) + '</div>' : '';
  }
  /* 现代模式的战后收益弹窗：`reward` 是 State.fightReward 算出的结算包，`loot` 是战斗中
   * `winner` 0 玩家胜 / 1 玩家负，有值时最上面写「胜 利！」/「战 败…」。 */
  function pickupResult(loot, reward, winner) {
    loot = loot || {};
    const items = Array.isArray(loot.items) ? loot.items : [];
    const ups = [...(Array.isArray(loot.ups) ? loot.ups : []),
      ...((reward && Array.isArray(reward.ups)) ? reward.ups : [])];
    const exp = Math.max(0, Math.round(Number(reward && reward.exp) || 0));
    const gold = Math.max(0, Math.round(Number(reward && reward.gold) || 0));
    /* 没有任何收益时不弹空窗：胜负大字是抬头、不是弹窗存在的理由；否则塔战
     * （collectDrops:false 且无 rewardFor）会留下一张只有「胜 利！」的「战斗拾取」。 */
    if (!items.length && !ups.length && !reward) return;
    const grouped = Object.create(null);
    items.forEach(item => { if(grouped[item.id])grouped[item.id].count+=item.count;else grouped[item.id]={...item}; });
    /* 「跳过键」代价：本场只收 2/3，随机抹掉的那项在这里说明（普通战斗口径见 battle-drops 的 skip）；
     * 塔的层结算是一包一包抹的（trimOne），所以 lost 可能是数组。 */
    const lostList = Array.isArray(loot.lost) ? loot.lost : (loot.lost ? [loot.lost] : []);
    const lost = lostList.length ? '<div class="battle-loot-summary lost">跳过战斗：随机少收了 ' +
      lostList.map(x => esc(x.name) + ' ×' + x.count).join('　') + '</div>' : '';
    const rewardLine = reward
      ? '<div class="battle-loot-summary reward">战斗奖励：经验 +' + exp + '　金松果 +' + gold + '</div>'
      : '';
    const lootLine = items.length
      ? '<div class="battle-loot-summary">战斗拾取：' +
        Object.values(grouped).map(item => esc(item.name) + ' ×' + item.count).join('　') + '</div>'
      : '';
    // 胜负大字沿用 .result-title 的颜色语义（win/lose），字号更大一档。
    const outcome = (winner === 0 || winner === 1)
      ? '<div class="result-title battle-outcome ' + (winner === 0 ? 'win' : 'lose') + '">' +
        (winner === 0 ? '胜 利！' : '战 败…') + '</div>'
      : '';
    const html = rewardLine + lootLine + lost + upsHtml(ups);
    const title = reward ? '战斗结算' : '战斗拾取';
    const bodies=$$('.classic-modal-overlay .modal-body');
    if (bodies.length) {
      const body = bodies[bodies.length-1];
      /* 已开着升级奖励/三选一弹窗时：大字放最上、收益接最下，不另叠弹窗（否则要连关两次）。
       * 但关卡战果弹窗自己已有 .result-title.battle-outcome，已有标题时只补收益，别出现两个「胜 利！」。 */
      if (outcome && !body.querySelector('.result-title')) body.insertAdjacentHTML('afterbegin', outcome);
      body.insertAdjacentHTML('beforeend', html);
    } else {
      modal(title, outcome + html, [{label:'确定'}], {small:true});
    }
  }
  function closeOriginalResult() { if (window.SfFightResult) SfFightResult.destroy(); }
  function home() { Main.showHome(); }
