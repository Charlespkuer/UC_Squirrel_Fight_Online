  /* 绝对防御一次出手只判一次：多段攻击（西瓜刀/螳螂双击/镰刀舞）整段挡或整段不挡，
   * 由出手方在循环外判好、经 opts.jueDuiLock 传给每一段。返回 'block'|'miss'|null，
   * 整段挡下 jueDuiCount 只 +1；投掷类不适用（见下）。 */
  function jueDuiDecide(def, weaponType) {
    if (!def || !def.skills || !def.skills[16]) return null;
    if (Number(def.silence) > 0) return null;
    // 投掷类攻击完全不触发绝对防御：不挡、不反弹、也不推高降权计数。
    if (weaponType === '投掷') return null;
    if (!chance(jueDuiChanceOf(def, def.jueDuiCount || 0))) return 'miss';
    def.jueDuiCount = Math.max(0, Math.floor(Number(def.jueDuiCount) || 0)) + 1;
    return 'block';
  }
  /** 挡下：伤害归零，按 40%+4%/级+真化加成+词条 47 反弹给出击方。 */
  function jueDuiBlock(def, dmg, out) {
    const pct = 40 + 4 * (Math.min(def.skills[16], 10) - 1) + trueVal(16, def.skills[16]) +
      Math.max(0, Number(effect(def, 47)) || 0);
    out.jueDui = dmg;
    out.rebound = Math.round(dmg * pct / 100);
    out.dmg = 0;
    return out;
  }
