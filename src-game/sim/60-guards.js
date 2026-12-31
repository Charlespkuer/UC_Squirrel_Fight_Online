  // 绝对防御每场能触发的次数由等级决定（唯一真值，`jueDuiChanceOf` 与面板/测试都读它）。
  function jueDuiMaxUsesOf(def) {
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[16]) || 1));
    return lv > 10 ? RULES.jueDuiTrueMaxUses : RULES.jueDuiFirstMaxUses;
  }
  // 1~10 级首次 20+0.5×(级−1)；11~15 级首次 24.5、第二次 5/10/15/20/24。到上限一律 0。
  function jueDuiChanceOf(def, count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[16]) || 1));
    if (n >= jueDuiMaxUsesOf(def)) return 0;
    const base = n === 0
      ? (lv <= 10 ? RULES.jueDuiFirstBase + RULES.jueDuiFirstStep * (lv - 1) : RULES.jueDuiTrueFirst)
      : Math.min(RULES.jueDuiTrueSecondMax, RULES.jueDuiTrueSecond + RULES.jueDuiTrueSecondStep * (Math.max(1, Math.min(5, lv - 10)) - 1));
    const boost = passiveSkillBoost(def, 16);
    const out = base * (1 + boost);
    if (!boost) return out;
    return Math.max(base, Math.min(out, n === 0 ? BOOSTED_FIRST_CAP : BOOSTED_AGAIN_CAP));
  }

  // 只算第 1/2 次；第 3 次起走 shellTailChanceOf 的一次性尾链。
  function shellChanceOf(def, count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n >= 2) return 0;
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[7]) || 1));
    if (lv <= 10 && n >= 1) return 0;
    let base;
    if (lv <= 10) {
      base = RULES.shellFirstBase + RULES.shellFirstStep * (lv - 1);
    } else {
      base = n === 0 ? RULES.shellTrueFirst : trueVal(7, lv);
    }
    const boost = passiveSkillBoost(def, 7);
    const out = base * (1 + boost);
    if (!boost) return out;
    return Math.max(base, Math.min(out, n === 0 ? BOOSTED_FIRST_CAP : BOOSTED_AGAIN_CAP));
  }

  // 真化尾链起点：第 3 次 = 真化 N% × shellTailDecay；普通 1~10 级不启用。
  function shellTailChanceOf(def) {
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[7]) || 1));
    if (lv <= 10) return 0;
    const base = trueVal(7, lv) * RULES.shellTailDecay;
    const boost = passiveSkillBoost(def, 7);
    const out = base * (1 + boost);
    if (!boost) return out;
    return Math.max(base, Math.min(out, BOOSTED_AGAIN_CAP));
  }

  // 龟甲术一次出手只判一次：多段攻击（螳螂大招 / 双击 / 单机口径的流星锤）沿用同一结果，
  // 否则每一段各掷一次会把首触 22.5% 抬到 50% 以上，并让 shellCount 一拍加多次。
  // 第 3 次起只掷一次，失败即结束。
  function shellDecide(def) {
    if (!def || !def.skills || !def.skills[7]) return null;
    if (Number(def.silence) > 0) return null;
    const n = Math.max(0, Math.floor(Number(def.shellCount) || 0));
    if (n >= 1 && Number(def.skills[7]) <= 10) return 'miss';
    if (n >= RULES.shellMaxUses) return 'miss';
    if (n >= 2) {
      if (!(def.shellTail > 0)) return 'miss';
      if (!chance(def.shellTail * 100)) { def.shellTail = 0; return 'miss'; }
      def.shellCount = n + 1;
      // 第三次之后每层都按同一个衰减率续触：无条件概率 30%、9%、2.7%…
      def.shellTail = RULES.shellTailDecay;
      return 'block';
    }
    if (!(def.shellCharges > 0) && !chance(shellChanceOf(def, n))) return 'miss';
    if (def.shellCharges > 0) def.shellCharges--;
    def.shellCount = n + 1;
    if (n === 1) def.shellTail = shellTailChanceOf(def) / 100;
    return 'block';
  }
