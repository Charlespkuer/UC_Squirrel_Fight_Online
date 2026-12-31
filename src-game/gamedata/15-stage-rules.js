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
