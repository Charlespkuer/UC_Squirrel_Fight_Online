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
