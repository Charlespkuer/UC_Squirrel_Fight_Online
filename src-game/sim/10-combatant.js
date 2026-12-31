  function makeCombatant(f, side) {
    const stat = (value, fallback) => Number.isFinite(Number(value)) ? Math.max(1, Number(value)) : fallback;
    const skills = {};
    for (let s of f.skills || []) {
      if (typeof s === 'string') { const p = s.split(/[:,]/); s = { id: +p[0], level: +(p[1] || 1) }; }
      if (s && Number.isFinite(Number(s.id))) skills[Number(s.id)] = clamp(stat(s.level, 1), 1, 15);
    }
    const weapons = (f.weapons || []).map((w) => {
      if (typeof w === 'string') { const p = w.split(/[:,]/); w = { id: +p[0], level: +(p[1] || 1) }; }
      const base = weaponsMap.getValue(w.id);
      if (!base) return null;
      w = Object.assign({}, w, { id: Number(w.id), level: clamp(stat(w.level, 1), 1, 15) });
      let lo = w.harmLo, hi = w.harmHi;
      if (lo == null) {
        const [bLo, bHi] = base.harm.split('-').map(Number);
        let add = 0;
        if (w.level <= 10) add = parseInt(base.harmAdd) * (w.level - 1);
        else { add = parseInt(base.harmAdd) * 9; const ex = base.harmAdd1.split('|').map(Number); for (let i = 0; i < w.level - 10 && i < ex.length; i++) add += ex[i]; }
        lo = bLo + add; hi = bHi + add;
      }
      return { id: w.id, level: w.level, name: base.name, type: base.type, lo, hi };
    }).filter(Boolean);
// 关卡连战会带一个「入场血量比例」进来：hp 是当前血量，maxHp 才是上限。
    const fullHp = stat(f.maxHp != null ? f.maxHp : f.hp, 1);
    const mech = Array.isArray(f.mech) ? f.mech.slice() : (f.mech ? [f.mech] : []);
    // ⚠ `mods` 里的 `deathSaves` 必须拷一份：sim 会 `shift()` 掉免死条目，
    const mods = f.mods && typeof f.mods === 'object' ? cloneModsForBattle(f.mods) : null;

    const pets = normalizePetTeam(f.pets);
    let petRagePct = 0, petDodgeHeal = 0;
    for (const p of pets) {
      const rule = petRule(p.skillId);
      if (!rule) continue;
      if (rule.kind === 'rage') petRagePct = Math.max(petRagePct, petValue(p.skillId, p.level));
      else if (rule.kind === 'dodgeHeal') petDodgeHeal += petValue(p.skillId, p.level);
    }
    return {
      side, name: f.name, level: stat(f.level, 1), npcType: f.npcType || null,

      xhSkillMul: Number.isFinite(Number(f.xhSkillMul)) ? Math.max(0.1, Math.min(1.5, Number(f.xhSkillMul))) : 1,
      xhEarlyMul: Number.isFinite(Number(f.xhEarlyMul)) ? Math.max(1, Math.min(1.3, Number(f.xhEarlyMul))) : null,
      power: stat(f.power, 1), agility: stat(f.agility, 1), speed: stat(f.speed, 1),
      maxHp: fullHp, hp: Math.max(1, Math.min(stat(f.hp, 1), fullHp)),
      weapons, skills, usedWeapons: {}, weaponUseCount: {}, usedSkills: {},
      skillUseCount: {}, lastWeaponId: null, lastSkillId: null,
      // 完整技能表的稳定顺序（skills 是「id → 等级」的对象，不是数组！）。

      skillOrder: (function () {
        const own = Array.isArray(f.castable) ? f.castable.map(Number) : Object.keys(skills).map(Number);
        const usable = own.filter((id) => ACTIVE_SKILLS.includes(id) && skills[id]);
        return (usable.length ? usable : ACTIVE_SKILLS.filter((id) => skills[id] || usable.length === 0)).sort((a, b) => a - b);
      })(),
      patternSkillIdx: 0,

      turnId: 0, lastTurnId: -1, turnSkills: {},

      skillCd: {},
      effects: f.effects || {}, masterLevel: Math.max(0, Number(f.masterLevel) || 0),
      heroTrueBase: !!f.heroTrueBase,
      baseStats: Object.fromEntries(['power', 'agility', 'speed'].map((key) => [key, stat(f.baseStats == null ? undefined : f.baseStats[key], stat(f[key], 1))])),
      ap: 0, restNext: false, pendingWeapon: null, stun: 0, silence: 0, disarm: 0, shellCharges: 0,
      mustHitNext: !!(mods && mods.mustHitFirst), stripTurns: 0, stripPending: 0, usedFakeDie: false, usedMaster: false, shellCount: 0, shellTail: 0, usedCosmos: false, jueDuiCount: 0,

      healMul: Number.isFinite(Number(f.healMul)) && Number(f.healMul) >= 0 ? Number(f.healMul) : 1,

      pets, petRagePct, petDodgeHeal, petUsed: {},

      petSkillUsed: {},
      petWeakPct: 0, petDotPlus: false, petHealCut: false, petNextCrit: false,
      petSealWeapons: {}, petSealSkills: {},

      petAfterFakeDie: false,
      healMulBase: Number.isFinite(Number(f.healMul)) && Number(f.healMul) >= 0 ? Number(f.healMul) : 1,

      skillBoost: f.skillBoost && typeof f.skillBoost === 'object' ? Object.assign({}, f.skillBoost) : {},
      usedUlt: false, acted: false, usedFreeSkill: false,
      swordDodge: 0, meteorDodge: 0, debuffs: { power: 0, agility: 0, speed: 0 },
      dot: null,
      buffFlat: { power: 0, agility: 0, speed: 0 },
      mech, mods,
      // 首领身份要带进战斗体：狼牙棒被闪避仍挂 DOT 只对狼王开放（`campaign_wolf`）。
      campaign: f.campaign && typeof f.campaign === 'object' ? Object.assign({}, f.campaign) : null,

      practice: !!f.practice,
      practiceRounds: Math.max(0, Math.floor(Number(f.practiceRounds) || 0)),

      practiceHealPending: 0,

      mechParams: f.mechParams && typeof f.mechParams === 'object' ? f.mechParams : null,
      pattern: Array.isArray(f.pattern) && f.pattern.length ? f.pattern.slice() : null,
      patternStep: 0,
      mechState: { basePower: stat(f.power, 1), berserk: false, core: false, coreStack: 0, bfStep: 0, erode: 0 },
      shell: Math.round(fullHp * ((mech.includes('shell') ? 0.30 : 0) + (mods && mods.shellPct || 0))),
      pendingNote: null,
    };
  }
