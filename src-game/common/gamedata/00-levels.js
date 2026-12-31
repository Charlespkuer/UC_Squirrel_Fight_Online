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
