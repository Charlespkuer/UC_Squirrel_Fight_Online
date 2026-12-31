  const MIRROR_STAT_KEYS = ['power', 'agility', 'speed', 'maxHp'];
  const MIRROR_COMBAT_KEYS = ['critBonus', 'critDmgBonus', 'dodgeBonus', 'dodgeMul', 'takenMul',
    'regenPct', 'lifestealPct', 'shellPct', 'thornsPct', 'reflectImmune', 'mustHitAll'];

  // 存档数值收口：浮点求和会留下 4.800000000000001 这种尾巴，照影面板会原样显示。
  // 统一保留 4 位小数（治疗/闪避/减伤这些都够用），同时保证快照往返不再漂移。
  function roundMirrorNumber(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : n;
  }

  function cleanMirrorCombat(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out = {};
    for (const key of MIRROR_COMBAT_KEYS) {
      if (value[key] == null) continue;
      const v = Number(value && value[key]);
      if (Number.isFinite(v) && v) out[key] = roundMirrorNumber(v);
    }
    for (const key of ['dmgMul', 'healMul']) {
      if (value[key] == null) continue;
      const v = Number(value && value[key]);
      if (Number.isFinite(v) && (key === 'healMul' ? v >= 0 : v > 0) && v !== 1) out[key] = roundMirrorNumber(v);
    }
    return out;
  }

  function applyMirrorCombat(run, me) {
    if (!run || run.mode !== 'endless') return;
    const saved = run.mirrorSnapshot && run.mirrorSnapshot.combat;
    if (!saved) return;
    const combat = cleanMirrorCombat(saved), mods = me.mods || (me.mods = {});
    for (const key of MIRROR_COMBAT_KEYS) {
      if (!combat[key]) continue;
      if (key === 'reflectImmune' || key === 'mustHitAll') mods[key] = Math.max(Number(mods[key]) || 0, combat[key]);

      else if (key === 'takenMul') mods[key] = combineTakenMul(mods[key], combat[key]);
      else mods[key] = (Number(mods[key]) || 0) + combat[key];
    }
    if (combat.dmgMul != null) mods.dmgMul = (mods.dmgMul == null ? 1 : Number(mods.dmgMul)) * combat.dmgMul;
    if (mods.thornsPct) mods.thornsPct = Math.min(0.6, mods.thornsPct);
    if (combat.healMul != null) me.healMul = roundMirrorNumber(Math.max(0, (me.healMul == null ? 1 : Number(me.healMul)) + combat.healMul - 1));
  }

  function mirrorCombatAtFirstRound(actor) {
    const combat = cleanMirrorCombat(actor.mods || {});
    if (actor.healMul != null) combat.healMul = Number(actor.healMul);
    return cleanMirrorCombat(combat);
  }

  // 带这些 mod 的增益不进入快照。
  const MIRROR_INRUN_MODS = Object.freeze([
    'catchUpPct', 'roundStatPct', 'roundMaxHpMul',
    'startHealPct', 'layerFirstHealPct', 'startStatFlat', 'startMaxHpFlat', 'emptyMaxHpMul',
    'enemyHpDrainPct', 'firstDodge', 'firstDodgeFreeTurn', 'firstDodgeName', 'firstHitZero', 'firstHitZeroFreeTurn', 'firstHitZeroName', 'firstSkillFree', 'mustHitFirst',
    'openStrikePct', 'openKill',
    'winMaxHpPct', 'winMaxHpCap', 'winMaxHpFlat', 'winStatAfter10', 'winTakenMulPct', 'winTakenMulCap',
    'killPowerPct', 'killPowerCap', 'eliteHealAfter', 'eliteMaxHpAfter',
    'lowHpAt', 'lowHpPowerMul', 'lowHpAgilityMul', 'lowHpSpeedMul', 'lowHpFinalMul', 'lowHpTakenMul',
    'lowHpLifestealPct', 'lowHpRegenPct', 'lowHpRegenAt',
    'dmgMulType', 'dmgMulMech', 'dmgMulElite',
    'revivePct', 'reviveStatMul', 'reviveFirstPct',
    'x10Boost',
    'rarityBoost', 'commonMul', 'epicMul', 'legendMul',
    'globalMul',
    'coinBoostPct', 'fragileCoinAddAlive', 'fragileCoinAddBurned',
    'shopDiscount', 'shopHalf', 'postBattleShop', 'postBattleShopDiscount', 'postBattleMintShop',
    'shopEnterCoins', 'shopSpendHp', 'shopSpendLimited', 'shopSpendStat', 'shopSpendStep',
    'shopSpendTierSize', 'shopSpendTiers',
    'sellValue', 'sellGrowthPerWin', 'instantCoins', 'instantRetry', 'layerRestart',
    'rerollTiltMul', 'limitedDefaultRerollPaid',
    'pickWeaponPct', 'pickSkillPct',
    'powerPerEmptySlot', 'powerPerPermBuff', 'powerPerPermBuffEnchantedWeight',
    'openerPowerMul', 'fatiguePowerMul', 'openerRounds', 'weaponFreeUses', 'weaponBoostUses',
    'weaponBoostPowerMul', 'weaponBoostMustHit', 'weaponBoostReflectImmune', 'weaponBoostFatigueMul',
    'dodgeMul',
  ]);

  function mirrorAbsorbableBuff(id) {
    const def = D().BUFF_BY_ID[id];
    if (!def) return false;
    const m = def.mods || {};
    return !MIRROR_INRUN_MODS.some((key) => m[key] != null);
  }

  // 照影取样用克隆：剔除纯局内增益、清零成长/运营字段，避免它们通过 adjustMe 混进快照。
  function mirrorProbeRun(run) {
    const probe = cloneRun(run);
    probe.phase = null; probe.choices = null; delete probe.attempt;
    probe.idx = Math.max(0, (probe.plan || []).length - 1);
    const keep = (row) => !!(row && mirrorAbsorbableBuff(row.id));
    probe.permanent = (probe.permanent || []).filter(keep);
    probe.limited = (probe.limited || []).filter(keep);
    probe.buffs = (probe.buffs || []).filter(keep);

    probe.weaponBoost = {}; probe.skillBoost = {};
    for (const key of ['killPower', 'bonusPower', 'winMaxHp', 'winHpFlat', 'winStatPower', 'winStatAgility',
      'winStatSpeed', 'winTakenMul', 'rarityBoost', 'fragileCoinBase', 'enemyMaxHpDown', 'enemyPowerDown',
      'shopSpend', 'shopSpendProcs', 'shopSpendLimited', 'shopDiscount', 'shopDiscountPct', 'shopHalfPending']) {
      probe[key] = 0;
    }
    delete probe.spendGain;
    probe.fragileCoinBurned = [];
    probe.env = []; probe.debuffs = [];
    return probe;
  }

  function cleanMirrorSnapshot(value) {
    if (!value || value.version !== 1 || !value.stats) return null;
    const through = Math.max(0, Math.floor(Number(value.absorbedThrough) || 0));
    if (!through || through % 100) return null;
    const stats = {};
    for (const key of MIRROR_STAT_KEYS) {
      const part = value.stats[key], mul = Number(part && part.mul), flat = Number(part && part.flat);
      if (!Number.isFinite(mul) || mul <= 0 || !Number.isFinite(flat)) return null;
      stats[key] = { mul, flat };
    }
    const source = { layer: through, firstRound: true };
    for (const key of MIRROR_STAT_KEYS) source[key] = Math.max(1, Number(value.source && value.source[key]) || 1);
    return { version: 1, absorbedThrough: through, stats, source, combat: cleanMirrorCombat(value.combat) };
  }

  function mirrorStatsOf(run) {
    const snap = run && run.mode === 'endless' && cleanMirrorSnapshot(run.mirrorSnapshot);
    const stats = {};
    for (const key of MIRROR_STAT_KEYS) stats[key] = snap ? snap.stats[key] : { mul: 1, flat: 0 };
    return stats;
  }

  function mirrorStatValue(run, key, value) {
    const part = mirrorStatsOf(run)[key];
    return Math.max(1, Math.round(Number(value) * part.mul + part.flat));
  }

  function applyMirrorStats(run, me) {
    if (!run || run.mode !== 'endless' || !run.mirrorSnapshot) return;
    const ratio = clamp01(Number(me.hp) / Math.max(1, Number(me.maxHp) || 1));
    for (const key of MIRROR_STAT_KEYS) me[key] = mirrorStatValue(run, key, me[key]);
    me.hp = Math.max(1, Math.round(me.maxHp * ratio));
  }

  function freezeMirrorSnapshot(run) {
    const layer = Math.max(1, Math.floor(Number(run.layer) || 1));
    const prior = cleanMirrorSnapshot(run.mirrorSnapshot);
    if (prior && prior.absorbedThrough >= layer) return prior;
    const probe = mirrorProbeRun(run);
    const prepared = nextBattle('endless', probe);
    if (!prepared.ok) return null;
    const hero = isHeroRun(run) ? TowerHero.fighter(run.hero) : null;
    const st = hero ? Object.assign({ hp: hero.maxHp }, hero, { hp: hero.maxHp }) : State.totalStats({ useProps: false }), account = hero ? hero.baseStats : S();
    const cap = Math.max(1, Math.round(Number(st.hp) || 1));
    const liveHp = currentHp(run), ratio = liveHp.maxHp > 0 ? clamp01(liveHp.hp / liveHp.maxHp) : clamp01(run.carry);
    const me = { power: st.power, agility: st.agility, speed: st.speed, maxHp: cap, hp: Math.max(1, Math.round(cap * ratio)),
      baseStats: { power: account.power, agility: account.agility, speed: account.speed },
      weapons: [], skills: [], effects: hero ? {} : (State.equipmentEffects ? State.equipmentEffects() : {}) };
    // 只跑 adjustMe：不再跑 Sim 的首轮光环/幻兽，也不做低血条件取样。
    // 于是后发制人、战斗续航、开场固定值这些纯局内效果不会改变快照。
    prepared.adjustMe(me);
    if (!prepared.mirrorFrame || !prepared.mirrorFrame.stats) return null;
    const stats = {};
    for (const key of MIRROR_STAT_KEYS) stats[key] = Object.assign({}, prepared.mirrorFrame.stats[key]);
    const source = { layer: layer, firstRound: true, power: me.power, agility: me.agility, speed: me.speed, maxHp: me.maxHp };
    return cleanMirrorSnapshot({ version: 1, absorbedThrough: layer, stats,
      source: source, combat: mirrorCombatAtFirstRound(me) });
  }

  function clearMirrorBuild(run, mirror) {

    const blade = bladeRowOf(run);
    for (const row of (run.permanent || []).concat(run.limited || [])) {
      if (row.id !== D().MIRROR.id && !D().isBladeId(row.id)) {
        logBuff(run, row.id, 'lose', { stacks: row.stacks || 1, detail: '封存进照影之境' });
      }
    }
    run.permanent = [mirror]; run.limited = blade ? [blade] : []; run.buffs = [];
    for (const key of ['killPower', 'bonusPower', 'hpBonus', 'winMaxHp', 'winHpFlat', 'winStatPower', 'winStatAgility',
      'winStatSpeed', 'winTakenMul', 'sellBonus', 'shopSpend', 'shopSpendProcs', 'shopSpendLimited', 'permSlots',
      'fragileMulBase', 'fragileMulBurned', 'fragileHealBase', 'fragileCoinBase', 'rarityBoost', 'enemyMaxHpDown',
      'enemyPowerDown', 'shopDiscount', 'shopDiscountPct', 'shopHalfPending', 'legendPity']) run[key] = 0;
    for (const key of ['fragileGot', 'pickGot', 'fragileSeeds', 'weaponBoost', 'skillBoost']) run[key] = {};
    for (const key of ['fragileBase', 'fragileBurned']) run[key] = { power: 0, agility: 0, speed: 0 };
    for (const key of ['instantIds', 'pickBuffIds', 'permSlotIds', 'slotFreeIds', 'deferredPicks', 'fragileHealBurned',
      'fragileCoinBurned', 'brokenMarks', 'patrolTolls', 'env', 'debuffs']) run[key] = [];
    for (const key of ['spendGain', 'pendingPick', 'patrolShopGift', 'patrolShopSpend', 'patrolFoeGain', 'retrySnap',
      'shop', 'choices', 'choicesKind', 'choiceQueue', 'pendingRetry', 'battleChoiceSeed',
      'lastSacrifice', 'pendingAfterShop']) delete run[key];
    // 试炼币与铸币(retryToken)是已赚到的余额；只清旧战前快照，不抹钱包。
    run.mintGroup = -1; run.envCoinMul = 1; run.reviveUsed = 0; run.reviveLayer = 0;
  }

  function mirrorStacks(run) {
    const row = ((run && run.permanent) || []).find((b) => b && b.id === D().MIRROR.id);
    return row ? Math.max(1, Math.floor(Number(row.stacks) || 1)) : 0;
  }

  function mirrorPickupPending(run) {
    if (!run || run.phase !== 'mirror') return false;
    return Math.floor(Number(run.mirrorTaken) || 0) !== Math.floor(Number(run.layer) || 0);
  }

  // 照影之境无需腾出永久槽位，不能触发 addBuff 的替换流程。
  function takeMirrorReward() {
    const run = endless().run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    if (run.phase !== 'mirror') return { ok: false, msg: '现在没有可以拾取的东西。' };
    if (!mirrorPickupPending(run)) return { ok: false, msg: '这一份已经拾取过了。' };
    const id = D().MIRROR.id;
    const def = D().BUFF_BY_ID[id];
    let first = false, row = (run.permanent || []).find((b) => b && b.id === id);
    if (row) {
      row.stacks = Math.max(1, Math.floor(Number(row.stacks) || 1)) + 1;
    } else {
      first = true;
      row = { id: id, stacks: 1, at: nextAcqSeq(run), uid: nextUid(run) };

      run.permanent = [row].concat(run.permanent || []);
    }
    run.mirrorTaken = Math.max(1, Math.floor(Number(run.layer) || 1));
    logBuff(run, id, 'get', { detail: (def ? def.name : id) + ' 第 ' + row.stacks + ' 层' });
    save();
    return { ok: true, id: id, name: def ? def.name : id, stacks: row.stacks, first: first };
  }

  function enterMirrorWorld() {
    const run = endless().run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    if (run.phase !== 'mirror') return { ok: false, msg: '现在不在镜中世界的入口。' };
    if (mirrorPickupPending(run)) return { ok: false, msg: '先把这一件拾取了。' };
    const through = Math.max(1, Math.floor(Number(run.layer) || 1));
    const old = cleanMirrorSnapshot(run.mirrorSnapshot);
    if (!old || old.absorbedThrough < through) {
      const hp = currentHp(run), ratio = hp.maxHp > 0 ? clamp01(hp.hp / hp.maxHp) : clamp01(run.carry);
      const snapshot = freezeMirrorSnapshot(run);
      if (!snapshot) return { ok: false, msg: '未能封存本轮首回合属性，请重试。' };
      const mirror = (run.permanent || []).find((row) => row.id === D().MIRROR.id);
      if (!mirror) return { ok: false, msg: '先把这一件拾取了。' };
      run.mirrorSnapshot = snapshot;
      clearMirrorBuild(run, mirror);
      run.baseMaxHp = Math.max(1, Math.round(Number(heroBaseHp(run)) || 1));
      const cap = currentMaxHp(run);
      run.hpAbs = Math.max(1, Math.round(cap * ratio)); run.carry = ratio;
      run.lastMaxHp = cap; run.refMaxHp = cap; run.lastHp = run.hpAbs;
    }
    run.phase = null;
    delete run.mirrorTaken;
    advanceLayer(run, 'endless');
    save();
    return { ok: true, layer: run.layer, stacks: mirrorStacks(run) };
  }
