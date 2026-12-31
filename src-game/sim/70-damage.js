  function agilityDR(def) {
    if (def && (def.practice || def.npcType === 'wood')) return 0;
    // dmgReduce 会被工具用最小 fighter 直接调用（没有 baseStats / debuffs），此时按裸敏捷算。
    const a = (def && def.baseStats && def.debuffs) ? effAgility(def) : Math.max(0, Number(def && def.agility) || 0);
    const tier = Math.min(Math.floor(a / 10), RULES.agiDrSteps.length - 1);
    return RULES.agiDrSteps[tier];
  }
  function dmgReduce(def, dmg, opts) {
    opts = opts || {};
    let out = { dmg, guiJia: 0, jueDui: 0, rebound: 0 };
    const gearReduction = opts.action === 'weapon' ? effect(def, opts.weaponType === '投掷' ? 10 : 9) : opts.action === 'skill' ? effect(def, 11) : 0;
    out.dmg = Math.round(out.dmg * (1 - clamp(gearReduction, 0, 80) / 100));

    const jueDui = opts.counter ? 'miss' : (opts.jueDuiLock === undefined ? jueDuiDecide(def, opts.weaponType) : opts.jueDuiLock);
    if (jueDui === 'block') return jueDuiBlock(def, out.dmg, out);
    const shell = opts.shellLock === undefined ? shellDecide(def) : opts.shellLock;
    if (shell === 'block') {
      const pct = clamp(20 + 5 * (Math.min(def.skills[7], 10) - 1), 0, 100);
      out.guiJia = Math.round(out.dmg * pct / 100);
      out.dmg -= out.guiJia;
    }
    if (skill(def, 10)) {
      const pct = clamp((5 + (Math.min(skill(def, 10), 10) - 1)) * (1 + effect(def, 34) / 100), 0, 80);
      out.dmg = Math.round(out.dmg * (100 - pct) / 100);
    }
    const agiDr = agilityDR(def);
    if (agiDr > 0) out.dmg = Math.round(out.dmg * (1 - agiDr));
    if (def.mods && def.mods.takenMul) out.dmg = Math.round(out.dmg * (1 + Number(def.mods.takenMul)));
    if (def.mods && Number(def.mods.lowHpTakenMul)) {
      out.dmg = lowHpTakenDamage(def, out.dmg, Number(def.mods.lowHpTakenMul));
    }
    if (def.mech.includes('trialCore')) {

      const dr = coreReduceOf(def.mechState.coreStack || 0);
      if (dr > 0) out.dmg = Math.round(out.dmg * (1 - dr));
    }
    out.dmg = Math.max(1, out.dmg);
    return out;
  }
