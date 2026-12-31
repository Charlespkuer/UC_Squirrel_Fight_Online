  // 原版 Flash 有、但安卓 H5 字典里缺的几件道具。只在 gamedata 里补行，
  // 原版 50 是金宝箱 —— 为了不破坏无尽塔存档，金宝箱改用 90，魔法袋用原版 79。
  // 联机版金宝箱固定 10 点属性 + 1 件非属性其它奖励；离线版仍是单箱 6/8/10/12 点。
  // 原版 71~90 级每级只发 1 箱、单箱最高 16 点；复刻离线按 12 点封顶。
  const GOLD_CHEST_DESC = window.__SSDZ_ONLINE__
    ? '打开后固定获得10点基础属性点（自动随机分配到力/敏/速/生命），并随机获得1件其它奖励：6级宝石7.84%、5级宝石43.14%、金松果29.41%、黑色卡片15.69%、完整黑装3.92%。'
    : '打开后随机获得一种：6级宝石4%、5级宝石22%（10%两颗/12%一颗）、基础属性点49%（6/8/10/12点）、金松果15%（500/750/1000）、黑色卡片8%、完整黑装2%。';
  const EXTRA_PROPS = [
    ['9', '绿松果', '获得双倍金松果掉落几率持续10次战斗。', '', 'false', '1'],
    // 原版 propsArray 有、安卓 H5 GameDict 缺的一行；金杯商店 goods 18 直接把 goodsId=14 发给背包。
    ['14', '生命转化丸', '用5点生命随机增加1点力量/敏捷/速度，当基础生命值低于（等级*9）时不能使用。', '240', 'false', '1'],
    ['67', '金钥匙', '7个金钥匙可以合出1个金宝箱，过期时间2012年12月28日24时。', '', 'false', '3'],
    ['68', '肥料', '道具68；策划案与道具表均未写说明，推测为活动/种植类消耗品。', '', 'false', '1'],
    ['69', '爆竹', '集齐3个后使用可获得经验值500点，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['70', '元宵', '集齐3个后使用可获得橙色狂战1件，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['71', '春联', '集齐3个后使用可获得金杯100个，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['72', '灯笼', '集齐3个后使用可获得恶魔果实1个，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['73', '福袋', '集齐3个后使用可获得2级宝石1颗，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['74', '饺子', '集齐3个后使用可获得紫色狂战1件，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['76', '三倍经验丸', '普通主动挑战获得三倍经验，持续20场。关卡、竞技场、天梯赛无效。', '', 'false', '1'],
    ['77', '黑凤凰碎片', '10个碎片可以合成1件黑色凤凰装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。', '', 'false', '3'],
    ['78', '黑圣熊碎片', '10个碎片可以合成1件黑色圣熊装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。', '', 'false', '3'],
    ['79', '魔法袋', '打开后随机获得一种：6级宝石3%、5级宝石15%、蓝色碎片15%（5~10个）、征战令17%（1~2个）、金松果25%（300~500）、孵化点25%（100）；并额外获得黑色卡片×1。原版另有黑凤凰/黑圣熊碎片，离线版由黑色卡片承接。', '', 'false', '1'],
    ['80', '黑色卡片', '打开后选择凤凰或圣熊：获得对应碎片1~2个，并额外获得100/200/400金松果。挑战塔（每20/50层1张）、无尽塔（每累计50层1张，周限10）、魔法袋、金宝箱与黑装融合都有几率获得。', '', 'false', '1'],
    ['81', '经验书', '使用后可获得500点经验值。', '', 'false', '1'],
    ['82', '召唤证', '在体力不足时，可以使用召唤证参加幻兽竞技。', '10', 'true', '2'],
    ['84', '龙鳞', '原版道具，收藏纪念。', '', 'false', '2'],
    ['85', '凤羽', '原版道具，收藏纪念。', '', 'false', '2'],
    ['123', '银蛋', '家族福利商店兑换的银蛋，可收藏。', '', 'false', '2'],
    ['86', '金蛋', '原版牧场4级时可兑换3星幻兽与4星合成配方。联机版可收藏。', '', 'false', '2'],
    ['88', '彩槌', '收集一定数量彩槌，可开启相应颜色彩蛋。战斗漂浮物中有机率获得，活动结束自动清零。', '', 'false', '2'],
    ['89', '黑装自选箱', '打开后可以任选1件黑色凤凰或黑色圣熊装备（头/拳/衣/鞋）。挑战塔第100层首通获得。', '', 'false', '1'],
    ['90', '金宝箱', GOLD_CHEST_DESC, '20', 'false', '5'],
    ['115', '红色彩蛋', '内含经验值500点，开启需要2个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['116', '绿色彩蛋', '内含孵化点200点，开启需要10个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['117', '蓝色彩蛋', '内含蓝色碎片50个，开启需要5个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['118', '青色彩蛋', '内含魔法袋1个，开启需要15个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['119', '黄色彩蛋', '集齐3个后使用可获得金杯100个，过期时间2012年12月10日24时。', '', 'false', '1'],
    ['120', '橙色彩蛋', '集齐3个后使用可获得橙色狂战1件，过期时间2012年12月10日24时。', '', 'false', '1'],
    ['121', '紫色彩蛋', '内含紫色狂战装备1件，开启需要100个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['122', '巧克力', '七夕节礼物，打开后随机获得一份每日任务奖励。', '', 'false', '1'],
  ];
  function registerExtraProps() {
    const map = window.propMap;
    if (!map || typeof map.put !== 'function') return 0;
    let n = 0;
    for (const row of EXTRA_PROPS) {
      if (map.getValue(row[0])) continue;
      map.put(row[0], row.slice());
      n++;
    }
    return n;
  }
  registerExtraProps();


  // 15~18 转化丸的价格按周键在 js/state.js 的 rankConvertPillPrice 套（2026-11-30 起 50+50）；
  // 这里保留原版 30 作为基准，别再写死 50。
  const EXTRA_RANK_GOODS = [
    ['15', '15,力量转化丸,10,1,30,30,180,1,1,用1点力量增加1点敏捷或者速度(力量占3属性总值25%以下时不能使用)', ','],
    ['16', '16,敏捷转化丸,11,1,30,30,180,1,1,用1点敏捷增加1点力量或者速度(敏捷占3属性总值25%以下时不能使用)', ','],
    ['17', '17,速度转化丸,12,1,30,30,180,1,1,用1点速度增加1点敏捷或者力量(速度占3属性总值25%以下时不能使用)', ','],
    ['18', '18,生命转化丸,14,1,30,30,180,1,1,用5点生命随机增加1点力量/敏捷/速度(基础生命低于等级*9时不能使用)', ','],
    ['19', '19,魔法袋,79,1,800,200,180,1,1,使用后有一定几率获得稀有道具。', ','],
    ['20', '20,橙色狂战头盔,205,2,2500,500,400,1,1,橙色品质。敏捷+45，购买后随机生成两个较好的附加属性。', ','],
    ['21', '21,橙色狂战拳甲,206,2,2500,500,400,1,1,橙色品质。力量+45，购买后随机生成两个较好的附加属性。', ','],
    ['22', '22,橙色狂战铠甲,207,2,2500,500,400,1,1,橙色品质。生命+315，购买后随机生成两个较好的附加属性。', ','],
    ['23', '23,橙色狂战短靴,208,2,2500,500,400,1,1,橙色品质。速度+45，购买后随机生成两个较好的附加属性。', ','],
  ];

  const RANK_GOODS_PRICE_FIX = {
    '1': { integral: 50 },
    '2': { integral: 50 },
    '3': { integral: 50 },
    '4': { integral: 50 },
    '5': { cup: 50, integral: 100 },
    '6': { cup: 50, integral: 100 },
    '7': { cup: 500, gold: 200, integral: 200 },
    '8': { cup: 500, gold: 200, integral: 200 },
    '9': { cup: 500, gold: 200, integral: 200 },
    '10': { cup: 500, gold: 200, integral: 200 },
    '11': { integral: 300 },
    '12': { integral: 300 },
    '13': { integral: 300 },
    '14': { integral: 300 },
  };
  function registerRankGoods() {
    const map = window.rankgoodsMap;
    if (!map || typeof map.put !== 'function') return 0;
    let n = 0;
    for (const row of EXTRA_RANK_GOODS) {
      if (map.getValue(row[0])) continue;
      map.put(row[0], row[1].split(row[2]));
      n++;
    }
    for (const [id, price] of Object.entries(RANK_GOODS_PRICE_FIX)) {
      const item = map.getValue(id);
      if (!item || !item.source) continue;
      if (price.cup != null) item.source[4] = String(price.cup);
      if (price.gold != null) item.source[5] = String(price.gold);
      if (price.integral != null) item.source[6] = String(price.integral);
    }
    return n;
  }
  registerRankGoods();

  // GameDict.js 必须与 APK 保持逐字节一致，说明修正只在这里做。
  // 注意 Map#getValue 每次都会新建对象，改动必须落到 getValue(...).source 这个底层行数组。
  const PROP_REMARK_FIXES = [
    [3, '增加20%的力量值,最少增加5点,持续20次战斗,关卡、竞技场中无效。',
        '增加20%的力量值,最少增加5点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [4, '增加20%的敏捷值,最少增加5点,持续20次战斗,关卡、竞技场中无效。',
        '增加20%的敏捷值,最少增加5点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [5, '增加20%的速度值,最少增加5点,持续20次战斗,关卡、竞技场中无效。',
        '增加20%的速度值,最少增加5点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [7, '增加主动挑战获得经验值40%,持续20次战斗,关卡、竞技场中无效。',
        '增加主动挑战获得经验值40%,持续20次战斗,关卡、天梯赛无效,经验竞技场除外。'],
    [41, '增加40%的力量值,最少增加10点,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加40%的力量值,最少增加10点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [42, '增加40%的敏捷值,最少增加10点,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加40%的敏捷值,最少增加10点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [43, '增加40%的速度值,最少增加10点,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加40%的速度值,最少增加10点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [44, '增加主动挑战获得经验值60%,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加主动挑战获得经验值60%,持续20次战斗,关卡、天梯赛无效,经验竞技场除外。'],
    [50, '我是抽奖卷',
         '无尽塔战利品，抽奖用尽后消耗1张。'],

    [24, '10个白色碎片可以随机合成一件普通的装备,每次合成需要消耗50金松果。',
         '10个白色碎片可以随机合成一件普通的装备,每次合成需要消耗30金松果。'],
    [25, '10个绿色碎片可以随机合成一件优秀的装备,每次合成需要消耗50金松果。',
         '10个绿色碎片可以随机合成一件优秀的装备,每次合成需要消耗40金松果。'],
    [47, '可随机获得1个新武器或技能（需保证武、技总数不超过当前可拥有上限数）,若获得已有的武器/技能则使用失败。',
         '可随机获得1个新武器或技能,若获得已有的武器/技能则使用失败。'],
    [48, '可随机遗忘1个旧武器或技能（若无法使用天使果实就先使用它吧）。',
         '可随机遗忘1个旧武器或技能。'],
    [77, '10个碎片可以合成1件黑色凤凰装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。',
         '10个碎片可以合成1件黑色凤凰装备（顶级黑色套装）。黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。'],
    [78, '10个碎片可以合成1件黑色圣熊装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。',
         '10个碎片可以合成1件黑色圣熊装备（顶级黑色套装）。黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。'],
    [79, '打开后随机获得一种：6级宝石3%、5级宝石15%、蓝色碎片15%（5~10个）、征战令17%（1~2个）、金松果25%（300~500）、孵化点25%（100）；并额外获得黑色卡片×1。原版另有黑凤凰/黑圣熊碎片，离线版由黑色卡片承接。',
         '打开后随机获得一种：6级宝石3%、5级宝石15%、蓝色碎片15%（5~10个）、征战令17%（1~2个）、金松果25%（300~500）、孵化点25%（100）；并额外获得黑色卡片×1。'],
    [80, '打开后选择凤凰或圣熊：获得对应碎片1~2个，并额外获得100/200/400金松果。挑战塔（每20/50层1张）、无尽塔（每累计50层1张，周限10）、魔法袋、金宝箱与黑装融合都有几率获得。',
         '打开后选择凤凰或圣熊：碎片 1 个 70% / 2 个 30%，金松果 100（50%）/ 200（35%）/ 400（15%）。魔法袋必得 1 张，金宝箱与黑装融合有几率获得。'],
  ];
  function applyPropRemarkFixes() {
    const map = window.propMap;
    if (!map || typeof map.getValue !== 'function') return 0;
    const remarkAt = Array.isArray(map.fields) ? map.fields.indexOf('remark') : -1;
    let done = 0;
    for (const [id, from, to] of PROP_REMARK_FIXES) {
      const row = map.getValue(id);
      if (!row || !Array.isArray(row.source)) continue;
      const at = remarkAt >= 0 ? remarkAt : row.source.indexOf(from);
      // 已经是目标文案 = 重复执行（测试里会再调一次），安静跳过，不要刷 warn。
      if (at >= 0 && row.source[at] === to) continue;
      if (at < 0 || row.source[at] !== from) { console.warn('[gamedata] 道具说明未按预期匹配，跳过：' + id); continue; }
      row.source[at] = to;
      done++;
    }
    return done;
  }
  // 宝石说明是 7 行同模板：原版只写「橙装」，联机黑装也能镶；数值也说成「装备属性点」，
  // 实际加的是装备主属性。逐行改 `source`，与上面的道具说明修正同一出口。
  function applyGemRemarkFixes() {
    const map = window.propMap;
    if (!map || typeof map.getValue !== 'function') return 0;
    const remarkAt = Array.isArray(map.fields) ? map.fields.indexOf('remark') : -1;
    if (remarkAt < 0) return 0;
    let done = 0;
    for (let id = 101; id <= 107; id++) {
      const row = map.getValue(id);
      if (!row || !Array.isArray(row.source)) continue;
      const cur = String(row.source[remarkAt] || '');
      if (!cur.startsWith('镶嵌到橙装后')) continue;
      row.source[remarkAt] = cur.replace('镶嵌到橙装后', '镶嵌到橙色或黑色装备后').replace('提升装备属性点X%', '提升主属性X%');
      done++;
    }
    return done;
  }
  // 天梯商店的金杯兑换里，4 颗超级药丸的说明是 rankgoodsMap 自己的另一份副本
  // （字段 remark 在第 9 位，`getValue` 每次新建对象，所以必须写回 `source[9]`）。
  // 道具说明改成「属性丸在竞技场无效」之后，这份副本要跟着同步 —— 否则金杯商店的确认弹窗
  const PILL_PROP_IDS = [3, 4, 5, 7, 41, 42, 43, 44];
  function syncPillRankGoodsRemarks() {
    const goods = window.rankgoodsMap, props = window.propMap;
    if (!goods || !props || typeof goods.each !== 'function') return 0;
    const remarkAt = Array.isArray(goods.fields) ? goods.fields.indexOf('remark') : 9;
    let done = 0;
    goods.each((id, row) => {
      if (!row || !Array.isArray(row.source)) return;
      if (!PILL_PROP_IDS.includes(Number(row.goodsId))) return;
      const prop = props.getValue(Number(row.goodsId));
      const remark = prop && prop.remark;
      if (!remark || remarkAt < 0 || row.source[remarkAt] === remark) return;
      row.source[remarkAt] = remark;
      done++;
    });
    return done;
  }
  applyPropRemarkFixes();
  applyGemRemarkFixes();
  syncPillRankGoodsRemarks();

  // 武器/技能说明的唯一出口：升级三选一、详情页、图鉴、塔内货品都读 map 的 remark。
  // gamedict 是生成文件不能手改；修正集中在这里，数值必须与 sim.js 的公式同步。
  const WS_REMARK_FIXES = {
    weapon: {
      3: '增加3%闪避,每级增加3%闪避和7点伤害',
      8: '小平赠民族英雄的菜刀,降低对方10%力量,每级增加1%力量降低和3点伤害',
      10: '对手闪避增加20%,连续投出2次,每级增加再投1次的几率2%和5点伤害',
    },
    skill: {
      3: '提高速度点数,1级提高2点,每级提高1点',
      4: '提高生命点数,1级提高5点,每级提高8点',
      6: '受到致命伤害时保留1点生命,清除眩晕并立即行动,每场最多1次',
      8: '略过对手一回合,造成15-25点伤害,每级提高7点',
      9: '奋力一击,造成2倍伤害,真化后有几率造成3倍伤害,每级提高2%发动几率',
      11: '增加闪避率5%,每级提高2%,按原有闪避率计算',
      12: '造成（力量+速度×50%）x120%的伤害,每级提高15%',
      13: '生命不高于50%时,每次出手有35%几率召唤师父,每场最多1次,回复师父等级×4生命,下次攻击必中',
      18: '5-20点伤害,10%几率使对手4回合不能使用武器,每级提高4点伤害和4%成功率',
    },
  };
  function applyWsRemarkFixes() {
    let done = 0;
    for (const kind of ['weapon', 'skill']) {
      const map = window[kind === 'weapon' ? 'weaponsMap' : 'skillsMap'];
      if (!map || typeof map.getValue !== 'function') continue;
      const remarkAt = Array.isArray(map.fields) ? map.fields.indexOf('remark') : -1;
      if (remarkAt < 0) continue;
      for (const [id, text] of Object.entries(WS_REMARK_FIXES[kind])) {
        if (!text) continue;
        const row = map.getValue(id);
        if (!row || !Array.isArray(row.source) || row.source[remarkAt] === text) continue;
        row.source[remarkAt] = text;
        done++;
      }
    }
    return done;
  }
  applyWsRemarkFixes();
