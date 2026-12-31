  /** 被动 1~5：1~10 级按原表每级增长；11~15 级按原表“再提高 N”逐真级累加。
   *  1 级的值按原版数值表（用户 2026-10 提供的图像）取：风驰 2、身强 5；
   *  其余 2~10 级按 propertyAdd 递增（风驰 +1、身强 +8）。 */
  function passiveBonus(id, level) {
    id = Number(id);
    const lv = Math.max(1, Math.min(15, Number(level) || 1));
    const baseLv = Math.min(lv, 10);
    const extra = trueSkillValue(id, lv);
    if (id === 1 || id === 2) return 2 * baseLv + extra;
    if (id === 3) return 2 + 1 * (baseLv - 1) + extra;
    if (id === 4) return 5 + 8 * (baseLv - 1) + extra;
    if (id === 5) return 10 + 2 * (baseLv - 1) + extra;
    return 0;
  }
  function initialStats() {
    // 资料确定总量与生命区间，随机分配权重未留存；采用等概率分配。
    const hpPoints = 6 + Math.floor(Math.random() * 5);
    const stats = { power: 3, agility: 3, speed: 3, maxHp: hpPoints * 5 };
    for (let i = 0; i < 22 - hpPoints - 9; i++) stats[['power', 'agility', 'speed'][Math.floor(Math.random() * 3)]]++;
    return stats;
  }

  // 关卡类型（1-6 螳螂, 7-12 仙鹤, 13-18 熊猫；19-24/25-30/31-36 = 超级螳螂/仙鹤/熊猫，
  // 每类 6 星。超级大关照原版 `showhardWin`：每关只有 **1 个敌人**、经验 100 起，不再是三连战。）
  const STAGE_TYPES = [
    { name: '螳螂', desc: '身手敏捷，攻击速度快，当生命过低时会有惊人的爆发力', recommend: '建议10-15级玩家挑战', anim: 'tl', sheets: ['tl', 'tl_effect'], gate: 1, enemies: 3 },
    { name: '仙鹤', desc: '动作优雅，柔中带刚，前期凶猛但不擅长持久战', recommend: '建议15-20级玩家挑战', anim: 'xh', sheets: ['xh1', 'xh2', 'xh_effect1', 'xh_effect2'], gate: 2, enemies: 3 },
    { name: '熊猫', desc: '憨厚可爱，擅长在对手进攻时抓住破绽进行反击', recommend: '建议20-25级玩家挑战', anim: 'xm', sheets: ['xm1', 'xm2', 'xm_effect'], gate: 3, enemies: 3 },
    { name: '超级螳螂', desc: '超级螳螂！不要怕，没准儿能打过。', recommend: '建议30-35级玩家挑战', anim: 'tl', sheets: ['tl', 'tl_effect'], gate: 4, enemies: 1, super: true },
    { name: '超级仙鹤', desc: '超级仙鹤！你觉得够强大就来试试吧。', recommend: '建议35-40级玩家挑战', anim: 'xh', sheets: ['xh1', 'xh2', 'xh_effect1', 'xh_effect2'], gate: 5, enemies: 1, super: true },
    { name: '超级熊猫', desc: '超级熊猫！能打过就说明你已经是神鼠了！', recommend: '建议40级以上玩家挑战', anim: 'xm', sheets: ['xm1', 'xm2', 'xm_effect'], gate: 6, enemies: 1, super: true },
  ];
  function stageTypeOf(stageId) { return STAGE_TYPES[Math.max(0, Math.min(STAGE_TYPES.length - 1, Math.floor((stageId - 1) / 6)))]; }
  function stageStar(stageId) { return ((stageId - 1) % 6) + 1; }
  /** 这一关有几个敌人：普通大关 3 个，超级大关 1 个（原版 `showhardWin` 的两种文案）。 */
  function stageEnemyCount(stageId) { const t = stageTypeOf(stageId); return t && t.enemies ? t.enemies : 3; }
  function isSuperStage(stageId) { return !!(stageTypeOf(stageId) && stageTypeOf(stageId).super); }
