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
