  function statsHtml(stats, cls, hero) {
    const allocation = hero && hero.mode === 'setup' && typeof hero.statState === 'function' ? hero.statState() : null;
    return '<div class="' + (cls || 'stat-strip') + '">' + [['力','power'],['敏','agility'],['速','speed'],['命','hp']].map(([s,k]) => {
      const editable = !!(allocation && k !== 'hp');
      let controls = '';
      if (editable) {
        const rules = allocation.rules || {}, base = Number((allocation.values || {})[k]) || 0;
        controls = '<span class="hero-stat-arrows">' +
          '<button type="button" class="hero-stat-step" data-hero-stat="' + k + ':up" aria-label="' + s + '加1"' +
            (Number(allocation.pool) > 0 && base < Number(rules.cap) ? '' : ' disabled') + '>▲</button>' +
          '<button type="button" class="hero-stat-step" data-hero-stat="' + k + ':down" aria-label="' + s + '减1"' +
            (base > Number(rules.floor) ? '' : ' disabled') + '>▼</button></span>';
      }
      return '<div class="stat-pill' + (editable ? ' hero-stat-pill' : '') + '"><b>' + s + '</b><span class="stat-value">' + esc(stats[k]) + '</span>' + controls + '</div>';
    }).join('') + '</div>';
  }
  // 力/敏/速/血四类升级增量统一用金杯商店的「永久 +1」矢量（道具 16~19），
  // 与 7795 升级页、金宝箱分配页同一套图；不要再回退到 3/4/5 的限时药丸或文字徽。
  const STAT_ICON = { power: 16, agility: 17, speed: 18, hp: 19 };
  const STAT_ROWS = [
    ['power', '力量', 'red'],
    ['agility', '敏捷', 'blue'],
    ['speed', '速度', 'green'],
    ['hp', '生命', 'pink'],
  ];
  function statArt(key) {
    return '<img alt="" class="reward-icon-img" src="' + atlasIcon('prop', STAT_ICON[key]) + '">';
  }
  function statGain(key) {
    const g = window.State && State.STAT_GAIN && Number(State.STAT_GAIN[key]);
    return g > 0 ? g : (key === 'hp' ? 5 : 1);
  }
  // 系统代分配的那一点并进同级属性总量，和 7795 升级页一致，不再单独占一张卡。
  function statCardsHtml(u) {
    const gain = {
      power: Number(u.power) || 0, agility: Number(u.agility) || 0,
      speed: Number(u.speed) || 0, hp: Number(u.hp) || 0,
    };
    if (u.autoPoint && gain[u.autoPoint] != null) gain[u.autoPoint] += statGain(u.autoPoint);
    return STAT_ROWS.filter(([key]) => gain[key] > 0).map(([key, label, cls]) =>
      '<div class="reward-card ' + cls + '"><span class="reward-icon">' + statArt(key) + '</span>' +
      '<span class="reward-text">' + label + '+' + esc(gain[key]) + '</span></div>').join('');
  }

  function upgradeReward(ups) {
    const list = (ups || []).filter(Boolean);
    if (!list.length) return '';
    return list.map((u) => {
      const cards = statCardsHtml(u);
      const bonus = u.attributeBook ? '<div class="reward-card skill"><span class="reward-icon">'+icon('prop',37)+'</span><span class="reward-text">属性书 ×1</span></div>' : u.reward
        ? '<div class="reward-card skill"><span class="reward-icon">' + icon(u.rewardKind === 'weapon' ? 'weapon' : 'skill', u.rewardId) + '</span>' +
          '<span class="reward-text">' + esc(u.reward) + '</span></div>'
        : '';
      const wsPick = u.wsChoice
        ? '<div class="reward-card skill ws-pick-card"><span class="reward-icon"><b class="reward-badge ws-badge">选</b></span>' +
          '<span class="reward-text">武器/技能 三选一</span></div>'
        : '';

      const chestCard = u.chest
        ? '<div class="reward-card gift"><span class="reward-icon">' + icon('prop', 90) + '</span>' +
          '<span class="reward-text">金宝箱 ×' + esc(u.chest) + '</span></div>'
        : '';
      const giftCards = (u.gifts || []).map((g) =>
        '<div class="reward-card gift"><span class="reward-icon">' + giftIcon(g.id) + '</span>' +
        '<span class="reward-text">' + esc(g.name) + ' ×' + esc(g.count) + '</span></div>').join('');
      return '<div class="reward-panel">' +
        '<div class="reward-title"><img alt="升级奖励" src="images/ui/icons/prop/prop-28.svg"></div>' +
        '<div class="reward-row">' + cards + wsPick + bonus + chestCard + giftCards + '</div>' +
        '<div class="reward-level">升到 ' + esc(u.level) + ' 级</div></div>';
    }).join('');
  }
