  function dailyData() {
    const d = State.dailyStatus();
    const quests = State.questStatus();
    const tribute = (window.ClassicExtras && ClassicExtras.tributeStatus)
      ? ClassicExtras.tributeStatus()
      : { rows: [], exp: 0, gold: 0, count: 0, claimable: false, claimed: false };
    return { d, quests, tribute };
  }

  function dailyRewardIcon(r) {
    return r.kind === 'gold' ? goldIcon()
      : r.kind === 'exp' ? '<img alt="" src="images/ui/icons/prop/prop-15.svg">'
        : icon('prop', r.id);
  }


  function activityRewardChip(r, card) {
    const art = dailyRewardIcon(r);
    const name = r.name || '奖励';
    const label = name + ' ×' + r.count;
    const chipStyle = card ? ' style="font-size:20px;gap:2px"' : '';
    const iconStyle = card ? ' style="width:40px;height:40px;flex:0 0 40px"' : '';
    const countStyle = card ? ' style="font-size:20px"' : '';
    return '<span class="activity-reward" role="img" title="' + esc(label) + '" aria-label="' + esc(label) + '"' + chipStyle + '>' +
      '<span class="activity-reward-icon"' + iconStyle + '>' + art + '</span><b' + countStyle + '>×' + r.count + '</b></span>';
  }
  // 右键：标签固定用栏目名；ready=亮黄可点，否则灰且禁用（个别入口另行放行）。
  // `inlineStyle` 只给顶部两张卡用，目的同上：压过可能被缓存的旧 CSS。
  function activityButton(label, action, ready, disabled, inlineStyle) {
    return '<button type="button" class="uc-button activity-claim ' + (ready ? 'gold' : 'muted') + '"' +
      ' data-action="' + esc(action) + '"' + (inlineStyle ? ' style="' + inlineStyle + '"' : '') +
      (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>';
  }
  function activityRow(cls, rewards, main, button) {
    return '<div class="activity-row ' + cls + '">' +
      '<div class="activity-rewards">' + rewards + '</div>' +
      '<div class="activity-main">' + main + '</div>' + button + '</div>';
  }
  // 顶部领取卡（礼包/日供左右各一张）：左奖励图标、右领按键、下面一行说明。
  // 被 WebView2/浏览器缓存；内联样式优先级高于旧 CSS，能保证压缩布局生效。
  function activityCard(cls, rewards, meta, button) {
    return '<div class="activity-card ' + cls + '" style="display:grid;grid-template-columns:minmax(0,1fr) 148px;' +
      'grid-template-rows:86px auto;column-gap:8px;row-gap:2px;align-content:center;padding:5px 7px 6px">' +
      '<div class="activity-card-main" style="grid-column:1;grid-row:1;display:flex;align-items:center;gap:8px;min-width:0;height:86px">' +
      '<div class="activity-rewards" style="display:flex;align-items:center;flex-wrap:wrap;gap:3px;align-content:center;overflow:hidden;flex:1 1 auto;min-width:0">' +
      rewards + '</div></div>' + button +
      '<div class="activity-meta" style="grid-column:1 / span 2;grid-row:2;font-size:16px">' + meta + '</div></div>';
  }

  const ACTIVITY_CARD_BTN_STYLE = 'grid-column:2;grid-row:1 / span 2;align-self:center;height:64px;width:148px;min-width:148px;min-height:0;box-sizing:border-box;' +
    'padding:0 6px;border-width:3px;font-size:28px;line-height:1.1;letter-spacing:0;white-space:nowrap';

  function activityRowsHtml(d, tribute, quests) {

    const giftRewards = [activityRewardChip({ kind: 'gold', name: '金松果', count: Number(d.gold) || 0 }, true)];
    if (d.extra) giftRewards.push(activityRewardChip({ kind: 'prop', id: d.extra.id, name: d.extra.name, count: d.extra.count }, true));
    if (d.ticket) giftRewards.push(activityRewardChip({ kind: 'prop', id: 87, name: '征战令', count: d.ticket }, true));
    const giftCard = activityCard('gift' + (d.claimed ? ' claimed' : ' ready'),
      giftRewards.join(''),
      '连续登录 ' + (Number(d.streak) || 1) + ' 天 · ' + (d.claimed ? '今日已领取' : '今日礼包待领取'),
      activityButton('每日礼包', 'claim-gift', !d.claimed, d.claimed, ACTIVITY_CARD_BTN_STYLE));


    const tRows = Array.isArray(tribute.rows) ? tribute.rows : [];
    const tExp = tRows.reduce((n, x) => n + (Number(x.exp) || 0), 0) || (Number(tribute.exp) || 0);
    const tGold = tRows.reduce((n, x) => n + (Number(x.gold) || 0), 0) || (Number(tribute.gold) || 0);
    const tRewards = [];

    tRewards.push(activityRewardChip({ kind: 'exp', name: '经验', count: tExp }, true));
    tRewards.push(activityRewardChip({ kind: 'gold', name: '金松果', count: tGold }, true));
    const noTribute = !tribute.count;
    const tReady = !!tribute.claimable;
    const tClaimed = !!tribute.claimed;
    const tMeta = noTribute
      ? '还没有徒弟 · 好友页收徒后次日结算'
      : tribute.count + ' 个徒弟的昨日日供 · ' + (tClaimed ? '今日已领取' : tReady ? '今日可领取' : '明日结算');
    const tributeCard = activityCard('tribute' + (tReady ? ' ready' : tClaimed ? ' claimed' : ''),
      tRewards.join(''), tMeta,
      activityButton('徒弟日供', 'claim-tribute', tReady, !tReady, ACTIVITY_CARD_BTN_STYLE));


    const questRows = quests.map((q) => {
      const pct = Math.round(100 * q.progress / q.need);
      const ready = q.done && !q.claimed;
      const state = q.claimed ? '已领取' : q.done ? '可领取' : '进行中';
      const main = '<div class="activity-name">' + esc(q.name) + '</div>' +
        '<div class="activity-progress"><span class="activity-bar"><i style="width:' + pct + '%"></i></span>' +
        '<b>' + q.progress + '/' + q.need + '</b><span class="activity-meta">' + state + '</span></div>';
      return activityRow('quest' + (ready ? ' ready' : q.claimed ? ' claimed' : ''),
        q.rewards.map((r) => activityRewardChip(r)).join(''), main,
        activityButton('每日任务' + (q.index + 1), 'quest' + q.index, ready, !ready));
    }).join('');

    return '<div class="activity-list">' +
      '<div class="activity-top">' + giftCard + tributeCard + '</div>' +
      '<div class="activity-tasks">' + (questRows || '<p class="activity-empty">今日任务暂未刷新</p>') + '</div></div>';
  }
