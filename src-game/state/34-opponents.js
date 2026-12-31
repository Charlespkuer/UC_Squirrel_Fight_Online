  const AI_PREFIX = ['松果', '橡果', '坚果', '瓜子', '松针', '尾巴', '树梢', '森林', '飞天', '闪电', '暴躁', '萌萌',
    '快乐', '无敌', '狂战', '吃瓜', '鼠胆', '大尾', '老', '小', '铁齿', '铜牙', '旋风', '疾风'];
  const AI_CORE = ['小弟', '小鼠', '大侠', '无双', '王者', '姐姐', '妹妹', '群众', '英雄', '达人', '杀手', '猎手',
    '终结者', '收藏家', '舞者', '王子', '公主', '一霸', '战神', '掌门', '小旋风', '大魔王', '掌门人', '小队长'];
  const AI_NICK = ['吱吱喳喳', '鼠你最棒', '鼠不尽的快乐', '鼠来运转', '松鼠妹妹', '啃果群众', '尾巴翘翘', '闪电鼠',
    '吃瓜小鼠', '鼠胆英雄', '森林一霸', '松果收藏家', '暴躁小鼠', '快乐松鼠', '鼠大王', '松涛依旧', '坚果猎人',
    '瓜子杀手', '老松鼠', '鼠门弄斧', '松间明月', '大尾巴狼', '树梢舞者', '松针小王子', '橡果终结者'];

  const AI_TITLE = ['', '', '', '', '的师傅', '的师兄', '的宿敌', '二世'];
  // 后面的字会被字段框裁掉 —— 所以不再生成 8~9 个字的「前缀+核心+称号」。
  const AI_NAME_MAX = 7;

  // 按汉字个数截断（只有兜底用；正常组合在生成时就保证放得下）。
  function clipAIName(name) {
    const chars = [...String(name == null ? '' : name)];
    return chars.length > AI_NAME_MAX ? chars.slice(0, AI_NAME_MAX).join('') : chars.join('');
  }

  function fitAIName(name, suffix) {
    const base = String(name == null ? '' : name);
    const extra = String(suffix == null ? '' : suffix);
    if (!extra) return base;
    return [...base + extra].length <= AI_NAME_MAX ? base + extra : base;
  }

  // 随机生成一个对手名字：固定昵称池或「前缀+核心词」，少数带称号。
  function randomAIName(rng) {
    const r = typeof rng === 'function' ? rng : Math.random;
    if (r() < 0.3) return clipAIName(AI_NICK[Math.floor(r() * AI_NICK.length)]);
    const name = AI_PREFIX[Math.floor(r() * AI_PREFIX.length)] + AI_CORE[Math.floor(r() * AI_CORE.length)];
    const title = AI_TITLE[Math.floor(r() * AI_TITLE.length)];
    return fitAIName(name, title);
  }

  // · 上限：同一等级一个可达到的高配玩家总属性：满成长 + 永久来源（金宝箱/神迹/天梯丸）
  // 因此它是一个保守的“理论上限”，敌人不会超过真正的最深养成。
  // 两个上下限都随等级单调增长；随机对手在生成完成后按总属性夹到 [下限, 上限]。
  const FOE_TOTAL_HP_DIV = 5;
  const FOE_TOTAL_CACHE = new Map();

  function foeTotalStats(foe) {
    if (!foe) return 0;
    return (Number(foe.power) || 0) + (Number(foe.agility) || 0)
      + (Number(foe.speed) || 0) + (Number(foe.hp) || 0) / FOE_TOTAL_HP_DIV;
  }
  // 现代随机战斗的「查看对手」：把 foe 上的武技/装备原始字段翻成可读详情。
  function foeLoadout(foe) {
    if (!foe) return null;
    const parseWS = (entry) => {
      let id = 0, level = 1;
      if (typeof entry === 'string') {
        const p = entry.split(/[:,]/);
        id = Number(p[0]) || 0;
        level = Math.max(1, Number(p[1]) || 1);
      } else if (entry && typeof entry === 'object') {
        id = Number(entry.id) || 0;
        level = Math.max(1, Number(entry.level) || 1);
      }
      return { id, level };
    };
    const weapons = ((foe.weapons) || []).map((entry) => {
      const w = parseWS(entry);
      const def = weaponsMap.getValue(w.id);
      return { id: w.id, level: w.level, name: def ? def.name : ('武器#' + w.id), type: def ? def.type : '' };
    });
    const skills = ((foe.skills) || []).map((entry) => {
      const s = parseWS(entry);
      const def = skillsMap.getValue(s.id);
      return { id: s.id, level: s.level, name: def ? def.name : ('技能#' + s.id), type: def ? def.type : '' };
    });
    const gears = ((foe.gears) || []).map((g) => {
      const info = gearInst(g.id, g.ext, g.attr);
      if (!info) return null;
      const set = gearSetMap.getValue(info.setId);
      const gemLv = g.gem && gemLevel(g.gem.id);
      const rawQuality = Number(g.quality != null ? g.quality : info.quality);
      return {
        id: info.id, name: info.name, type: info.type,
        part: ['头巾', '手套', '衣服', '鞋子'][info.type] || '装备',
        quality: g.orange === true ? 4 : (Number.isFinite(rawQuality) ? rawQuality : 0),
        orange: g.orange === true,
        setName: set ? set.name : '',
        attrName: info.attrName, abilityVal: info.abilityVal,
        ext: extTextForGear(g),
        gem: gemLv ? { level: gemLv, percent: gemPercent(gemLv), total: gemAffixTotal(gemLv), units: gemUnitsForGear(g) } : null,
      };
    }).filter(Boolean);
    return {
      name: foe.name || '', level: Number(foe.level) || 1,
      stats: {
        power: Number(foe.power) || 0, agility: Number(foe.agility) || 0,
        speed: Number(foe.speed) || 0, hp: Number(foe.hp) || 0, maxHp: Number(foe.maxHp) || Number(foe.hp) || 0,
      },
      weapons, skills, gears,
      pets: Array.isArray(foe.pets) ? foe.pets.map((p) => ({ name: p.name, grade: p.grade, level: p.level, skillId: p.skillId })) : [],
    };
  }

  function aiToolMaxLevel(level) {
    const lv = Math.max(1, Math.floor(Number(level) || 0));
    let hi = 1;
    while (hi < 15 && Number(upgradeMap.getValue(hi).levelLimit) <= lv) hi++;
    return hi;
  }

  function playerNormalTotal(level) {
    const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(Number(level) || 1)));
    const growth = 22 + (lv - 1) * 4;
    const curve = 3 * GData.stagePlayerStat(lv) + GData.stagePlayerHp(lv) / FOE_TOTAL_HP_DIV;
    return Math.ceil(Math.max(growth, curve));
  }
  // 该等级可达到的高配玩家总属性（保守上限；不含无限属性道具/幻兽）。
  function playerMaxTotal(level) {
    const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(Number(level) || 1)));
    const growth = 22 + (lv - 1) * 4;

    const permanent = Math.max(0, Math.min(20, lv - 70)) * 12
      + (lv >= 25 ? 29 : 0) + (lv >= 30 ? 4 : 0);

    const toolMax = aiToolMaxLevel(lv);
    let passive = 0;
    for (const id of [1, 2, 3, 4]) passive += Math.max(0, Number(GData.passiveBonus(id, toolMax)) || 0);

    const gemMax = lv >= 45 ? Math.min(7, 1 + Math.floor((lv - 45) / 6)) : 0;
    const gemMul = gemMax ? 1 + gemPercent(gemMax) / 100 : 1;
    const best = [0, 0, 0, 0];
    for (const row of (GData.GEAR_BASE || [])) {
      const baseAttr = Number(row && row[5]) || 0;
      if (!(baseAttr > 0)) continue;
      const info = gearInst(row[0], [], Math.ceil(baseAttr * (1 + GEAR_ATTR_JITTER)));   // 主属性 +5% 上限
      if (!info || Number(info.useLevel) > lv) continue;
      const type = Number(info.type);
      if (!(type >= 0 && type < 4)) continue;
      const val = Math.round((Number(info.abilityVal) || 0) * gemMul);
      if (val > best[type]) best[type] = val;
    }
    const gear = best.reduce((sum, val) => sum + val, 0);
    return Math.ceil(growth + permanent + passive + gear);
  }

  function playerTotalBounds(level) {
    const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(Number(level) || 1)));
    let hit = FOE_TOTAL_CACHE.get(lv);
    if (hit) return hit;
    const normal = playerNormalTotal(lv);
    const max = Math.max(normal, playerMaxTotal(lv));
    hit = { level: lv, normal: normal, max: max };
    FOE_TOTAL_CACHE.set(lv, hit);
    return hit;
  }

  function addFoeTotalPoints(foe, points) {
    let n = Math.max(0, Math.ceil(Number(points) || 0));
    const order = ['power', 'agility', 'speed', 'hp'];
    let i = 0;
    while (n-- > 0) {
      const key = order[i++ % order.length];
      if (key === 'hp') foe.hp += 5;
      else foe[key] += 1;
    }
    foe.maxHp = foe.hp;
  }

  function removeFoeTotalPoints(foe, points) {
    let n = Math.max(0, Math.ceil(Number(points) || 0));
    const order = ['power', 'agility', 'speed', 'hp'];
    let guard = 0;
    while (n > 0 && guard++ < 10000) {
      order.sort((a, b) => (Number(foe[b]) || 0) - (Number(foe[a]) || 0));
      let done = false;
      for (const key of order) {
        if (key === 'hp') {
          if ((Number(foe.hp) || 0) > 5) { foe.hp -= 5; done = true; break; }
        } else if ((Number(foe[key]) || 0) > 1) {
          foe[key] -= 1;
          done = true;
          break;
        }
      }
      if (!done) break;
      n--;
    }
    foe.maxHp = foe.hp;
  }

  function scaleFoeToTotal(foe, target, limit) {
    const want = Math.max(4, Math.round(Number(target) || 0));
    const before = foeTotalStats(foe);
    if (!(before > 0)) return;
    const factor = want / before;
    for (const key of ['power', 'agility', 'speed']) {
      foe[key] = Math.max(1, Math.round((Number(foe[key]) || 1) * factor));
    }
    foe.hp = Math.max(5, Math.round((Number(foe.hp) || 5) * factor));
    foe.maxHp = foe.hp;
    const total = foeTotalStats(foe);
    if (limit === 'max') {
      if (total > want + 1e-9) removeFoeTotalPoints(foe, total - want);
    } else if (total < want - 1e-9) {
      addFoeTotalPoints(foe, want - total);
    }
  }
  // 生成出口统一夹总属性：低于正常玩家总属性就抬上来，高于高配玩家上限就压下去。
  function applyFoeTotalBounds(foe) {    if (!foe) return foe;
    const level = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(Number(foe.level) || 1)));
    const bounds = playerTotalBounds(level);
    const total = foeTotalStats(foe);
    if (total < bounds.normal - 1e-9) scaleFoeToTotal(foe, bounds.normal, 'min');
    else if (total > bounds.max + 1e-9) scaleFoeToTotal(foe, bounds.max, 'max');
    foe.maxHp = Math.max(1, Math.round(Number(foe.hp) || 1));
    return foe;
  }

  // 生成一个对手。
  function genAI(level, nameSuffix, opts) {
    opts = opts || {};
    level = integer(level, 1, 1);
    const jitter = Number.isFinite(opts.levelJitter) ? Math.max(0, Math.floor(opts.levelJitter)) : 2;
    const rolled = jitter ? integer(level + Math.floor(Math.random() * (2 * jitter + 1)) - jitter, 1, 1) : level;
// 所以在出口处统一夹一次（所有对手生成都走这里）。
    const finalLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(integer(opts.minLevel, 1, 1), rolled));

    const name = opts.name ? String(opts.name) : fitAIName(randomAIName(), nameSuffix);
    const base = GData.initialStats();
    for (let lv = 2; lv <= finalLevel; lv++) {
      base.maxHp += 5;
      for (let point = 0; point < FREE_POINT_RANDOM; point++) {
        const key = ['power', 'agility', 'speed', 'maxHp'][Math.floor(Math.random() * 4)];
        base[key] += key === 'maxHp' ? 5 : 1;
      }
      const forced = forcedStat(base);
      let freeKey = opts.freePointBias;
      if (freeKey === 'lowest' || !STAT_KEYS.includes(freeKey)) {
        freeKey = freeKey === 'lowest' ? lowestStat(base) : STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
      }
      const target = forced || freeKey;
      if (target === 'hp') base.maxHp += STAT_GAIN.hp; else base[target] += STAT_GAIN[target];
    }
    const wsPool = [];
    weaponsMap.each((k, v) => { if (GData.canLearn('weapon', v.id)) wsPool.push(parseInt(v.id)); });
    const skPool = [];
    skillsMap.each((k, v) => { if (GData.canLearn('skill', v.id)) skPool.push(parseInt(v.id)); });
    const nWS = GData.wsLimit(finalLevel);
    const weapons = [], skills = [];
    // 武器/技能总数 = GData.wsLimit(finalLevel)（跟着敌人等级走，不是随机个数）；
    // · 上限 = 强化表里 levelLimit ≤ 等级的最大档 —— 武器与技能同一条线都到 15 级。
    // 夹到最后 `Math.min(lo, hi)`，所以 6/13 这类不能升级的技能仍是 1 级。
    for (let i = 0; i < nWS; i++) {
      const wantWeapon = Math.random() < 0.55;
      let pool = wantWeapon ? wsPool : skPool;
      if (!pool.length) pool = wantWeapon ? skPool : wsPool;
      const chooseWeapon = pool === wsPool;
      if (!pool.length) break;
      const id = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      let hi = aiToolMaxLevel(finalLevel);
      if (!chooseWeapon && [6, 13].includes(id)) hi = 1;
      const lo = Math.min(aiToolMinLevel(finalLevel), hi);
      (chooseWeapon ? weapons : skills).push(id + ':' + (lo + Math.floor(Math.random() * (hi - lo + 1))));
    }
    const foe = {
      name, level: finalLevel, power: base.power, agility: base.agility, speed: base.speed,
      hp: base.maxHp, baseStats: { power: base.power, agility: base.agility, speed: base.speed, hp: base.maxHp },
      weapons, skills, isAI: true, effects: {},
    };
    if (opts.gear !== false) foe.gears = randomAIGears(finalLevel);
    for (const gear of foe.gears || []) {
      const info = gearInst(gear.id, gear.ext, gear.attr);
      if (!info) continue;

      const gemLv = gear.gem ? gemLevel(gear.gem.id) : 0;
      const mainMul = gemLv ? 1 + gemPercent(gemLv) / 100 : 1;
      foe[['agility', 'power', 'hp', 'speed'][info.type]] += Math.round(info.abilityVal * mainMul);
      const ext = normalizeExt(gear.ext);
      const gemUnits = gemUnitsForGear(gear);
      for (let i = 0; i < ext.length; i++) {
        const val = attachmentValue(ext[i].id, ext[i].level, gemUnits[i] || 0).total;
        if (Number.isFinite(val)) foe.effects[ext[i].id] = Math.max(foe.effects[ext[i].id] || 0, val);
      }
    }

    for (const value of skills) {
      const skill = skillInst(value);
      const stat = { 1: 'power', 2: 'agility', 3: 'speed', 4: 'hp' }[skill.id];
      if (stat) foe[stat] += Math.round(GData.passiveBonus(skill.id, skill.level) * (1 + (foe.effects[26 + skill.id] || 0) / 100));
    }

    const statScale = Number(opts.statScale);
    if (Number.isFinite(statScale) && statScale > 0 && statScale !== 1) {
      for (const key of ['power', 'agility', 'speed']) {
        foe[key] = Math.max(1, Math.round(foe[key] * statScale));
      }
      foe.hp = Math.max(1, Math.round(foe.hp * statScale));
      foe.statScale = statScale;
    }

    if (foe.maxHp == null) foe.maxHp = Math.max(1, Math.round(foe.hp));
    // 幻兽只带特技、不加面板；人机与玩家同一口径，不补任何“幻兽补偿”。
    // 幻兽必须在生成对手时就抽定：特技要进战斗（HUD 不再显示名字 / 等级）。
    if (opts.pets !== false && foe.isAI && !Array.isArray(foe.pets)) {
      try { foe.pets = randomPetLoadout(finalLevel); }
      catch (e) { if (window.__errs) window.__errs.push('genAI pets: ' + (e && e.message)); }
    }

    if (opts.bounds !== false) applyFoeTotalBounds(foe);
    return foe;
  }

  const BERSERK_SET_ID = 51;
  const BERSERK_LEVEL = 50;
  const BERSERK_CHANCE_AT_50 = 0.10;
  const BERSERK_CHANCE_AT_70 = 0.50;
  const BERSERK_CHANCE_MAX = 0.80;

  function berserkChance(level) {
    const lv = Math.floor(Number(level) || 0);
    if (lv < BERSERK_LEVEL) return 0;

    const t = (lv - BERSERK_LEVEL) / (70 - BERSERK_LEVEL);
    const pct = Math.round(BERSERK_CHANCE_AT_50 * 100 + (BERSERK_CHANCE_AT_70 * 100 - BERSERK_CHANCE_AT_50 * 100) * t);
    return Math.min(BERSERK_CHANCE_MAX, pct / 100);
  }

  // 随机对手等级越高，火力的武器 / 技能档位就越不许压得太低：
  // 真正的夹取在 genAI 里做（`Math.min(lo, hi)`），所以 6/13 不能升级的技能仍是 1 级。
  const AI_TOOL_MIN_TRUE_LEVEL = 11;
  function aiToolMinLevel(level) {
    const lv = Math.max(1, Math.floor(Number(level) || 0));
    return Math.max(1, Math.min(AI_TOOL_MIN_TRUE_LEVEL, Math.floor((lv - 2) / 8) + (lv > 40 ? 1 : 0)));
  }

  const AI_FULL_GEAR_LEVEL = 40;
  function aiGearMinLevel(level) {
    const lv = Math.max(1, Math.floor(Number(level) || 0));
    if (lv >= 60) return 25;
    if (lv > 40) return 25;
    return 0;
  }

  const AI_ORANGE_CURVE_BASE_LEVEL = 30;
  const AI_ORANGE_MIN_WEAR_LEVEL = 50;
  const AI_GEM_FROM_LEVEL = 45;
  function aiOrangeChance(level) {
    const lv = Math.max(0, Number(level) || 0);
    if (lv < AI_ORANGE_MIN_WEAR_LEVEL) return 0;
    const t = Math.min(1, (lv - AI_ORANGE_CURVE_BASE_LEVEL) / (MAX_PLAYER_LEVEL - AI_ORANGE_CURVE_BASE_LEVEL));
    return Math.min(0.35, 0.01 + 0.24 * t);
  }
  function aiGemChance(level) {
    const lv = Math.max(0, Number(level) || 0);
    if (lv < AI_GEM_FROM_LEVEL) return 0;
    const t = Math.max(0, Math.min(1, (lv - AI_GEM_FROM_LEVEL) / (MAX_PLAYER_LEVEL - AI_GEM_FROM_LEVEL)));
    return Math.min(0.85, 0.20 + 0.50 * t);
  }
  function aiGemLevel(level) {
    const lv = Math.max(0, Number(level) || 0);
    if (lv < AI_GEM_FROM_LEVEL) return 0;
    const base = 1 + Math.floor((lv - AI_GEM_FROM_LEVEL) / 6);
    const jitter = Math.floor(Math.random() * 3) - 1;
    return Math.max(1, Math.min(7, base + jitter));
  }

  let aiGearBySet;
  function randomAIGears(level) {
    if (!aiGearBySet) {
      aiGearBySet = new Map();
      gearMap.each((id) => {
        const info = gearInst(id);
        if (!aiGearBySet.has(info.setId)) aiGearBySet.set(info.setId, []);
        aiGearBySet.get(info.setId).push(info);
      });
    }
    const minSetLevel = aiGearMinLevel(level);
    const normalSets = new Map();
    let berserkPieces = [];
    gearSetMap.each((id, set) => {
      const lv = Number(set && set.level);
      const setId = Number(id);
      // 深海和机器猫只从融合变异产出。
      if (!Number.isFinite(lv) || lv > level || lv < minSetLevel || Number(set.quality) >= 4 || [48, 49].includes(setId)) return;
      const pieces = (aiGearBySet.get(setId) || []).filter((info) => info.useLevel <= level);
      if (!pieces.length) return;
      if (setId === BERSERK_SET_ID) {
        if (level < BERSERK_LEVEL) return;
        berserkPieces = pieces;
      } else {
        if (!normalSets.has(lv)) normalSets.set(lv, []);
        normalSets.get(lv).push(pieces);
      }
    });
    const tiers = [...normalSets.keys()].sort((a, b) => b - a)
      .map((lv) => normalSets.get(lv));
    if (!tiers.length && !berserkPieces.length) return [];
    const wearChance = level >= AI_FULL_GEAR_LEVEL ? 1 : Math.min(0.95, 0.5 + level / 40);
    const pieceChance = berserkChance(level);
    const orangeChance = aiOrangeChance(level);
    const out = [];
    const usedType = new Set();
    for (let slot = 0; slot < 4; slot++) {
      if (Math.random() > wearChance) continue;
      let pieces = berserkPieces;
      if (!berserkPieces.length || (tiers.length && Math.random() >= pieceChance)) {
        const roll = Math.random();
        const tier = roll < 0.75 ? tiers[0]
          : roll < 0.95 ? tiers[Math.min(1, tiers.length - 1)]
          : tiers[Math.floor(Math.random() * tiers.length)];
        pieces = tier[Math.floor(Math.random() * tier.length)];
      }
      const candidates = pieces.filter((info) => !usedType.has(info.type));
      if (!candidates.length) continue;
      let info = candidates[Math.floor(Math.random() * candidates.length)];
      usedType.add(info.type);
      if (info.quality === 3 && orangeChance > 0 && Math.random() < orangeChance) {
        const orange = gearInst(orangeGearLookup().get(info.name + '|' + info.type));
        if (orange && orange.useLevel <= level) info = orange;
      }
      const ext = randomExtForQuality(info.quality);
      const piece = { id: info.id, used: true, ext, attr: rollGearAttr(info.id) };
      if (info.quality === 4 && Math.random() < aiGemChance(level)) {
        const lv = aiGemLevel(level);
        if (lv) piece.gem = { id: 100 + lv, units: rollGemAffixUnits(lv, ext.length) };
      }
      out.push(piece);
    }
    return out;
  }
