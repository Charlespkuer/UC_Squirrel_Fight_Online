  function effSpeed(c) {
    let v = statOf(c, 'speed') * (1 - c.debuffs.speed / 100) + c.buffFlat.speed;
    const m = c.mods && Number(c.mods.lowHpSpeedMul) || 0;
    if (m > 0 && lowHpActive(c)) v *= 1 + m;
    return Math.max(1, Math.round(v));
  }
  // 行动条速率的唯一出口：面板速度先做幂律压缩再进 AP 累积（speedExp 见 RULES）。
  // 不改 effSpeed 本身：技能 / 面板 / 降速度词条仍按真实速度值结算。
  function apRateOf(c) {
    const s = (c && c.baseStats && c.debuffs) ? effSpeed(c) : Math.max(1, Number(c && c.speed) || 1);
    return RULES.apBase * Math.pow(s / RULES.apBase, RULES.speedExp);
  }
  function effect(c, id) { return stripped(c) ? 0 : Math.max(0, Number(c.effects[id]) || 0); }
  const trueVal = (id, level) => (window.GData && GData.trueSkillValue ? GData.trueSkillValue(id, level) : 0);
  const trueW = (w, key) => (window.GData && GData.trueWeaponBonus ? GData.trueWeaponBonus(w, key) : 0);

  const trueBaseMul = (level) => {
    const lv = Math.max(1, Math.min(15, Math.floor(Number(level) || 1)));
    return lv >= 15 ? 1.5 : lv >= 11 ? 1.2 : 1;
  };
  const heroBaseMul = (att, level) => att && att.heroTrueBase ? trueBaseMul(level) : 1;
  // 勇者真化白值：武技 真1~真4 ×1.2、真5 ×1.5；野球拳（12）不吃这档倍率，真1~真5 都按原白值。
  const HERO_TRUE_BASE_SKIP_SKILLS = new Set([12]);
  function skill(c, id) { return c.silence > 0 && id > 4 ? 0 : c.skills[id] || 0; }

  function weaponEffect(w, base, perLevel) {
    return base + perLevel * (Math.min(w.level, 10) - 1);
  }


  function rawCritChance(att) {
    let c = 5;
    if (skill(att, 9)) c += 2 * Math.min(10, skill(att, 9));
    if (att.mods && att.mods.critBonus) c += Number(att.mods.critBonus);
    return c;
  }

  function critOverflow(att) {
    return Math.max(0, rawCritChance(att) - RULES.critCap);
  }
  function critChanceAgainst(att, def) {
    const antiCrit = def && def.skills ? trueVal(10, def.skills[10]) : 0;
    return clamp(Math.max(0, critChance(att) - antiCrit), 0, RULES.critCap);
  }
  function critDmgBonus(att) {
    const base = (att.mods && Number(att.mods.critDmgBonus) || 0) / 100;

    return base + critOverflow(att) / 100;
  }
