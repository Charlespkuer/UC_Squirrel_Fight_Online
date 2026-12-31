  function battleNpcUlt(S, att, def) {
    const { pushRound, applyDamage, markDodge } = S;
    const r = { attacker: att.side, action: 'skill', npcSkill: true, ult: true };
    if (att.npcType === 'tl') {
      r.ultName = '疾风镰刀舞'; r.multiHit = 4;
      if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }

      const jueDuiLock = jueDuiDecide(def, undefined);
      const shellLock = jueDuiLock === 'block' ? 'miss' : shellDecide(def);
      let total = 0;
      for (let i = 0; i < 4; i++) {
        const rr = { dmg: 0 };
        applyDamage(att, def, Math.round(effPower(att) * 0.6), rr, { action: 'skill', jueDuiLock: jueDuiLock, shellLock: shellLock });
        total += rr.dmg;
        if (rr.jueDui) r.jueDui = true;
        if (rr.reboundHurt) { r.reboundHurt = (r.reboundHurt || 0) + rr.reboundHurt; r.jueDui = true; }
        if (rr.thornsDmg) r.thornsDmg = (r.thornsDmg || 0) + rr.thornsDmg;
        if (rr.shellAbsorb) r.shellAbsorb = (r.shellAbsorb || 0) + rr.shellAbsorb;
        if (rr.lifesteal) r.lifesteal = (r.lifesteal || 0) + rr.lifesteal;
        if (rr.guiJia) r.guiJia = rr.guiJia;
        if (rr.fakeDie) inheritFakeDie(r, rr);
        if (rr.fakeDie || def.hp <= 0 || att.hp <= 0) break;
      }
      r.dmg = total; pushRound(r); return;
    }
    if (att.npcType === 'xh') {
      r.ultName = '仙鹤展翅';

      const raw = Math.round((effPower(att) + effSpeed(att) * RULES.xhSpeedShare) * 1.35);
      if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }
      applyDamage(att, def, raw, r, { action: 'skill' });
      pushRound(r); return;
    }
    r.ultName = '熊掌震地';
    const raw = Math.round(effPower(att) * 2.2);
    if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }
    applyDamage(att, def, raw, r, { action: 'skill' });
    if (def.hp > 0 && !r.fakeDie) { def.stun = Math.max(def.stun, 1); r.stunApplied = true; }
    pushRound(r);
  }
  function battleNpcMechTurnStart(S, att, def) {
    const { freezeIfHit, pushRound, practiceHurt } = S;
    if (att.mech.includes('berserk') && !att.mechState.berserk && att.hp > 0 && att.hp < att.maxHp * 0.5) {
      att.mechState.berserk = true;
      att.buffFlat.power += att.power;
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '血性狂暴';
    }
    // 寒冰禁锢要等这一拍真的命中才落（见 `freezeIfHit`）：只在这里挂起，
    // 被闪避 / 先机预判 / 风影身法归零时不能把对手冻住。
    if (att.mech.includes('freeze') && (att.npcActs || 0) % 3 === 0) att.freezePending = true;

    const acts = att.npcActs || 0;

    if (att.mech.includes('trialCore')) {
      const stack = Math.min(coreMaxStacks(), Math.max(0, Math.floor(Number(att.mechState.coreStack) || 0)) + 1);
      if (stack !== att.mechState.coreStack) {
        att.mechState.coreStack = stack;
        att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') +
          '熔核·减伤 ' + Math.round(coreReduceOf(stack) * 100) + '%';
      }
    }
    if (att.mech.includes('trialCore') && !att.mechState.core && acts >= 7) {
      att.mechState.core = true;
      for (const key of ['power', 'agility', 'speed']) att.buffFlat[key] += Math.max(1, Math.round(att[key] * 0.5));
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '熔核成型';
    }
    if (att.mech.includes('trialBloodfang') && att.maxHp > 0) {
      const step = Math.floor((1 - att.hp / att.maxHp) / 0.25);
      if (step > att.mechState.bfStep) {
        const add = step - att.mechState.bfStep;
        att.mechState.bfStep = step;
        att.buffFlat.power += Math.max(1, Math.round(att.mechState.basePower * 0.20)) * add;
        att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '血牙·狂怒';
      }
    }
    if (att.mech.includes('trialFrost') && (acts - 1) % 3 === 0) {
      def.stun = Math.max(def.stun, 1);
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '霜缚';
    }
    if (att.mech.includes('trialDry')) {
      def.healMul = 0;
      if (acts % 3 === 0 && def.hp > 0) {
        const drain = Math.max(1, Math.round(def.hp * 0.1));
        // 吸血也要落一条可见回合：否则玩家只看到血条掉，没有红字。
        const drainRound = { attacker: att.side, action: 'dot', dmg: drain,
          noteText: '枯泉·吸血', noteSide: att.side };
        if (def.practice) practiceHurt(def, drain);
        else def.hp = Math.max(0, def.hp - drain);
        tryDeathSave(def, drainRound);
        const before = att.hp;
        att.hp = Math.min(att.maxHp, att.hp + drain);
        if (att.hp > before) drainRound.heal = att.hp - before;
        pushRound(drainRound);
      }
    }
    if (att.mech.includes('trialMoss') && att.hp > 0 && att.hp < att.maxHp) {
      const heal = Math.min(att.maxHp - att.hp, Math.max(1, Math.round(att.maxHp * 0.06)));
      if (heal > 0) {
        att.hp += heal;
        pushRound({ attacker: att.side, action: 'regen', heal, noteText: '苔甲再生', noteSide: att.side });
      }
    }
  }
  function battleNpcMechAfter(S, att, def) {
    const { pushRound, applyDamage } = S;
    if (att.hp <= 0 || def.hp <= 0) return;
    if (att.mech.includes('wolf') && (att.npcActs || 0) % 2 === 0) {
      const wr = { attacker: att.side, action: 'skill', npcSkill: true, wolf: true, ultName: '唤狼协战' };
      applyDamage(att, def, Math.round(effPower(att) * 0.5), wr, {});
      pushRound(wr);
    }
    const devourPct = (att.mech.includes('devour') ? 0.02 : 0) + (att.mods && Number(att.mods.devourPct) || 0);
    if (devourPct > 0) {
      att.buffFlat.power += Math.max(1, Math.round(att.mechState.basePower * devourPct));
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '无尽吞噬';
    }
  }
  function battleNpcAction(S, att, def) {
    const { pushRound, applyDamage, markDodge, npcUlt, npcMechTurnStart, maybeCounter } = S;
    const firstAction = !att.acted; att.acted = true;
    att.npcActs = (att.npcActs || 0) + 1;

    const xhEarly = att.npcType === 'xh' && att.npcActs <= 3
      ? (att.xhEarlyMul != null ? att.xhEarlyMul : 1.3) : 1;
    npcMechTurnStart(att, def);
    const rhythm = att.mech.includes('rhythmCrit') && att.npcActs % 4 === 0;
    if (rhythm) att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '瞬杀节奏';
    if (!att.usedUlt && (att.npcType === 'xh' ? firstAction
      : att.npcType === 'tl' ? att.hp < att.maxHp * 0.2
      : att.npcType === 'xm' ? att.hp < att.maxHp * 0.4 : false)) {
      att.usedUlt = true; npcUlt(att, def); return;
    }
    const skillIds = Object.keys(att.skills).map(Number).filter((id) => id && !att.petSealSkills[id]);
    const useSkill = skillIds.length > 0 && pickNpcKind() === 'skill';
    const r = { attacker: att.side, action: 'common', npcSkill: false };
    if (useSkill) {
      r.action = 'skill'; r.npcSkill = true;
      const sid = skillIds[0];
      const lv = att.skills[sid];
      r.id = sid; r.level = lv;
      let raw;
      if (att.npcType === 'tl') { raw = Math.round(effPower(att) * (0.6 + Math.random() * 0.3)); r.multiHit = 2; }
      else if (att.npcType === 'xh') {
        raw = Math.round((effPower(att) + effSpeed(att) * RULES.xhSpeedShare) * (0.9 + lv * 0.1));

        if (att.xhSkillMul != null) raw = Math.round(raw * att.xhSkillMul);
      }
      else { raw = Math.round(effPower(att) * (1.3 + lv * 0.1)); }
      if (xhEarly !== 1) raw = Math.round(raw * xhEarly);
      if (att.petNextCrit) { att.petNextCrit = false; raw = Math.round(raw * 2.5); r.crit = true; r.petCrit = true; }
      else if (rhythm) { raw = Math.round(raw * 2.5); r.crit = true; }
      if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }

      const jueDuiLock = jueDuiDecide(def, undefined);
      const shellLock = jueDuiLock === 'block' ? 'miss' : shellDecide(def);
      let total = 0;
      const hits = r.multiHit || 1;
      for (let i = 0; i < hits; i++) {
        const rr = { dmg: 0 };
        applyDamage(att, def, raw, rr, { action: 'skill', jueDuiLock: jueDuiLock, shellLock: shellLock });
        total += rr.dmg;
        if (rr.jueDui) r.jueDui = true;
        if (rr.reboundHurt) { r.reboundHurt = (r.reboundHurt || 0) + rr.reboundHurt; r.jueDui = true; }
        if (rr.thornsDmg) r.thornsDmg = (r.thornsDmg || 0) + rr.thornsDmg;
        if (rr.shellAbsorb) r.shellAbsorb = (r.shellAbsorb || 0) + rr.shellAbsorb;
        if (rr.lifesteal) r.lifesteal = (r.lifesteal || 0) + rr.lifesteal;
        if (rr.guiJia) r.guiJia = rr.guiJia;
        if (rr.fakeDie) inheritFakeDie(r, rr);
        if (rr.deathSave) {
          r.deathSave = true; r.noteText = rr.noteText; r.noteSide = rr.noteSide;
          // 涅槃的属性加成标记也要一起带上来，否则界面上看不到「复活后变强」这条提示。
          if (rr.reviveStatMul) r.reviveStatMul = rr.reviveStatMul;

          if (rr.reviveTakenMul) r.reviveTakenMul = rr.reviveTakenMul;
        }
        if (rr.crit) r.crit = true;
        if (rr.fakeDie || def.hp <= 0 || att.hp <= 0) break;
      }
      r.dmg = total;
      if (att.npcType === 'xm' && sid === 22 && def.hp > 0 && !r.fakeDie && !r.dodge && !r.firstDodge && !r.firstHitZero) {
        def.stun = Math.max(def.stun, 1);
        r.stunApplied = true;
      }
      maybeCounter(att, def, r, 'skill');
      pushRound(r);
      return;
    }
    if (chance(dodgeChance(att, def))) { markDodge(r, def); maybeCounter(att, def, r, 'common'); pushRound(r); return; }
    let raw = Math.round(fistDamage(att, 0.9 + Math.random() * 0.2));
    if (xhEarly !== 1) raw = Math.round(raw * xhEarly);
    if (att.npcType === 'tl' && att.hp < att.maxHp * 0.25) raw = Math.round(raw * 1.3);
    if (att.petNextCrit) { att.petNextCrit = false; raw = Math.round(raw * 2.5); r.crit = true; r.petCrit = true; }
    else if (rhythm) { raw = Math.round(raw * 2.5); r.crit = true; }
    applyDamage(att, def, raw, r, {});
    maybeCounter(att, def, r, 'common');
    pushRound(r);
  }
