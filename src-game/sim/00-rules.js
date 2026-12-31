  const ONLINE_COMBAT = !!(window.__SSDZ_ONLINE__ || window.__SSDZ_ONLINE_COMBAT__);
  const DOUBLE_THROW_IDS = new Set([5, 6, 8, 9, 13, 14]);
  // 真·野球拳第二拳的隐藏平衡系数：只改伤害，不改技能说明与公告。
  const SECOND_FIST_SCALE = 0.6;


  function R(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
  function chance(pct) { return Math.random() * 100 < pct; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  const RULES = Object.freeze({
    masterHpRatio: 0.50, masterChance: 35,

    repeatWeapon: 8,
    repeatSkill: 5,
    repeatSpecialFirst: 5, repeatSpecialAgain: 5,

    commonAttackWeight: 100,
    minCommonShare: 0.05,

    npcSkillChance: 30,

    // 绝对防御一场最多用几次：1~10 级 1 次，11~15 级（真化）2 次。超过上限不再掷骰，
    // 所以不存在「一场挡三四次」的续触尾链（道具/词条也不会给次数，别在别处加）。
    jueDuiFirstBase: 20, jueDuiFirstStep: 0.5,
    jueDuiTrueFirst: 24.5, jueDuiTrueSecond: 5, jueDuiTrueSecondStep: 5, jueDuiTrueSecondMax: 24,
    jueDuiFirstMaxUses: 1, jueDuiTrueMaxUses: 2,
    shellFirstBase: 20, shellFirstStep: 0.5,
    shellTrueFirst: 24.5,
    // 龟甲术真化尾链：第 3 次起以 N%×0.30 起步，每次再乘 0.30；一场最多 6 次。
    shellMaxUses: 6,
    shellTailDecay: 0.30,
    xhSpeedShare: 0.35,
    skillCooldown: 2,
    // 题面·熔核·炽壳：每过一回合叠一层减伤（+10%/层），第 8 回合起封顶 70%。
    // 层数上限 = 0.70 / 0.10 = 7（coreReduceOf 与 mechDesc 共用同一份数字）。
    coreReducePerRound: 0.10, coreReduceCap: 0.70,
    // 题面·蚀骨：玩家每次出手叠 1 层「攻击 −3%」，这个上限同时被代码与 NPC 文案使用 ——
    erodeMax: 15,
    // 同一方最多连续行动 5 次；第 6 次必须轮到另一方，不能无限先手。
    maxConsecutiveActions: 5,
    // 闪避率的最终上限（百分点）。藏品里的 C22 闪避精通 / G03 凌波微步 / T02 烟幕
    // 可以叠出远高于 100% 的展示值，但真正掷骰时只到这里；面板也按这个上限显示。
    dodgeCap: 55,
    // 暴击率最终上限（百分点，隐藏规则）：溢出的暴击率按 1:1 加进暴击伤害。
    critCap: 70,
    // 敏捷减伤：每 10 点一档，0–9 点为 0，300 点起封顶 30%。
    // 与闪避是两条独立曲线：闪避看双方敏捷差，减伤只看自己的敏捷。
    agiDrSteps: Object.freeze([
      0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09,
      0.10, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16, 0.17, 0.18, 0.19,
      0.20, 0.21, 0.22, 0.23, 0.24, 0.25, 0.26, 0.27, 0.28, 0.29, 0.30,
    ]),
    // 速度=行动条速率，而出手占比是零和的（你多一次=对手少一次）：线性速率会让 1 点速度
    // 值 2~3 点生命/力量。这里按幂律压缩 rate = 100×(速度/100)^speedExp，p=1 才是线性。
    speedExp: 0.36, apBase: 100,
  });
