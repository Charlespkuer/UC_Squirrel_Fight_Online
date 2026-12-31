  function nextBattle(mode, previewRun) {
    // 镜面只读构建：调用方提供独立克隆，不替换存档对局，也不建立战斗/成就/回滚记录。
    const run = previewRun || (mode === 'tower' ? tower().run : endless().run);
    if (!run) return { ok: false, msg: '没有进行中的挑战。' };
    if (!previewRun && heroEventFor(run)) return { ok: false, msg: '请先完成勇者事件。' };
    if (run.attempt) return { ok: false, msg: '这场战斗尚未结束。' };

    if (run.pendingRetry) return { ok: false, msg: '请先处理上一场失利：重新挑战或放弃本局。' };
    // 渴血之剑的必选处理（献祭 / 活性事件）同样必须先做掉，不能靠退出重进绕过。
    if (run.bladeSacrificePending) return { ok: false, msg: '请先完成渴血之剑的献祭。' };
    if (run.bladeEventPending) return { ok: false, msg: '请先处理渴血之剑的活性事件。' };
    if (run.choices) return { ok: false, msg: '请先完成场间选择。' };
    if (run.phase) return { ok: false, msg: '请先完成商店与结算。' };
    const entry = run.plan[run.idx];
    const isLastBattle = run.idx === run.plan.length - 1;

    if (mode === 'endless' && !previewRun) autoPlayStory(run);
    const built = buildFoe(mode, run.layer, entry, run.salt, isLastBattle);
    // 1~5 层修正放在 buildFoe 后、其它敌方削弱前。
    const earlyLayer = Math.max(1, Math.floor(Number(run.layer) || 1));
    if (isHeroRun(run) && earlyLayer <= HERO_EARLY_FOE_LAST_LAYER) {
      const foe = built.foe;
      for (const key of ['power', 'agility', 'speed', 'hp']) {
        foe[key] = Math.max(1, Math.round((Number(foe[key]) || 1) * HERO_EARLY_FOE_MUL));
      }
    }
    if (mode === 'endless' && earlyLayer <= ENDLESS_EARLY_FOE_LAST_LAYER) {
      const foe = built.foe;
      for (const key of ['power', 'agility', 'speed', 'hp']) {
        foe[key] = Math.max(1, Math.round((Number(foe[key]) || 1) * ENDLESS_EARLY_FOE_MUL));
      }
    }
    const foeCtx = { hero: entry.kind === 'hero', poolNpc: built.poolNpc, elite: built.elite };
    const agg = aggregate(run, foeCtx);

    if (!previewRun) checkStatAchievements(run, agg);
    // M01 威慑（本场 buff 的聚合值）+ 即时削弱 E11「挫锋」（记录在 run.enemyPowerDown 上）：
    // 两者相加后一起压敌人力量，上限 80%（别把敌人打成 0 攻击）。
    const foePowerDown = Math.max(0, Math.min(0.8,
      Math.max(0, Number(run.enemyPowerDown) || 0) + Math.max(0, Number(agg.enemyPowerDown) || 0)));
    if (foePowerDown > 0) built.foe.power = Math.max(1, Math.round(built.foe.power * (1 - foePowerDown)));
    const foeHpDown = Math.max(0, Math.min(ENEMY_MAXHP_DOWN_CAP, Number(run.enemyMaxHpDown) || 0));
    if (foeHpDown > 0) built.foe.hp = Math.max(1, Math.round(built.foe.hp * (1 - foeHpDown)));
    const maxHpMul = agg.maxHpMul, powerMul = agg.powerMul;

    const mirrorFrame = {};
    const adjustMe = (me) => {
      const external = { power: me.power, agility: me.agility, speed: me.speed, maxHp: me.maxHp };
      // 联机版：塔内事件临时授予、账号没学的技能，只在本局战斗体里补一份；
      // 不写 State.skills（那是服务端权威存档）。
      if (ONLINE && !isHeroRun(run) && Array.isArray(run.grantedSkills) && run.grantedSkills.length) {
        me.skills = Array.isArray(me.skills) ? me.skills.slice() : [];
        for (const raw of run.grantedSkills) {
          const sid = Number(String(raw).split(':')[0]);
          if (!(sid > 0)) continue;
          const has = me.skills.some((s2) => Number(s2 && typeof s2 === 'object' ? s2.id : String(s2).split(':')[0]) === sid);
          if (!has) me.skills.push({ id: sid, level: 1 });
        }
      }
      run.baseMaxHp = Math.max(1, Number(me.maxHp) || 0);
      applyMirrorStats(run, me);
      const inherited = mirrorStatsOf(run);
      const frame = mirrorFrame.stats = {};
      for (const key of MIRROR_STAT_KEYS) frame[key] = Object.assign({}, inherited[key]);
      mirrorFrame.external = external;
// 本层削弱（三侠大招留下的）：生命上限 / 属性 / 锁武技
      const debuffs = Array.isArray(run.debuffs) ? run.debuffs : [];
      const dMaxHp = debuffs.filter((d) => d.kind === 'maxHp').reduce((a, d) => a * (1 - (Number(d.pct) || 0)), 1);
      const dPower = debuffs.filter((d) => d.kind === 'stat' && d.stat === 'power').reduce((a, d) => a * (1 - (Number(d.pct) || 0)), 1);
      const dAgi = debuffs.filter((d) => d.kind === 'stat' && d.stat === 'agility').reduce((a, d) => a * (1 - (Number(d.pct) || 0)), 1);
      const dSpd = debuffs.filter((d) => d.kind === 'stat' && d.stat === 'speed').reduce((a, d) => a * (1 - (Number(d.pct) || 0)), 1);
      const stickyHp = Math.max(0, Number(run.hpBonus) || 0);
      const winMaxHp = Math.max(0, Number(run.winMaxHp) || 0);
      const spendHp = run.spendGain ? Math.max(0, Number(run.spendGain.hp) || 0) : 0;
      // 空血上限增益只放大当前未填满的生命上限。
      const emptyPct = Math.max(0, Number(agg.emptyMaxHpMul) || 0);
      const flatHp = Math.max(0, Number(run.winHpFlat) || 0) + spendHp + Math.max(0, Number(agg.startMaxHpFlat) || 0);
      const baseMaxHp = Math.max(1, Math.round(me.maxHp * (1 + maxHpMul + stickyHp + winMaxHp) * dMaxHp) + flatHp);
      const emptyPart = Math.max(0, Math.round(baseMaxHp * emptyPct));
      const maxHp = baseMaxHp + emptyPart;

      const wBoost = run.weaponBoost || {};
      let weaponMul = 1;
      for (const key of Object.keys(wBoost)) {
        const inst = runWeapons(run).find((w) => Number(w.id) === Number(key));
        if (inst) weaponMul = Math.max(weaponMul, 1 + Number(wBoost[key] || 0));
      }
      const sBoost = run.skillBoost || {};

      const cosmosFirst = Number(sBoost[PICKABLE_COSMOS] || 0) > 0 ? 1 : 0;
      // 秘技通神（C33）的技能加成走独立通道 `me.skillBoost`（技能id → 比例）。
      // 绝对防御/龟甲术由 sim 的 passiveSkillBoost 读同一字段。
      const sb = {};
      for (const key of Object.keys(sBoost)) {
        if (Number(key) === PICKABLE_COSMOS) continue;
        const v = Number(sBoost[key]) || 0;
        if (v > 0) sb[Number(key)] = v;
      }
      if (Object.keys(sb).length) me.skillBoost = Object.assign({}, me.skillBoost, sb);

      applyEnvToFoe(run, built.foe);
      me.power = Math.max(1, Math.round(me.power * (1 + powerMul) * dPower * weaponMul));
      me.agility = Math.max(1, Math.round(me.agility * dAgi * (1 + agg.agilityMul)));
      me.speed = Math.max(1, Math.round(me.speed * dSpd * (1 + agg.speedMul)));
      if (run.spendGain) {
        for (const k of ['power', 'agility', 'speed']) me[k] += Math.max(0, Number(run.spendGain[k]) || 0);
      }

      me.power += Math.max(0, Number(run.winStatPower) || 0);
      me.agility += Math.max(0, Number(run.winStatAgility) || 0);
      me.speed += Math.max(0, Number(run.winStatSpeed) || 0);

      const startFlatStat = Math.max(0, Number(agg.startStatFlat) || 0);
      if (startFlatStat) { me.power += startFlatStat; me.agility += startFlatStat; me.speed += startFlatStat; }
      for (const d of debuffs) {
        if (d.kind !== 'lock') continue;
        if (d.what === 'weapon') me.weapons = (me.weapons || []).filter((w) => Number(w.id) !== Number(d.id));
        // me.skills 是 {id, level} 对象数组（main.js 的 mySkills().map(...)），
        // 于是「锁技能」永远删不掉（只有武器锁生效）。这里把对象与旧的 "id:lv" 字符串都兼容。
        else me.skills = (me.skills || []).filter((s2) => {
          const sid = Number(s2 && typeof s2 === 'object' ? s2.id : String(s2).split(':')[0]);
          return sid !== Number(d.id);
        });
      }
      const beforeEnvSpeed = me.speed;
      applyEnvToMe(run, me);
      const envSpeedMul = me.speed / Math.max(1, beforeEnvSpeed);
      const envModsMine = Object.assign({}, me.mods || {});
      // 终乘烙印（C49「终焉烙印」）：所有加算 / 成长都算完之后再乘一遍。
      // 力/敏/速/生命上限 ×(1 + 0.25×存在层 + 0.5×损毁层)
      // 注意 maxHp 与当前血量一起放大，保持「当前血量占上限的比例」不变。

      const healBonus = fragileHealBonus(run);
      const finalMul = fragileFinalMul(run);
      const scaledMaxHp = finalMul === 1 ? maxHp : Math.max(1, Math.round(maxHp * finalMul));
      if (finalMul !== 1) {
        me.power = Math.max(1, Math.round(me.power * finalMul));
        me.agility = Math.max(1, Math.round(me.agility * finalMul));
        me.speed = Math.max(1, Math.round(me.speed * finalMul));
        me.hp = Math.max(1, Math.min(scaledMaxHp, Math.round(me.hp * finalMul)));
      } else {
        me.hp = Math.max(1, Math.min(scaledMaxHp, me.hp));
      }

// maxHpMul 的「回复等量生命」= 按比例继承到新上限（正增益不亏比例、负增益同步缩血）
      me.maxHp = scaledMaxHp;
      const initHp = Math.max(1, Math.min(baseMaxHp, hpAbsOf(run, baseMaxHp)));
      me.hp = Math.max(1, Math.min(maxHp, initHp));
      if (!(Number(run.hpAbs) > 0)) run.hpAbs = me.hp;
      // 开战回血按本场 maxHp 计算，且必须在进场裁血后执行。
      // trialDry 在 Sim 前封疗，因此这里也必须检查。
      const foeSealsHeal = !!(D().mechSealsHeal && D().mechSealsHeal(built && built.foe && built.foe.mech));
      if (agg.startHealPct > 0 && me.maxHp > 0 && !foeSealsHeal) {
        const beforeHeal = me.hp;

        const gain = Math.max(1, Math.round(me.maxHp * agg.startHealPct));
        me.hp = Math.min(me.maxHp, me.hp + gain);
        run.hpAbs = me.hp;
        agg.startHealGain = me.hp - beforeHeal;      // 实际回血量（可能被本场上限截断）
        agg.startHealRef = me.maxHp;
      }

      run.lastMaxHp = scaledMaxHp;
      run.lastHp = Math.min(me.hp, scaledMaxHp);
      // 记下本场真正的上限，供「非战斗期间」的绝对回血与裁血使用
      // （尤其是第一场：那时还没有任何历史血量，必须以本场上限为基准）。
      run.refMaxHp = maxHp;
      const mods = {};
      if (agg.critBonus) mods.critBonus = agg.critBonus;
      if (agg.critDmgBonus) mods.critDmgBonus = agg.critDmgBonus;
      if (agg.dodgeBonus) mods.dodgeBonus = agg.dodgeBonus;
      if (agg.takenMul) mods.takenMul = agg.takenMul;
      // 挑战塔专属字段需要显式复制。
      if (agg.openerPowerMul) mods.openerPowerMul = agg.openerPowerMul;
      if (agg.fatiguePowerMul) mods.fatiguePowerMul = agg.fatiguePowerMul;
      if (agg.openerRounds) mods.openerRounds = agg.openerRounds;
      if (agg.dodgeMul) mods.dodgeMul = agg.dodgeMul;
      if (agg.regenPct) mods.regenPct = agg.regenPct;
      if (agg.lifestealPct) mods.lifestealPct = agg.lifestealPct;
      if (agg.shellPct) mods.shellPct = agg.shellPct;
      if (agg.openStrikePct) mods.openStrikePct = agg.openStrikePct;
      if (agg.mustHitFirst) mods.mustHitFirst = 1;
      if (agg.firstSkillFree) mods.firstSkillFree = 1;

      if (cosmosFirst) mods.cosmosFirst = 1;
      if (agg.dmgMul !== 1) mods.dmgMul = agg.dmgMul;
      if (agg.thornsPct) mods.thornsPct = Math.min(0.6, agg.thornsPct);
      if (agg.mustHitAll) mods.mustHitAll = 1;
      if (agg.firstHitZero) mods.firstHitZero = 1;
      if (agg.firstHitZeroName) mods.firstHitZeroName = agg.firstHitZeroName;
      if (agg.firstHitZeroFreeTurn) mods.firstHitZeroFreeTurn = 1;

      const grownTaken = winTakenMulOf(run);
      if (grownTaken > 0) mods.takenMul = combineTakenMul(mods.takenMul, -Math.min(agg.winTakenMulCap || grownTaken, grownTaken));
      if (agg.reflectImmune) mods.reflectImmune = agg.reflectImmune;
      // 治疗烙印：sim 的 healOf() 读的是 fighter 顶层的 healMul（不是 me.mods 里的字段），
      // 所以这里要把面板字段一起写上。
      if (healBonus > 0) me.healMul = 1 + healBonus;
      if (agg.emptyMaxHpMul) mods.emptyMaxHpMul = agg.emptyMaxHpMul;
      // 回合开始类（越战越勇 / 后发制人 / 玉石俱焚 / 风影身法）—— sim 侧按这些字段结算。
      if (agg.roundStatPct) mods.roundStatPct = agg.roundStatPct;
      if (agg.catchUpPct) mods.catchUpPct = agg.catchUpPct;
      if (agg.roundMaxHpMul > 0 && agg.roundMaxHpMul < 1) mods.roundMaxHpMul = agg.roundMaxHpMul;
      if (agg.firstDodge) mods.firstDodge = agg.firstDodge;
      if (agg.firstDodgeFreeTurn) mods.firstDodgeFreeTurn = 1;

      if (agg.enemyHpDrainPct) {
        mods.enemyHpDrainPct = Math.min(1, Math.max(0, Number(agg.enemyHpDrainPct) || 0));
        mods.enemyHpDrainNote = '血蚀印记';
      }

      if (agg.openKill) mods.openKill = 1;

      if (agg.weaponFreeUses) mods.weaponFreeUses = agg.weaponFreeUses;
      if (agg.weaponBoostUses) {
        mods.weaponBoostUses = agg.weaponBoostUses;
        mods.weaponBoostPowerMul = agg.weaponBoostPowerMul || 0;
        mods.weaponBoostMustHit = agg.weaponBoostMustHit || 0;
        mods.weaponBoostReflectImmune = agg.weaponBoostReflectImmune || 0;
        mods.weaponBoostFatigueMul = agg.weaponBoostFatigueMul || 0;
      }
      if (agg.lowHpPowerMul || agg.lowHpAgilityMul || agg.lowHpSpeedMul || agg.lowHpFinalMul ||
          agg.lowHpTakenMul || agg.lowHpLifestealPct || agg.lowHpRegenPct) {
        if (agg.lowHpPowerMul) mods.lowHpPowerMul = agg.lowHpPowerMul;
        if (agg.lowHpFinalMul) mods.lowHpFinalMul = agg.lowHpFinalMul;
        if (agg.lowHpAgilityMul) mods.lowHpAgilityMul = agg.lowHpAgilityMul;
        if (agg.lowHpSpeedMul) mods.lowHpSpeedMul = agg.lowHpSpeedMul;
        if (agg.lowHpTakenMul) mods.lowHpTakenMul = Math.max(-0.9, agg.lowHpTakenMul);
        if (agg.lowHpLifestealPct) mods.lowHpLifestealPct = agg.lowHpLifestealPct;
        if (agg.lowHpRegenPct) { mods.lowHpRegenPct = agg.lowHpRegenPct; mods.lowHpRegenAt = agg.lowHpRegenAt || 0.5; }

        mods.lowHpAt = agg.lowHpAt || agg.lowHpRegenAt || 0.5;
      }

      if (agg.revivePct) {
        const rev = reviveInfoOf(run);
        const left = rev ? rev.left : Math.max(1, Math.floor(agg.reviveMax || 1));
        for (let i = 0; i < left; i++) {
          mods.deathSaves = (mods.deathSaves || []).concat([{ healPct: agg.revivePct, statMul: agg.reviveStatMul || 0, revive: 1 }]);
        }
      }
      if (agg.deathSaves.length) mods.deathSaves = (mods.deathSaves || []).concat(agg.deathSaves);
      for (const [k, v] of Object.entries(envModsMine || {})) {
        if (!v) continue;
        if (k === 'takenMul' || k === 'lowHpTakenMul') mods[k] = combineTakenMul(mods[k], v);
        else mods[k] = (Number(mods[k]) || 0) + v;
      }
      me.mods = mods;
      applyMirrorCombat(run, me);

      const factors = { power: (1 + powerMul) * dPower * weaponMul * finalMul,
        agility: dAgi * (1 + agg.agilityMul) * finalMul,
        speed: dSpd * (1 + agg.speedMul) * envSpeedMul * finalMul,
        maxHp: (1 + maxHpMul + stickyHp + winMaxHp) * dMaxHp * (1 + emptyPct) * finalMul };
      for (const key of MIRROR_STAT_KEYS) {
        frame[key].mul *= factors[key];
        frame[key].flat = Number(me[key]) - Number(external[key]) * frame[key].mul;
      }
      // x0 层那一场（entry.x00，即「觐见魔王」）额外吃「玩家此前上交过的增益」的快照加成
      if (built.foe && built.foe.patrol) {
        const foe = built.foe;
        foe.power = Math.max(1, Math.round(Number(me.power) || 1));
        foe.agility = Math.max(1, Math.round(Number(me.agility) || 1));
        foe.speed = Math.max(1, Math.round(Number(me.speed) || 1));
        foe.hp = Math.max(1, Math.round(Number(me.hp) || 1));
        foe.maxHp = Math.max(1, Math.round(Number(me.maxHp) || foe.hp));
        if (me.baseStats) foe.baseStats = Object.assign({}, me.baseStats);
        if (me.effects) foe.effects = Object.assign({}, me.effects);
        foe.masterLevel = Math.max(0, Number(me.masterLevel) || 0);

        delete foe.mods;
        delete foe.healMul;
        delete foe.skillBoost;

        foe.copiedFromPlayer = { power: foe.power, agility: foe.agility,
          speed: foe.speed, hp: foe.hp, maxHp: foe.maxHp };
        if (entry.x00) {
          applyPatrolTollToFoe(run, foe);

          applyDemonLordLives(foe);
        } else {
          // 寻常「巡视」层的魔王也加强为两条命：第二条命只回 75% 生命上限；
          // 不吃 x00 的 +20% 上限 / 减伤，也不吃破碎终焉烙印。
          const P = D().PATROL || {};
          applyDemonLordLives(foe, { lives: Number(P.patrolLives) || 1,
            healPct: P.patrolLifeHealPct == null ? 0.75 : P.patrolLifeHealPct,
            maxHpMul: 0, takenMul: 0, brands: 0, perBrand: 0 });
        }

        const blade = heroBladeOf(run);
        if (blade && blade.final && blade.on && (blade.powerCut > 0 || blade.hpCut > 0)) {
          foe.power = Math.max(1, Math.round(foe.power * (1 - blade.powerCut)));
          foe.maxHp = Math.max(1, Math.round(foe.maxHp * (1 - blade.hpCut)));
          foe.hp = Math.min(foe.maxHp, Math.max(1, Math.round(foe.hp * (1 - blade.hpCut))));
          foe.heroCounter = '王者之剑·断镜 ×' + blade.stacks;
        }
      }
    };
    if (previewRun) return { ok: true, foe: built.foe, adjustMe, mirrorFrame };
    const fighter = isHeroRun(run) ? TowerHero.fighter(run.hero) : null;
    // 掉落种子必须先于战斗快照保存，重进与回滚才会沿用同一份。
    if (mode === 'endless' && run.battleChoiceSeed == null) {
      run.battleSerial = Math.max(0, Math.floor(Number(run.battleSerial) || 0)) + 1;

      run.battleChoiceSeed = (hashSeedText(['battle', run.salt, run.layer, run.idx,
        run.battleSerial].join('|')) % 0xFFFFFFFE) + 1;
    }
    run.attempt = mode + '_' + Date.now() + '_' + (++attemptSeq);
    snapshotBattle(run);
    if (fighter) adjustMe(fighter);
    save();
    const toasts = takeAchievementToasts(run);
    return { ok: true, token: run.attempt, entry, info: entryInfo(entry, run.layer, isLastBattle), foe: built.foe,
      elite: built.elite, region: regionOf(entry), hpRatio: fighter ? 1 : run.carry, fighter, adjustMe,
      effMaxHp: () => Math.max(1, Number(run.lastMaxHp) || Math.max(1, Number(built.foe && built.foe.hp) || 1)),
      debuffs: (run.debuffs || []).slice(), achievements: toasts,
      battleNo: run.idx + 1, battleCount: run.plan.length, layer: run.layer };
  }
