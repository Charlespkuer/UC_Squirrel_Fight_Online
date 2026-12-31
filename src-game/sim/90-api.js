  window.Sim = {
    simulate, rules: RULES,
    // 幻兽技能数值 / 触发几率的唯一出口（State 的牧场详情也读 GData 同一份）。
    petSkillValueOf: petValue, petSkillTriggerOf: petTrigger,
// 供 tools/test-combat-rules.cjs 直接校验出手权重（不用统计近似）
    actionWeights: { skill: skillWeight, weapon: weaponWeight },
    // 三个「有效属性」的唯一出口（供测试/调参直接核对：终乘类加成到底乘在哪一层）。
    effStatsOf: (c) => ({ power: effPower(c), agility: effAgility(c), speed: effSpeed(c) }),
    // 行动条速率（速度经 speedExp 压缩后的实际攒条速度），调平衡时按它核对出手比。
    actionRateOf: (c) => apRateOf(c),

    _applyRoundAuras: applyRoundAuras,
    repeatRateOf, skillUseCountOf,

    kindWeights,

    coreReduceOf, coreMaxStacks,

    jueDuiChanceOf, jueDuiMaxUsesOf, shellChanceOf, shellTailChanceOf, passiveSkillBoost,

    dmgReduce,
    // 敏捷减伤的唯一出口（面板 / 测试直接读，避免复制公式）。
    agilityDROf: (c) => agilityDR(c),
    // 闪避率的唯一出口（同样供测试/调参直接核对，不用统计近似）。
    dodgeChanceOf: (att, def) => dodgeChance(att, def),
    // 暴击率 / 暴击伤害的唯一出口（供测试直接核对 70% 上限与 1:1 溢出转化）。
    critChanceOf: (att) => critChance(att),
    critChanceVs: critChanceAgainst,
    critDmgBonusOf: (att) => critDmgBonus(att),
    critCap: RULES.critCap,

    lowHpTakenDamage,
    defenseCaps: { again: BOOSTED_AGAIN_CAP, first: BOOSTED_FIRST_CAP },
  };
