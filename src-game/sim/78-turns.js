  function battleMaybeCounter(S, att, def, r, trigger) {
    const { practice, applyDamage } = S;
    if (trigger !== 'melee' && trigger !== 'common') return;
    // 练功木桩不还手：原版 `Stakes.attackBack()` 也是空函数，不能凭空反击。
    if (def.practice) return;

    if (r.fakeDie || def.hp <= 0 || att.hp <= 0) return;
    // 先机预判 / 风影身法归零的攻击不触发反击；普通闪避仍可反击（原版闪避动画同样进入反击帧）。
    if (r.firstDodge || r.firstHitZero) return;

    if (r.thornsDmg || (r.reboundHurt && !r.jueDui)) return;

    let chanceBase = 25 + Math.max(0, Number(effect(def, 49)) || 0);
    if (def.npcType === 'xm') chanceBase = 45 + Math.max(0, Number(effect(def, 49)) || 0);
    if (!chance(clamp(chanceBase, 0, 100))) return;
    let raw = Math.round(effPower(def) * (0.6 + Math.random() * 0.4) * (1 + effect(def, 5) / 100));
    if (skill(def, 24)) raw = Math.round(raw * (1 + 0.5 + 0.06 * (Math.min(skill(def, 24), 10) - 1) + trueVal(24, skill(def, 24)) / 100));
    // 反击伤害只打原出手方：传 `noReflect` 禁止绝对防御 / 荆棘把这一下弹回反击者

    const counter = { action: 'common' };
    applyDamage(def, att, raw, counter, { noDodge: true, noReflect: true, counter: true, ignoreFakeDie: true });
    r.counterDmg = counter.dmg;

    if (counter.shellAbsorb) r.counterAbsorb = counter.shellAbsorb;

    if (!(counter.dmg > 0)) {
      if (counter.jueDui || counter.guiJia) {
        r.counterBlocked = counter.jueDui ? '绝对防御' : '龟甲术';
      } else if (counter.shellAbsorb) {
        r.counterBlocked = '护盾';
      }
    }
    if (counter.fakeDie) {
      r.counterFakeDie = true;

      if (counter.fakeDieSide != null) r.counterFakeDieSide = counter.fakeDieSide;
    }
    if (counter.deathSave) {

      r.counterDeathSave = true;
      if (counter.revive) r.counterRevive = true;
      if (counter.noteText) { r.noteText = (r.noteText ? r.noteText + '·' : '') + counter.noteText; r.noteSide = counter.noteSide; }
    }
    if (counter.reboundHurt) r.counterRebound = counter.reboundHurt;
    if (counter.thornsDmg) r.counterThorns = counter.thornsDmg;
  }
  // 狼牙棒（12）的 DOT：命中才按 35% 挂（狼王进攻时被闪避也挂），之后跳 4 回合；
  // 首跳计入命中回合总伤害，并另记分段数据供回放使用。
  function battleApplyClubDot(S, def, w, r) {
    const { petDotRounds } = S;
    if (!def || def.hp <= 0 || !chance(35)) return 0;
    const dmg = weaponEffect(w, 4, 3) + trueW(w, 'dot');
    def.dot = { dmg: dmg, rounds: petDotRounds(def, 4) };
    r.dotApplied = true;
    return dmg;
  }
  function battlePlayerLikeAction(S, att, def, followup) {
    const {
      pendingImmediate, rules, pushRound, queueImmediate, applyDamage, markDodge, petDotRounds,
      maybeCounter, applyClubDot,
    } = S;
    const r = { attacker: att.side };
    const forcedThrow = ONLINE_COMBAT && followup && followup.reason === 'doubleThrow' ? followup.weapon : null;
    // 连击追加的那一拍：同一把武器再打一次，不再掷连击（连锁最多两下）。
    const forcedCombo = followup && followup.reason === 'combo' ? followup.weapon : null;
    // 真·野球拳「有N%几率可多使用一次」= 同一手再打一次野球拳，不是追加一次任意行动。
    const forcedSkill = followup && followup.reason === 'skillAgain' ? Number(followup.skill) : 0;
    // 师父只在濒危主行动中尝试救场，不能替换已确定的连投、连击或第二拳。
    if (!att.pendingWeapon && !forcedThrow && !forcedCombo && !forcedSkill && att.skills[13] && !att.usedMaster && att.masterLevel > 0 && att.silence <= 0 &&
        att.hp <= att.maxHp * rules.masterHpRatio && chance(rules.masterChance)) {
      att.usedMaster = true;
      const heal = Math.min(att.maxHp - att.hp, healOf(att, att.masterLevel * 4));
      att.hp += heal;
      att.mustHitNext = true;
      pushRound({ attacker: att.side, action: 'skill', id: 13, level: att.skills[13], healSelf: heal, noDmg: true });
      return;
    }
    // 幻兽·整蛊专家：被封住的武器/技能整场不能再用。这里先过滤，
    const usableWeapons = att.weapons.filter((w) => w && !att.petSealWeapons[w.id] &&
      (!ONLINE_COMBAT || weaponWeight(att, w) > 0 || (att.pendingWeapon && att.pendingWeapon.id === w.id) ||
        (forcedThrow && forcedThrow.id === w.id) || (forcedCombo && forcedCombo.id === w.id)));
    const canWeapon = usableWeapons.length > 0 && att.disarm <= 0;

    // 可用技能从「这个 fighter 实际拥有的技能」里筛（att.skillOrder），
    // 而不是原版玩家那份硬编码的 ACTIVE_SKILLS 表 ——
    // 排除规则：小宇宙爆发每场一次、来点松果满血不放、本回合已用过的不能再用。
    const actives = (att.skillOrder || ACTIVE_SKILLS).filter((id) => att.skills[id] &&
      !att.petSealSkills[id] &&
      !(id === 14 && att.usedCosmos) && !(id === 17 && att.hp >= att.maxHp) &&
      !(att.pattern && att.skillCd && att.skillCd[id] > 0) &&
      !att.turnSkills[id] && (!ONLINE_COMBAT || skillWeight(att, id) > 0));
    const canSkill = actives.length > 0 && att.silence <= 0;
    const forceCosmos = !!(att.mods && att.mods.cosmosFirst) && !att.usedCosmos && canSkill &&
      actives.some((id) => Number(id) === 14);
    let kind;
    if (forceCosmos) {
      kind = 'skill';
    } else if (att.pattern) {
      const want = att.pattern[att.patternStep % att.pattern.length];
      att.patternStep++;
      if (want === 'weapon' && !canWeapon) kind = canSkill ? 'skill' : 'common';
      else if (want === 'skill' && !canSkill) kind = canWeapon ? 'weapon' : 'common';
      else kind = (want === 'weapon' || want === 'skill') ? want : 'common';
    } else {
      kind = pickKind(att, canWeapon ? usableWeapons : [], canSkill ? actives : []);
    }
    if (att.pendingWeapon && canWeapon && !att.petSealWeapons[att.pendingWeapon.id]) kind = 'weapon';
    if (forcedThrow || forcedCombo) kind = 'weapon';
    if (forcedSkill && att.silence <= 0) kind = 'skill';

    if (kind === 'weapon') {
      const prepared = att.pendingWeapon && !att.petSealWeapons[att.pendingWeapon.id] ? att.pendingWeapon : null;
      let w;
      if (forcedThrow) w = forcedThrow;
      else if (forcedCombo) w = forcedCombo;
      else if (prepared) w = prepared;
      else if (usableWeapons.length > 1 && !att.pattern) w = pickWeapon(att, usableWeapons);
      else w = usableWeapons[0];
      if (forcedThrow) r.secondThrow = true;
      if (forcedCombo) r.comboFollow = true;
      att.lastWeaponId = w.id;
      att.pendingWeapon = null;
      if (w.id === 1 && !prepared) {
        att.pendingWeapon = w;
        pushRound({ attacker: att.side, action: 'rest', preparingWeapon: w.id });
        return;
      }
      att.usedWeapons[w.id] = true;
      att.weaponUseCount = att.weaponUseCount || {};
      att.weaponUseCount[w.id] = Math.max(0, Math.floor(Number(att.weaponUseCount[w.id]) || 0)) + 1;
      const throwNo = att.weaponUseCount[w.id];
      // 流星锤（10）前两投必定连投，第三投才掷三连几率 —— 唯一能出手三次的武器。
      // 连投只保证「投得出」：每一投照常掷闪避 / 暴击 / 龟甲，不是必中（与武器 9 / 15 不同）。
      // 随机数只在 throwNo === 2 时消费，别把它藏进条件表达式。
      let needsExtraThrow = ONLINE_COMBAT && throwNo === 1 && DOUBLE_THROW_IDS.has(Number(w.id));
      if (ONLINE_COMBAT && Number(w.id) === 10) {
        if (throwNo === 1) needsExtraThrow = true;
        else if (throwNo === 2) needsExtraThrow = chance(weaponEffect(w, 2, 2) + trueW(w, 'triple'));
      }
      // 这一拍把对手打进装死时，对手先拿到立即行动，连投的后续投掷直接吞掉：
      // 不只是不补发，武器本场的使用次数也一并扣满，之后不能再拿出来用。
      let followupBlocked = false;
      const queueExtraThrow = () => {
        if (!needsExtraThrow) return;
        if (followupBlocked) {
          att.weaponUseCount[w.id] = Math.max(2, Math.floor(Number(att.weaponUseCount[w.id]) || 0));
          r.secondThrowCancelled = true;
          return;
        }
        if (att.hp > 0 && def.hp > 0) queueImmediate({ actor: att, reason: 'doubleThrow', weapon: w });
      };
      r.action = 'weapon'; r.id = w.id; r.level = w.level; r.wtype = w.type;

      att.weaponUses = (Number(att.weaponUses) || 0) + 1;
      const wUse = att.weaponUses;
      const freeCap = Number(att.mods && att.mods.weaponFreeUses) || 0;
      const boostCap = Number(att.mods && att.mods.weaponBoostUses) || 0;
      const boosted = boostCap > 0 && wUse <= boostCap;
      att.weaponBoostImmune = boosted && Number(att.mods && att.mods.weaponBoostReflectImmune) > 0;
      const grantFreeTurn = () => {
        if (freeCap <= 0 || wUse > freeCap) return;
        att.usedFreeWeapon = wUse;
        r.actAgain = true;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '不消耗回合';
        r.noteSide = att.side;
      };
      const P = effPower(att);
      let raw = R(w.lo, w.hi);
      raw = Math.round(raw * (1 + P / 240) + P * GData.weaponMedianBase(w.level) / 240);
      if (skill(att, 5)) raw += (GData.passiveBonus(5, skill(att, 5)) * heroBaseMul(att, skill(att, 5))) * (1 + effect(att, 31) / 100);

      const specificId = w.id <= 15 ? w.id + 11 : (w.id === 16 ? 42 : w.id === 17 ? 43 : 0);
      raw = Math.round(raw * (1 + (effect(att, w.type === '投掷' ? 7 : 6) + (specificId ? effect(att, specificId) : 0)) / 100));
      if (boosted) {
        raw = Math.round(raw * (1 + (Number(att.mods.weaponBoostPowerMul) || 0)));

        r.weaponBoost = wUse;
      }
      const mustHit = [9, 15].includes(w.id) || att.mustHitNext ||
        (boosted && Number(att.mods.weaponBoostMustHit) > 0);
      att.mustHitNext = false;
      // 狼王（征战 / 塔内）例外：它的狼牙棒被闪避也照常给对手挂 DOT；其余角色闪避不挂。
      const wolfClubDodgeDot = w.id === 12 && !!(att.campaign && att.campaign.id === 'campaign_wolf');
      if (w.id === 10) def.meteorDodge = 20;
      let dodgePct = dodgeChance(att, def);
      if (!mustHit && chance(dodgePct)) {
        // 闪避不挂 DOT；狼王进攻例外只挂 DOT，不补首跳。
        if (wolfClubDodgeDot) applyClubDot(def, w, r);
        markDodge(r, def);
        maybeCounter(att, def, r, (w.type === '近战' && w.id !== 2) ? 'melee' : 'ranged');
        grantFreeTurn();
        pushRound(r);
        att.weaponBoostImmune = false;
        if (r.actAgain && att.hp > 0 && def.hp > 0 && !followupBlocked && !pendingImmediate.some((x) => x.actor === att)) queueImmediate({ actor: att, reason: 'freeAction' });
        queueExtraThrow();
        return;
      }
      let cc = critChanceAgainst(att, def);
      if (w.id === 11) cc += weaponEffect(w, 20, 2, 3) + trueW(w, 'crit');
      cc = clamp(cc, 0, RULES.critCap);
      // CONTRACT: 基础暴伤固定 2 倍（真·暴击 3 倍）；暴击率 / 暴伤词条只在此之后相加。
      // 不能再恢复「随机 3 倍」：单发上限会随力量/武技膨胀，和生命成长脱节。
      if (att.petNextCrit) {
        att.petNextCrit = false;
        // CONTRACT: 固定 2 倍后仍消耗一次随机数，回放随机流不能因公式调整而整体错位。
        Math.random();
        let mult = 2 + effect(att, 45) / 100 + effect(att, w.type === '投掷' ? 3 : 2) / 100 + critDmgBonus(att);
        raw = Math.round(raw * mult); r.crit = true; r.petCrit = true;
      } else if (chance(cc)) {

        Math.random();
        let mult = 2 + effect(att, 45) / 100 + effect(att, w.type === '投掷' ? 3 : 2) / 100 + critDmgBonus(att);
        const quad = trueVal(9, att.skills[9]);
        if (quad > 0 && chance(quad)) { mult = 3 + effect(att, 45) / 100 + effect(att, w.type === '投掷' ? 3 : 2) / 100 + critDmgBonus(att); r.crit4 = true; }
        raw = Math.round(raw * mult); r.crit = true;
      }
      let hits = 1;
      // 连击 = 这一拍打完后不消耗回合、再用同一把武器完整打一次；追加那一拍本身不掷连击。
      const combo = w.id === 4 && !forcedCombo && chance(weaponEffect(w, 10, 2, 5) + trueW(w, 'combo'));
      // 单机口径仍是「一次出手打 3 段」；联机口径走上面的连投，三连几率只决定第三投。
      if (w.id === 10 && !ONLINE_COMBAT && chance(weaponEffect(w, 2, 2) + trueW(w, 'triple'))) hits = 3;
      r.hits = hits;
      if (combo) r.combo = true;

      const jueDuiLock = jueDuiDecide(def, w.type);
      const shellLock = jueDuiLock === 'block' ? 'miss' : shellDecide(def);
      let total = 0, landedHits = 0, dodgedHits = 0;
      for (let i = 0; i < hits; i++) {
        const rr = { dmg: 0, crit: r.crit, crit4: r.crit4 };
        applyDamage(att, def, raw, rr, { ignoreFakeDie: w.id === 7 || trueW(w, 'ignoreFakeDie') > 0, action: 'weapon', weaponType: w.type, jueDuiLock: jueDuiLock, shellLock: shellLock });
        total += rr.dmg;
        if (rr.dmg > 0) landedHits++;
        if (rr.dodge) dodgedHits++;
        // 「绝对防御触发了」这条标记必须独立于反弹伤害传播：投掷类被挡下时刻意不反弹
        if (rr.jueDui) r.jueDui = true;
        if (rr.reboundHurt) r.reboundHurt = (r.reboundHurt || 0) + rr.reboundHurt;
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
        if (rr.fakeDie || def.hp <= 0 || att.hp <= 0) break;
      }
      r.dmg = total;
      // 连击 / 三扔每一段都被先机预判 / 风影身法归零时，这一手整体算闪避：
      // 回放播闪避，并且不能反过来触发对方反击（只要有一段真的打中就不算）。
      if (!landedHits && dodgedHits) r.dodge = true;
      if (w.id === 3 && att.hp > 0) { att.swordDodge = Math.max(att.swordDodge, weaponEffect(w, 3, 3)); r.dodgeBuff = att.swordDodge; }

      const shellAntiDrop = r.guiJia > 0 && skill(def, 7) && def.silence <= 0
        ? clamp(Number(effect(def, 44)) || 0, 0, 100) / 100 : 0;
      const dropMul = 1 - shellAntiDrop;
      if (shellAntiDrop > 0) r.debuffCut = Math.round(shellAntiDrop * 100);
      let clubFirstTick = 0;
      if (def.hp > 0 && !r.fakeDie) {
        // `debuffStat` 是给战斗动画用的结构化字段（`debuffText` 是给人看的中文）：
        if (w.id === 5) { def.debuffs.agility = Math.max(def.debuffs.agility, weaponEffect(w, 10, 2) * dropMul); r.debuffText = '敏捷降低！'; r.debuffStat = 'agility'; }
        if (w.id === 6) { def.debuffs.speed = Math.max(def.debuffs.speed, weaponEffect(w, 10, 2) * dropMul); r.debuffText = '速度降低！'; r.debuffStat = 'speed'; }
        if (w.id === 8) { def.debuffs.power = Math.max(def.debuffs.power, weaponEffect(w, 10, 1) * dropMul); r.debuffText = '力量降低！'; r.debuffStat = 'power'; }
        // 被闪避 / 先机预判 / 风影身法归零的一手不算命中，狼牙棒 DOT 一起不挂；
        // 狼王例外：闪避仍挂 DOT，但没有本体伤害，不补首跳。
        if (w.id === 12 && !r.dodge && !r.firstDodge && !r.firstHitZero) {
          clubFirstTick = applyClubDot(def, w, r);
        } else if (wolfClubDodgeDot) {
          applyClubDot(def, w, r);
        }
        // 板砖眩晕固定 1 回合：双投连续触发不叠加，也不吃幻兽的负面延长。
        if (w.id === 13 && chance(weaponEffect(w, 10, 3, 3) + trueW(w, 'stun'))) {
          def.stun = Math.max(def.stun, 1);
          r.stunApplied = true;
        }
        if (w.id === 16 && chance(weaponEffect(w, 10, 4, 4) + trueW(w, 'silence'))) { def.silence = Math.max(def.silence, petDotRounds(def, 4)); r.silenceApplied = true; }
      }

      if (w.id === 14 && att.hp > 0 && total > 0) {
        const pct = weaponEffect(w, 10, 4) + trueW(w, 'lifesteal');
        const heal = Math.min(att.maxHp - att.hp, healOf(att, raw * pct / 100));
        att.hp += heal;
        r.lifesteal = (r.lifesteal || 0) + heal;
      }
      if (w.id === 17 && att.hp > 0) { const self = Math.round(att.hp * 0.1); att.hp -= self; r.selfBurn = self; tryDeathSave(att, r); }
      // 首跳并入棒击后若致死，同样能触发装死；新挂的流血等反手结束后再跳。
      const hpBeforeClubTick = def.hp;
      if (clubFirstTick > 0 && battleTryFakeDie(S, def, clubFirstTick, r, def.dot)) {
        clubFirstTick = Math.max(0, hpBeforeClubTick - 1);
      } else {
        maybeCounter(att, def, r, (w.type === '近战' && w.id !== 2) ? 'melee' : 'ranged');
        if (clubFirstTick > 0 && def.hp > 0) {
          def.hp -= clubFirstTick;
          tryDeathSave(def, r);
        } else {
          clubFirstTick = 0;
        }
      }
      if (clubFirstTick > 0) {
        r.dmg += clubFirstTick;
        r.clubFirstTick = clubFirstTick;
        r.clubHpBeforeTick = hpBeforeClubTick;
      }
      // 反击 / 反伤也可能在这一拍把对手打进装死，追加行动要按最终队列判断。
      followupBlocked = pendingImmediate.some((x) => x.reason === 'fakeDie' && x.actor === def);
      grantFreeTurn();
      pushRound(r);
      att.weaponBoostImmune = false;
      if (r.combo) {
        // 装死抢到下一手时不再补这一下（与双投同口径），否则装死等于白触发。
        if (followupBlocked || att.hp <= 0 || def.hp <= 0) r.comboCancelled = true;
        else queueImmediate({ actor: att, reason: 'combo', weapon: w });
      }
      if (r.actAgain && att.hp > 0 && def.hp > 0 && !followupBlocked && !pendingImmediate.some((x) => x.actor === att)) queueImmediate({ actor: att, reason: 'freeAction' });
      queueExtraThrow();
      return;
    }

    if (kind === 'skill') {
      const sid = forcedSkill ? forcedSkill
        : forceCosmos ? 14
        : (att.pattern
          ? nextPatternSkill(att, actives)                            // 固定循环：按技能表的轮转顺序出
          : pickSkill(att, actives));
      att.usedSkills[sid] = true;
      att.skillUseCount[sid] = skillUseCountOf(att, sid) + 1;
      att.turnSkills[sid] = true;
      att.lastSkillId = sid;

      if (att.pattern) att.skillCd[sid] = Number(RULES.skillCooldown) + 1;
      const lv = att.skills[sid];
      r.action = 'skill'; r.id = sid; r.level = lv;
      if (forcedSkill) r.repeatUse = true;
      const freeSkill = att.mods && att.mods.firstSkillFree && !att.usedFreeSkill;
      switch (sid) {
        case 8: {
          const raw = Math.round((R(15, 25) + 7 * (Math.min(lv, 10) - 1)) * (1 + effect(att, 33) / 100));
          // 色诱之术不占本次行动：命中/闪避都立即追加一次行动；不再给对手挂眩晕。
          // 脱装在色诱成功后下一回合生效，持续只按目标自己的行动回合扣减。
          r.actAgain = true;
          if (chance(dodgeChance(att, def))) { att.mustHitNext = false; markDodge(r, def); break; }
          applyDamage(att, def, raw, r, {});
          if (def.hp > 0 && !r.fakeDie && !r.dodge) {
            const stripPct = trueVal(8, lv) * (ONLINE_COMBAT ? 1 : 100);
            if (stripPct > 0 && chance(stripPct)) {
              const turns = petDotRounds(def, 4);
              if (def.stripTurns > 0) def.stripTurns = turns;
              else def.stripPending = turns;
              def.stripVersion = (Number(def.stripVersion) || 0) + 1;
              r.stripApplied = Math.round(stripPct);
              r.specialEffect = 1;          // 原版日志字段：中了脱装备特效
            }
          }
          break;
        }
        case 12: {
          const raw = Math.round((effPower(att) + effSpeed(att) * 0.5) * (1.2 + 0.15 * (Math.min(lv, 10) - 1)));
          // 真阶只加「多使用一次」的几率，不加伤害；第二下是再一次野球拳（forcedSkill 那一拍不再掷）。
          // 第二拳只结算 60%：隐藏平衡项，不改 gamedata 的技能说明与更新公告。
          const hitRaw = forcedSkill ? Math.round(raw * SECOND_FIST_SCALE) : raw;
          const doublePct = forcedSkill ? 0 : trueVal(12, lv);
          // 命中判定必须先于真化判定：非真化野球拳不额外消耗随机数；第一下被闪避也要补第二下。
          const dodged = chance(dodgeChance(att, def) * 0.7);
          if (dodged) { att.mustHitNext = false; markDodge(r, def); }
          else applyDamage(att, def, hitRaw, r, {});
          if (doublePct > 0 && att.hp > 0 && (dodged || def.hp > 0) && chance(doublePct)) {
            r.actAgain = true; r.doubleHit = true; r.repeatSkill = 12;
          }
          break;
        }
        case 14: {
          att.usedCosmos = true;
          const cosmosPct = ((Math.min(lv, 10) + trueVal(14, lv)) / 100) * heroBaseMul(att, lv);
          for (const [key, id] of [['power', 36], ['agility', 37], ['speed', 38]]) {
            att.buffFlat[key] = Math.max(1, att.baseStats[key] * cosmosPct) + effect(att, id);
          }
          r.buffUp = true; r.noDmg = true; r.actAgain = true;
          r.statBonus = { ...att.buffFlat };
          break;
        }
        case 15: {
          const raw = Math.round(def.hp * (35 + 2 * (Math.min(lv, 10) - 1)) / 100) + 7 + effect(att, 39) + trueVal(15, lv);
          if (chance(dodgeChance(att, def))) { att.mustHitNext = false; markDodge(r, def); break; }
          applyDamage(att, def, raw, r, { ignoreFakeDie: false });
          break;
        }
        case 17: {
          const healBase = (20 + 2 * (Math.min(lv, 10) - 1) + trueVal(17, lv)) * Math.max(1, effect(att, 40));
          const heal = Math.min(att.maxHp - att.hp, healOf(att, healBase * heroBaseMul(att, lv)));
          att.hp += heal;
          r.healSelf = heal; r.noDmg = true; r.actAgain = true;
          break;
        }
        case 18: {
          // 原版 `skillsArray` 18 号「吸铁大法」没有“必中”：这里必须先走 `dodgeChance`。
          const raw = Math.round((R(5, 20) + 4 * (Math.min(lv, 10) - 1)) * (1 + effect(att, 41) / 100));
          if (chance(dodgeChance(att, def))) { att.mustHitNext = false; markDodge(r, def); break; }

          applyDamage(att, def, raw, r, { ignoreFakeDie: true });
          const disarmPct = 10 + 4 * (Math.min(lv, 10) - 1) + trueVal(18, lv);
          if (chance(disarmPct)) {
            def.disarm = Math.max(def.disarm, petDotRounds(def, 4));
            r.disarmApplied = true;
            r.specialEffect = 1;          // 原版日志字段：中了缴械特效
          }
          break;
        }
        case 23: {
          const mult = LUCKY_MULTIPLIERS[R(0, 11)];
          const raw = (15 + 8 * (Math.min(lv, 10) - 1) + trueVal(23, lv) + Math.max(0, Number(effect(att, 48)) || 0)) * mult;
          r.multiple = mult;
          // 原版协议第 15 字段 `boomCount` = 这一拍分裂成几个球（`MainMovie.as:17983`
          r.boomCount = mult;
          applyDamage(att, def, raw, r, {});
          break;
        }
      }
      if (freeSkill) { att.usedFreeSkill = true; r.actAgain = true; }

      maybeCounter(att, def, r, 'skill');
      pushRound(r);
      const followupBlocked = pendingImmediate.some((x) => x.reason === 'fakeDie' && x.actor === def);
      const canFollow = att.hp > 0 && def.hp > 0 && !followupBlocked && !pendingImmediate.some((x) => x.actor === att);
      // 装死抢到下一手时第二下野球拳作废（与双投同口径），不能留到之后的回合再补。
      if (r.repeatSkill) {
        if (canFollow) queueImmediate({ actor: att, reason: 'skillAgain', skill: r.repeatSkill });
        else r.repeatCancelled = true;
      } else if (r.actAgain && canFollow) {
        queueImmediate({ actor: att, reason: 'freeAction' });
      }
      return;
    }

    r.action = 'common';
    const dodge = chance(dodgeChance(att, def));
    att.mustHitNext = false;
    if (dodge) { markDodge(r, def); maybeCounter(att, def, r, 'common'); pushRound(r); return; }
    let raw = Math.round(fistDamage(att, 0.9 + Math.random() * 0.2) * (1 + effect(att, 5) / 100));
    if (att.petNextCrit) {
      att.petNextCrit = false;
      raw = Math.round(raw * (2 + Math.random() + effect(att, 45) / 100 + effect(att, 1) / 100 + critDmgBonus(att)));
      r.crit = true; r.petCrit = true;
    } else if (chance(critChance(att))) {
      raw = Math.round(raw * (2 + effect(att, 45) / 100 + effect(att, 1) / 100 + critDmgBonus(att))); r.crit = true;
    }
    applyDamage(att, def, raw, r, {});
    maybeCounter(att, def, r, 'common');
    pushRound(r);
  }
  // 缴械 / 沉默按「行动」扣：额外行动（小宇宙、装死、双投、连击）也算一回合，与 `actions++` 同口径。
  // 脱装只按被脱装者自己的行动回合扣，不把对方回合或受击被动算进去。
  function battleTickRestrictions(S, actor) {
    if (actor.silence > 0) actor.silence--;
    if (actor.disarm > 0) actor.disarm--;
    if (actor.stripTurns > 0) actor.stripTurns--;
  }
  // 寒冰禁锢等命中后再落；闪避 / 先机预判 / 没出手都不算命中。
  function battleFreezeIfHit(S, att, def, from) {
    const { rounds } = S;
    if (!att.freezePending) return;
    att.freezePending = false;
    if (att.hp <= 0 || def.hp <= 0) return;
    const hits = rounds.slice(from).filter((r) => r && r.attacker === att.side &&
      (r.action === 'weapon' || r.action === 'skill' || r.action === 'common') &&
      r.noDmg !== true && !r.dodge && !r.firstDodge && !r.firstHitZero);
    if (!hits.length) return;
    def.stun = Math.max(def.stun, 1);
    const hit = hits[hits.length - 1];
    hit.stunApplied = true;
    hit.noteText = (hit.noteText ? hit.noteText + '·' : '') + '寒冰禁锢';
  }
  // 一拍的主行动（NPC / 玩家共用）；装死打断时由 resumeTurn 补这一半。
  function battleTakeMainAction(S, unit, foe, continuation) {
    const { rounds, npcMechTurnStart, npcMechAfter, npcAction, playerLikeAction, freezeIfHit } = S;
    const from = rounds.length;
    if (unit.npcType) {
      npcAction(unit, foe);
      npcMechAfter(unit, foe);
      freezeIfHit(unit, foe, from);
      return;
    }
    if (unit.mech.length) { unit.npcActs = (unit.npcActs || 0) + 1; npcMechTurnStart(unit, foe); }
    playerLikeAction(unit, foe, continuation);
    if (unit.mech.length) npcMechAfter(unit, foe);
    freezeIfHit(unit, foe, from);
    if (foe.mech.includes('trialErode') && unit.hp > 0) {
      const stacks = Math.min(RULES.erodeMax, foe.mechState.erode + 1);
      if (stacks > foe.mechState.erode) {
        foe.mechState.erode = stacks;
        unit.buffFlat.power -= Math.max(1, Math.round(unit.mechState.basePower * 0.03));
      }
    }
  }
  function battleTryTimeoutRevive(S) {
    const { A, B, practice, pushRound } = S;
    if (practice) return false;
    if (A.hp <= 0 || B.hp <= 0) return false;
    if (A.hp / A.maxHp >= B.hp / B.maxHp) return false;
    const saves = A.mods && Array.isArray(A.mods.deathSaves) ? A.mods.deathSaves : null;
    if (!saves || !saves.length) return false;

    const rr = { attacker: A.side, action: 'regen', isRound: 0, timeoutRevive: 1 };
    const before = A.hp;
    consumeDeathSave(A, saves.shift(), rr);
    rr.heal = Math.max(0, A.hp - before);
    pushRound(rr);
    return true;
  }

  // 开打：开局先手 / 直接赢落回合，然后跑 60 手主循环，最后按死亡或血量比例判胜。
  function battleRun(S) {
    const {
      A, B, rounds, pendingImmediate, practice, actionCap, startShell,
      pushRound, queueImmediate, petAssist, flushPetReactions,
      tickRestrictions, takeMainAction, tryTimeoutRevive,
    } = S;
    let actions = 0;
    let timedOut = false;
    let lastApActor = null, apRun = 0;

    // 持续伤害在单位自己行动前跳一次；`extra` 用于木桩这种永远不会轮到自己的目标。
    const tickDot = (unit, extra, field = 'dot') => {
      const effect = unit && unit[field];
      if (!effect) return false;
      const dotDmg = effect.pct ? Math.max(1, Math.round(unit.hp * effect.pct)) : effect.dmg;
      // 木桩生命最低为 1，不能被 DOT 打死（与 `practiceHurt` 同口径）。
      if (unit.practice) unit.hp = Math.max(1, unit.hp - dotDmg);
      else unit.hp -= dotDmg;
      const dotRound = { attacker: unit.side, action: 'dot', dmg: dotDmg, selfDot: true };
      if (field === 'petPoison') {
        dotRound.petPoison = true;
        dotRound.noteText = '绝命毒师';
        dotRound.noteSide = unit.side;
      }
      if (extra) dotRound.isRound = 0;
      tryDeathSave(unit, dotRound);
      pushRound(dotRound);
      if (--effect.rounds <= 0) unit[field] = null;
      return unit.hp <= 0;
    };

    // 开局先手 / E17 直接赢：在进入主循环前就落回合，回放第一拍能看到。
    if (A.mods && A.mods.openStrikePct && B.hp > 1) {
      const dmg = Math.max(1, Math.round(B.maxHp * Number(A.mods.openStrikePct)));
      B.hp = Math.max(1, B.hp - dmg);
      pushRound({ attacker: 0, action: 'dot', dmg, noteText: '先手制敌' });
    }


    if (A.mods && A.mods.openKill && B.hp > 0) {
      const dmg = Math.max(1, Math.round(B.hp));
      const saves = (B.mods && Array.isArray(B.mods.deathSaves)) ? B.mods.deathSaves : [];
      const bossLife = saves.findIndex((sv) => sv && sv.bossLife);
      B.hp = 0;
      // E17 是「直接赢」，不是一次普通伤害：敌方护盾也一并作废，否则 HUD 会留下
      B.shell = 0;
      B.shellCharges = 0;
      const rr = { attacker: 0, action: 'dot', dmg: dmg, noteText: '假如我直接赢', noteSide: 0 };
      if (bossLife >= 0) consumeDeathSave(B, saves.splice(bossLife, 1)[0], rr);
      if (B.hp <= 0 && !godSave(B)) { A.shell = 0; A.shellCharges = 0; }
      pushRound(rr);
    }


    // 装死协战可能再把对方打进装死；新先手先结算，当前主行动留作续段。
    const deferForFakeDie = (actor, def, followup) => {
      if (!pendingImmediate.some((x) => x.reason === 'fakeDie' && x.actor === def)) return false;
      flushPetReactions(def, actor, pushRound);
      if (A.hp <= 0 && godSave(A)) A.hp = 1;
      if (B.hp <= 0 && godSave(B)) B.hp = 1;
      if (A.hp > 0 && B.hp > 0) {
        const resume = followup && followup.reason === 'doubleThrow' ? followup : null;
        queueImmediate({ actor, reason: 'resumeTurn', resume });
      }
      return true;
    };
    while (A.hp > 0 && B.hp > 0) {
      while (pendingImmediate.length && pendingImmediate[0].actor.hp <= 0) pendingImmediate.shift();
      // 一个窗口 = 60 手。窗口打满、双方都没死时不再补发任何追加行动或反应
      // （装死 / 补完主行动 / 双投 / 幻兽协战都不能越过上限），只有涅槃复活能开下一轮窗口；
      // 否则直接按此时双方剩余血量比例结算。
      if (actions >= actionCap) {
        if (A.hp <= 0 || B.hp <= 0) break;
        if (!tryTimeoutRevive()) { timedOut = true; break; }
        actions = 0;
      }
      const followup = pendingImmediate.shift() || null;
      // 装死只给先手、不给行动点：这一手消耗 100 行动条，不足部分留作负债继续恢复。
      if (followup && followup.reason === 'fakeDie') followup.actor.ap -= 100;
      const resumeTurn = !!(followup && followup.reason === 'resumeTurn');
      let actor = followup && followup.actor;
      if (!actor) {

        if (practice) {
          actor = practice === A ? B : A;
        } else {
          if (A.ap < 100 && B.ap < 100) {
            const elapsed = Math.min((100 - A.ap) / apRateOf(A), (100 - B.ap) / apRateOf(B));
            A.ap += elapsed * apRateOf(A); B.ap += elapsed * apRateOf(B);
          }
          let pick = A.ap >= B.ap ? A : B;

          if (pick === lastApActor && apRun >= RULES.maxConsecutiveActions) {
            const other = pick === A ? B : A;
            const gap = Math.max(0, 100 - other.ap);
            if (gap > 0) {
              const elapsed = gap / apRateOf(other);
              other.ap += elapsed * apRateOf(other);
              pick.ap += elapsed * apRateOf(pick);
            }
            other.ap = Math.max(other.ap, 100);
            if (pick.ap >= 100) pick.ap = 99;
            pick = other;
          }
          actor = pick;
          actor.ap -= 100;
          if (actor === lastApActor) apRun++;
          else { lastApActor = actor; apRun = 1; }
        }
      }
      const def = actor === A ? B : A;
      // 色诱脱装在成功后的下一回合生效，不再等目标自己行动；持续仍只按目标行动扣。
      for (const c of [A, B]) {
        if (c.stripPending > 0) {
          c.stripTurns = c.stripPending;
          c.stripPending = 0;
          c.stripVersion = (Number(c.stripVersion) || 0) + 1;
        }
      }
      if (resumeTurn) {
        takeMainAction(actor, def, followup.resume || followup);
        if (A.hp <= 0 && godSave(A)) A.hp = 1;
        if (B.hp <= 0 && godSave(B)) B.hp = 1;
        continue;
      }
      actions++;
      actor.turnId = Number(actor.turnId || 0) + 1;
      actor.acts = Number(actor.acts || 0) + 1;
      actor.turnSkills = {};
      for (const cdId of Object.keys(actor.skillCd || {})) if (actor.skillCd[cdId] > 0) actor.skillCd[cdId]--;

      // 练功木桩永远不会轮到自己的回合，DOT 改在玩家每次正常行动前补跳一次。
      if (practice && practice === def && !followup) {
        tickDot(def, true);
        tickDot(def, true, 'petPoison');
      }

      if (def.practice && def.hp < def.maxHp) {
        const heal = Math.max(0, def.maxHp - def.hp);
        def.hp = def.maxHp;
        def.practiceHealPending = (Number(def.practiceHealPending) || 0) + heal;
      }

      flushPetReactions(A, B, pushRound);
      flushPetReactions(B, A, pushRound);
      if (A.hp <= 0 || B.hp <= 0) break;

      applyRoundAuras(actor, def, pushRound);

      const drainPct = Math.max(0, Number(actor.mods && actor.mods.enemyHpDrainPct) || 0);
      if (drainPct > 0 && def.hp > 0) {
        const drainDmg = Math.max(1, Math.round(def.hp * Math.min(1, drainPct)));
        def.hp = Math.max(0, def.hp - drainDmg);
        const drainRound = { attacker: actor.side, action: 'dot', dmg: drainDmg,
          noteText: (actor.mods && actor.mods.enemyHpDrainNote) || '血蚀' };
        tryDeathSave(def, drainRound);
        pushRound(drainRound);
        if (def.hp <= 0) { if (godSave(def)) def.hp = 1; else break; }
      }
      const regenPct = (actor.mech.includes('regen') ? 0.03 : 0) + (actor.mods && Number(actor.mods.regenPct) || 0);

      const lrPct = (actor.mods && Number(actor.mods.lowHpRegenPct) || 0);
      if (lrPct > 0 && actor.hp > 0) {
        const gate = Number(actor.mods.lowHpRegenAt) || 0.5;
        if (actor.hp <= actor.maxHp * gate) {
          const ceil = Math.max(1, Math.round(actor.maxHp * gate));
          const room = Math.max(0, Math.min(actor.maxHp, ceil) - actor.hp);
          if (room > 0) {
            const heal = Math.min(room, healOf(actor, Math.max(1, Math.round(actor.maxHp * lrPct))));
            if (heal > 0) {
              actor.hp = Math.min(actor.maxHp, actor.hp + heal);
              pushRound({ attacker: actor.side, action: 'regen', heal: heal, lowHpRegen: true,
                noteText: '浴血重生', noteSide: actor.side });
              if (B.hp <= 0 || A.hp <= 0) break;
            }
          }
        }
      }
      if (regenPct > 0 && actor.hp > 0 && actor.hp < actor.maxHp) {
        const heal = Math.min(actor.maxHp - actor.hp, healOf(actor, Math.max(1, Math.round(actor.maxHp * regenPct))));
        actor.hp += heal;
        pushRound({ attacker: actor.side, action: 'regen', heal, noteText: actor.mech.includes('regen') ? '百草回春' : '回复' });
        if (B.hp <= 0 || A.hp <= 0) break;
      }
      if (!(followup && followup.deferredDot === actor.dot) && tickDot(actor)) break;
      if (tickDot(actor, true, 'petPoison')) break;
      if (actor.restNext) { actor.restNext = false; pushRound({ attacker: actor.side, action: 'rest' }); tickRestrictions(actor); continue; }
      if (actor.stun > 0) { actor.stun--; pushRound({ attacker: actor.side, action: 'stunned' }); tickRestrictions(actor); continue; }


      if (deferForFakeDie(actor, def, followup)) {
        tickRestrictions(actor);
        continue;
      }
      if (petAssist(actor, def, pushRound)) {
        if (A.hp <= 0 || B.hp <= 0) {
          if (A.hp <= 0 && godSave(A)) A.hp = 1;
          if (B.hp <= 0 && godSave(B)) B.hp = 1;
          if (A.hp <= 0 || B.hp <= 0) break;
        }
        // 幻兽协战把对手打进装死：先让装死方行动，这一拍的主行动等它打完再补，
        // 否则 1 血的目标在「立即行动」之前就被主行动补刀，装死等于白触发。
        if (deferForFakeDie(actor, def, followup)) {
          tickRestrictions(actor);
          continue;
        }
      }

      takeMainAction(actor, def, followup);
      tickRestrictions(actor);
      if (A.hp <= 0 && godSave(A)) A.hp = 1;
      if (B.hp <= 0 && godSave(B)) B.hp = 1;
    }

    // 超时结算必须止步于第 60 手结束时的血量；只有正常分出胜负时才补发挂起的幻兽协战。
    if (!timedOut) {
      flushPetReactions(A, B, pushRound);
      flushPetReactions(B, A, pushRound);
    }

    let winner;
    if (A.hp <= 0 && B.hp <= 0) winner = 0;
    else if (B.hp <= 0) winner = 0;
    else if (A.hp <= 0) winner = 1;
    // 超时按血量比例（前面已经把玩家侧能用的涅槃加时窗口打完，这里才是最终判负）。
    else winner = A.hp / A.maxHp >= B.hp / B.maxHp ? 0 : 1;

    return { rounds, winner, maxHp: [A.maxHp, B.maxHp], startShell: startShell, names: [A.name, B.name] };
  }
