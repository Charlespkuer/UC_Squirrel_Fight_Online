  const HELP_ITEM_IDS = [
    1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 14, 13, 15, 16, 17, 18, 19,
    21, 22, 23, 24, 25, 26, 28, 29, 30, 31, 32, 36, 37, 38, 39, 40,
    41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 77, 78, 79, 80, 82,
    87, 89, 90, 101, 102, 103, 104, 105, 106, 107,
  ];
  // 帮助页唯一索引：规则词条是 `topic:<key>`，物品详情是 `item:<id>`。
  // 词条、物品按钮、高亮与跳转都只认这一种 key，不再混用 data-term / data-guide。
  const HELP_INDEX = new Map();
  function helpKey(kind, id) { return kind + ':' + String(id); }
  function helpItemSources(id) {
    const lines = [];
    if (!State.blackGearEnabled() && State.BLACK_PROP_IDS.includes(Number(id))) return lines;
    const pool = (window.BattleDrops && BattleDrops.pool) || [];
    const total = pool.reduce((n, p) => n + p.weight, 0);
    const drop = pool.find((p) => p.id === id);
    if (drop) {
      const per = drop.weight / total;
      lines.push('战斗拾取：每张拾取卡 ' + (per * 100).toFixed(1) + '%，每场战斗 3 张卡，期望 ' + (per * 3 * drop.count).toFixed(2) + (id === 15 ? ' 点/场' : ' 个/场'));
    }
    const ladderPool = (window.BattleDrops && BattleDrops.ladderPool) || [];
    const ladderTotal = ladderPool.reduce((n, p) => n + p.weight, 0);
    const ladderDrop = ladderPool.find((p) => p.id === id);
    if (ladderDrop) {
      const per = ladderDrop.weight / ladderTotal;
      lines.push('天梯赛拾取：每张拾取卡 ' + (per * 100).toFixed(1) + '%，每场 3 张卡，期望 ' + (per * 3 * ladderDrop.count).toFixed(2) + ' 个/场（战斗里点飘出来的碎片）');
    }
    const prop = propMap.getValue(id);
    if (prop && prop.buy === 'true') lines.push('道具商店：' + parseInt(prop.price, 10) + ' 金松果/个，每日限购 ' + State.shopLimit(id) + ' 个');
    const prizes = (window.GData && Array.isArray(GData.LOTTERY_PRIZES) && GData.LOTTERY_PRIZES.length)
      ? GData.LOTTERY_PRIZES
      : ((window.ClassicExtras && ClassicExtras.lotteryPrizes) || []);
    const lotteryPrice = (window.Online && Online.meta && Online.meta.limits && Online.meta.limits.lotteryPrice)
      || (window.GData && GData.LOTTERY_PRICE) || 25;
    const lotteryTail = '（每天免费 1 次，之后 ' + lotteryPrice + ' 金松果/次）';
    const pctText = (v) => (v * 100).toFixed(2).replace(/\.?0+$/, '') + '%';
    const rotating = window.GData && Array.isArray(GData.LOTTERY_ROTATION)
      && GData.LOTTERY_ROTATION.some((p) => Number(p.id) === Number(id));
    const counted = prizes.filter((p) => Number(p.id) === id && Number(p.count) > 0);
    if (rotating) {
      lines.push('每日抽奖：与英雄帖、勇气徽章、召唤证按日轮换；轮到当天占 1/10 格，抽中获得 2 个' + lotteryTail);
    } else if (counted.length) {
      const expect = counted.reduce((n, p) => n + Number(p.count) * 0.1, 0);
      lines.push('每日抽奖：' + counted.map((p) => p.label).join('、') + '，占 ' + counted.length + '/10 格，单次抽中概率 ' +
        (counted.length * 10) + '%，期望 ' + expect.toFixed(2).replace(/\.?0+$/, '') + ' 个/次' + lotteryTail);
    }
    if (id === 8) {
      const golds = prizes.filter((p) => Number(p.id) === 8 && Number(p.gold) > 0);
      if (golds.length) {
        const expect = golds.reduce((n, p) => n + Number(p.gold) * 0.1, 0);
        lines.push('每日抽奖：金松果 +' + golds.map((p) => p.gold).join(' / ') + '（' + (golds.length * 10) + '% 格），期望 ' +
          expect.toFixed(1) + ' 个/次' + lotteryTail);
      }
    }
    if (id === 15) {
      const exps = prizes.filter((p) => Number(p.id) === 15 && Number(p.exp) > 0);
      if (exps.length) {
        const expect = exps.reduce((n, p) => n + Number(p.exp) * 0.1, 0);
        lines.push('每日抽奖：经验 +' + exps.map((p) => p.exp).join(' / ') + '（各 10% 格），期望 ' +
          expect.toFixed(1) + ' 点/次' + lotteryTail);
      }
    }
    const pillSlot = prizes.find((p) => Number(p.pills) > 0);
    if (pillSlot) {
      const superChance = Math.max(0, Math.min(1, Number(pillSlot.superChance) || 0.05));
      const normalIds = (window.GData && GData.NORMAL_PILLS) || [3, 4, 5, 7];
      const superIds = (window.GData && GData.SUPER_PILLS) || [41, 42, 43, 44];
      if (normalIds.includes(Number(id))) {
        const chance = 0.1 * (1 - superChance) / normalIds.length;
        lines.push('每日抽奖：随机药丸格占 1/10，其中 ' + pctText(1 - superChance) + ' 为普通药丸（力量 / 敏捷 / 速度 / 经验丸各 ' +
          pctText(1 / normalIds.length) + '）；本道具单次约 ' + pctText(chance) + lotteryTail);
      } else if (superIds.includes(Number(id))) {
        const chance = 0.1 * superChance / superIds.length;
        lines.push('每日抽奖：随机药丸格占 1/10，其中 ' + pctText(superChance) + ' 为超级药丸（四种各 ' +
          pctText(1 / superIds.length) + '）；本道具单次约 ' + pctText(chance) + lotteryTail);
      }
    }
    if ([24, 25, 26].includes(id)) {
      const frag = (window.GData && GData.STAGE_FRAGMENT) || { base: 0.42, perStar: 0.03, min: 2, max: 5, tierUp: 0.72 };
      const fragMul = (window.GData && Number(GData.STAGE_FRAGMENT_MUL)) || 0.88;
      const blueMul = (window.GData && Number(GData.BLUE_SHARD_DROP_MUL)) || 0.85;
      const rates = [1, 2, 3, 4, 5, 6].map((star) => pctText(Math.min(1, frag.base + star * frag.perStar) * fragMul));
      const tierPct = pctText(1 - frag.tierUp);
      const stageName = { 24: '螳螂关（1~6 关）', 25: '仙鹤关（7~12 关）', 26: '熊猫关（13~18 关）' }[id];
      const tail = id === 24 ? '未越级时才是白色碎片'
        : id === 25 ? '仙鹤关基础掉落绿色；3~4 关的越级也会出绿色'
          : '熊猫关基础掉落蓝色；确认掉落另有 ' + pctText(1 - blueMul) + ' 降档 / 不掉，低档越级也会出蓝色';
      lines.push('关卡掉落：' + stageName + '每场胜利按 1~6★ 分别为 ' + rates.join(' / ') + '，每次 ' + frag.min + '~' + frag.max +
        ' 个；★3-4 有 ' + tierPct + ' 越 1 级、★5-6 有 ' + tierPct + ' 越 2 级；' + tail);
    }
    if (id === 23) lines.push('每日礼包：12 月 15 日起连续登录第 1 天 200 金松果，每多一天 +10，300 封顶；附加道具在挑战书、英雄帖、勇气徽章、召唤证、三种超级药丸共 7 种里按日期轮换，轮到挑战书时 +1（约每 7 天 1 次）。');
    if (id === 28) lines.push('创建角色时获得 1 个');
    if (id === 29) lines.push('打开「1级礼包」获得');
    if (id === 30) lines.push('打开「5级礼包」获得');
    if (id === 31) lines.push('打开「10级礼包」获得');
    if (id === 32) lines.push('打开「15级礼包」获得');
    if (id === 37) lines.push(window.__SSDZ_ONLINE__
      ? '联机版 53、59、65 级各静默发 1 本（直接进背包，不占升级奖励卡）；使用后 8 点自由分配到力/敏/速。'
      : '离线版不随等级发放；旧库存仍可使用（8 点自由分配）。');
    if ([41, 42, 43, 44].includes(id)) lines.push('金杯商店（每天开放）：20 金杯 + 20 金松果，积分需 800，不限兑换次数');
    if ([16, 17, 18, 19].includes(id)) lines.push('金杯商店：500 金杯 + 200 金松果，积分需 200；' +
      (window.__SSDZ_ONLINE__ ? '力/敏/速/血四件共用额度，开服起每月 2 次，未兑换的次数累计、不设上限' : '账号限兑 1 次'));
    if ([21, 22].includes(id)) lines.push('金杯商店（每天开放）：100 金杯 + 100 金松果兑换 100 个，积分需 1200，每周限兑 1 次（每周一重置）');
    if (id === 40) lines.push('天梯赛：胜利 +3 杯、落败 +1 杯，获胜有 25% 概率额外夺得 3 杯（对手至少持有 3 杯时）');
    if (id === 51) lines.push('合成：属性碎片 ×10 + 50 金松果 → 随机 1 个力量/敏捷/速度转化丸');
    if ([10, 11, 12].includes(id)) lines.push('属性碎片合成：10 片 + 50 金松果随机获得力量 / 敏捷 / 速度转化丸之一');
    if ([10, 11, 12, 14].includes(id)) lines.push('金杯商店：50 金杯 + 50 金松果，积分需 180，每周限兑 2 次');
    if (id === 87) {
      lines.push('征战报名：每局消耗 1 个；4 人组队，每日 3 次；匹配超时 / 队伍解散不扣');
      lines.push('每日礼包：周五、周六、周日领取时各 +1（按领取日星期，与连续天数无关）');
    }
    if (id === 47) lines.push('合成：天使果实种子 ×10 + 50 金松果（背包中合成）');
    if (id === 48) lines.push('合成：恶魔果实种子 ×10 + 50 金松果（背包中合成）');
    if (id === 50) {
      if (window.__SSDZ_ONLINE__) {
        lines.push('无尽塔：每累计通过 10 层 1 张；单局结算铸币超过 10 再 +1 张；累计额度从 2026-11-23 当周起每周 +10 张，未用完不清零');
        lines.push('每日抽奖：免费次数用完后，每次优先消耗 1 张，再扣 ' + lotteryPrice + ' 金松果');
      } else {
        lines.push('挑战塔：每 20 层 1 张、每 50 层再 +1 张（一次性；100 层首通改为黑装自选箱，不发卡）');
        lines.push('无尽塔：每累计 50 层 1 张，每周最多 10 张（周一重置）');
      }
    }
    if (id === 8) lines.push('挑战胜利：3～7 个/场；通关关卡整轮：25 个（超级关 35 个）；各级礼包中也有');
    if (id === 77 || id === 78) {
      const setName = id === 77 ? '凤凰' : '圣熊';
      lines.push('合成：10 个' + (id === 77 ? '黑凤凰碎片' : '黑圣熊碎片') + ' + 1000 金松果 → 1 件黑色' + setName + '装备（随机部位；未集齐时重复会重摇，最多 2 次后给缺失部位）');
      const chestOdds = State.chestOtherOdds ? State.chestOtherOdds() : [];
      const cardOdd = chestOdds.find((o) => o.key === 'card');
      const gearOdd = chestOdds.find((o) => o.key === 'blackGear');
      if (window.__SSDZ_ONLINE__ && cardOdd && gearOdd) {
        lines.push('碎片来源：黑色卡片、魔法袋（必得 1 黑卡）、金宝箱（黑卡 ' + pctText(cardOdd.chance) + ' / 完整黑装 ' +
          pctText(gearOdd.chance) + '）、黑装融合（20% 返 1 黑卡）');
      } else {
        lines.push('碎片来源：黑色卡片、魔法袋（必得 1 卡）、金宝箱（8% 黑卡 / 2% 完整黑装）、黑装融合（20% 返 1 卡）');
      }
    }
    if (id === 79) {
      lines.push('金杯商店：180 积分 + 800 金杯 + 200 金松果，' + (window.__SSDZ_ONLINE__ ? '每周限兑 1 次（每周一重置）' : '账号限兑 1 次') + '（原版天梯商店的魔法袋）');
      lines.push('打开魔法袋（各档互斥）：6级宝石 3%、5级宝石 15%、蓝色碎片 15%（5~10）、征战令 17%（1~2）、金松果 25%（300~500）、孵化点 25%（100）' + (State.blackGearEnabled() ? '；并额外获得黑色卡片 ×1' : ''));
    }
    if (id === 80) {
      if (!window.__SSDZ_ONLINE__) {
        lines.push('挑战塔：每 20 层 1 张、每 50 层再 +1 张（一次性）；第 100 层首通改为黑装自选箱（不发卡）');
        lines.push('无尽塔：每累计 50 层 1 张，每周最多 10 张（周一重置）');
        lines.push('金宝箱：8% 开出 1 张；魔法袋：必得 1 张；黑装融合：20% 返 1 张');
      } else {
        const chestOdds = State.chestOtherOdds ? State.chestOtherOdds() : [];
        const cardOdd = chestOdds.find((o) => o.key === 'card');
        lines.push('金宝箱其它奖励：' + (cardOdd ? pctText(cardOdd.chance) : '15.69%') +
          ' 开出 1 张；魔法袋：必得 1 张；黑装融合（3 件黑装）：20% 返 1 张');
      }
      lines.push('打开：选择凤凰/圣熊，碎片 1 个 70% / 2 个 30%；金松果 100（50%）/ 200（35%）/ 400（15%）');
    }
    if (id === 87) lines.push('魔法袋：17% 开出 1～2 个');
    if (id === 89) lines.push('挑战塔第 100 层首通获得 1 个；打开后任选 1 件黑色凤凰/圣熊装备');
    if (id === 90) {
      if (window.__SSDZ_ONLINE__) {
        const chestOdds = State.chestOtherOdds ? State.chestOtherOdds() : [];
        lines.push('升级奖励：71～90 级每升 1 级获得 1 个，共 20 个');
        lines.push('打开：固定获得 ' + (Number(State.CHEST_FIXED_POINTS) || 10) + ' 点基础属性点（自动随机分配）+ 1 件随机其它奖励；其它奖励池不含属性点');
        lines.push('其它奖励：' + (chestOdds.length
          ? chestOdds.map((o) => o.label + ' ' + pctText(o.chance)).join('、')
          : '6级宝石 7.84%、5级宝石 43.14%、金松果 29.41%、黑色卡片 15.69%、完整黑装 3.92%'));
        lines.push('完整黑装分布：凤凰 / 圣熊 10%、黑狂战 30%、黑怒战 60%');
      } else {
        lines.push('升级奖励：71～90 级每升 1 级获得 1 个，共 20 个（原版 70 级以上每级 1 个，最高 90 级）');
        lines.push(State.blackGearEnabled()
          ? '打开金宝箱（各档互斥）：6级宝石 4%、5级宝石 22%（10% 两颗 / 12% 一颗）、基础属性点 49%（6/8/10/12 点）、金松果 15%（500/750/1000）、黑色卡片 8%、完整黑装 2%'
          : '打开金宝箱（各档互斥）：6级宝石 4%、5级宝石 22%（10% 两颗 / 12% 一颗）、基础属性点 49%（6/8/10/12 点）、金松果 25%（500/750/1000）');
      }
    }
    if (id >= 101 && id <= 107) {
      const lv = id - 100;
      if (lv <= 2) lines.push(window.__SSDZ_ONLINE__
        ? '45 级起：通关关卡（整轮）10%、竞技场打完一轮 3% 几率获得（一级 75% / 二级 25%）'
        : '45 级起：通关关卡（整轮）与竞技场获胜各 10% 几率获得（一级 75% / 二级 25%）');
      if (lv < 7) lines.push('合成：3 个同级 + 10 金松果，成功率 ' + Math.round(State.gemMergeRate(lv) * 100) + '%（失败有 50% 几率一颗材料降 1 级，1级则碎裂）');
      lines.push('镶嵌：镶入橙色（3 件同品质紫装融合而来）或黑色装备，主属性 +' + State.gemPercent(lv) + '%（原版曲线 5×(n²−n+2)），附加属性总增幅 ' + State.gemAffixTotal(lv) + ' 档随机分到各条词条（单条最多 12 档，拆下重镶可重随）；每件限 1 颗，镶嵌免费、卸下 5 金松果');
    }
    if (!lines.length) lines.push('当前版本暂无产出途径（图鉴预留物品）');
    return lines;
  }
  function openHelpItem(id) {
    const entry = HELP_INDEX.get(helpKey('item', id));
    if (!entry || entry.kind !== 'item') return;
    const prop = propMap.getValue(entry.id);
    if (!prop) return;
    const m = modal(prop.name, '<div class="guide-detail"><span class="item-icon">' + icon('prop', entry.id) + '</span><div class="guide-info"><p><b>效果</b>：' + esc(prop.remark || '—') + '</p><p><b>获取方式与概率</b>：</p><ul>' + helpItemSources(entry.id).map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul></div></div>', [], { small: true });
    const footer = $('.modal-buttons', m.element);
    if (!footer) return;
    // 关卡确认页同款 3644（键面 baked「返回」）；素材未到时 mountVectorButton 自己退回 DOM 药丸。
    footer.style.minHeight = '88px';
    mountVectorButton(footer, '3644', '返回', () => { m.close(); openHelp(); }, 'gold', { bundle: 'tags-daoju.json' });
  }
  function onlineHelpItem(id) { return !window.__SSDZ_ONLINE__ || Number(id) !== 89; }
  // 帮助页最下面的公告入口（联机版专用）：系统公告 + 更新公告。
  const HELP_NOTICE_FOOTER = '<div class="help-notice-footer">' +
    '<button type="button" class="uc-button gold" data-help-notice>系统公告</button>' +
    '<button type="button" class="uc-button" data-help-releases>更新公告</button>' +
    '<p class="small-label">系统公告说明玩法与规则；更新公告按版本记录改动，客户端更新后第一次打开游戏会自动弹出。</p></div>';
  // 帮助页词条总表（唯一真值）
  const HELP_TERMS = [
    { key: 'challenge', title: '挑战', text: '选择对手，再点「挑战他」。每场消耗10体力，战斗自动进行。挑战是获得经验与金松果的基本路径。' },
    { key: 'attributes', title: '属性', text: '力量影响武器与徒手伤害：武器伤害 = 白值 × (1 + 力量/240) + 力量 × M/240（M 为该武器白值中位数），徒手 = (3 + 0.55×等级) × (1 + 力量/120)；敏捷影响闪避，基础闪避率 = 9% + 36% × 己方敏捷 / (己方敏捷 + 敌方敏捷 + 20)，闪避率上限 55%；敏捷按 [敏捷/10]×1% 提供减伤（300 点封顶 30%）；速度按 100×(速度/100)^0.36 攒行动条，同一方最多连续行动 5 次。' },
    { key: 'growth', title: '成长', text: '战斗获得经验，升级有机会领悟武器与技能；71 级起每升 1 级还会获得 1 个金宝箱。' +  (window.__SSDZ_ONLINE__ ? '53、59、65 级各发放 1 本属性书；90 级满级。' : '') },
    { key: 'stamina', title: '体力', text: '每5分钟恢复1点；上限随等级提升，超级松鼠期间 +60。也可以在道具中使用体力药剂，消耗体力进行战斗以获取各种奖励。' },
    { key: 'stages', title: '关卡', text: '5 级开启。消耗挑战书进行挑战，是获取金松果与装备碎片的途径。' },
    { key: 'war', title: '征战', text: '35 级开启，在村庄「征战」报名；4 人组队挑战狡兔 / 狼王 / 妖狐 / 猿将（35/40/50/60 级）。报名扣 1 个征战令，每日 3 次；一局抽 3~5 份奖励，按四个座位的骰子点数分奖；匹配超时或队伍解散不扣票。', when: () => !!window.__SSDZ_ONLINE__ },
    { key: 'arena', title: '竞技场', text: '10 级开启经验竞技场，15 级开启碎片竞技场与幻兽竞技场。报名消耗 30 体力，体力不足时用对应入场券（英雄帖 / 勇气徽章 / 召唤证）；4 人两轮，名次越高奖励越多。' },
    { key: 'beast', title: '幻兽', text: '25 级后可在村庄「幻兽牧场」孵化、编队、喂养、进化；孵化消耗 200 孵化点。15 级起可参加幻兽竞技场。' },
    { key: 'ladder', title: '天梯赛', text: '30 级开启，每 10 级一个赛区；防守输赢只 ±1积分。每周一 0 点积分重置，上周日终榜前 30 名且超过至少一个人机可领 50 金杯。' },
    { key: 'replay', title: '录像', text: '最近50场战斗保存在消息页，可通过回放进行查看。' },
    { key: 'quests', title: '每日任务', text: (window.__SSDZ_ONLINE__ ? '活动页每天 3 条任务' : '活动页每天 4 条任务') + '，12 月 15 日起每条固定增加金松果（12 月 25 日起为 80 金松果），并保留随机金松果、经验或道具奖励，每日 0 点重置。' },
    { key: 'daily', title: '每日礼包', text: '按连续登录发金松果（12 月 15 日起第 1 天 200，之后每天 +10，300 封顶）和 1 个轮换道具；周五、周六、周日领取时额外 +1 征战令，断签从第 1 天重新算。', when: () => !!window.__SSDZ_ONLINE__ },
    { key: 'lottery', title: '每日抽奖', text: '每天免费 1 次，之后每次 25 金松果；有抽奖卷时优先消耗抽奖卷。' },
    { key: 'social', title: '好友、师徒与论坛', text: '好友页可加好友、切磋、收徒；收徒只限好友，徒弟每日日供按 10%+10% 结算给师父，12 月 15 日起所有徒弟合计每天最多 1000 经验、400 金松果。论坛可发帖、回复、点赞，论坛会每周发布周报。', when: () => !!window.__SSDZ_ONLINE__ },
    { key: 'gems', title: '宝石', text: window.__SSDZ_ONLINE__
      ? '45 级后通关关卡有 10% 掉落；45 级后竞技场另有 3% 掉落 1~2 级宝石；3 个同级宝石 + 10 金松果可合成高一级，失败有 50% 让一颗材料降一级（1 级则碎裂）。宝石可镶入橙色或黑色装备。'
      : '45 级后通关关卡（整轮）、关卡战斗或竞技场获胜有几率获得 1~2 级宝石（关卡战斗中约 0.3%）；3 个同级宝石 + 10 金松果可合成高一级（可能失败）。宝石可镶入橙色或黑色装备，镶嵌免费、卸下 5 金松果。' },
    { key: 'tower', title: '无尽塔', text: '村庄右上角的小径进入（20 级解锁）。免门票的 Roguelike 无尽模式，可从中获取抽奖卷道具。' },
    { key: 'fusion', title: '装备融合', text: '3 件同品质、未穿戴的装备可融合成 1 件更高品质装备，黑装可继续融合洗词条。' + (window.__SSDZ_ONLINE__
        ? '产物部位从三件材料中随机；同套材料约 98% 仍是同套下一档（2% 变异），三件材料互不同套且互不同部位时变异率 5%（狂战变异为凤凰 / 圣熊），词条按星级继承，详见融合页「融合规则」。'
        : '产物部位随第一件材料、优先同套；词条按星级从高到低继承前两条，第三条随机。'),
      when: () => State.blackGearEnabled() },
  ];
  // 索引只在这里建立一次：词条先注册，物品后注册，保证帮助页的阅读顺序不变。
  for (const term of HELP_TERMS) HELP_INDEX.set(helpKey('topic', term.key), Object.freeze({ kind: 'topic', term }));
  for (const id of HELP_ITEM_IDS) HELP_INDEX.set(helpKey('item', id), Object.freeze({ kind: 'item', id }));

  function helpItems() {
    const blackGear = State.blackGearEnabled();
    return [...HELP_INDEX.values()].filter((entry) =>
      entry.kind === 'item' &&
      (blackGear || !State.BLACK_PROP_IDS.includes(Number(entry.id))) &&
      onlineHelpItem(entry.id));
  }
  // 当前要显示的词条（顺序就是页面上的阅读顺序）。
  function helpTerms() {
    return [...HELP_INDEX.values()]
      .filter((entry) => entry.kind === 'topic' && (!entry.term.when || entry.term.when()))
      .map((entry) => entry.term);
  }
  // 按词条索引取一条（找不到 = null）：别处要引用帮助文案请走这里，不要抄一份。
  function helpTerm(key) {
    const entry = HELP_INDEX.get(helpKey('topic', key == null ? '' : key));
    return entry && entry.kind === 'topic' && (!entry.term.when || entry.term.when()) ? entry.term : null;
  }
  function helpTermsHtml() {
    return helpTerms().map((t) => '<p data-help="' + helpKey('topic', t.key) + '"><b>' + esc(t.title) + '</b>：' + t.text + '</p>').join('');
  }

  function focusHelpTerm(p, key) {
    const term = helpTerm(key);
    if (!term) return;
    const target = helpKey('topic', term.key);
    const el = [...p.querySelectorAll('[data-help]')].find((node) => node.dataset.help === target);
    if (!el) return;
    el.classList.add('help-term-focus');
    if (typeof el.scrollIntoView === 'function') {
      try { el.scrollIntoView({ block: 'center' }); } catch (e) { /* 老 WebView 不接受参数，忽略 */ }
    }
  }
  function openHelp(termKey) {
    const items = helpItems().map((entry) => {
      const prop = propMap.getValue(entry.id);
      if (!prop) return '';
      return '<button type="button" class="help-item" data-help="' + helpKey('item', entry.id) + '"><span class="item-icon">' + icon('prop', entry.id) + '</span><span>' + esc(prop.name) + '</span></button>';
    }).join('');
    const p = page('system', 'help', '<div class="help-box">' + helpTermsHtml() +
      '<h3 class="help-items-title">可获得物品一览</h3><div class="help-items">' + items + '</div>' +
      '<p class="small-label">点击物品可查看效果、获取方式以及具体的概率与期望；标注“暂无产出途径”的为图鉴预留物品。</p></div>', { cls: 'help-board' });
    p.addEventListener('click', (ev) => {
      const node = ev.target && ev.target.closest ? ev.target.closest('[data-help]') : null;
      if (!node || !p.contains(node)) return;
      const entry = HELP_INDEX.get(node.dataset.help);
      if (entry && entry.kind === 'item') openHelpItem(entry.id);
    });
    wireSystemFeedback(p);
    // 公告入口放在帮助页最下面；在 wireSystemFeedback 之后再插入，
    const helpBox = p.querySelector('.help-box');
    if (helpBox && window.__SSDZ_ONLINE__) helpBox.insertAdjacentHTML('beforeend', HELP_NOTICE_FOOTER);
    const bindNotice = (sel, fn) => {
      const b = p.querySelector(sel);
      if (!b) return;
      b.onclick = () => { try { const r = fn(); if (r && r.catch) r.catch(() => {}); } catch (e) {} };
      if (window.SfUiFeedback && SfUiFeedback.bind) SfUiFeedback.bind(b);
    };
    bindNotice('[data-help-notice]', () => (window.OnlineUI && OnlineUI.openNotice) ? OnlineUI.openNotice() : null);
    bindNotice('[data-help-releases]', () => (window.OnlineUI && OnlineUI.openReleases) ? OnlineUI.openReleases() : null);
    focusHelpTerm(p, termKey);
    return p;
  }
