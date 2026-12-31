  function pickOne(list) { return list[Math.floor(Math.random() * list.length)]; }
  // 「本场没用过」的基准权重；用过的按各自的二次使用权重降权。
  const UNUSED_WEIGHT = 100;

  function pickWeighted(list, weightOf) {
    let total = 0;
    for (const x of list) total += weightOf(x);
    if (!(total > 0)) return pickOne(list);
    let roll = Math.random() * total;
    for (const x of list) { roll -= weightOf(x); if (roll <= 0) return x; }
    return list[list.length - 1];
  }

  // 二次使用权重：本场没用过用 UNUSED_WEIGHT（100）；用过的按 repeatWeapon/repeatSkill 回池，
  // 额度用尽则 0（见 weaponWeight / skillWeight）。绝对防御、龟甲术不进这个池。
  function repeatRateOf(id, count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (Number(id) === 17) return 1;
    if (id !== 12) return RULES.repeatSkill;
    return n <= 1 ? RULES.repeatSpecialFirst : RULES.repeatSpecialAgain;
  }
  /** 某个技能本场已经用过几次（玩家与敌人都记在各自的 skillUseCount 上）。 */
  function skillUseCountOf(att, id) {
    if (!att || !att.skillUseCount) return 0;
    return Math.max(0, Math.floor(Number(att.skillUseCount[id]) || 0));
  }
