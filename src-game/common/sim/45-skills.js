  // 技能选择：按 skillWeight 加权抽取（没用过的优先）。
  // 出手类型按「候选池实际权重之和 vs 徒手权重」抽一次：武技越多徒手越少，
  // 全部用过一遍后徒手占比自然抬高。抽签只消耗一次 Math.random()，随机序列长度不变。
  // 徒手保底权重：份额 = w/(w+tool) ≥ minCommonShare ⟺ w ≥ tool × r/(1−r)。
  function commonWeightFor(toolWeight) {
    const r = Math.max(0, Math.min(0.9, Number(RULES.minCommonShare) || 0));
    const floor = r > 0 ? (Number(toolWeight) || 0) * (r / (1 - r)) : 0;
    return Math.max(RULES.commonAttackWeight, floor);
  }
  function pickKind(att, weapons, actives) {
    let weaponSum = 0;
    for (const w of weapons || []) weaponSum += weaponWeight(att, w);
    let skillSum = 0;
    for (const id of actives || []) skillSum += skillWeight(att, id);
    const commonWeight = commonWeightFor(weaponSum + skillSum);
    const total = weaponSum + skillSum + commonWeight;
    const roll = Math.random() * total;
    if (roll < weaponSum) return 'weapon';
    if (roll < weaponSum + skillSum) return 'skill';
    return 'common';
  }
  // 纯 NPC（三侠）没有武器池，用固定档位 30% 技能 / 70% 普攻。
  function pickNpcKind() {
    return Math.random() * 100 < RULES.npcSkillChance ? 'skill' : 'common';
  }

  /** 出手类型的三份权重与占比（测试直接核对徒手份额下限用）。 */
  function kindWeights(att, weapons, actives) {
    let weapon = 0;
    for (const w of weapons || []) weapon += weaponWeight(att, w);
    let skill = 0;
    for (const id of actives || []) skill += skillWeight(att, id);
    const common = commonWeightFor(weapon + skill);
    const total = weapon + skill + common;
    return { weapon, skill, common, total, weaponShare: weapon / total, skillShare: skill / total, commonShare: common / total };
  }

  // 固定循环：按 skillOrder 轮转，缺的顺延到下一个可用；skillOrder 固定不变，循环可背板。
  function nextPatternSkill(att, actives) {
    const order = (att.skillOrder && att.skillOrder.length) ? att.skillOrder : actives.slice().sort((a, b) => a - b);
    const n = order.length;
    for (let i = 0; i < n; i++) {
      const id = order[(att.patternSkillIdx + i) % n];
      const sid = Number(id);
      if (actives.includes(sid)) { att.patternSkillIdx = (att.patternSkillIdx + i + 1) % n; return sid; }
    }
    return Number(actives[0]);
  }
  function pickSkill(att, actives) {
    return pickWeighted(actives, (id) => skillWeight(att, id));
  }
