  function skillWeight(att, id) {

    if (ONLINE_COMBAT && skillUseCountOf(att, id) >= 1) return 0;
    let w = att.usedSkills[id] ? repeatRateOf(id, skillUseCountOf(att, id)) : UNUSED_WEIGHT;

    const boost = Number(att.skillBoost && att.skillBoost[id]) || 0;
    if (boost > 0) w *= 1 + boost;
    return w;
  }

  function weaponWeight(att, w) {
    const id = w && typeof w === 'object' ? w.id : w;
    const weapon = w && typeof w === 'object'
      ? w
      : ((att.weapons || []).find((x) => Number(x.id) === Number(id)) || null);
    const used = !!(att.usedWeapons && att.usedWeapons[id]);
    const count = att.weaponUseCount && att.weaponUseCount[id] != null
      ? Math.max(0, Math.floor(Number(att.weaponUseCount[id]) || 0))
      : (used ? 1 : 0);
    const specialThrowRepeat = Number(id) === 7 || Number(id) === 10;
    if (ONLINE_COMBAT) {

      const maxUses = DOUBLE_THROW_IDS.has(Number(id)) ? 2 : 1;
      if (count >= maxUses) return 0;
    }
    if (weapon && weapon.type === '投掷' && !specialThrowRepeat) {
      return count < 2 ? UNUSED_WEIGHT : RULES.repeatWeapon;
    }
    return used ? RULES.repeatWeapon : UNUSED_WEIGHT;
  }
