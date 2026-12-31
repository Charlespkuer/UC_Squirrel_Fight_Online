  function pickWeapon(att, pool) {
    return pickWeighted(pool && pool.length ? pool : att.weapons, (w) => weaponWeight(att, w));
  }


  function dodgeChance(att, def) {
    // 练功木桩不闪避：原版 `Stakes.beAttack()` 只有 `reduceBlood(currentRound.harm)`，
    // 这里从唯一的闪避出口挡住，武器/技能/幻兽的所有闪避判定一起生效。
    if (def && (def.practice || def.npcType === 'wood')) return 0;
    if (att.mods && (att.mods.mustHitAll || att.mods.firstStrikeAll)) return 0;
    const wMust = att.mustHitNext;
    if (wMust) return 0;
    let d = 9 + 36 * effAgility(def) / (effAgility(def) + effAgility(att) + 20);
    const shift = skill(def, 11)
      ? (5 + 2 * (Math.min(skill(def, 11), 10) - 1) + trueVal(11, skill(def, 11))) * (1 + effect(def, 35) / 100)
      : 0;
    d *= 1 + (shift + def.swordDodge + def.meteorDodge) / 100;
    if (def.mods && def.mods.dodgeBonus) d += Number(def.mods.dodgeBonus);
    if (def.mods && def.mods.dodgeMul) d *= 1 + Number(def.mods.dodgeMul);
    return clamp(d, 0, RULES.dodgeCap);
  }
