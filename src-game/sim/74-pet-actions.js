  function battlePetRageActive(S, c) {
    return !!(c && Number(c.petRagePct) > 0 && c.hp > 0 && c.hp < 200);
  }
  function battleQueueFakeDiePets(S, c) {
    if (!c || c.hp <= 0 || c.petAfterFakeDie) return;
    for (const p of c.pets || []) {
      if (c.petUsed[p.slot]) continue;
      const rule = petRule(p.skillId);
      if (rule && rule.onFakeDie) { c.petAfterFakeDie = true; return; }
    }
  }
  function battlePetSkillName(S, id) {
    const info = window.GData && GData.PET_SKILLS && GData.PET_SKILLS[Number(id)];
    return (info && info.name) || '幻兽技能';
  }
  function battlePetSealCandidates(S, target) {
    const out = [];
    // 本局已经出手过的武技不进封印池：封了也不会再被选中，等于白封。
    const usedWeapon = (id) => !!(target.usedWeapons && target.usedWeapons[id]) ||
      (target.weaponUseCount && Number(target.weaponUseCount[id]) > 0);
    const usedSkill = (id) => !!(target.usedSkills && target.usedSkills[id]) ||
      (target.skillUseCount && Number(target.skillUseCount[id]) > 0);
    for (const w of target.weapons || []) {
      if (!w || target.petSealWeapons[w.id] || usedWeapon(w.id)) continue;
      out.push({ kind: 'weapon', id: Number(w.id), name: String(w.name || ('武器' + w.id)) });
    }

    const usableSkills = new Set((target.skillOrder || []).map(Number));
    for (const id of Object.keys(target.skills || {})) {
      const sid = Number(id);
      if (!sid || target.petSealSkills[sid] || usedSkill(sid)) continue;
      if (usableSkills.size && !usableSkills.has(sid)) continue;
      let name = '技能' + sid;
      try { const d = skillsMap.getValue(sid); if (d && d.name) name = d.name; } catch (e) {}
      out.push({ kind: 'skill', id: sid, name });
    }
    return out;
  }
  function battlePetDirectDamage(S, att, def, amount, r) {
    const { practice, queueImmediate, practiceHurt, queueFakeDiePets } = S;
    let dmg = Math.max(0, Math.round(Number(amount) || 0));
    if (!def || def.hp <= 0 || dmg <= 0) { r.dmg = 0; return 0; }
    if (def.practice) {
      dmg = practiceHurt(def, dmg);
    } else if (def.hp - dmg <= 0 && def.skills && def.skills[6] && def.silence <= 0 && !def.usedFakeDie) {
      def.usedFakeDie = true;
      dmg = Math.max(0, def.hp - 1);
      def.hp = 1;
      def.stun = 0;
      r.fakeDie = true;
      r.fakeDieSide = def.side;
      queueFakeDiePets(def);
      queueImmediate({ actor: def, reason: 'fakeDie' });
    } else {
      def.hp = Math.max(0, def.hp - dmg);
      if (def.hp <= 0) tryDeathSave(def, r);
    }
    r.dmg = (r.dmg || 0) + dmg;
    return dmg;
  }
  function battlePetHeal(S, att, amount, r) {
    if (!att || att.hp <= 0) return 0;
    const heal = Math.min(att.maxHp - att.hp, healOf(att, amount));
    if (heal > 0) att.hp += heal;
    r.healSelf = (r.healSelf || 0) + heal;
    return heal;
  }
  function battlePetOnDodge(S, def, r) {
    if (!def || !(def.petDodgeHeal > 0) || def.hp <= 0 || def.hp >= def.maxHp) return 0;
    const heal = Math.min(def.maxHp - def.hp, healOf(def, def.petDodgeHeal));
    if (heal > 0) {
      def.hp += heal;
      r.dodgeHeal = (r.dodgeHeal || 0) + heal;
      r.dodgeHealPet = '凌波微步';
    }
    return heal;
  }
  function battleMarkDodge(S, r, def) {
    const { petOnDodge } = S;
    r.dodge = true;
    petOnDodge(def, r);
  }
  function battlePetCleanse(S, c, r) {
    const { petCleanse } = S;
    if (!c) return false;
    const had = !!(c.debuffs.power || c.debuffs.agility || c.debuffs.speed || c.dot ||
      c.stun > 0 || c.silence > 0 || c.disarm > 0 || c.stripTurns > 0 || c.stripPending > 0 ||
      c.petWeakPct > 0 || c.petDotPlus || c.petHealCut ||
      Object.keys(c.petSealWeapons || {}).length || Object.keys(c.petSealSkills || {}).length);
    c.debuffs.power = 0; c.debuffs.agility = 0; c.debuffs.speed = 0;
    c.dot = null; c.stun = 0; c.silence = 0; c.disarm = 0; c.stripTurns = 0; c.stripPending = 0;
    c.petWeakPct = 0; c.petDotPlus = false;
    c.petSealWeapons = {}; c.petSealSkills = {};
    if (c.petHealCut) { c.healMul = Math.min(c.healMulBase, c.healMul * 2); c.petHealCut = false; }
    if (had) r.petCleanse = true;
    return had;
  }
  function battlePetDotRounds(S, target, rounds) {
    return Math.max(1, Number(rounds) || 1) + (target && target.petDotPlus ? 1 : 0);
  }
  function battlePetRoundBase(S, actor, pet, rule) {
    const { petSkillName } = S;
    return {
      attacker: actor.side, action: 'pet', isRound: 0,
      petId: pet.id, petSlot: pet.slot, petName: pet.name, petGrade: pet.grade, petLevel: pet.level,
      petSkillId: pet.skillId, petSkillName: petSkillName(pet.skillId), petKind: rule.kind,
      noteText: pet.name + '·' + petSkillName(pet.skillId), noteSide: actor.side,
      attackPetIds: String(pet.id),
    };
  }
  function battlePetAssist(S, actor, target, pushRound) {
    const {
      rounds, petSealCandidates, petDirectDamage, petCleanse, petDotRounds, petRoundBase,
      petAssist, flushPetReactions,
    } = S;
    if (!actor || !target || !actor.pets.length || actor.hp <= 0 || target.hp <= 0) return false;
    const ready = [];
    for (const pet of actor.pets) {
      if (actor.petUsed[pet.slot]) continue;
      const rule = petRule(pet.skillId);
      if (!rule || !rule.onAction) continue;
      if (rule.duplicateOnce && actor.petSkillUsed[pet.skillId]) continue;
      if (rule.hpBelow && actor.hp >= actor.maxHp * rule.hpBelow) continue;
      const value = petValue(pet.skillId, pet.level);
      if (rule.kind === 'healCut' && (target.petHealCut || target.healMul <= 0)) continue;
      if (rule.kind === 'weak' && target.petWeakPct >= value) continue;
      if (rule.kind === 'seal' && !petSealCandidates(target).length) continue;
      if (rule.kind === 'petPoison' && target.petPoison) continue;
      if (rule.kind === 'nextCrit' && actor.petNextCrit) continue;
      if (rule.kind === 'dotPlus' && target.petDotPlus) continue;
      if (rule.kind === 'cleanse' && !(actor.debuffs.power || actor.debuffs.agility || actor.debuffs.speed ||
        actor.dot || actor.stun > 0 || actor.silence > 0 || actor.disarm > 0 || actor.stripTurns > 0 ||
        actor.petWeakPct > 0 || actor.petDotPlus || actor.petHealCut ||
        Object.keys(actor.petSealWeapons || {}).length || Object.keys(actor.petSealSkills || {}).length)) continue;
      if (!chance(petTrigger(pet.skillId, pet.level))) continue;
      ready.push({ pet, rule, value });
    }
    if (!ready.length) return false;
    const chosen = ready.length === 1 ? ready[0] : ready[Math.floor(Math.random() * ready.length)];
    const { pet, rule, value } = chosen;
    actor.petUsed[pet.slot] = true;
    if (rule.duplicateOnce) actor.petSkillUsed[pet.skillId] = true;
    const r = petRoundBase(actor, pet, rule);
    if (rule.kind === 'damage') {
      petDirectDamage(actor, target, value, r);
    } else if (rule.kind === 'healCut') {
      target.petHealCut = true;
      target.healMul = Math.max(0, target.healMul * 0.5);
      r.petHealCut = 1;
    } else if (rule.kind === 'weak') {
      target.petWeakPct = Math.max(target.petWeakPct, value);
      r.petWeakPct = target.petWeakPct;
    } else if (rule.kind === 'seal') {
      const pick = pickOne(petSealCandidates(target));
      if (pick.kind === 'weapon') {
        target.petSealWeapons[pick.id] = true;
        if (target.pendingWeapon && Number(target.pendingWeapon.id) === pick.id) target.pendingWeapon = null;
      } else {
        target.petSealSkills[pick.id] = true;
      }
      r.petSeal = pick;
    } else if (rule.kind === 'nextCrit') {
      actor.petNextCrit = true;
      r.petNextCrit = true;
    } else if (rule.kind === 'cleanse') {
      petCleanse(actor, r);
    } else if (rule.kind === 'petPoison') {
      // 与武器流血分开计时，净化只移除普通持续伤害。
      target.petPoison = { dmg: value, rounds: petDotRounds(target, 4) };
      r.petPoison = value;
    } else if (rule.kind === 'dotPlus') {
      if (target.petPoison) target.petPoison.rounds++;
      target.petDotPlus = true;
      r.petDotPlus = true;
      if (target.dot) target.dot.rounds = Math.max(target.dot.rounds, petDotRounds(target, target.dot.rounds));
      if (target.stun > 0) target.stun += 1;
      if (target.silence > 0) target.silence += 1;
      if (target.disarm > 0) target.disarm += 1;
      if (target.stripTurns > 0) target.stripTurns += 1;
      if (target.stripPending > 0) target.stripPending += 1;
    }
    pushRound(r);
    // 这一下把对手打进装死时，先让对手的逆向推倒/回光术结算完；主行动已经挂起，
    // 等装死方自己行动完再由 resumeTurn 补（见 petAssist 之后的入队）。
    if (target.petAfterFakeDie) flushPetReactions(target, actor, pushRound);
    return true;
  }
  // 装死之后补发逆向推倒 / 回光术；同一技能一场只结算一次，按队伍顺序取第一只。
  function battleFlushPetReactions(S, owner, foe, pushRound) {
    const { petDirectDamage, petHeal, petRoundBase } = S;
    if (!owner || !owner.petAfterFakeDie || owner.hp <= 0) return false;
    owner.petAfterFakeDie = false;
    for (const pet of owner.pets) {
      if (owner.petUsed[pet.slot]) continue;
      const rule = petRule(pet.skillId);
      if (!rule || !rule.onFakeDie) continue;
      if (owner.petSkillUsed[pet.skillId]) continue;
      owner.petUsed[pet.slot] = true;
      owner.petSkillUsed[pet.skillId] = true;
      const r = petRoundBase(owner, pet, rule);
      const value = petValue(pet.skillId, pet.level);
      if (rule.kind === 'damage') petDirectDamage(owner, foe, value, r);
      else if (rule.kind === 'healPct') petHeal(owner, owner.maxHp * value / 100, r);
      pushRound(r);
      if (owner.hp <= 0 || foe.hp <= 0) return true;
    }
    return false;
  }
