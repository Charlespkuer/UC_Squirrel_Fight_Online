  function stageTargetLevel(stageId) {
    const type = Math.max(0, Math.min(STAGE_TYPES.length - 1, Math.floor((Number(stageId) - 1) / 6)));
    return STAGE_LEVEL_BAND[type][0] + stageStar(stageId) - 1;
  }
  const stagePlayerStat = (level) => STAGE_PLAYER_CURVE.statPer * level + STAGE_PLAYER_CURVE.statBase;
  const stagePlayerHp = (level) => STAGE_PLAYER_CURVE.hpPer * level + STAGE_PLAYER_CURVE.hpBase;
  function stageTypeScale(stageId) {
    const type = STAGE_TYPES[Math.max(0, Math.min(STAGE_TYPES.length - 1, Math.floor((Number(stageId) - 1) / 6)))];
    return (type && STAGE_TYPE_SCALE[type.anim]) || 1;
  }
  const stageRoleIndex = (npcIndex) => Math.max(1, Math.min(3, Math.round(Number(npcIndex) || 1))) - 1;
  /** 超级大关只有一个敌人，按「大侠」档位算血/三维（普通关按 1/2/3 号位）。 */
  const stageRoleOf = (stageId, npcIndex) => isSuperStage(stageId) ? 2 : stageRoleIndex(npcIndex);

  // 只影响常驻挑战，塔内的敌人由各自的战斗规则构建。
  const CHALLENGE_DAILY_STAT_STEP = 0.10;
  function challengeDailyMul(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    return 1 + CHALLENGE_DAILY_STAT_STEP * n;
  }
  /** 把乘区套到一项数值上（至少 1，四舍五入）。 */
  function challengeDailyScale(value, count) {
    return Math.max(1, Math.round((Number(value) || 0) * challengeDailyMul(count)));
  }
  /** 关卡模式（常驻挑战）的敌人对象：三维走 stageNpcStats，血走 npc.hp（npcOf 已填攻略表），
   *  最后统一套上「当日重复惩罚」乘区。两个 UI（classic-ui / 遗留 ui.js）共用这一份，
   *  避免两边算法漂移。 */
  function stageFoe(npc, stageId, anim, dailyCount) {
    const st = stageNpcStats(npc);
    const n = Math.max(0, Math.floor(Number(dailyCount) || 0));
    /* 超级三侠（19~36 关）= 原版 `loadPlayer` 的 `chooseWz` 4/5/6，本来走
     * `Mantis_boss.swf` / `Crane_boss.swf` / `Panda_boss.swf`。参考资料里这三个
     * 外部 SWF 全是 404（viewer 里只有 Panda3 的占位副本），所以没有原版变异战斗
     * 图集可挂；把 `mutant` 传给播放器，由 `Engine` 按经典精英立绘的配色做换色皮。
     * 普通三侠不带这个标记，继续用原版 `tl/xh/xm` 图集与动作。 */
    const mutant = isSuperStage(stageId);
    return {
      name: npc && npc.name, level: stageTargetLevel(stageId) + 5,
      power: challengeDailyScale(st.power, n),
      agility: challengeDailyScale(st.agility, n),
      speed: challengeDailyScale(st.speed, n),
      hp: challengeDailyScale(npc && npc.hp, n),
      weapons: [],
      skills: String((npc && npc.skills) || '').split('|').filter(Boolean)
        .map((s) => { const q = s.split(':'); return { id: +q[0], level: +q[1] }; }),
      npcType: anim,
      mutant: mutant,
    };
  }

  const STAGE_HP_MUL = 1.18;
  /* 「常驻三侠」额外增强：1~18 关的徒弟先上阵等于多一条命，这里把普通关的
   * 三侠三维/血量再抬 12%，超级大关（19~36 变异三侠）不受这条影响。 */
  const STAGE_REGULAR_MUL = 1.06;
  const stageRegularMul = (stageId) => isSuperStage(stageId) ? 1 : STAGE_REGULAR_MUL;
