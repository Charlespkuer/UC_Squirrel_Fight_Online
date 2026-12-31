  function battlePushRound(S, r) {
    const { A, B, rounds, options } = S;
    if (A.hp <= 0 && godSave(A)) A.hp = 1;
    if (B.hp <= 0 && godSave(B)) B.hp = 1;
    if (r && r.attacker != null) {
      const c = r.attacker === 0 ? A : B;
      if (c.pendingNote) { r.noteText = (r.noteText ? r.noteText + '·' : '') + c.pendingNote; c.pendingNote = null; }
    }
    r.hpAfter = [Math.max(0, A.hp), Math.max(0, B.hp)];
    // 调试用实时三维：只有调用方显式要才落快照，避免每场战斗都多存对象。
    // 快照取这一拍结算之后的有效值（含降低属性/增益），现代战斗的调试层直接读它。
    if (options.collectStats) {
      r.effStats = [
        { power: effPower(A), agility: effAgility(A), speed: effSpeed(A) },
        { power: effPower(B), agility: effAgility(B), speed: effSpeed(B) },
      ];
      r.apAfter = [A.ap, B.ap];
    }
    r.shellAfter = [Math.max(0, A.shell || 0), Math.max(0, B.shell || 0)];

    r.stripLeft = [Math.max(0, Number(A.stripTurns) || 0), Math.max(0, Number(B.stripTurns) || 0)];

    if (A.practiceHealPending) { r.practiceHeal = (Number(r.practiceHeal) || 0) + A.practiceHealPending; A.practiceHealPending = 0; }
    if (B.practiceHealPending) { r.practiceHeal = (Number(r.practiceHeal) || 0) + B.practiceHealPending; B.practiceHealPending = 0; }
    rounds.push(r);
  }
  function battleQueueImmediate(S, entry) {
    const { pendingImmediate } = S;
    if (!entry || !entry.actor || entry.actor.hp <= 0) return;
    const queue = pendingImmediate;
    const same = queue.findIndex((x) => x.actor === entry.actor);
    if (entry.reason === 'fakeDie' && same >= 0) {
      if (queue[same].reason === 'fakeDie') return;
      queue.splice(same, 1);
    } else if (same >= 0) {
      if (queue[same].reason === 'fakeDie') return;
      queue[same] = entry;
      return;
    }
    const firstOther = queue.findIndex((x) => x.reason !== 'fakeDie');
    queue.splice(firstOther < 0 ? queue.length : firstOther, 0, entry);
  }
  function battleTryFakeDie(S, def, dmg, r, deferredDot) {
    if (def.practice || def.hp <= 0 || def.hp - dmg > 0 ||
        !def.skills[6] || def.silence > 0 || def.usedFakeDie) return false;
    def.usedFakeDie = true;
    def.hp = 1;
    def.stun = 0;
    r.fakeDie = true;
    r.fakeDieSide = def.side;
    S.queueFakeDiePets(def);
    S.queueImmediate({ actor: def, reason: 'fakeDie', deferredDot });
    return true;
  }
  // 反伤 / 反噬打到出手方：和普通伤害走同一条致死保护链。
  function battleReflectHurt(S, target, amount, r, opts) {
    const { queueImmediate, queueFakeDiePets } = S;
    let dmg = Math.max(0, Math.round(Number(amount) || 0));
    if (!target || dmg <= 0 || target.hp <= 0) return 0;
    if (opts && opts.noKill) {
      dmg = Math.min(dmg, Math.max(0, Math.floor(Number(target.hp) || 0) - 1));
      target.hp -= dmg;
      return dmg;
    }
    if (target.hp - dmg <= 0 && target.skills && target.skills[6] && target.silence <= 0 && !target.usedFakeDie) {
      target.usedFakeDie = true;
      target.hp = 1;
      target.stun = 0;
      r.fakeDie = true;
      r.fakeDieSide = target.side;
      r.fakeDieReflect = true;
      queueFakeDiePets(target);
      queueImmediate({ actor: target, reason: 'fakeDie' });
      return dmg;
    }
    target.hp -= dmg;
    tryDeathSave(target, r);
    return dmg;
  }
  function battlePracticeHurt(S, def, dmg) {
    const { practice } = S;
    if (!def || !def.practice) return dmg;
    def.hp = Math.max(1, def.hp - dmg);
    return dmg;
  }
  function battleApplyDamage(S, att, def, rawDmg, r, opts) {
    const {
      rounds, pendingImmediate, practice, queueImmediate, reflectHurt, practiceHurt, petRageActive,
      markDodge,
    } = S;
    opts = opts || {};

    if (r.crit) {
      const cut = clamp(Number(effect(def, 46)) || 0, 0, 80);
      if (cut > 0) { rawDmg = Math.round(rawDmg * (1 - cut / 100)); r.critCut = cut; }
    }
    const action = opts.action || r.action;

    if (att.heroTrueBase && action === 'skill' && !HERO_TRUE_BASE_SKIP_SKILLS.has(Number(r.id))) {
      rawDmg = Math.round(rawDmg * heroBaseMul(att, att.skills[Number(r.id)]));
    }
    if (att.mods && att.mods.dmgMul) rawDmg = Math.round(rawDmg * Number(att.mods.dmgMul));

    if (petRageActive(att) && rawDmg > 0) {
      rawDmg = Math.round(rawDmg * (1 + att.petRagePct / 100));
      r.petRage = att.petRagePct;
    }

    if (action === 'weapon' && def.petWeakPct > 0 && rawDmg > 0) {
      rawDmg = Math.round(rawDmg * (1 + def.petWeakPct / 100));
      r.petWeak = def.petWeakPct;
    }
    if (action === 'skill') {
      rawDmg = Math.round(rawDmg * (1 + effect(att, 8) / 100));

      const cc = critChanceAgainst(att, def);

      if (att.petNextCrit) {
        att.petNextCrit = false;
        r.crit = true; r.petCrit = true;
        rawDmg = Math.round(rawDmg * (2 + effect(att, 45) / 100 + effect(att, 4) / 100 + critDmgBonus(att)));
      } else if (chance(cc)) {
        const quad = trueVal(9, att.skills[9]);
        const quadHit = quad > 0 && chance(quad);
        const mul = quadHit ? 3 : 2;
        if (quadHit) r.crit4 = true;
        rawDmg = Math.round(rawDmg * (mul + effect(att, 45) / 100 + effect(att, 4) / 100 + critDmgBonus(att)));
        r.crit = true;
      }
    }
    const red = dmgReduce(def, rawDmg, { action, weaponType: opts.weaponType, jueDuiLock: opts.jueDuiLock, shellLock: opts.shellLock, counter: !!opts.counter });
    let dmg = red.dmg;

    if (dmg > 0 && att.mods && Number(att.mods.lowHpFinalMul) > 0 && lowHpActive(att)) {
      dmg = Math.round(dmg * (1 + Number(att.mods.lowHpFinalMul)));
      r.rageFinalMul = Number(att.mods.lowHpFinalMul);
    }
    // 塔 buff「先机预判」：每场战斗敌方第一次攻击必定闪避，随后我方立刻额外行动一次。
    // 不能被先机预判 / 风影身法这类“第一次攻击”机制吃掉。
    if (!opts.noDodge && dmg > 0 && def.mods && Number(def.mods.firstDodge) > 0 && !def.mods.firstDodgeUsed) {
      def.mods.firstDodgeUsed = true;
      dmg = 0;
      markDodge(r, def);
      r.firstDodge = true;
      r.noteText = (r.noteText ? r.noteText + '·' : '') + (def.mods.firstDodgeName || '先机预判'); r.noteSide = def.side;
      // 先机预判：闪避这一击之后，我方立刻额外行动一次且不消耗回合。
      // 与「装死」同一条路径 —— 把追加行动排给受击方，主循环下一轮直接让它出手。
      if (def.mods.firstDodgeFreeTurn && def.hp > 0) {
        r.firstDodgeFreeTurn = true;
        if (!pendingImmediate.some((x) => x.actor === def)) queueImmediate({ actor: def, reason: 'firstDodge' });
      }
    }
    if (!opts.noDodge && dmg > 0 && def.mods && def.mods.firstHitZero && !def.mods.firstHitZeroUsed) {
      def.mods.firstHitZeroUsed = true;
      dmg = 0;
      r.firstHitZero = true;
      r.noteText = (r.noteText ? r.noteText + '·' : '') + (def.mods.firstHitZeroName || '先机预判'); r.noteSide = def.side;
      // 兼容旧字段：若还有带 `firstHitZeroFreeTurn` 的来源，仍然给额外行动。
      if (def.mods.firstHitZeroFreeTurn && def.hp > 0) {
        r.firstHitZeroFreeTurn = true;
        if (!pendingImmediate.some((x) => x.actor === def)) queueImmediate({ actor: def, reason: 'firstHitZero' });
      }
    }
    if (red.jueDui) { r.jueDui = true; r.rebound = red.rebound; }
    if (red.guiJia) r.guiJia = red.guiJia;
    if (def.shell > 0 && dmg > 0) {
      const absorbed = Math.min(def.shell, dmg);
      def.shell -= absorbed; dmg -= absorbed;
      r.shellAbsorb = absorbed;
    }
    // 木桩的血量保护不能截掉测得的伤害，亦不走装死 / 复活 / 倒地分支。
    const hpBefore = def.hp;
    if (def.practice) {
      dmg = practiceHurt(def, dmg);
    } else if (!opts.ignoreFakeDie && battleTryFakeDie(S, def, dmg, r)) {
      dmg = Math.max(0, hpBefore - 1);
    } else if (def.hp - dmg <= 0 && def.mods && Array.isArray(def.mods.deathSaves) && def.mods.deathSaves.length) {
      // 与 tryDeathSave 共用同一份触发逻辑（含涅槃plus 的抬上限 / 减伤）。
      consumeDeathSave(def, def.mods.deathSaves.shift(), r);
    } else if (def.hp - dmg <= 0 && godSave(def)) {
      dmg = Math.max(0, def.hp - 1);
      def.hp = 1;
      r.godSave = true;
    } else {
      def.hp -= dmg;
    }
    att.mustHitNext = false;
    r.dmg = (r.dmg || 0) + dmg;
    if (red.rebound) {
      // 反击（`opts.noReflect`）：反击伤害是对出手方的直接回应，不再让原出手方的
      // 不结算反弹伤害 —— 否则玩家会看到“我反击，掉血的却是我这边”。
      if (opts.noReflect) {
        r.reflectBlocked = (r.reflectBlocked || 0) + red.rebound;
      } else if (reflectImmune(att)) {

        r.reflectBlocked = (r.reflectBlocked || 0) + red.rebound;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '反噬豁免'; r.noteSide = att.side;
      } else {
        // 绝对防御的反弹只打到 1 血为止（`noKill`）：实际扣多少就记多少，
        // 回放层用 `reboundHurt` 反推出手方血量，不能记成没打出去的理论值。
        r.reboundHurt = reflectHurt(att, red.rebound, r, { noKill: true });
      }
    }
    if (dmg > 0) {

      const noReflect = !!opts.noReflect || reflectImmune(att);
      if (def.mech.includes('thorns') && att.hp > 0 && !noReflect) {
        const reflect = Math.max(1, Math.round(dmg * 0.15));
        r.thornsDmg = (r.thornsDmg || 0) + reflect;
        reflectHurt(att, reflect, r);
      }
      const modThorns = def.mods && Number(def.mods.thornsPct) || 0;
      const thornsPct = modThorns;
      if (thornsPct > 0 && att.hp > 0 && !noReflect) {
        const reflect = Math.max(1, Math.round(dmg * thornsPct));
        r.thornsDmg = (r.thornsDmg || 0) + reflect;

        if (modThorns > 0) { r.noteText = (r.noteText ? r.noteText + '·' : '') + '荆棘之甲'; r.noteSide = def.side; }
        reflectHurt(att, reflect, r);
      }
      const mp = (def.mechParams && def.mechParams.trialMirror) || null;
      const threshold = (mp && Number(mp.threshold)) || 0.15;
      const reflectPct = (mp && Number(mp.reflect)) || 0.6;
      if (def.mech.includes('trialMirror') && att.hp > 0 && !noReflect && dmg >= def.maxHp * threshold) {
        const reflect = Math.max(1, Math.round(dmg * reflectPct));
        r.thornsDmg = (r.thornsDmg || 0) + reflect;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '镜鳞·反噬'; r.noteSide = def.side;

        reflectHurt(att, reflect, r);
      }

      const ov = (def.mechParams && def.mechParams.trialOverflow) || null;
      const ovThreshold = (ov && Number(ov.threshold)) || 0.25;
      if (def.mech.includes('trialOverflow') && att.hp > 0 && !noReflect && dmg > def.maxHp * ovThreshold) {
        const excess = Math.max(1, Math.round(dmg - def.maxHp * ovThreshold));
        r.thornsDmg = (r.thornsDmg || 0) + excess;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '沉默之壁·溢出反弹'; r.noteSide = def.side;
        reflectHurt(att, excess, r);
      }
      if (def.mech.includes('poison') && !att.dot && chance(30)) {
        att.dot = { pct: 0.03, rounds: 3 };
        r.poisonApplied = true;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '毒藤缠绕'; r.noteSide = def.side;
      }
      let lsPct = (att.mech.includes('lifesteal') ? 0.30 : 0) + (att.mods && Number(att.mods.lifestealPct) || 0);

      if (att.mods && att.mods.lowHpLifestealPct && lowHpActive(att)) lsPct += Number(att.mods.lowHpLifestealPct) || 0;
      if (lsPct > 0 && att.hp > 0) {
        const heal = Math.min(att.maxHp - att.hp, healOf(att, dmg * lsPct));
        if (heal > 0) { att.hp += heal; r.lifesteal = (r.lifesteal || 0) + heal; }
      }
    }
    return dmg;
  }
