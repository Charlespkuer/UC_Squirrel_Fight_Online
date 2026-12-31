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
