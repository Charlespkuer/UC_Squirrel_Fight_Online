  function openChestDetail(id, shop) {
    const pet = id === 79;
    const name = pet ? '魔法袋' : '金宝箱';

    const magicOdds = [
      '6 级宝石：3%（1 颗）',
      '5 级宝石：15%（1 颗）',
      '蓝色碎片：15%（5~10 个）',
      '征战令：17%（1~2 个）',
      '金松果：25%（300 / 350 / 400 / 450 / 500）',
      '孵化点：25%（100 点）',
    ];
    const fixedChestPoints = Number(State.CHEST_FIXED_POINTS) || 0;
    const goldOtherOdds = State.chestOtherOdds ? State.chestOtherOdds() : [];
    const onlineChest = fixedChestPoints > 0 && goldOtherOdds.length > 0;
    const oddsSummary = (rows) => rows.map((row) => row.label + ' ' + (row.chance * 100).toFixed(2) + '%').join('、');
    const goldOdds = onlineChest
      ? ['其它奖励（随机 1 件）：' + oddsSummary(goldOtherOdds)]
      : (State.blackGearEnabled()
        ? [
          '6 级宝石：4%（1 颗）',
          '5 级宝石：22%（10% 开出 2 颗，12% 开出 1 颗）',
          '基础属性点：49%（6 点 24%、8 点 14%、10 点 8%、12 点 3%）',
          '金松果：15%（500 / 750 / 1000）',
          '黑色卡片：8%（1 张）',
          '完整黑装：2%（仅首开；凤凰/圣熊 10%、黑狂战 30%、黑怒战 60%）',
        ]
        : [
          '6 级宝石：4%（1 颗）',
          '5 级宝石：22%（10% 开出 2 颗，12% 开出 1 颗）',
          '基础属性点：49%（6 点 24%、8 点 14%、10 点 8%、12 点 3%）',
          '金松果：25%（500 / 750 / 1000）',
        ]);
    const oddsHtml = (rows, title) => '<p class="small-label">' + (title || '打开后随机获得其中一种：') + '</p><p class="small-label">' +
      rows.map((row) => '· ' + row).join('<br>') + '</p>';
    const rewardIcon = (reward) => reward.kind === 'prop' ? icon('prop', reward.id)
      : reward.kind === 'gear' ? icon('gear', reward.id)
        : reward.kind === 'gold' ? goldIcon()
          : reward.kind === 'points' ? '<b class="reward-badge">点</b>'
            : '<b class="reward-badge">蛋</b>';
    const rewardHtml = (reward) => '<div class="detail-summary"><span class="item-icon">' + rewardIcon(reward) + '</span><div>' +
      '<h3 class="detail-name">' + esc(reward.name) + ' ×' + esc(reward.count) + '</h3>' +
      '<div class="detail-description">' + (reward.kind === 'points'
        ? '点「确定领取」后自动随机分配到力/敏/速/生命。'
        : reward.kind === 'gear' ? '点「确定领取」后放入装备栏，可到状态页查看。'
          : '点「确定领取」后入账。') + '</div></div></div>';
    if (pet) {
      const m = modal(name, '<div class="detail-summary"><span class="item-icon">' + icon('prop', id) + '</span><div><h3 class="detail-name">' + name + '</h3>' +
        '<div class="detail-description">使用后有一定几率获得稀有道具：召唤证、5/6 级宝石、蓝色碎片、孵化点或金松果' +
        (State.blackGearEnabled() ? '；<b>额外获得黑色卡片 ×1</b>' : '') + '。</div></div></div>' +
        oddsHtml(magicOdds), [
        { label: '打开', cls: 'gold', run: async () => {
          const r = await StateCall('openChestProp', id);
          m.close();
          if (!r.ok) { toast(r.msg); return; }
          notice(r.msg, [{ label: '确定', run: () => { openBag(!!shop, bagPage); } }]);
          refreshHeader();
        } },
        { label: '取消', cls: 'muted' },
      ], { small: true });
      return;
    }

    const show = (stage) => {
      const state = State.state();
      const pending = State.chestState ? State.chestState() : null;
      if (!pending) {
        const count = Number(state.props[90] || 0);
        const actions = count > 0
          ? [{ label: '打开', cls: 'gold', run: async () => {
            const r = await StateCall('beginChest', 90);
            if (!r.ok) { toast(r.msg); return; }
            show();
          } }, { label: '取消', cls: 'muted' }]
          : [{ label: '确定', cls: 'gold' }];
        modal(name, '<div class="chest-detail"><div class="detail-summary"><span class="item-icon">' + icon('prop', 90) + '</span><div><h3 class="detail-name">' + name + '</h3>' +
          '<div class="detail-description">' + (onlineChest
            ? '固定获得 ' + fixedChestPoints + ' 点基础属性点（自动随机分配），并随机获得 1 件其它奖励；其它奖励池不含属性点。'
            : (State.blackGearEnabled()
              ? '内含基础属性点与高级宝石；原版的黑凤凰/黑圣熊装备在本版未开放，用金松果替代。'
              : '内含基础属性点与高级宝石。')) + '</div></div></div>' +
          oddsHtml(goldOdds, onlineChest ? '打开后：' : undefined) + '<p class="small-label">当前拥有 <b>' + count + '</b> 个；71~90 级每升 1 级获得 1 个。</p></div>',
        actions, { small: true });
        return;
      }
      const points = Number(pending.points) || 0;
      const gain = pending.pointsGain || null;
      const gainRows = [
        ['red', '力量', 16, gain ? Number(gain.power) || 0 : 0],
        ['blue', '敏捷', 17, gain ? Number(gain.agility) || 0 : 0],
        ['green', '速度', 18, gain ? Number(gain.speed) || 0 : 0],
        ['pink', '生命', 19, gain ? Number(gain.hp) || 0 : 0],
      ];
      const gainCards = gainRows.map(([cls, label, iconId, value]) =>
        '<div class="reward-card ' + cls + '"' + (value > 0 ? '' : ' style="opacity:.55"') + '>' +
          '<span class="reward-icon">' + icon('prop', iconId) + '</span>' +
          '<span class="reward-text">' + label + ' +' + value + '</span></div>').join('');
      const gainText = gainRows.filter((row) => row[3] > 0).map((row) => row[1] + '+' + row[3]).join(' / ');
      // 第一页只展示 10 点的实际分配；第二页才是其它奖励。
      if (points > 0 && stage !== 1) {
        const body = gain
          ? '<p><b>基础属性点 ×' + points + '</b>　本次分配</p>' +
            '<div class="reward-row chest-point-row">' + gainCards + '</div>'
          : '<p><b>基础属性点 ×' + points + '</b></p><p class="small-label">本次分配会在领取时随机生成。</p>';
        modal(name, '<div class="chest-detail chest-points-page">' + body + '</div>',
          [{ label: '下一步', cls: 'gold', run: () => show(1) }], { small: true, locked: true });
        return;
      }
      const pointsLine = points > 0
        ? (gain
          ? '<p class="small-label">基础属性点 ×' + points + ' 已分配：' + (gainText || '全部为 0') + '</p>'
          : '<p class="small-label">基础属性点 ×' + points + ' 已在上一页确认。</p>')
        : '';
      const actions = [{ label: '确定领取', cls: 'gold', run: async () => {
        const r = await StateCall('confirmChest');
        if (!r.ok) { toast(r.msg); return; }
        notice(r.msg, [{ label: '确定', run: () => { openBag(!!shop, bagPage); } }]);
        refreshHeader();
      } }];
      modal(name, '<div class="chest-detail">' +
        '<p><b>其它奖励</b></p>' + rewardHtml(pending.reward) + pointsLine + '</div>',
        actions, { small: true, locked: true });
    };
    show();
  }
