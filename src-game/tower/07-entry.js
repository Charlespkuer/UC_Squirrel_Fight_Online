  function entryInfo(entry, layer, isLast) {
    const elite = isEliteEntry(entry, layer != null ? layer : entry._layer, isLast);
    if (entry.kind === 'hero') return { name: HERO_NAME[entry.anim], anim: entry.anim, type: '三侠位', mechDesc: '', elite: false };
    if (entry.kind === 'campaign') {
      const b = D().CAMPAIGN_BOSS_BY_ID[entry.id] || {};
      return { id: entry.id, name: b.name || '征战首领', anim: 'campaign', campaign: true, mcFrame: b.mcFrame || 1,
        type: b.type || '征战首领', mechDesc: b.mechDesc || '', patternDesc: b.patternDesc || '',
        elite: true, mechs: (b.mech || []).slice() };
    }
    if (entry.kind === 'warlord') {
      // 预告必须显示这一层实际会遇到的那只变体与实际穿的套装（同层固定 → 预告 = 实战）：
      // 非 10 的整数层抽到的狂战松鼠穿的是普通套装，预告里也不能画成狂战套。
      const w = D().warlordFor(entry._layer, entry._salt);

      if (entry.audience === 'guard') {
        return { name: w.name, squirrel: true, gear: gearKeyOf(entry._layer, w), elite: true,
          type: '魔王近卫 · 第 ' + (Number(entry.guardNo) || 1) + ' 关', guard: entry.guardNo,
          mechDesc: '觐见魔王的第一道门 —— 近卫' + (Number(entry.guardNo) || 1) + '：' + (w.mechDesc || '') +
            '；这一场**没有**战斗前后的增益奖励',
          patternDesc: w.patternDesc, mechs: w.mech.slice() };
      }
      return { name: w.name, squirrel: true, gear: gearKeyOf(entry._layer, w), elite: true, type: w.type,
        mechDesc: w.mechDesc, patternDesc: w.patternDesc, mechs: w.mech.slice() };
    }

    if (entry.kind === 'patrol') {

      const isKing = entry.audience === 'king' || entry.x00;

      const liveRun = (typeof endless === 'function') ? endless().run : null;
      const held = (liveRun && Array.isArray(liveRun.patrolTolls)) ? liveRun.patrolTolls.length : 0;
      return { name: D().patrolName ? D().patrolName(entry._layer) : D().PATROL.name,
        squirrel: true, patrol: entry,

        gear: (D().PATROL.classicGear || []).slice(),
        elite: true, boss: true, type: isKing ? '魔王 · 觐见' : '精英 首领',
        audience: isKing ? 'king' : null,
        mechDesc: (isKing
          ? '觐见魔王 —— 走过两名近卫，你终于站到了它面前。'
          : '开战时定格你进场那一刻的面板；持有全部武器与技能（真5）；' +
            '战斗失败时，上交一个本局当前还在生效的最高稀有度增益'),
        patternDesc: '全部武器 + 全部技能（真5）', mechs: [] };
    }
    if (entry.kind === 'npc') {
      const npc = D().NPC_BY_ID[entry.id];
      return { name: npc.name, anim: npc.anim, elite: elite, type: npc.type, mechDesc: npc.mechDesc, mechs: [npc.mech] };
    }
    const sq = entry.kind === 'trial' ? D().TRIAL_BY_ID[entry.id] : D().SQUIRREL_BY_ID[entry.id];
    return { name: sq.name, squirrel: true, gear: sq.gear, elite: elite, type: sq.type,
      mechDesc: sq.mechDesc || '', patternDesc: sq.patternDesc || '', mechs: (sq.mech || []).slice() };
  }

  function buildFoe(mode, layer, entry, salt, isLast) {
    const TD = D();
    const scale = mode === 'endless' && TD.endlessScaleParts ? TD.endlessScaleParts(layer) : null;
    const LT = mode === 'tower' ? TD.towerLevel(layer) : scale ? scale.level : TD.endlessLevel(layer);
    const M = mode === 'tower' ? TD.towerMult(layer) : scale ? scale.mult : TD.endlessMult(layer);

    const KM = mode === 'tower' ? 1
      : scale ? scale.depth : (TD.endlessDepthMul ? TD.endlessDepthMul(layer) : 1);
    const statBase = scale ? scale.statBase : GData.stagePlayerStat(LT);
    const hpBase = scale ? scale.hpBase : GData.stagePlayerHp(LT);
// 无尽段机制叠加：所有怪物按固定顺序追加机制
    const extra = [];
    const elite = isEliteEntry(entry, layer, isLast);
    let name, bias, npcType, skills = [], weapons = [], pattern = null, mech;
    let mechParams = null, wears = null, castable = undefined, campaign = null;
    if (entry.kind === 'hero') {
      const scale = (GData.STAGE_TYPE_SCALE && GData.STAGE_TYPE_SCALE[entry.anim]) || 1;
      bias = { power: scale, agility: scale, speed: scale, hp: 1 };
      name = HERO_NAME[entry.anim]; npcType = entry.anim;
      skills = [{ id: HERO_SKILL[entry.anim], level: Math.max(1, Math.min(15, Math.round(LT / 5))) }];
      mech = extra.slice();
    } else if (entry.kind === 'campaign') {

      const cb = TD.CAMPAIGN_BOSS_BY_ID[entry.id] || TD.CAMPAIGN_BOSSES[0];
      const up = Math.max(0, Math.floor((LT - 28) / 12));
      bias = cb.bias; name = cb.name; npcType = null;
      weapons = cb.weapons.map((w) => ({ id: w.id, level: Math.max(1, Math.min(15, w.level + up)) }));
      skills = cb.skills.map((k) => ({ id: k.id, level: Math.max(1, Math.min(15, k.level + up)) }));
      pattern = cb.pattern.slice();
      castable = Array.isArray(cb.castable) ? cb.castable.slice() : undefined;
      wears = null;

      mech = (cb.mech || []).slice();
      for (const m of extra) if (!mech.includes(m)) mech.push(m);
      campaign = { id: cb.id, bossId: cb.bossId, mcFrame: cb.mcFrame,
        bigName: cb.bigName, level: cb.level };
    } else if (entry.kind === 'squirrel' || entry.kind === 'trial' || entry.kind === 'warlord' || entry.kind === 'patrol') {

      const sq = entry.kind === 'patrol'
        ? { name: TD.patrolName ? TD.patrolName(layer) : TD.PATROL.name,
          bias: { power: 1, agility: 1, speed: 1, hp: 1 }, weapons: [], skills: [],
          pattern: [], mech: [], mechParams: null, castable: undefined }
        : entry.kind === 'warlord' ? TD.warlordFor(layer, salt)
          : entry.kind === 'trial' ? TD.TRIAL_BY_ID[entry.id] : TD.SQUIRREL_BY_ID[entry.id];
      bias = sq.bias; name = sq.name; npcType = null;
      const up = Math.max(0, Math.floor((LT - 28) / 12));
      weapons = sq.weapons.map((w) => ({ id: w.id, level: Math.max(1, Math.min(15, w.level + up)) }));
      skills = sq.skills.map((k) => ({ id: k.id, level: Math.max(1, Math.min(15, k.level + up)) }));
      pattern = sq.pattern.slice();

      wears = TD.wearsOf(gearKeyOf(layer, sq));
      mech = extra.slice();
      for (const m of sq.mech || []) if (!mech.includes(m)) mech.push(m);
      mechParams = sq.mechParams || null;

      castable = Array.isArray(sq.castable) ? sq.castable.slice() : undefined;
    } else {
      const npc = TD.NPC_BY_ID[entry.id];
      bias = npc.bias; name = npc.name; npcType = 'tw_' + npc.id;
      mech = [npc.mech];
      for (const m of extra) if (!mech.includes(m)) mech.push(m);
    }
    const eliteMul = elite ? 1.2 : 1;
    const stat = (b, mul) => Math.max(1, Math.round(statBase * (mul || TD.FOE_STAT_MUL) * M * KM * b * eliteMul));
    const hero = entry.kind === 'hero';
    const warlord = entry.kind === 'warlord';
    const powMul = hero ? TD.FOE_HERO_POWER_MUL
      : warlord ? TD.FOE_WARLORD_POWER_MUL
        : campaign ? TD.FOE_CAMPAIGN_POWER_MUL : TD.FOE_TRIAL_POWER_MUL;

    const earlyHp = TD.towerEarlyHpMul(layer, mode);
    const heroHp = hpBase * TD.FOE_HP_MUL * TD.FOE_HERO_HP_MUL * M * KM * bias.hp * earlyHp;
    const hpRatio = hero ? 1 : campaign ? TD.CAMPAIGN_HP_RATIO : warlord ? TD.WARLORD_HP_RATIO
      : mode === 'endless' && TD.endlessBossHpRatio ? TD.endlessBossHpRatio(bias.hp, layer) : TD.bossHpRatio(bias.hp, layer);
    const foe = {
      name, level: LT, npcType,
      power: stat(bias.power, TD.FOE_POWER_MUL * powMul),
      agility: stat(bias.agility), speed: stat(bias.speed),
      hp: Math.max(1, Math.round(heroHp * hpRatio)),
      weapons, skills, mech, pattern, mechParams, wears,
      castable,
    };
    const poolNpc = entry.kind === 'npc' || entry.kind === 'warlord' || entry.kind === 'campaign' || (entry.kind === 'trial');
    if (campaign) { foe.campaign = campaign; foe.bossKind = 'campaign'; }

    if (entry.kind === 'patrol') {
      const tools = [];
      const each = (map) => { if (map && map.each) map.each((id) => tools.push(Number(id))); };
      each(typeof weaponsMap !== 'undefined' ? weaponsMap : (typeof window !== 'undefined' ? window.weaponsMap : null));
      const wAll = tools.slice();
      const sAll = [];
      const smap = (typeof skillsMap !== 'undefined' ? skillsMap : (typeof window !== 'undefined' ? window.skillsMap : null));
      if (smap && smap.each) smap.each((id) => sAll.push(Number(id)));
      const lv = Math.max(1, Math.floor(Number(TD.PATROL.toolLevel) || 15));
      foe.weapons = (wAll.length ? wAll : [1]).map((id) => ({ id, level: lv }));
      foe.skills = sAll.map((id) => ({ id, level: lv }));
      foe.gears = (TD.PATROL.classicGear || []).map((g) => ({ id: g.id, type: g.type }));
      foe.patrol = true;

      foe.name = TD.patrolName ? TD.patrolName(layer) : TD.PATROL.name;
    }
    // 无尽塔仙鹤的后期技能收敛：只给这一种 foe 写字段，Sim 读取后只影响
    if (mode === 'endless' && entry.kind === 'hero' && entry.anim === 'xh'
        && typeof TD.endlessXhTune === 'function') {
      const tune = TD.endlessXhTune(layer);
      foe.xhSkillMul = tune.skill;
      foe.xhEarlyMul = tune.early;
    }
    return { foe, elite, poolNpc };
  }

  function startTowerRun() {
    // 只开放无尽塔；挑战塔入口不出现，这里也直接拒绝。
    if (ONLINE) return { ok: false, msg: '联机版只开放无尽塔。' };
    const lock = unlocked();
    if (!lock.ok) return lock;
    const t = tower();
    if (t.run) return { ok: false, msg: '本层挑战尚未结束。' };
    settleBlackTowerRewards();
    const s = S();

    if (!debug('noStageCost')) {
      if (!(s.props[BOOK_PROP] > 0)) return { ok: false, needsBook: true, msg: '挑战书不足，快去商店中购买吧！' };
      s.props[BOOK_PROP]--;
      if (s.props[BOOK_PROP] <= 0) delete s.props[BOOK_PROP];
    }
    const layer = t.maxLayer + 1;
    // buffVer 必须建局时就写上：否则第一次 normalizeRun 会把新加的 T04 当成旧档 T04 搬走。
    t.run = { mode: 'tower', layer, plan: buildPlan(layer, undefined, false, 'tower'), idx: 0, carry: 1, buffVer: D().BUFF_VER,
      permanent: [], limited: [], buffs: [], debuffs: [], pot: 0, choices: null };
    save();
    return { ok: true, layer };
  }

  function startEndlessRun(options) {

    if (ONLINE) {
      const levelLock = endlessUnlocked();
      if (!levelLock.ok) return levelLock;
    }
    const lock = ONLINE ? { ok: true } : unlocked();
    if (!lock.ok) return lock;
    const e = endless();
    if (e.run) return { ok: false, msg: '本局无尽挑战尚未结束。' };
    const opts = options || {};
    const created = opts.ruleset === 'hero' ? (window.TowerHero ? TowerHero.create(opts.hero) : { ok: false, msg: '勇者模块尚未加载。' }) : null;
    if (created && !created.ok) return created;
    const salt = (Date.now() % 1000000) + ':' + Math.floor(Math.random() * 1e6);
    const run = { ruleset: created ? 'hero' : 'default', hero: created ? created.hero : null, layer: 1, plan: buildPlan(1, salt, true), idx: 0, carry: 1, salt, buffVer: D().BUFF_VER,
      mode: 'endless', permanent: [], limited: [], coins: 0, score: 0, bestLayer: 0,
      // 即时削弱累计（E07/E08 生命上限、E11 攻击力）：拿到就记在这里，之后每场都生效。
      enemyMaxHpDown: 0, enemyPowerDown: 0,
      killPower: 0, bonusPower: 0, shop: null, phase: null, choices: null, choiceQueue: [], choicesKind: null, debuffs: [],

      patrolDoneBlock: 0, patrolDoneWins: 0,

      heroMentorMintDone: false, heroMentorPending: false,

      eventRegen: [],
      retryToken: 0, retrySnap: null,
      achievements: [], scoreLog: [], statPeaks: {}, pendingToasts: [], pendingAchievements: [],
      deathSaves: 0, reviveCount: 0, reviveTierPaid: 0, coinsSpent: 0, coinsSpentComplete: true,

      fragileAliveFull: 1 };
    run.runStats = createRunStats(run, true);

    // 首场前只写基础上限，hpAbs 未设置时才会按当前上限满血进场。
    run.baseMaxHp = Math.max(1, Math.round(Number(heroBaseHp(run)) || 0));
    e.run = run;
    save();
    return { ok: true, layer: 1 };
  }
