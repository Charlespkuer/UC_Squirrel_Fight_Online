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
