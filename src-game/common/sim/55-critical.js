  function critChance(att) {
    return clamp(rawCritChance(att), 0, RULES.critCap);
  }

  /* 秘技通神的被动加成值：只认 skillBoost['技能ID']（不读 effects——键位属于装备词条/武器槽）。
   * 绝对防御/龟甲术不进出手池，所以触发判定处必须在这里单独乘一次；
   * C33 抽中小宇宙爆发不走这里（见 mods.cosmosFirst）。 */
  function passiveSkillBoost(f, id) {
    if (!f) return 0;
    const v = Number(f.skillBoost && f.skillBoost[id]);
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  }
  const BOOSTED_AGAIN_CAP = 45;
  const BOOSTED_FIRST_CAP = 90;
  // 熔核减伤层数上限 = 封顶 / 每层。
  function coreMaxStacks() {
    const per = Math.max(0.01, Number(RULES.coreReducePerRound) || 0.10);
    return Math.max(1, Math.round((Number(RULES.coreReduceCap) || 0.70) / per));
  }
  // 熔核减伤 = min(回合数 × 10%, 70%)，纯函数供测试核对曲线。
  function coreReduceOf(count) {
    const per = Math.max(0, Number(RULES.coreReducePerRound) || 0);
    const cap = Math.max(0, Number(RULES.coreReduceCap) || 0);
    const n = Math.max(0, Math.min(coreMaxStacks(), Math.floor(Number(count) || 0)));
    return Math.round(Math.min(cap, n * per) * 100) / 100;
  }
