// 由 src-game/gamedata/ 生成，改源文件后运行 node tools/build-game.cjs
(function () {
  'use strict';

  // EXP source: 松鼠数据表.全量.md「经验表」. 1-50 match the old table value for value; 51-70 are
  // transcribed from the original (51=9500 … 70=38580); 71-90 are extrapolated on the same curve
  // (×1.08/level, rounded to 10) to reach maxLevel 90 (MainMovie.as:19620).
  const EXP_TABLE = [0, 20, 60, 140, 220, 310, 400, 490, 580, 680, 850, 1020, 1140, 1270, 1400,
    1530, 1660, 1790, 1930, 2070, 2220, 2360, 2510, 2660, 2810, 2960, 3110, 3270, 3430, 3590,
    3750, 3910, 4080, 4240, 4410, 4580, 4750, 4920, 5100, 5270, 5450, 5630, 5810, 5990, 6170,
    6350, 6530, 6720, 6900, 7090, 7280,
    // 51-70: transcribed from the original EXP table.
    9500, 10180, 10910, 11700, 12560, 13490, 14490, 15570, 16740, 18010,
    19390, 20890, 22510, 24270, 26180, 28260, 30520, 32980, 35660, 38580,
    // 71-90: extrapolated on the same curve (×1.08/level, rounded to 10).
    41670, 45000, 48600, 52490, 56690, 61230, 66130, 71420, 77130, 83300,
    89960, 97160, 104930, 113320, 122390, 132180, 142750, 154170, 166500, 179820];
  function nextExp(level) {
    if (level < EXP_TABLE.length) return EXP_TABLE[level];
    // Level 90 is a hard cap; this same-curve fallback only serves old tools/abnormal levels.
    let v = EXP_TABLE[EXP_TABLE.length - 1];
    for (let lv = EXP_TABLE.length; lv <= level; lv++) {
      v = Math.round(v * 1.08 / 10) * 10;
      if (!Number.isFinite(v)) break;
    }
    return v;
  }
  /** 战斗 HUD / 伤害飘字的统一大数格式：1e7 以下按整数；达到 1e7 改用
   *  万 / 亿 / 兆 / 京（超过京再用「万京 / 亿京 / 兆京 / 京京…」组合），保留 4 位有效数字。
   *  阈值与旧版科学计数法一致（仍是 1e7），只换显示单位，不改什么时候开始缩写。 */
  const BIG_UNITS = ['万', '亿', '兆', '京'];
  /** 第 n 个「万进」单位：1=万、2=亿、3=兆、4=京、5=万京、6=亿京… */
  function bigUnitLabel(index) {
    if (index <= 0) return '';
    if (index <= 4) return BIG_UNITS[index - 1];
    return bigUnitLabel(index - 4) + '京';
  }
  /** 4 位有效数字；用 toPrecision 先舍入，避免 999.95 → 1000.0 这种多出一位。 */
  function fourSig(x) {
    const rounded = Number(x.toPrecision(4));
    const digits = rounded >= 1000 ? 0 : rounded >= 100 ? 1 : rounded >= 10 ? 2 : 3;
    return rounded.toFixed(digits);
  }
  function formatBigNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0';
    const abs = Math.abs(n);
    /* 阈值不变：1e7 以下仍按整数显示（不是一到 1e4 就变「万」）。 */
    if (abs < 1e7) return String(Math.round(n));
    let index = Math.max(1, Math.floor(Math.log10(abs) / 4));
    let scale = Math.pow(10, index * 4);
    let x = abs / scale;
    /* 9999.5 万这类舍入会进位到 10000，要换到下一个单位（如 1.000亿）。 */
    if (Number(x.toPrecision(4)) >= 10000) {
      index += 1;
      scale = Math.pow(10, index * 4);
      x = abs / scale;
    }
    return (n < 0 ? '-' : '') + fourSig(x) + bigUnitLabel(index);
  }
  const WS_LEVELS = [2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 23, 26, 29, 32, 35, 38, 41, 44, 47, 50, 56, 62, 68];

  // 联机版在 53/59/65 级静默发 1 本属性书。
  const ATTRIBUTE_BOOK_LEVELS = window.__SSDZ_ONLINE__ ? [53, 59, 65] : [];
  // WS_LEVELS 按解锁等级升序排列。
  function wsLimit(level) {
    let low = 0, high = WS_LEVELS.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (WS_LEVELS[mid] <= level) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  function canLearn(kind, id) {
    // 师父驾到由师徒关系授予，普通武技池排除这一项。
    return kind !== 'skill' || Number(id) !== 13;
  }

  const ARENA_EXP = Object.freeze([150, 100, 50, 30]);
  const ARENA_HATCH = Object.freeze([40, 35, 30, 25]);
  const ARENA_FRAGMENT_SHARDS = Object.freeze([8, 6, 4, 3]);
  const ARENA_ENTRY_COST = 30;

  /** 被动 1~5：1~10 级按原表每级增长；11~15 级按原表“再提高 N”逐真级累加。
   *  1 级的值按原版数值表（用户 2026-10 提供的图像）取：风驰 2、身强 5；
   *  其余 2~10 级按 propertyAdd 递增（风驰 +1、身强 +8）。 */
  function passiveBonus(id, level) {
    id = Number(id);
    const lv = Math.max(1, Math.min(15, Number(level) || 1));
    const baseLv = Math.min(lv, 10);
    const extra = trueSkillValue(id, lv);
    if (id === 1 || id === 2) return 2 * baseLv + extra;
    if (id === 3) return 2 + 1 * (baseLv - 1) + extra;
    if (id === 4) return 5 + 8 * (baseLv - 1) + extra;
    if (id === 5) return 10 + 2 * (baseLv - 1) + extra;
    return 0;
  }
  function initialStats() {
    // 资料确定总量与生命区间，随机分配权重未留存；采用等概率分配。
    const hpPoints = 6 + Math.floor(Math.random() * 5);
    const stats = { power: 3, agility: 3, speed: 3, maxHp: hpPoints * 5 };
    for (let i = 0; i < 22 - hpPoints - 9; i++) stats[['power', 'agility', 'speed'][Math.floor(Math.random() * 3)]]++;
    return stats;
  }

  // 关卡类型（1-6 螳螂, 7-12 仙鹤, 13-18 熊猫；19-24/25-30/31-36 = 超级螳螂/仙鹤/熊猫，
  // 每类 6 星。超级大关照原版 `showhardWin`：每关只有 **1 个敌人**、经验 100 起，不再是三连战。）
  const STAGE_TYPES = [
    { name: '螳螂', desc: '身手敏捷，攻击速度快，当生命过低时会有惊人的爆发力', recommend: '建议10-15级玩家挑战', anim: 'tl', sheets: ['tl', 'tl_effect'], gate: 1, enemies: 3 },
    { name: '仙鹤', desc: '动作优雅，柔中带刚，前期凶猛但不擅长持久战', recommend: '建议15-20级玩家挑战', anim: 'xh', sheets: ['xh1', 'xh2', 'xh_effect1', 'xh_effect2'], gate: 2, enemies: 3 },
    { name: '熊猫', desc: '憨厚可爱，擅长在对手进攻时抓住破绽进行反击', recommend: '建议20-25级玩家挑战', anim: 'xm', sheets: ['xm1', 'xm2', 'xm_effect'], gate: 3, enemies: 3 },
    { name: '超级螳螂', desc: '超级螳螂！不要怕，没准儿能打过。', recommend: '建议30-35级玩家挑战', anim: 'tl', sheets: ['tl', 'tl_effect'], gate: 4, enemies: 1, super: true },
    { name: '超级仙鹤', desc: '超级仙鹤！你觉得够强大就来试试吧。', recommend: '建议35-40级玩家挑战', anim: 'xh', sheets: ['xh1', 'xh2', 'xh_effect1', 'xh_effect2'], gate: 5, enemies: 1, super: true },
    { name: '超级熊猫', desc: '超级熊猫！能打过就说明你已经是神鼠了！', recommend: '建议40级以上玩家挑战', anim: 'xm', sheets: ['xm1', 'xm2', 'xm_effect'], gate: 6, enemies: 1, super: true },
  ];
  function stageTypeOf(stageId) { return STAGE_TYPES[Math.max(0, Math.min(STAGE_TYPES.length - 1, Math.floor((stageId - 1) / 6)))]; }
  function stageStar(stageId) { return ((stageId - 1) % 6) + 1; }
  /** 这一关有几个敌人：普通大关 3 个，超级大关 1 个（原版 `showhardWin` 的两种文案）。 */
  function stageEnemyCount(stageId) { const t = stageTypeOf(stageId); return t && t.enemies ? t.enemies : 3; }
  function isSuperStage(stageId) { return !!(stageTypeOf(stageId) && stageTypeOf(stageId).super); }

  const STAGE_NPC_EXP = [[3, 4, 18], [3, 4, 19], [3, 4, 20], [3, 4, 21], [3, 4, 22], [3, 4, 23]];
  const STAGE_REWARD_MULT = 1;
  const STAGE_GOLD_MULT = 1;
  const STAGE_FRAGMENT = Object.freeze({ base: 0.42, perStar: 0.03, min: 2, max: 5, tierUp: 0.72 });
  function stageFragmentChance(star) { return Math.min(1, STAGE_FRAGMENT.base + star * STAGE_FRAGMENT.perStar); }
  const STAGE_FRAGMENT_MUL = 0.88;
  function stageChallengeFragmentChance(star) { return Math.min(1, stageFragmentChance(star) * STAGE_FRAGMENT_MUL); }
  function stageFragmentCount(random) {
    const span = Math.max(0, STAGE_FRAGMENT.max - STAGE_FRAGMENT.min);
    return STAGE_FRAGMENT.min + Math.floor((random ? random() : Math.random()) * (span + 1));
  }

  const BLUE_SHARD_DROP_MUL = 0.85;
  const stageScale = (value, factor) => Math.max(1, Math.round(Number(value) * factor));

  const STAGE_LEVEL_BAND = Object.freeze([[10, 15], [15, 20], [20, 25], [30, 35], [35, 40], [40, 45]]);
  const STAGE_ROLE_STAT = Object.freeze([0.70, 0.78, 0.72]);
  const STAGE_ROLE_HP = Object.freeze([0.90, 1.05, 1.20]);
  // 每关一个标定系数（力/敏/速/血同乘）。按 `test-stage-balance` 的模型（推荐等级随机玩家、
  // 连战三场、每场后回 25% 血）标到约 0.6 通关率；改战斗伤害/闪避公式后必须重跑该套件再调。
  const STAGE_CAL = Object.freeze([
    0.830, 0.811, 0.856, 0.796, 0.819, 0.804, 0.825, 0.860, 0.866, 0.915, 0.895, 0.937,
    0.900, 0.914, 0.848, 0.833, 0.819, 0.893, 1.001, 0.994, 1.025, 0.994, 1.010, 1.033,
    1.244, 1.197, 1.158, 1.166, 1.142, 1.212, 1.158, 1.127, 1.111, 1.080, 1.134, 1.150,
  ]);
  const stageCal = (stageId) => {
    const v = STAGE_CAL[Number(stageId) - 1];
    return Number.isFinite(v) && v > 0 ? v : 1;
  };
  const STAGE_TYPE_SCALE = Object.freeze({ tl: 1.15, xh: 0.92, xm: 1.02 });

  /* 超级大关单敌人：三侠的普通类型系数（tl 1.15 / xh 0.92 / xm 1.02）是按三连战调出来的，
   * 单挑时仙鹤偏弱、熊猫后几星偏强。给超级关单独一套形状系数与血量倍率。
   * ⚠ 原版 viewer 里的 `Mantis_boss.swf` / `Crane_boss.swf` / `Panda_boss.swf` 与 `Panda3.swf`
   *    SHA-256 完全相同（都是同一份熊猫动作占位），没有独立的超级三侠战斗矢量可替换；
   *    所以超级关仍用 tl/xh/xm 的动作图集，只在数值上区分。 */
  const SUPER_TYPE_SCALE = Object.freeze({ tl: 1.28, xh: 0.98, xm: 1.05 });
  const SUPER_HP_MUL = Object.freeze({ tl: 1.60, xh: 1.80, xm: 1.60 });
  const STAGE_PLAYER_CURVE = Object.freeze({ statPer: 1.53, statBase: -2.23, hpPer: 13.58, hpBase: -10.44 });
  /* ---------- 真·武器 / 真·技能（终局线） ----------
   * 等级口径沿用原表：1~10 是普通，11~15 依次是真1~真5（upgradeMap 第 10~14 行
   * 的成功率 100/8/5/4/3% 正好对上「真1~真5」）。所以真等级 = 等级 − 10。
   *
   * 数值直接取 ssfight 原表：
   *   · 真武器 `harmAdd1` 是**逐真级累计**（convertHarm 的 getTotal）；
   *   · 真武器 `remark1`（des1）是**固定一次**的追加效果，不是每真级都加；
   *   · 真技能 `remark1Value` 是每一档的 N；
   *       - “有 N% 几率” = 当档绝对值（龟甲 / 色诱 / 暴击 / 皮糙 / 野球）；
   *       - “将再提高 N” = 逐真级累加（力王~武器好手、移形、小宇宙、通灵、
   *         绝对防御、松果、吸铁、致命反击）。
   *   这比旧版“只取真5端点 + 线性插值”更贴近原表；原表每一档都有明确值。 */
  const TRUE_SKILL_MAX = 5;
  /* 每项：[mode, values]；mode='abs' 当档绝对值，'extra' 逐级累加，'flat' 固定值。 */
  const TRUE_SKILL_TABLE = Object.freeze({
    1:  { mode: 'extra', values: [3, 3, 4, 4, 5],     stat: 'power',   text: '将再提高N点力量' },
    2:  { mode: 'extra', values: [3, 3, 4, 4, 5],     stat: 'agility', text: '将再提高N点敏捷' },
    3:  { mode: 'extra', values: [2, 2, 3, 3, 4],     stat: 'speed',   text: '将再提高N点速度' },
    4:  { mode: 'extra', values: [12, 16, 20, 24, 28], stat: 'hp',     text: '将再提高N点生命' },
    5:  { mode: 'extra', values: [3, 3, 4, 4, 5],     stat: 'weapon',  text: '将再提高N点武器伤害' },
    7:  { mode: 'abs',   values: [20, 40, 60, 80, 100], key: 'guiJia',  text: '有N%几率可多次使用' },
    8:  { mode: 'abs',   values: [8, 16, 28, 40, 56],  key: 'stripGear', text: '有N%几率脱光对方装备，持续4回合' },
    9:  { mode: 'abs',   values: [2, 5, 9, 14, 20],    key: 'crit4',   text: '在暴击发生时，有N%几率产生3倍伤害' },
    10: { mode: 'abs',   values: [0.5, 1, 2, 3, 5],    key: 'antiCrit', text: '使对手暴击几率减少N%' },
    11: { mode: 'extra', values: [4, 4, 6, 6, 8],      key: 'dodge',   text: '将再提高N%的闪避率' },
    12: { mode: 'abs',   values: [20, 40, 60, 80, 100], key: 'doubleHit', text: '有N%几率可多使用一次' },
    14: { mode: 'extra', values: [2, 3, 4, 5, 6],      key: 'cosmos',  text: '将再提高N%属性值' },
    15: { mode: 'extra', values: [10, 12, 14, 16, 18], key: 'extraFlat', text: '将再提高N点伤害' },
    16: { mode: 'extra', values: [5, 6, 7, 8, 9],      key: 'rebound', text: '将再提高N%反弹伤害' },
    17: { mode: 'extra', values: [6, 8, 10, 12, 14],   key: 'heal',    text: '将再提高N点补血量' },
    18: { mode: 'extra', values: [6, 8, 10, 12, 18],   key: 'disarm',  text: '收缴对手武器的成功率再提高N%' },
    23: { mode: 'extra', values: [10, 10, 10, 10, 10], key: 'luckyBase', text: '将再提高10点基础伤害' },
    24: { mode: 'extra', values: [8, 8, 10, 10, 12],   key: 'counter', text: '将再提高N%反击伤害' },
  });
  // extra 是逐档增量。战斗读累计值，说明页仍从原表取当档增量。
  const TRUE_SKILL_VALUES = Object.freeze(Object.keys(TRUE_SKILL_TABLE).reduce((out, key) => {
    const row = TRUE_SKILL_TABLE[key];
    if (row.mode === 'abs') out[key] = row.values;
    else if (row.mode === 'flat') out[key] = Array(TRUE_SKILL_MAX).fill(row.value);
    else {
      let sum = 0;
      out[key] = row.values.map((value) => (sum += value));
    }
    return out;
  }, {}));
  const TRUE_SKILL_5 = Object.freeze(Object.keys(TRUE_SKILL_TABLE).reduce((out, id) => {
    out[id] = { key: TRUE_SKILL_TABLE[id].key, value: TRUE_SKILL_VALUES[id][TRUE_SKILL_MAX - 1], src: 'ssfight' };
    return out;
  }, {}));

  // 真武器表里是每升一档追加的数值，实际效果按真等级叠加。
  const TRUE_WEAPON_BONUS = Object.freeze({
    4: { combo: 5 }, 10: { triple: 3 }, 11: { crit: 3 },
    12: { dot: 6 }, 13: { stun: 3 }, 14: { lifesteal: 2 }, 16: { silence: 4 },
  });
  function trueWeaponBonus(weapon, key) {
    const lv = trueLevel(weapon && weapon.level);
    if (!weapon || lv <= 0) return 0;
    const row = TRUE_WEAPON_BONUS[Number(weapon.id)];
    return (row && row[key] ? row[key] : 0) * lv;
  }
  /* 真武器出手时的辉光颜色（用户 2026-11 口径，顺序固定）：
   *   真1 无 / 真2 白 / 真3 浅蓝 / 真4 黄 / 真5 红。
   * 经典战斗用它给型号帧补一层轻量外发光（真2 的型号帧本身没有彩色辉光，
   * 白档只能靠这一层看出来）；现代 canvas 战斗用它给武器贴图加同色阴影。 */
  const WEAPON_MEDIAN_BASE = Object.freeze([0, 10, 16.5, 22, 28, 34, 40, 46, 52, 58, 64, 76, 90, 106, 124, 144]);
  function weaponMedianBase(level) {
    const lv = Math.max(1, Math.min(15, Math.round(Number(level) || 1)));
    return WEAPON_MEDIAN_BASE[lv];
  }
  const TRUE_WEAPON_GLOW = Object.freeze(['', '', '#ffffff', '#9fe8ff', '#ffe14a', '#ff5a4f']);
  function trueWeaponGlow(level) {
    return TRUE_WEAPON_GLOW[trueLevel(level)] || '';
  }

  /** 真等级：11 级 = 真1 … 15 级 = 真5；10 级及以下为 0。 */
  function trueLevel(level) {
    return Math.max(0, Math.min(TRUE_SKILL_MAX, Math.round(Number(level) || 0) - 10));
  }
  /** 真技能在真N 的效果：abs/flat 返回当档值；extra 返回前 N 档累计值。 */
  function trueSkillValue(id, level) {
    const values = TRUE_SKILL_VALUES[Number(id)];
    const n = trueLevel(level);
    return values && n > 0 ? values[n - 1] : 0;
  }
  function trueSkillStep(id, level) {
    const row = TRUE_SKILL_TABLE[Number(id)];
    const n = trueLevel(level);
    if (!row || n <= 0) return 0;
    if (row.mode === 'flat') return row.value;
    return row.values[n - 1];
  }
  function trueSkillRow(id) { return TRUE_SKILL_TABLE[Number(id)] || null; }

  function stageTargetLevel(stageId) {
    const type = Math.max(0, Math.min(STAGE_TYPES.length - 1, Math.floor((Number(stageId) - 1) / 6)));
    return STAGE_LEVEL_BAND[type][0] + stageStar(stageId) - 1;
  }
  const stagePlayerStat = (level) => STAGE_PLAYER_CURVE.statPer * level + STAGE_PLAYER_CURVE.statBase;
  const stagePlayerHp = (level) => STAGE_PLAYER_CURVE.hpPer * level + STAGE_PLAYER_CURVE.hpBase;
  function stageTypeScale(stageId) {
    const type = STAGE_TYPES[Math.max(0, Math.min(STAGE_TYPES.length - 1, Math.floor((Number(stageId) - 1) / 6)))];
    return (type && STAGE_TYPE_SCALE[type.anim]) || 1;
  }
  const stageRoleIndex = (npcIndex) => Math.max(1, Math.min(3, Math.round(Number(npcIndex) || 1))) - 1;
  /** 超级大关只有一个敌人，按「大侠」档位算血/三维（普通关按 1/2/3 号位）。 */
  const stageRoleOf = (stageId, npcIndex) => isSuperStage(stageId) ? 2 : stageRoleIndex(npcIndex);

  // 只影响常驻挑战，塔内的敌人由各自的战斗规则构建。
  const CHALLENGE_DAILY_STAT_STEP = 0.10;
  function challengeDailyMul(count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    return 1 + CHALLENGE_DAILY_STAT_STEP * n;
  }
  /** 把乘区套到一项数值上（至少 1，四舍五入）。 */
  function challengeDailyScale(value, count) {
    return Math.max(1, Math.round((Number(value) || 0) * challengeDailyMul(count)));
  }
  /** 关卡模式（常驻挑战）的敌人对象：三维走 stageNpcStats，血走 npc.hp（npcOf 已填攻略表），
   *  最后统一套上「当日重复惩罚」乘区。两个 UI（classic-ui / 遗留 ui.js）共用这一份，
   *  避免两边算法漂移。 */
  function stageFoe(npc, stageId, anim, dailyCount) {
    const st = stageNpcStats(npc);
    const n = Math.max(0, Math.floor(Number(dailyCount) || 0));
    /* 超级三侠（19~36 关）= 原版 `loadPlayer` 的 `chooseWz` 4/5/6，本来走
     * `Mantis_boss.swf` / `Crane_boss.swf` / `Panda_boss.swf`。参考资料里这三个
     * 外部 SWF 全是 404（viewer 里只有 Panda3 的占位副本），所以没有原版变异战斗
     * 图集可挂；把 `mutant` 传给播放器，由 `Engine` 按经典精英立绘的配色做换色皮。
     * 普通三侠不带这个标记，继续用原版 `tl/xh/xm` 图集与动作。 */
    const mutant = isSuperStage(stageId);
    return {
      name: npc && npc.name, level: stageTargetLevel(stageId) + 5,
      power: challengeDailyScale(st.power, n),
      agility: challengeDailyScale(st.agility, n),
      speed: challengeDailyScale(st.speed, n),
      hp: challengeDailyScale(npc && npc.hp, n),
      weapons: [],
      skills: String((npc && npc.skills) || '').split('|').filter(Boolean)
        .map((s) => { const q = s.split(':'); return { id: +q[0], level: +q[1] }; }),
      npcType: anim,
      mutant: mutant,
    };
  }

  const STAGE_HP_MUL = 1.18;
  /* 「常驻三侠」额外增强：1~18 关的徒弟先上阵等于多一条命，这里把普通关的
   * 三侠三维/血量再抬 12%，超级大关（19~36 变异三侠）不受这条影响。 */
  const STAGE_REGULAR_MUL = 1.06;
  const stageRegularMul = (stageId) => isSuperStage(stageId) ? 1 : STAGE_REGULAR_MUL;

  function stageNpcHp(stageId, npcIndex) {
    const role = stageRoleOf(stageId, npcIndex);
    const regular = stageRegularMul(stageId);
    const cal = stageCal(stageId);
    const bossMul = isSuperStage(stageId) ? (SUPER_HP_MUL[stageTypeOf(stageId).anim] || 1.6) : 1;
    return Math.max(1, Math.round(stagePlayerHp(stageTargetLevel(stageId)) * STAGE_ROLE_HP[role] * STAGE_HP_MUL * bossMul * regular * cal));
  }
  function stageNpcExp(stageId, npcIndex) {

    if (isSuperStage(stageId)) {
      if (Number(npcIndex) !== 1) return 0;
      return stageScale(100 + (Number(stageId) - 19) * 10, STAGE_REWARD_MULT);
    }
    const row = STAGE_NPC_EXP[stageStar(stageId) - 1];
    return row ? stageScale(row[npcIndex - 1] || 0, STAGE_REWARD_MULT) : 0;
  }

  function stageNpcStats(npc) {
    const raw = npc || {};
    const stageId = Number(raw.stageId) || 1;
    const role = stageRoleOf(stageId, raw.npcIndex);
    const typeScale = isSuperStage(stageId) ? (SUPER_TYPE_SCALE[stageTypeOf(stageId).anim] || 1) : stageTypeScale(stageId);
    const cal = stageCal(stageId);
    const power = Math.max(1, Math.round(stagePlayerStat(stageTargetLevel(stageId)) * STAGE_ROLE_STAT[role] * typeScale * stageRegularMul(stageId) * cal));
    const shape = (key) => { const v = Number(raw[key]), p = Number(raw.power); return v > 0 && p > 0 ? v / p : 1; };
    return { power, agility: Math.max(1, Math.round(power * shape('agility'))), speed: Math.max(1, Math.round(power * shape('speed'))) };
  }

  // 随机玩家名字池（怀旧风）
  const AI_NAMES = ['松鼠小弟', '无敌鼠哥', '萌萌小鼠', '狂战无双', '松果大侠', '飞天小鼠', '松鼠妹妹', '啃果群众',
    '鼠来宝', '尾巴翘翘', '松针小王子', '橡果终结者', '闪电鼠', '吃瓜小鼠', '鼠胆英雄', '森林一霸', '松果收藏家',
    '暴躁小鼠', '快乐松鼠', '鼠大王', '松涛依旧', '坚果猎人', '鼠不尽的快乐', '树梢舞者', '瓜子杀手', '鼠你最棒',
    '老松鼠', '鼠门弄斧', '松间明月', '吱吱喳喳', '鼠来运转', '大尾巴狼', '松果搬运工', '夜行小鼠', '铁尾阿泰', '竹林隐士', '雪原飞狐', '三只松鼠', '爱啃瓜子', '老松树', '闪电小尾', '橡果收藏家', '暴走仓鼠', '月下鼠影', '坚果骑士', '爱笑小鼠', '松塔守卫', '疾风鼠宝', '独眼大鼠', '甜心鼠妹', '山核桃', '冬眠冠军', '铁爪老三', '尾巴打结', '松针刺客', '一口一个', '无敌小胖', '暴躁栗子', '采果小队', '林间跃者', '白肚皮', '鼠界传奇'];

  // 新手初始
  /* 幻兽（原版 `petsInfo`，MainMovie.as:19146）：id / 名字 / 星级 / 等级上限 / 领导力 / 技能。
   * 数据只做字典；孵化概率、喂养/进化规则在 State 里收口。 */
  const PETS = [
    [1, '蛮犀牛', 1, 10, 5, 1], [2, '小红帽', 1, 10, 5, 2], [3, '冰原狼', 1, 10, 5, 3], [4, '水晶波波', 1, 10, 5, 5],
    [5, '小花仙', 1, 10, 5, 4], [6, '木船河童', 1, 10, 5, 7], [7, '毒蘑菇', 1, 10, 5, 6], [8, '铁桶雪人', 2, 20, 8, 1],
    [9, '电锯木偶', 2, 20, 8, 2], [10, '沈王爷', 2, 20, 8, 5], [11, '巨舌笼包', 2, 20, 8, 4], [12, '菜婶婶', 2, 20, 8, 7],
    [13, '僵尸大少', 2, 20, 8, 6], [14, '哈哈小丑', 2, 20, 8, 8], [15, '长角飞龙', 3, 30, 15, 2], [16, '百战鳄鱼', 3, 30, 15, 1],
    [17, '绿踪仙鹿', 3, 30, 15, 4], [18, '跳神娃娃', 3, 30, 15, 8], [19, '南瓜大亨', 4, 40, 24, 1], [20, '深海幽鲨', 4, 40, 24, 8],
    [21, '小恶魔', 1, 10, 5, 9], [22, '大嘴恶花', 1, 10, 5, 11], [23, '哈拉兽', 2, 20, 8, 3], [24, '异星人', 2, 20, 8, 9],
    [25, '哇哇', 2, 20, 8, 11], [26, '铁嘴蜂', 3, 30, 15, 3], [27, '铃音海豚', 3, 30, 15, 5], [28, '招财熊猫', 3, 30, 15, 10],
    [29, '稻草人', 3, 30, 15, 6], [30, '酷法', 3, 30, 15, 7], [31, '神灯', 4, 40, 24, 3], [32, '仙玲', 4, 40, 24, 10],
    [33, '冰融火山', 3, 30, 15, 9], [34, '独角蜥龙', 3, 30, 15, 11], [35, '毒龙蛇', 3, 30, 15, 12],
    [36, '悠拉', 4, 40, 24, 5], [37, '花仙子', 4, 40, 24, 4], [38, '毒炎怪', 4, 40, 24, 12], [39, '巨石怪', 4, 40, 24, 1],
  ].map(([id, name, grade, maxLevel, leadership, skillId]) => ({ id, name, grade, maxLevel, leadership, skillId }));

  // 原版 `petsSkills`（MainMovie.as:19148）逐行抄下来的显示字段。
  // 例如奋力一击 24 + 4×（等级−1）、狂暴 12% + 2%×（等级−1）。原版客户端不含服务端结算，
  const PET_SKILL_RULES = {

    1: { serie: '破坏', kind: 'damage', base: 24, step: 4, percent: false, trigger: 30, maxTimes: 1, onAction: true },
    2: { serie: '破坏', kind: 'damage', base: 24, step: 4, percent: false, trigger: null, maxTimes: 1, onFakeDie: true, duplicateOnce: true },
    3: { serie: '破坏', kind: 'rage', base: 12, step: 2, percent: true, trigger: null, maxTimes: -1, passive: true },
    4: { serie: '神圣', kind: 'healPct', base: 10.5, step: 0.5, percent: true, trigger: null, maxTimes: 1, onFakeDie: true, duplicateOnce: true },
    5: { serie: '神圣', kind: 'dodgeHeal', base: 11.5, step: 1.5, percent: false, trigger: null, maxTimes: -1, passive: true },
    6: { serie: '诅咒', kind: 'healCut', base: 5.5, step: 0.5, percent: true, trigger: null, maxTimes: 1, onAction: true, duplicateOnce: true },
    7: { serie: '诅咒', kind: 'weak', base: 11, step: 1, percent: true, trigger: 35, maxTimes: 1, onAction: true, duplicateOnce: true },
    8: { serie: '诅咒', kind: 'seal', base: 9.5, step: 0.5, percent: true, trigger: null, maxTimes: 1, onAction: true },
    9: { serie: '破坏', kind: 'nextCrit', base: 5.5, step: 0.5, percent: true, trigger: null, maxTimes: 1, onAction: true },
    10: { serie: '神圣', kind: 'cleanse', base: 5.5, step: 0.5, percent: true, trigger: null, maxTimes: 1, onAction: true, hpBelow: 0.5 },
    12: { serie: '诅咒', kind: 'petPoison', base: 26, step: 1, percent: false, trigger: 30, maxTimes: 1, onAction: true, duplicateOnce: true },
    11: { serie: '诅咒', kind: 'dotPlus', base: 5.5, step: 0.5, percent: true, trigger: null, maxTimes: 1, onAction: true, duplicateOnce: true },
  };

  const PET_SKILLS = {
    1: { name: '奋力一击', remark: '己方行动时30%几率发动，命中后直接减少对手X点血量', levelupRemark: '减少血量提高至X' },
    2: { name: '逆向推倒', remark: '装死后发动，命中后直接减少对手X点血量', levelupRemark: '减少血量提高至X' },
    3: { name: '狂暴', remark: '血量低于200点时，伤害额外提升X%', levelupRemark: '伤害额外提升至X%' },
    4: { name: '回光术', remark: '装死后回复松鼠血量上限的X%', levelupRemark: '回血上限提高至X%' },
    5: { name: '凌波微步', remark: '每次闪避时回复X点血量', levelupRemark: '回复血量提高至X' },
    6: { name: '三聚氰胺', remark: '行动时有X%几率诅咒对手，使其回血效果减半', levelupRemark: '触发几率提高至X%' },
    7: { name: '虚弱', remark: '行动时35%几率使对手受到武器攻击时额外承受X%伤害', levelupRemark: '额外承受伤害提高至X%' },
    8: { name: '整蛊专家', remark: '行动时有X%几率封锁对手一个武器或技能', levelupRemark: '触发几率提高至X%' },
    9: { name: '打兴奋剂', remark: '行动时有X%几率使下一次攻击必定暴击', levelupRemark: '触发几率提高至X%' },
    10: { name: '油光满面', remark: '血量低于50%时，每次行动有X%几率移除自身负面效果', levelupRemark: '触发几率提高至X%' },
    12: { name: '绝命毒师', remark: '行动时有30%几率令对手每次行动扣除X点血量，持续4回合，无法解除', levelupRemark: '每次扣除血量提高至X点' },
    11: { name: '张牙舞爪', remark: '行动时有X%几率使对手的持续负面效果多持续1回合', levelupRemark: '触发几率提高至X%' },
  };
  for (const [id, rule] of Object.entries(PET_SKILL_RULES)) {
    if (!PET_SKILLS[id]) continue;
    Object.assign(PET_SKILLS[id], rule);
    // `duplicateOnce`：多只相同幻兽不会让这个效果再次触发；3 / 5 是持续被动，不能补这句话。
    if (rule.duplicateOnce) PET_SKILLS[id].remark += '（携带多只相同幻兽时，单局不会重复触发）';
  }
  /** 幻兽技能在当前等级下的 X（伤害点 / 回血点 / 百分比）。 */
  function petSkillValue(id, level) {
    const rule = PET_SKILL_RULES[Number(id)];
    if (!rule) return 0;
    return rule.base + rule.step * (Math.max(1, Number(level) || 1) - 1);
  }
  /** 这一级「行动时」的触发几率（%）：固定值优先，否则就是 X 本身。 */
  function petSkillTrigger(id, level) {
    const rule = PET_SKILL_RULES[Number(id)];
    if (!rule) return 0;
    return rule.trigger == null ? petSkillValue(id, level) : rule.trigger;
  }
  /** 给界面用的合并视图（名字 / 说明 / 当前 X / 当前触发几率）。 */
  function petSkillInfo(id, level) {
    const info = PET_SKILLS[Number(id)];
    if (!info) return null;
    return Object.assign({ id: Number(id), value: petSkillValue(id, level), trigger: petSkillTrigger(id, level) }, info);
  }
  const PET_GRADE_EXP = { 1: 1000, 2: 2000, 3: 5000, 4: 10000, 5: 20000 };
  const PET_GRADE_COST = { 2: 50, 3: 100, 4: 200, 5: 500 };

  // 每位真人徒弟的每日日供上限；服务端结算与客户端展示共用这一份。
  const APPRENTICE_TRIBUTE_EXP_CAP = 800;
  const APPRENTICE_TRIBUTE_GOLD_CAP = 300;
  const APPRENTICE_TRIBUTE_TOTAL_EXP_CAP = 1000;
  const APPRENTICE_TRIBUTE_TOTAL_GOLD_CAP = 400;
  const DAILY_ECONOMY_V2_FROM = '2026-12-15';
  function dailyEconomyV2(date) { return String(date || '') >= DAILY_ECONOMY_V2_FROM; }
  function apprenticeTributeTotalCaps(date) {
    return dailyEconomyV2(date) ? { exp: 1000, gold: 400 } : { exp: 1500, gold: 600 };
  }

  const NEW_PLAYER = {
    name: '', level: 1, exp: 0, power: 5, agility: 5, speed: 4, maxHp: 40,
    energy: 90, maxEnergy: 90, goldPoint: 100, goldCup: 0, cupDebt: 0, arenaCupToday: 0, arenaCupDate: '', integral: null,
    weapons: [],
    skills: [],
    gears: [], wears: {},
    // 5 级换装教程的一次性白装：必须落存档。旧档没有这个字段时按等级/已有装备迁移，
    starterGearGiven: false,
    props: { 1: 3, 2: 2 },
    wsPicks: [],
    fruitChoices: {},
    fruitSeen: { 47: [], 48: [] },
    propsStates: {},
    stages: {},
    dailyWins: 0, allWins: 0, dailyFails: 0, allFails: 0,
    master: null, prentices: [],

    friendMessages: {},
    lastEnergyTs: 0, reborn: 0, levelFrozen: 0, joinRankCount: 0, rankCupClaimWeek: '', lotteryDate: '', lotteryFree: 1,

    rankPurchases: {}, rankPurchaseTotals: {}, rankPurchaseWeek: '',
    rankMonthPurchases: {}, rankPurchaseMonth: '', rankBerserkMigrated: false, rankBagWeeklyMigrated: false,

    chestPending: null,
    // 71~90 级升级金宝箱的账号累计已发数量：上限 20（每级 1 个）。
    // 旧转生档回到 1 级再升上来不会重复发，否则「20 箱 ×12 点」可以被转生无限刷。
    levelChests: 0,

    blackCardsWeek: { week: '', count: 0 },
    // 联机版无尽塔的累计奖励账（每 10 层 1 张、结算铸币 >10 再 +1、额度每周 +10 张）：
    // 单机版不使用这个字段；服务端 `claimEndlessTower` 是唯一写入口。
    towerWeek: { week: '', tickets: 0, runs: [] },

    blackTowerLayer: 0, blackBox100: false,
    woodRecord: 0, woodCount: 0, woodDamage: 0,
    dailyClaimDate: '', battles: [], shopPurchaseDate: '', shopPurchases: {},

    buildings: {
      altar: { level: 1, upgrading: false, doneAt: 0, buffId: 0, buffDate: '', add: null, addType: -1 },
      miracle: { level: 1, upgrading: false, doneAt: 0, buffId: 0, buffDate: '', add: { power: 0, agility: 0, speed: 0, hp: 0 }, addType: -1 },
      beast: { level: 1, upgrading: false, doneAt: 0, buffId: 0, buffDate: '', add: null, addType: -1 },
    },

    hatchPoint: 1000,
    petsCapacity: 6,
    pets: [],
    petsTeam: [],

    challengeDaily: null,
    tower: { maxLayer: 0, run: null },
    endless: { best: 0, weekBest: 0, weekKey: '', bestLayer: 0, shieldDate: '', run: null },
  };

  const ARENA_TITLES = ['经验场', '碎片场'];

  // 每日幸运抽奖的奖池（原版 `lottery.do` 的等价物）。
  // 服务端只认这一张表：客户端只负责播放动画和展示，不再本地掷奖。
  const NORMAL_PILLS = Object.freeze([3, 4, 5, 7]);
  const SUPER_PILLS = Object.freeze([41, 42, 43, 44]);
  const LOTTERY_SUPER_PILL_CHANCE = 0.05;
  // 单次金松果抽奖价；服务端启动时用 `server/config.js` 的 lotteryPrice 覆盖。
  const LOTTERY_PRICE = 25;
  const LOTTERY_PRIZES = Object.freeze([
    Object.freeze({ id: 22, count: 10, label: '武器卷轴 ×10' }),
    Object.freeze({ id: 21, count: 10, label: '技能卷轴 ×10' }),
    Object.freeze({ id: 26, count: 3, label: '蓝色碎片 ×3' }),
    Object.freeze({ id: 15, exp: 50, label: '经验 +50' }),
    Object.freeze({ id: 15, exp: 100, label: '经验 +100' }),
    Object.freeze({ id: 8, gold: 40, label: '金松果 +40' }),
    Object.freeze({ id: 23, count: 2, label: '挑战书 ×2' }),
    Object.freeze({ id: 2, count: 2, label: '大体力药剂 ×2' }),
    Object.freeze({ id: 7, pills: 1, superChance: LOTTERY_SUPER_PILL_CHANCE, label: '随机药丸 ×1' }),
    Object.freeze({ id: 36, count: 2, label: '英雄帖 ×2' }),
  ]);
  const LOTTERY_ROTATION = Object.freeze([
    Object.freeze({ id: 36, count: 2, label: '英雄帖 ×2' }),
    Object.freeze({ id: 39, count: 2, label: '勇气徽章 ×2' }),
    Object.freeze({ id: 82, count: 2, label: '召唤证 ×2' }),
  ]);
  function lotteryPrizesForDate(date) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    if (!match) throw new Error('抽奖日期无效');
    const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (new Date(day).toISOString().slice(0, 10) !== date) throw new Error('抽奖日期无效');
    // 三日池从 2026-12-15 的勇气徽章起轮换；此前日期保留当日已公布奖池。
    let offset = Math.floor((day - Date.UTC(2026, 11, 10)) / 86400000);
    if (date === '2026-12-14') offset = 0;
    else if (day >= Date.UTC(2026, 11, 15)) offset = Math.floor((day - Date.UTC(2026, 11, 15)) / 86400000) + 1;
    const index = ((offset % LOTTERY_ROTATION.length) + LOTTERY_ROTATION.length) % LOTTERY_ROTATION.length;
    const table = LOTTERY_PRIZES.slice();
    table[9] = LOTTERY_ROTATION[index];
    return table;
  }

  /* 升级礼包：以前只有属性成长 + 随机武技，逢 5 级多给一份卷轴/药剂。
   * 普通等级随机给 1~2 个消耗品，每逢 5 级再给一份大礼包。 */
  const LEVEL_GIFT_SMALL = [21, 22, 1, 2, 3, 4, 5, 7];              // 卷轴 / 药剂 / 丹药 / 经验丸
  const LEVEL_GIFT_BIG = { 23: 2, 21: 3, 22: 3, 2: 2 };             // 挑战书 + 卷轴 + 大体力药剂
  const LEVEL_GIFT_RARE = [44, 3, 4, 5, 7];                          // 大礼包额外再抽一个
  /** 抽本次升级的礼包，返回 [{id, count}]（同一种会合并计数）。 */
  function levelGift(level) {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const merged = Object.create(null);
    const add = (id, count) => { merged[id] = (merged[id] || 0) + count; };
    add(pick(LEVEL_GIFT_SMALL), 1 + Math.floor(Math.random() * 2));
    const big = level % 5 === 0 || ATTRIBUTE_BOOK_LEVELS.includes(level);
    if (big) {
      for (const id of Object.keys(LEVEL_GIFT_BIG)) add(Number(id), LEVEL_GIFT_BIG[id]);
      add(pick(LEVEL_GIFT_RARE), 1);
    }
    return Object.keys(merged).map((id) => ({ id: Number(id), count: merged[id] }));
  }

  const GIFT_PACK_BOOST = Object.freeze({
    28: [[29, 1], [8, 50], [1, 3], [2, 2], [21, 3], [22, 3]],
    29: [[30, 1], [8, 50], [1, 3], [2, 2], [21, 3], [22, 3], [7, 1]],
    30: [[31, 1], [8, 100], [23, 3], [1, 3], [2, 2], [22, 3], [7, 1]],
    31: [[32, 1], [8, 150], [23, 3], [1, 3], [2, 2], [21, 3], [7, 1]],
    32: [[8, 200], [23, 3], [26, 30], [1, 3], [2, 2], [21, 5], [22, 5], [7, 2], [44, 1]],
  });
  /** 加强后的礼包清单；不是这几个礼包时返回 null（调用方回退到原表）。 */
  function giftPackPrize(id) {
    const rows = GIFT_PACK_BOOST[Number(id)];
    return rows ? rows.map(([pid, count]) => ({ id: pid, count })) : null;
  }

  // 属性碎片沿用存档 id 51；合成的是转化丸而非永久属性丸。
  const CONVERT_SHARD_ID = 51;
  const CONVERT_SHARD_NAME = '属性碎片';
  const CONVERT_SHARD_COST = 10;
  const CONVERT_FRUIT_ID = 46;         // 恶魔果实种子：天梯同样能掉
  const CONVERT_PILLS = [10, 11, 12];  // 力量/敏捷/速度转化丸（不是永久丸）
  function registerLadderShard() {
    const map = window.propMap;
    if (!map || typeof map.put !== 'function' || map.getValue(CONVERT_SHARD_ID)) return false;
    map.put(String(CONVERT_SHARD_ID), [String(CONVERT_SHARD_ID), CONVERT_SHARD_NAME,
      CONVERT_SHARD_COST + '个' + CONVERT_SHARD_NAME + '可以随机合成1个力量/敏捷/速度转化丸。每次合成需要50个金松果。',
      '', 'false', '2']);
    return true;
  }
  registerLadderShard();

  // 原版 Flash 有、但安卓 H5 字典里缺的几件道具。只在 gamedata 里补行，
  // 原版 50 是金宝箱 —— 为了不破坏无尽塔存档，金宝箱改用 90，魔法袋用原版 79。
  // 联机版金宝箱固定 10 点属性 + 1 件非属性其它奖励；离线版仍是单箱 6/8/10/12 点。
  // 原版 71~90 级每级只发 1 箱、单箱最高 16 点；复刻离线按 12 点封顶。
  const GOLD_CHEST_DESC = window.__SSDZ_ONLINE__
    ? '打开后固定获得10点基础属性点（自动随机分配到力/敏/速/生命），并随机获得1件其它奖励：6级宝石7.84%、5级宝石43.14%、金松果29.41%、黑色卡片15.69%、完整黑装3.92%。'
    : '打开后随机获得一种：6级宝石4%、5级宝石22%（10%两颗/12%一颗）、基础属性点49%（6/8/10/12点）、金松果15%（500/750/1000）、黑色卡片8%、完整黑装2%。';
  const EXTRA_PROPS = [
    ['9', '绿松果', '获得双倍金松果掉落几率持续10次战斗。', '', 'false', '1'],
    // 原版 propsArray 有、安卓 H5 GameDict 缺的一行；金杯商店 goods 18 直接把 goodsId=14 发给背包。
    ['14', '生命转化丸', '用5点生命随机增加1点力量/敏捷/速度，当基础生命值低于（等级*9）时不能使用。', '240', 'false', '1'],
    ['67', '金钥匙', '7个金钥匙可以合出1个金宝箱，过期时间2012年12月28日24时。', '', 'false', '3'],
    ['68', '肥料', '道具68；策划案与道具表均未写说明，推测为活动/种植类消耗品。', '', 'false', '1'],
    ['69', '爆竹', '集齐3个后使用可获得经验值500点，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['70', '元宵', '集齐3个后使用可获得橙色狂战1件，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['71', '春联', '集齐3个后使用可获得金杯100个，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['72', '灯笼', '集齐3个后使用可获得恶魔果实1个，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['73', '福袋', '集齐3个后使用可获得2级宝石1颗，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['74', '饺子', '集齐3个后使用可获得紫色狂战1件，过期时间2013年2月28日24时。', '', 'false', '1'],
    ['76', '三倍经验丸', '普通主动挑战获得三倍经验，持续20场。关卡、竞技场、天梯赛无效。', '', 'false', '1'],
    ['77', '黑凤凰碎片', '10个碎片可以合成1件黑色凤凰装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。', '', 'false', '3'],
    ['78', '黑圣熊碎片', '10个碎片可以合成1件黑色圣熊装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。', '', 'false', '3'],
    ['79', '魔法袋', '打开后随机获得一种：6级宝石3%、5级宝石15%、蓝色碎片15%（5~10个）、征战令17%（1~2个）、金松果25%（300~500）、孵化点25%（100）；并额外获得黑色卡片×1。原版另有黑凤凰/黑圣熊碎片，离线版由黑色卡片承接。', '', 'false', '1'],
    ['80', '黑色卡片', '打开后选择凤凰或圣熊：获得对应碎片1~2个，并额外获得100/200/400金松果。挑战塔（每20/50层1张）、无尽塔（每累计50层1张，周限10）、魔法袋、金宝箱与黑装融合都有几率获得。', '', 'false', '1'],
    ['81', '经验书', '使用后可获得500点经验值。', '', 'false', '1'],
    ['82', '召唤证', '在体力不足时，可以使用召唤证参加幻兽竞技。', '10', 'true', '2'],
    ['84', '龙鳞', '原版道具，收藏纪念。', '', 'false', '2'],
    ['85', '凤羽', '原版道具，收藏纪念。', '', 'false', '2'],
    ['123', '银蛋', '家族福利商店兑换的银蛋，可收藏。', '', 'false', '2'],
    ['86', '金蛋', '原版牧场4级时可兑换3星幻兽与4星合成配方。联机版可收藏。', '', 'false', '2'],
    ['88', '彩槌', '收集一定数量彩槌，可开启相应颜色彩蛋。战斗漂浮物中有机率获得，活动结束自动清零。', '', 'false', '2'],
    ['89', '黑装自选箱', '打开后可以任选1件黑色凤凰或黑色圣熊装备（头/拳/衣/鞋）。挑战塔第100层首通获得。', '', 'false', '1'],
    ['90', '金宝箱', GOLD_CHEST_DESC, '20', 'false', '5'],
    ['115', '红色彩蛋', '内含经验值500点，开启需要2个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['116', '绿色彩蛋', '内含孵化点200点，开启需要10个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['117', '蓝色彩蛋', '内含蓝色碎片50个，开启需要5个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['118', '青色彩蛋', '内含魔法袋1个，开启需要15个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['119', '黄色彩蛋', '集齐3个后使用可获得金杯100个，过期时间2012年12月10日24时。', '', 'false', '1'],
    ['120', '橙色彩蛋', '集齐3个后使用可获得橙色狂战1件，过期时间2012年12月10日24时。', '', 'false', '1'],
    ['121', '紫色彩蛋', '内含紫色狂战装备1件，开启需要100个彩槌，活动结束自动清零。', '', 'false', '1'],
    ['122', '巧克力', '七夕节礼物，打开后随机获得一份每日任务奖励。', '', 'false', '1'],
  ];
  function registerExtraProps() {
    const map = window.propMap;
    if (!map || typeof map.put !== 'function') return 0;
    let n = 0;
    for (const row of EXTRA_PROPS) {
      if (map.getValue(row[0])) continue;
      map.put(row[0], row.slice());
      n++;
    }
    return n;
  }
  registerExtraProps();


  // 15~18 转化丸的价格按周键在 js/state.js 的 rankConvertPillPrice 套（2026-11-30 起 50+50）；
  // 这里保留原版 30 作为基准，别再写死 50。
  const EXTRA_RANK_GOODS = [
    ['15', '15,力量转化丸,10,1,30,30,180,1,1,用1点力量增加1点敏捷或者速度(力量占3属性总值25%以下时不能使用)', ','],
    ['16', '16,敏捷转化丸,11,1,30,30,180,1,1,用1点敏捷增加1点力量或者速度(敏捷占3属性总值25%以下时不能使用)', ','],
    ['17', '17,速度转化丸,12,1,30,30,180,1,1,用1点速度增加1点敏捷或者力量(速度占3属性总值25%以下时不能使用)', ','],
    ['18', '18,生命转化丸,14,1,30,30,180,1,1,用5点生命随机增加1点力量/敏捷/速度(基础生命低于等级*9时不能使用)', ','],
    ['19', '19,魔法袋,79,1,800,200,180,1,1,使用后有一定几率获得稀有道具。', ','],
    ['20', '20,橙色狂战头盔,205,2,2500,500,400,1,1,橙色品质。敏捷+45，购买后随机生成两个较好的附加属性。', ','],
    ['21', '21,橙色狂战拳甲,206,2,2500,500,400,1,1,橙色品质。力量+45，购买后随机生成两个较好的附加属性。', ','],
    ['22', '22,橙色狂战铠甲,207,2,2500,500,400,1,1,橙色品质。生命+315，购买后随机生成两个较好的附加属性。', ','],
    ['23', '23,橙色狂战短靴,208,2,2500,500,400,1,1,橙色品质。速度+45，购买后随机生成两个较好的附加属性。', ','],
  ];

  const RANK_GOODS_PRICE_FIX = {
    '1': { integral: 50 },
    '2': { integral: 50 },
    '3': { integral: 50 },
    '4': { integral: 50 },
    '5': { cup: 50, integral: 100 },
    '6': { cup: 50, integral: 100 },
    '7': { cup: 500, gold: 200, integral: 200 },
    '8': { cup: 500, gold: 200, integral: 200 },
    '9': { cup: 500, gold: 200, integral: 200 },
    '10': { cup: 500, gold: 200, integral: 200 },
    '11': { integral: 300 },
    '12': { integral: 300 },
    '13': { integral: 300 },
    '14': { integral: 300 },
  };
  function registerRankGoods() {
    const map = window.rankgoodsMap;
    if (!map || typeof map.put !== 'function') return 0;
    let n = 0;
    for (const row of EXTRA_RANK_GOODS) {
      if (map.getValue(row[0])) continue;
      map.put(row[0], row[1].split(row[2]));
      n++;
    }
    for (const [id, price] of Object.entries(RANK_GOODS_PRICE_FIX)) {
      const item = map.getValue(id);
      if (!item || !item.source) continue;
      if (price.cup != null) item.source[4] = String(price.cup);
      if (price.gold != null) item.source[5] = String(price.gold);
      if (price.integral != null) item.source[6] = String(price.integral);
    }
    return n;
  }
  registerRankGoods();

  // GameDict.js 必须与 APK 保持逐字节一致，说明修正只在这里做。
  // 注意 Map#getValue 每次都会新建对象，改动必须落到 getValue(...).source 这个底层行数组。
  const PROP_REMARK_FIXES = [
    [3, '增加20%的力量值,最少增加5点,持续20次战斗,关卡、竞技场中无效。',
        '增加20%的力量值,最少增加5点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [4, '增加20%的敏捷值,最少增加5点,持续20次战斗,关卡、竞技场中无效。',
        '增加20%的敏捷值,最少增加5点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [5, '增加20%的速度值,最少增加5点,持续20次战斗,关卡、竞技场中无效。',
        '增加20%的速度值,最少增加5点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [7, '增加主动挑战获得经验值40%,持续20次战斗,关卡、竞技场中无效。',
        '增加主动挑战获得经验值40%,持续20次战斗,关卡、天梯赛无效,经验竞技场除外。'],
    [41, '增加40%的力量值,最少增加10点,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加40%的力量值,最少增加10点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [42, '增加40%的敏捷值,最少增加10点,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加40%的敏捷值,最少增加10点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [43, '增加40%的速度值,最少增加10点,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加40%的速度值,最少增加10点,持续20次战斗,关卡、竞技场、天梯赛无效。'],
    [44, '增加主动挑战获得经验值60%,持续20次战斗,关卡,竞技,天梯赛无效。',
         '增加主动挑战获得经验值60%,持续20次战斗,关卡、天梯赛无效,经验竞技场除外。'],
    [50, '我是抽奖卷',
         '无尽塔战利品，抽奖用尽后消耗1张。'],

    [24, '10个白色碎片可以随机合成一件普通的装备,每次合成需要消耗50金松果。',
         '10个白色碎片可以随机合成一件普通的装备,每次合成需要消耗30金松果。'],
    [25, '10个绿色碎片可以随机合成一件优秀的装备,每次合成需要消耗50金松果。',
         '10个绿色碎片可以随机合成一件优秀的装备,每次合成需要消耗40金松果。'],
    [47, '可随机获得1个新武器或技能（需保证武、技总数不超过当前可拥有上限数）,若获得已有的武器/技能则使用失败。',
         '可随机获得1个新武器或技能,若获得已有的武器/技能则使用失败。'],
    [48, '可随机遗忘1个旧武器或技能（若无法使用天使果实就先使用它吧）。',
         '可随机遗忘1个旧武器或技能。'],
    [77, '10个碎片可以合成1件黑色凤凰装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。',
         '10个碎片可以合成1件黑色凤凰装备（顶级黑色套装）。黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。'],
    [78, '10个碎片可以合成1件黑色圣熊装备（顶级黑色套装）。挑战塔、无尽塔的黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。',
         '10个碎片可以合成1件黑色圣熊装备（顶级黑色套装）。黑色卡片、魔法袋、金宝箱与黑装融合都有几率获得。'],
    [79, '打开后随机获得一种：6级宝石3%、5级宝石15%、蓝色碎片15%（5~10个）、征战令17%（1~2个）、金松果25%（300~500）、孵化点25%（100）；并额外获得黑色卡片×1。原版另有黑凤凰/黑圣熊碎片，离线版由黑色卡片承接。',
         '打开后随机获得一种：6级宝石3%、5级宝石15%、蓝色碎片15%（5~10个）、征战令17%（1~2个）、金松果25%（300~500）、孵化点25%（100）；并额外获得黑色卡片×1。'],
    [80, '打开后选择凤凰或圣熊：获得对应碎片1~2个，并额外获得100/200/400金松果。挑战塔（每20/50层1张）、无尽塔（每累计50层1张，周限10）、魔法袋、金宝箱与黑装融合都有几率获得。',
         '打开后选择凤凰或圣熊：碎片 1 个 70% / 2 个 30%，金松果 100（50%）/ 200（35%）/ 400（15%）。魔法袋必得 1 张，金宝箱与黑装融合有几率获得。'],
  ];
  function applyPropRemarkFixes() {
    const map = window.propMap;
    if (!map || typeof map.getValue !== 'function') return 0;
    const remarkAt = Array.isArray(map.fields) ? map.fields.indexOf('remark') : -1;
    let done = 0;
    for (const [id, from, to] of PROP_REMARK_FIXES) {
      const row = map.getValue(id);
      if (!row || !Array.isArray(row.source)) continue;
      const at = remarkAt >= 0 ? remarkAt : row.source.indexOf(from);
      // 已经是目标文案 = 重复执行（测试里会再调一次），安静跳过，不要刷 warn。
      if (at >= 0 && row.source[at] === to) continue;
      if (at < 0 || row.source[at] !== from) { console.warn('[gamedata] 道具说明未按预期匹配，跳过：' + id); continue; }
      row.source[at] = to;
      done++;
    }
    return done;
  }
  // 宝石说明是 7 行同模板：原版只写「橙装」，联机黑装也能镶；数值也说成「装备属性点」，
  // 实际加的是装备主属性。逐行改 `source`，与上面的道具说明修正同一出口。
  function applyGemRemarkFixes() {
    const map = window.propMap;
    if (!map || typeof map.getValue !== 'function') return 0;
    const remarkAt = Array.isArray(map.fields) ? map.fields.indexOf('remark') : -1;
    if (remarkAt < 0) return 0;
    let done = 0;
    for (let id = 101; id <= 107; id++) {
      const row = map.getValue(id);
      if (!row || !Array.isArray(row.source)) continue;
      const cur = String(row.source[remarkAt] || '');
      if (!cur.startsWith('镶嵌到橙装后')) continue;
      row.source[remarkAt] = cur.replace('镶嵌到橙装后', '镶嵌到橙色或黑色装备后').replace('提升装备属性点X%', '提升主属性X%');
      done++;
    }
    return done;
  }
  // 天梯商店的金杯兑换里，4 颗超级药丸的说明是 rankgoodsMap 自己的另一份副本
  // （字段 remark 在第 9 位，`getValue` 每次新建对象，所以必须写回 `source[9]`）。
  // 道具说明改成「属性丸在竞技场无效」之后，这份副本要跟着同步 —— 否则金杯商店的确认弹窗
  const PILL_PROP_IDS = [3, 4, 5, 7, 41, 42, 43, 44];
  function syncPillRankGoodsRemarks() {
    const goods = window.rankgoodsMap, props = window.propMap;
    if (!goods || !props || typeof goods.each !== 'function') return 0;
    const remarkAt = Array.isArray(goods.fields) ? goods.fields.indexOf('remark') : 9;
    let done = 0;
    goods.each((id, row) => {
      if (!row || !Array.isArray(row.source)) return;
      if (!PILL_PROP_IDS.includes(Number(row.goodsId))) return;
      const prop = props.getValue(Number(row.goodsId));
      const remark = prop && prop.remark;
      if (!remark || remarkAt < 0 || row.source[remarkAt] === remark) return;
      row.source[remarkAt] = remark;
      done++;
    });
    return done;
  }
  applyPropRemarkFixes();
  applyGemRemarkFixes();
  syncPillRankGoodsRemarks();

  // 武器/技能说明的唯一出口：升级三选一、详情页、图鉴、塔内货品都读 map 的 remark。
  // gamedict 是生成文件不能手改；修正集中在这里，数值必须与 sim.js 的公式同步。
  const WS_REMARK_FIXES = {
    weapon: {
      3: '增加3%闪避,每级增加3%闪避和7点伤害',
      8: '小平赠民族英雄的菜刀,降低对方10%力量,每级增加1%力量降低和3点伤害',
      10: '对手闪避增加20%,连续投出2次,每级增加再投1次的几率2%和5点伤害',
    },
    skill: {
      3: '提高速度点数,1级提高2点,每级提高1点',
      4: '提高生命点数,1级提高5点,每级提高8点',
      6: '受到致命伤害时保留1点生命,清除眩晕并立即行动,每场最多1次',
      8: '略过对手一回合,造成15-25点伤害,每级提高7点',
      9: '奋力一击,造成2倍伤害,真化后有几率造成3倍伤害,每级提高2%发动几率',
      11: '增加闪避率5%,每级提高2%,按原有闪避率计算',
      12: '造成（力量+速度×50%）x120%的伤害,每级提高15%',
      13: '生命不高于50%时,每次出手有35%几率召唤师父,每场最多1次,回复师父等级×4生命,下次攻击必中',
      18: '5-20点伤害,10%几率使对手4回合不能使用武器,每级提高4点伤害和4%成功率',
    },
  };
  function applyWsRemarkFixes() {
    let done = 0;
    for (const kind of ['weapon', 'skill']) {
      const map = window[kind === 'weapon' ? 'weaponsMap' : 'skillsMap'];
      if (!map || typeof map.getValue !== 'function') continue;
      const remarkAt = Array.isArray(map.fields) ? map.fields.indexOf('remark') : -1;
      if (remarkAt < 0) continue;
      for (const [id, text] of Object.entries(WS_REMARK_FIXES[kind])) {
        if (!text) continue;
        const row = map.getValue(id);
        if (!row || !Array.isArray(row.source) || row.source[remarkAt] === text) continue;
        row.source[remarkAt] = text;
        done++;
      }
    }
    return done;
  }
  applyWsRemarkFixes();

  // MainMovie.as 的 equipsArray 每行依次是装备 ID、套装 ID、品质、部位、名称与主属性基础值。
  // 实际属性由 State.rollGearAttr 随机浮动。
  const GEAR_BASE = [
    [1, 1, 0, 0, '斗斗头巾', 1],
    [2, 1, 0, 1, '斗斗手套', 1],
    [3, 1, 0, 2, '斗斗服', 7],
    [4, 1, 0, 3, '斗斗鞋', 1],
    [5, 2, 0, 0, '挑斗头巾', 2],
    [6, 2, 0, 1, '挑斗手套', 2],
    [7, 2, 0, 2, '挑斗服', 14],
    [8, 2, 0, 3, '挑斗鞋', 2],
    [9, 3, 1, 0, '格斗头巾', 3],
    [10, 3, 1, 1, '格斗手套', 3],
    [11, 3, 1, 2, '格斗服', 21],
    [12, 3, 1, 3, '格斗鞋', 3],
    [13, 4, 1, 0, '拳斗头巾', 4],
    [14, 4, 1, 1, '拳斗手套', 4],
    [15, 4, 1, 2, '拳斗服', 28],
    [16, 4, 1, 3, '拳斗鞋', 4],
    [17, 5, 1, 0, '忍者护额', 5],
    [18, 5, 1, 1, '忍者拳套', 5],
    [19, 5, 1, 2, '忍者服', 35],
    [20, 5, 1, 3, '忍者鞋', 5],
    [21, 6, 2, 0, '格斗头巾', 6],
    [22, 6, 2, 1, '格斗手套', 6],
    [23, 6, 2, 2, '格斗服', 42],
    [24, 6, 2, 3, '格斗鞋', 6],
    [25, 7, 2, 0, '拳斗头巾', 6],
    [26, 7, 2, 1, '拳斗手套', 6],
    [27, 7, 2, 2, '拳斗服', 42],
    [28, 7, 2, 3, '拳斗鞋', 6],
    [29, 8, 2, 0, '忍者护额', 7],
    [30, 8, 2, 1, '忍者拳套', 7],
    [31, 8, 2, 2, '忍者服', 49],
    [32, 8, 2, 3, '忍者鞋', 7],
    [33, 9, 2, 0, '螳螂头饰', 7],
    [34, 9, 2, 1, '螳螂手套', 7],
    [35, 9, 2, 2, '螳螂服', 49],
    [36, 9, 2, 3, '螳螂鞋', 7],
    [37, 10, 2, 0, '仙鹤头饰', 8],
    [38, 10, 2, 1, '仙鹤拳套', 8],
    [39, 10, 2, 2, '仙鹤服', 56],
    [40, 10, 2, 3, '仙鹤鞋', 8],
    [41, 11, 2, 0, '熊猫头饰', 8],
    [42, 11, 2, 1, '熊猫拳套', 8],
    [43, 11, 2, 2, '熊猫服', 56],
    [44, 11, 2, 3, '熊猫鞋', 8],
    [45, 12, 2, 0, '浣熊头饰', 11],
    [46, 12, 2, 1, '浣熊拳套', 11],
    [47, 12, 2, 2, '浣熊服', 77],
    [48, 12, 2, 3, '浣熊鞋', 11],
    [77, 20, 2, 0, '骑士头盔', 6],
    [78, 20, 2, 1, '骑士手套', 6],
    [79, 20, 2, 2, '骑士服', 42],
    [80, 20, 2, 3, '骑士鞋', 6],
    [81, 21, 2, 0, '维京头盔', 7],
    [82, 21, 2, 1, '维京拳套', 7],
    [83, 21, 2, 2, '维京服', 49],
    [84, 21, 2, 3, '维京鞋', 7],
    [85, 22, 2, 0, '犀牛头盔', 8],
    [86, 22, 2, 1, '犀牛拳套', 8],
    [87, 22, 2, 2, '犀牛服', 56],
    [88, 22, 2, 3, '犀牛鞋', 8],
    [89, 23, 2, 0, '幕府头盔', 9],
    [90, 23, 2, 1, '幕府拳套', 9],
    [91, 23, 2, 2, '幕府服', 63],
    [92, 23, 2, 3, '幕府鞋', 9],
    [93, 24, 2, 0, '勇者头盔', 9],
    [94, 24, 2, 1, '勇者拳套', 9],
    [95, 24, 2, 2, '勇者服', 63],
    [96, 24, 2, 3, '勇者鞋', 9],
    [97, 25, 2, 0, '诅咒头盔', 11],
    [98, 25, 2, 1, '诅咒拳套', 11],
    [99, 25, 2, 2, '诅咒服', 77],
    [100, 25, 2, 3, '诅咒鞋', 11],
    [49, 13, 3, 0, '格斗头巾', 10],
    [50, 13, 3, 1, '格斗手套', 10],
    [51, 13, 3, 2, '格斗服', 70],
    [52, 13, 3, 3, '格斗鞋', 10],
    [53, 14, 3, 0, '拳斗头巾', 10],
    [54, 14, 3, 1, '拳斗手套', 10],
    [55, 14, 3, 2, '拳斗服', 70],
    [56, 14, 3, 3, '拳斗鞋', 10],
    [57, 15, 3, 0, '忍者护额', 11],
    [58, 15, 3, 1, '忍者拳套', 11],
    [59, 15, 3, 2, '忍者服', 77],
    [60, 15, 3, 3, '忍者鞋', 11],
    [61, 16, 3, 0, '螳螂头饰', 11],
    [62, 16, 3, 1, '螳螂手套', 11],
    [63, 16, 3, 2, '螳螂服', 77],
    [64, 16, 3, 3, '螳螂鞋', 11],
    [65, 17, 3, 0, '仙鹤头饰', 12],
    [66, 17, 3, 1, '仙鹤拳套', 12],
    [67, 17, 3, 2, '仙鹤服', 84],
    [68, 17, 3, 3, '仙鹤鞋', 12],
    [69, 18, 3, 0, '熊猫头饰', 12],
    [70, 18, 3, 1, '熊猫拳套', 12],
    [71, 18, 3, 2, '熊猫服', 84],
    [72, 18, 3, 3, '熊猫鞋', 12],
    [73, 19, 3, 0, '浣熊头饰', 15],
    [74, 19, 3, 1, '浣熊拳套', 15],
    [75, 19, 3, 2, '浣熊服', 105],
    [76, 19, 3, 3, '浣熊鞋', 15],
    [101, 26, 3, 0, '骑士头盔', 10],
    [102, 26, 3, 1, '骑士手套', 10],
    [103, 26, 3, 2, '骑士服', 70],
    [104, 26, 3, 3, '骑士鞋', 10],
    [105, 27, 3, 0, '维京头盔', 11],
    [106, 27, 3, 1, '维京拳套', 11],
    [107, 27, 3, 2, '维京服', 77],
    [108, 27, 3, 3, '维京鞋', 11],
    [109, 28, 3, 0, '犀牛头盔', 12],
    [110, 28, 3, 1, '犀牛拳套', 12],
    [111, 28, 3, 2, '犀牛服', 84],
    [112, 28, 3, 3, '犀牛鞋', 12],
    [113, 29, 3, 0, '幕府头盔', 13],
    [114, 29, 3, 1, '幕府拳套', 13],
    [115, 29, 3, 2, '幕府服', 91],
    [116, 29, 3, 3, '幕府鞋', 13],
    [117, 30, 3, 0, '勇者头盔', 13],
    [118, 30, 3, 1, '勇者拳套', 13],
    [119, 30, 3, 2, '勇者服', 91],
    [120, 30, 3, 3, '勇者鞋', 13],
    [121, 31, 3, 0, '诅咒头盔', 15],
    [122, 31, 3, 1, '诅咒拳套', 15],
    [123, 31, 3, 2, '诅咒服', 105],
    [124, 31, 3, 3, '诅咒鞋', 15],
    [201, 51, 3, 0, '狂战头盔', 25],
    [202, 51, 3, 1, '狂战拳甲', 25],
    [203, 51, 3, 2, '狂战铠甲', 175],
    [204, 51, 3, 3, '狂战短靴', 25],
    [125, 32, 4, 0, '格斗头巾', 20],
    [126, 32, 4, 1, '格斗手套', 20],
    [127, 32, 4, 2, '格斗服', 140],
    [128, 32, 4, 3, '格斗鞋', 20],
    [129, 33, 4, 0, '拳斗头巾', 20],
    [130, 33, 4, 1, '拳斗手套', 20],
    [131, 33, 4, 2, '拳斗服', 140],
    [132, 33, 4, 3, '拳斗鞋', 20],
    [133, 34, 4, 0, '忍者护额', 22],
    [134, 34, 4, 1, '忍者拳套', 22],
    [135, 34, 4, 2, '忍者服', 154],
    [136, 34, 4, 3, '忍者鞋', 22],
    [137, 35, 4, 0, '螳螂头饰', 22],
    [138, 35, 4, 1, '螳螂手套', 22],
    [139, 35, 4, 2, '螳螂服', 154],
    [140, 35, 4, 3, '螳螂鞋', 22],
    [141, 36, 4, 0, '仙鹤头饰', 24],
    [142, 36, 4, 1, '仙鹤拳套', 24],
    [143, 36, 4, 2, '仙鹤服', 168],
    [144, 36, 4, 3, '仙鹤鞋', 24],
    [145, 37, 4, 0, '熊猫头饰', 24],
    [146, 37, 4, 1, '熊猫拳套', 24],
    [147, 37, 4, 2, '熊猫服', 168],
    [148, 37, 4, 3, '熊猫鞋', 24],
    [149, 38, 4, 0, '浣熊头饰', 30],
    [150, 38, 4, 1, '浣熊拳套', 30],
    [151, 38, 4, 2, '浣熊服', 210],
    [152, 38, 4, 3, '浣熊鞋', 30],
    [153, 39, 4, 0, '骑士头盔', 20],
    [154, 39, 4, 1, '骑士手套', 20],
    [155, 39, 4, 2, '骑士服', 140],
    [156, 39, 4, 3, '骑士鞋', 20],
    [157, 40, 4, 0, '维京头盔', 22],
    [158, 40, 4, 1, '维京拳套', 22],
    [159, 40, 4, 2, '维京服', 154],
    [160, 40, 4, 3, '维京鞋', 22],
    [161, 41, 4, 0, '犀牛头盔', 24],
    [162, 41, 4, 1, '犀牛拳套', 24],
    [163, 41, 4, 2, '犀牛服', 168],
    [164, 41, 4, 3, '犀牛鞋', 24],
    [165, 42, 4, 0, '幕府头盔', 26],
    [166, 42, 4, 1, '幕府拳套', 26],
    [167, 42, 4, 2, '幕府服', 182],
    [168, 42, 4, 3, '幕府鞋', 26],
    [169, 43, 4, 0, '勇者头盔', 26],
    [170, 43, 4, 1, '勇者拳套', 26],
    [171, 43, 4, 2, '勇者服', 182],
    [172, 43, 4, 3, '勇者鞋', 26],
    [173, 44, 4, 0, '诅咒头盔', 30],
    [174, 44, 4, 1, '诅咒拳套', 30],
    [175, 44, 4, 2, '诅咒服', 210],
    [176, 44, 4, 3, '诅咒鞋', 30],
    [205, 52, 4, 0, '狂战头盔', 45],
    [206, 52, 4, 1, '狂战拳甲', 45],
    [207, 52, 4, 2, '狂战铠甲', 315],
    [208, 52, 4, 3, '狂战短靴', 45],
    [177, 45, 4, 0, '怒战头盔', 40],
    [178, 45, 4, 1, '怒战拳甲', 40],
    [179, 45, 4, 2, '怒战铠甲', 280],
    [180, 45, 4, 3, '怒战短靴', 40],
    [181, 46, 5, 0, '狂战头盔', 65],
    [182, 46, 5, 1, '狂战拳甲', 65],
    [183, 46, 5, 2, '狂战铠甲', 455],
    [184, 46, 5, 3, '狂战短靴', 65],
    [185, 47, 5, 0, '怒战头盔', 60],
    [186, 47, 5, 1, '怒战拳甲', 60],
    [187, 47, 5, 2, '怒战铠甲', 420],
    [188, 47, 5, 3, '怒战短靴', 60],
    [213, 54, 5, 0, '格斗头巾', 28],
    [214, 54, 5, 1, '格斗手套', 28],
    [215, 54, 5, 2, '格斗服', 196],
    [216, 54, 5, 3, '格斗鞋', 28],
    [217, 55, 5, 0, '拳斗头巾', 28],
    [218, 55, 5, 1, '拳斗手套', 28],
    [219, 55, 5, 2, '拳斗服', 196],
    [220, 55, 5, 3, '拳斗鞋', 28],
    [221, 56, 5, 0, '忍者护额', 32],
    [222, 56, 5, 1, '忍者拳套', 32],
    [223, 56, 5, 2, '忍者服', 224],
    [224, 56, 5, 3, '忍者鞋', 32],
    [225, 57, 5, 0, '螳螂头饰', 32],
    [226, 57, 5, 1, '螳螂手套', 32],
    [227, 57, 5, 2, '螳螂服', 224],
    [228, 57, 5, 3, '螳螂鞋', 32],
    [229, 58, 5, 0, '仙鹤头饰', 36],
    [230, 58, 5, 1, '仙鹤拳套', 36],
    [231, 58, 5, 2, '仙鹤服', 252],
    [232, 58, 5, 3, '仙鹤鞋', 36],
    [233, 59, 5, 0, '熊猫头饰', 36],
    [234, 59, 5, 1, '熊猫拳套', 36],
    [235, 59, 5, 2, '熊猫服', 252],
    [236, 59, 5, 3, '熊猫鞋', 36],
    [237, 60, 5, 0, '浣熊头饰', 48],
    [238, 60, 5, 1, '浣熊拳套', 48],
    [239, 60, 5, 2, '浣熊服', 336],
    [240, 60, 5, 3, '浣熊鞋', 48],
    [241, 61, 5, 0, '骑士头盔', 28],
    [242, 61, 5, 1, '骑士手套', 28],
    [243, 61, 5, 2, '骑士服', 196],
    [244, 61, 5, 3, '骑士鞋', 28],
    [245, 62, 5, 0, '维京头盔', 32],
    [246, 62, 5, 1, '维京拳套', 32],
    [247, 62, 5, 2, '维京服', 224],
    [248, 62, 5, 3, '维京鞋', 32],
    [249, 63, 5, 0, '犀牛头盔', 36],
    [250, 63, 5, 1, '犀牛拳套', 36],
    [251, 63, 5, 2, '犀牛服', 252],
    [252, 63, 5, 3, '犀牛鞋', 36],
    [253, 64, 5, 0, '幕府头盔', 40],
    [254, 64, 5, 1, '幕府拳套', 40],
    [255, 64, 5, 2, '幕府服', 280],
    [256, 64, 5, 3, '幕府鞋', 40],
    [257, 65, 5, 0, '勇者头盔', 40],
    [258, 65, 5, 1, '勇者拳套', 40],
    [259, 65, 5, 2, '勇者服', 280],
    [260, 65, 5, 3, '勇者鞋', 40],
    [261, 66, 5, 0, '诅咒头盔', 48],
    [262, 66, 5, 1, '诅咒拳套', 48],
    [263, 66, 5, 2, '诅咒服', 336],
    [264, 66, 5, 3, '诅咒鞋', 48],
    [193, 49, 3, 0, '机器猫头', 18],
    [194, 49, 3, 1, '机器猫拳', 18],
    [195, 49, 3, 2, '机器猫服', 126],
    [196, 49, 3, 3, '机器猫鞋', 18],
    [189, 48, 3, 0, '深海头饰', 18],
    [190, 48, 3, 1, '深海拳套', 18],
    [191, 48, 3, 2, '深海服', 126],
    [192, 48, 3, 3, '深海鞋', 18],
    [277, 70, 5, 0, '机器猫头', 56],
    [278, 70, 5, 1, '机器猫拳', 56],
    [279, 70, 5, 2, '机器猫服', 392],
    [280, 70, 5, 3, '机器猫鞋', 56],
    [273, 69, 5, 0, '深海头饰', 56],
    [274, 69, 5, 1, '深海拳套', 56],
    [275, 69, 5, 2, '深海服', 392],
    [276, 69, 5, 3, '深海鞋', 56],
    [285, 72, 5, 0, '圣熊头盔', 70],
    [286, 72, 5, 1, '圣熊拳甲', 70],
    [287, 72, 5, 2, '圣熊铠甲', 490],
    [288, 72, 5, 3, '圣熊短靴', 70],
    [281, 71, 5, 0, '凤凰头盔', 70],
    [282, 71, 5, 1, '凤凰拳甲', 70],
    [283, 71, 5, 2, '凤凰铠甲', 490],
    [284, 71, 5, 3, '凤凰短靴', 70],
    [209, 53, 4, 0, '机器猫头', 36],
    [210, 53, 4, 1, '机器猫拳', 36],
    [211, 53, 4, 2, '机器猫服', 252],
    [212, 53, 4, 3, '机器猫鞋', 36],
    [197, 50, 4, 0, '深海头饰', 36],
    [198, 50, 4, 1, '深海拳套', 36],
    [199, 50, 4, 2, '深海服', 252],
    [200, 50, 4, 3, '深海鞋', 36],
    [265, 67, 5, 0, '狂战头盔', 65],
    [266, 67, 5, 1, '狂战拳甲', 65],
    [267, 67, 5, 2, '狂战铠甲', 455],
    [268, 67, 5, 3, '狂战短靴', 65],
    [269, 68, 5, 0, '怒战头盔', 60],
    [270, 68, 5, 1, '怒战拳甲', 60],
    [271, 68, 5, 2, '怒战铠甲', 420],
    [272, 68, 5, 3, '怒战短靴', 60],
  ];
  const GEAR_BASE_ATTR = {};
  for (const row of GEAR_BASE) GEAR_BASE_ATTR[row[0]] = row[5];

  /* 黑装：`GEAR_BASE` 里 46/47/67~72 共 8 套、32 件的数据是全的，但 APK 的
   * `gearMap` 只有 128 件（1~124 / 201~204）、`gearSetMap` 只有 32 套 —— 所以
   * `addGear(281)` 现在会返回 null。这里在运行期补行，**不改已提交的 gamedict.js**：
   *   · gearSetMap：品质 5、使用等级 60（原版 `showFusion` 写「橙装50，黑装60级」）、
   *     组号/序号取原版 equipsArray（46=21 / 47=22 / 67=19 / 68=20 / 69=23 / 70=24 / 71=25 / 72=26）；
   *   · gearMap：abilities 按部位填（头=敏 / 手=力 / 衣=血 / 鞋=速），与 GEAR_BASE 逐值一致。
   * quality=5 的黑装在这里补；quality=4 的橙装由下面 registerOrangeGear() 按原版 288 行补齐。 */
  const BLACK_GEAR_SETS = Object.freeze([
    Object.freeze({ id: 46, group: 21, index: 33 }),
    Object.freeze({ id: 47, group: 22, index: 34 }),
    Object.freeze({ id: 67, group: 19, index: 35 }),
    Object.freeze({ id: 68, group: 20, index: 36 }),
    Object.freeze({ id: 69, group: 23, index: 37 }),
    Object.freeze({ id: 70, group: 24, index: 38 }),
    Object.freeze({ id: 71, group: 25, index: 39 }),
    Object.freeze({ id: 72, group: 26, index: 40 }),
  ]);
  const BLACK_SHARD_SET = Object.freeze({ 77: 71, 78: 72 });
  const BLACK_CARD_ID = 80;
  const BLACK_BOX_ID = 89;
  function registerBlackGear() {
    const gmap = window.gearMap, smap = window.gearSetMap;
    if (!gmap || !smap || typeof gmap.put !== 'function' || typeof smap.put !== 'function') return 0;
    let n = 0;
    for (const set of BLACK_GEAR_SETS) {
      if (smap.getValue(String(set.id))) continue;
      smap.put(String(set.id), [String(set.id), '5', String(set.group), '60', '1400', '1400', String(set.index)]);
      n++;
    }
    for (const row of GEAR_BASE) {
      const [id, setId, quality, type, name, base] = row;
      if (Number(quality) !== 5) continue;
      if (!BLACK_GEAR_SETS.some((set) => set.id === Number(setId))) continue;
      if (gmap.getValue(String(id))) continue;
      const abilities = [0, 0, 0, 0];
      abilities[Number(type)] = Number(base);
      gmap.put(String(id), [String(id), abilities.join(','), String(type), name, String(setId)]);
      n++;
    }
    return n;
  }
  registerBlackGear();

  /* 橙装 q4：APK 的 gearMap/gearSetMap 同样只有紫装档，原版 equipsArray 里的 125~180 /
   * 197~212 / 205~208 这 64 件 q4 数据没有进 map。以前用「紫装 id + orange 标记」模拟，
   * 结果橙装实际吃的是紫装基础值（狂战 25/175，而原版橙装是 45/315）。这里按原版表补齐
   * q4 的 set/gear 行，让 `addGear(205)` / 融合产物都拿到原版 q4 属性。
   * set.index 沿用同家族紫装的原画索引（狂战橙=32，黑=33），保证立绘仍走原版橙稿。 */
  const ORANGE_GEAR_SET_INDEX = Object.freeze({
    32: 6, 33: 7, 34: 8, 35: 9, 36: 10, 37: 11, 38: 12,
    39: 20, 40: 21, 41: 22, 42: 23, 43: 24, 44: 25,
    45: 34, 50: 37, 52: 32, 53: 38,
  });
  function registerOrangeGear() {
    const gmap = window.gearMap, smap = window.gearSetMap;
    if (!gmap || !smap || typeof gmap.put !== 'function' || typeof smap.put !== 'function') return 0;
    let n = 0;
    for (const row of GEAR_BASE) {
      const [id, setId, quality, type, name, base] = row;
      if (Number(quality) !== 4) continue;
      if (!smap.getValue(String(setId))) {
        const index = ORANGE_GEAR_SET_INDEX[Number(setId)] || Number(setId);
        smap.put(String(setId), [String(setId), '4', String(setId), '50', '0', '550', String(index)]);
        n++;
      }
      if (gmap.getValue(String(id))) continue;
      const abilities = [0, 0, 0, 0];
      abilities[Number(type)] = Number(base);
      gmap.put(String(id), [String(id), abilities.join(','), String(type), name, String(setId)]);
      n++;
    }
    return n;
  }
  registerOrangeGear();

  /* 原版 288 件里还有 60 件没进 gearMap / gearSetMap：深海·机器猫 q3（189~196，套装 48/49）
   * 与普通套装的黑装上位 q5（213~264，套装 54~66）。运行期补行，融合池 / 实例 / 售价才能读到。 */
  const RARE_GEAR_SET_IDS = Object.freeze([48, 49]);
  const REGULAR_BLACK_SET_IDS = Object.freeze([54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66]);
  function registerHiddenGear() {
    const gmap = window.gearMap, smap = window.gearSetMap;
    if (!gmap || !smap || typeof gmap.put !== 'function' || typeof smap.put !== 'function') return 0;
    let n = 0;
    const putSet = (id, quality, group, level, price, index) => {
      if (smap.getValue(String(id))) return;
      smap.put(String(id), [String(id), String(quality), String(group), String(level), '0', String(price), String(index)]);
      n++;
    };
    for (const id of RARE_GEAR_SET_IDS) putSet(id, 3, id === 48 ? 23 : 24, 25, 210, id);
    for (const id of REGULAR_BLACK_SET_IDS) putSet(id, 5, id, 60, 1400, id);
    for (const row of GEAR_BASE) {
      const [id, setId, quality, type, name, base] = row;
      const rare = Number(quality) === 3 && RARE_GEAR_SET_IDS.includes(Number(setId));
      const black = Number(quality) === 5 && REGULAR_BLACK_SET_IDS.includes(Number(setId));
      if (!rare && !black) continue;
      if (gmap.getValue(String(id))) continue;
      const abilities = [0, 0, 0, 0];
      abilities[Number(type)] = Number(base);
      gmap.put(String(id), [String(id), abilities.join(','), String(type), name, String(setId)]);
      n++;
    }
    return n;
  }
  registerHiddenGear();

  /* H5 版 `GameDict.js` 的 gearSetMap 与 Flash 版 `MainMovie.as` 的 equipsArray
   * 有三处使用等级不一致；用户 2026-11 口径：**以 Flash 为准**。
   *   · set 1/2（斗斗/挑斗白装）：H5 10 级 → Flash **5 级**；
   *     `gearInst` 对白装本来就按 5 级兜底，这里把表也改掉，AI 装备池才跟着对齐；
   *   · set 51（紫狂战）：H5 50 级 → Flash **30 级**
   *     （`MainMovie.as:19142` 的 set 51 行是 30，获得提示 `:1377` 也写"30级可用"）。
   * 橙狂战 set 52 仍是 50、黑装仍是 60，不受影响。
   * 只改 level 一列（raw[3]），其它列（售价/贴图序号/权重）保持 H5 原值。
   * 必须在 gamedict 之后、State 第一次读取之前执行（本文件在 state.js 之前加载）。 */
  const FLASH_SET_LEVEL = Object.freeze({ 1: 5, 2: 5, 51: 30 });
  function alignFlashGearLevels() {
    const smap = window.gearSetMap;
    if (!smap || typeof smap.getValue !== 'function') return 0;
    let n = 0;
    for (const key of Object.keys(FLASH_SET_LEVEL)) {
      const raw = smap[key];
      if (!Array.isArray(raw) || raw.length < 5) continue;
      const want = String(FLASH_SET_LEVEL[key]);
      if (String(raw[3]) === want) continue;
      raw[3] = want;
      n++;
    }
    return n;
  }
  alignFlashGearLevels();

  // 原版《松鼠数据表》§商店 有这一条，但 APK 的 `propMap` 里没有 id 87。
  // 联机版的村庄「征战」报名要扣 1 个征战令，所以必须补进字典 —— 不补的话
  const CAMPAIGN_TICKET_ID = 87;
  function registerCampaignTicket() {
    const map = window.propMap;
    if (!map || typeof map.put !== 'function' || typeof map.getValue !== 'function') return 0;
    if (map.getValue(CAMPAIGN_TICKET_ID)) return 0;
    map.put(String(CAMPAIGN_TICKET_ID), [
      String(CAMPAIGN_TICKET_ID), '征战令',
      '村庄「征战」报名门票。道具商店每天 200 金松果限购 1 个；每日礼包周五 / 周六 / 周日各送 1 个；魔法袋 17% 开出 1～2 个。',
      '200', 'true', '1',
    ]);
    return 1;
  }
  registerCampaignTicket();

  window.GData = { EXP_TABLE, nextExp, formatBigNumber, WS_LEVELS, ATTRIBUTE_BOOK_LEVELS, wsLimit, canLearn, passiveBonus, initialStats, STAGE_TYPES, stageTypeOf, stageStar, stageEnemyCount, isSuperStage, STAGE_NPC_EXP, STAGE_HP_MUL, STAGE_REWARD_MULT, STAGE_GOLD_MULT,
    STAGE_LEVEL_BAND, STAGE_ROLE_STAT, STAGE_ROLE_HP, STAGE_CAL, stageCal, STAGE_REGULAR_MUL, SUPER_HP_MUL, SUPER_TYPE_SCALE, STAGE_TYPE_SCALE, STAGE_PLAYER_CURVE,
    ARENA_EXP, ARENA_HATCH, ARENA_FRAGMENT_SHARDS, ARENA_ENTRY_COST,
    trueLevel, trueSkillValue, trueSkillStep, trueSkillRow, TRUE_SKILL_TABLE, TRUE_SKILL_5, TRUE_SKILL_MAX, TRUE_WEAPON_BONUS, trueWeaponBonus, TRUE_WEAPON_GLOW, trueWeaponGlow,
    WEAPON_MEDIAN_BASE, weaponMedianBase,
    stageTargetLevel, stagePlayerStat, stagePlayerHp, stageTypeScale, CHALLENGE_DAILY_STAT_STEP, challengeDailyMul, challengeDailyScale, stageFoe, STAGE_FRAGMENT, STAGE_FRAGMENT_MUL, stageFragmentChance, stageChallengeFragmentChance, stageFragmentCount, BLUE_SHARD_DROP_MUL, stageNpcHp, stageNpcExp, stageNpcStats, AI_NAMES, NEW_PLAYER, APPRENTICE_TRIBUTE_EXP_CAP, APPRENTICE_TRIBUTE_GOLD_CAP, APPRENTICE_TRIBUTE_TOTAL_EXP_CAP, APPRENTICE_TRIBUTE_TOTAL_GOLD_CAP, DAILY_ECONOMY_V2_FROM, dailyEconomyV2, apprenticeTributeTotalCaps, ARENA_TITLES, NORMAL_PILLS, SUPER_PILLS, LOTTERY_SUPER_PILL_CHANCE, LOTTERY_PRICE, LOTTERY_PRIZES, LOTTERY_ROTATION, lotteryPrizesForDate, GEAR_BASE, GEAR_BASE_ATTR, BLACK_GEAR_SETS, RARE_GEAR_SET_IDS, REGULAR_BLACK_SET_IDS, BLACK_SHARD_SET, BLACK_CARD_ID, BLACK_BOX_ID, registerBlackGear, registerHiddenGear, applyPropRemarkFixes, CONVERT_SHARD_ID, CONVERT_SHARD_NAME, CONVERT_SHARD_COST, CONVERT_FRUIT_ID, CONVERT_PILLS, registerLadderShard, EXTRA_RANK_GOODS, registerRankGoods, LEVEL_GIFT_SMALL, LEVEL_GIFT_BIG, LEVEL_GIFT_RARE, levelGift, GIFT_PACK_BOOST, giftPackPrize,
    PETS, PET_SKILLS, PET_SKILL_RULES, petSkillValue, petSkillTrigger, petSkillInfo, PET_GRADE_EXP, PET_GRADE_COST,
    CAMPAIGN_TICKET_ID, registerCampaignTicket };
})();
