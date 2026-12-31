  function simulate(f0, f1, options) {
    options = options || {};
    const rules = {
      masterHpRatio: Number.isFinite(options.masterHpRatio) ? clamp(options.masterHpRatio, 0, 1) : RULES.masterHpRatio,
      masterChance: Number.isFinite(options.masterChance) ? clamp(options.masterChance, 0, 100) : RULES.masterChance,
    };
    const A = makeCombatant(f0, 0), B = makeCombatant(f1, 1);
    // 无敌模式（见 guardGodHp）：开战先把玩家血量顶到上限 ——
    // 塔里连战继承进来的残血不会让它在 60 手超时里按血量比例判负；
    if (godSave(A)) { A.hp = A.maxHp; guardGodHp(A); }
    // 枯泉·涸井（封疗机制）：从战斗开始就封，而不是等它第一次出手 ——
    // 否则先手玩家在它出手前打出的吸血 / 回血会整段漏过去（用户报「枯泉没生效」的另一半）。
    // 机制清单以 tower-data 的 `mechSealsHeal` 为准（塔外没有 TowerData 时退回硬编码清单）。
    (function sealHealingAtStart() {
      const TD = window.TowerData;
      const seals = (mechs) => (TD && typeof TD.mechSealsHeal === 'function'
        ? TD.mechSealsHeal(mechs)
        : (mechs || []).indexOf('trialDry') >= 0);
      if (seals(B.mech)) A.healMul = 0;
      if (seals(A.mech)) B.healMul = 0;
    })();
    // 开局护盾值（石像鬼机制 / 塔 buff「坚韧壁垒」）：给界面用 ——
    // 战斗一开始就要能把护盾画出来，不能等第一次挨打。
    const startShell = [Math.max(0, A.shell || 0), Math.max(0, B.shell || 0)];
    const rounds = [];
    // 原版战斗上限 60（`combat maxRounds=60`，数据表也写「战斗回合数设置上限为60」）。
    const MAX_ACTIONS = 60;

    const practice = A.practice ? A : (B.practice ? B : null);
    const actionCap = practice && practice.practiceRounds > 0
      ? Math.min(MAX_ACTIONS, practice.practiceRounds) : MAX_ACTIONS;
    // 追加行动排队：装死排在其它追加行动之前（一方一个，排过就不再排），
    // 其它追加行动按「马上行动」的语义插到最前；同一方只保留一个，后写替换先写。
    const pendingImmediate = [];
    const S = { A, B, rounds, pendingImmediate, options, rules, practice, actionCap, startShell };
    // 回合 / 伤害
    S.pushRound = (r) => battlePushRound(S, r);
    S.queueImmediate = (entry) => battleQueueImmediate(S, entry);
    S.reflectHurt = (target, amount, r, opts) => battleReflectHurt(S, target, amount, r, opts);
    S.practiceHurt = (def, dmg) => battlePracticeHurt(S, def, dmg);
    S.applyDamage = (att, def, rawDmg, r, opts) => battleApplyDamage(S, att, def, rawDmg, r, opts);
    // 幻兽
    S.petRageActive = (c) => battlePetRageActive(S, c);
    S.queueFakeDiePets = (c) => battleQueueFakeDiePets(S, c);
    S.petSkillName = (id) => battlePetSkillName(S, id);
    S.petSealCandidates = (target) => battlePetSealCandidates(S, target);
    S.petDirectDamage = (att, def, amount, r) => battlePetDirectDamage(S, att, def, amount, r);
    S.petHeal = (att, amount, r) => battlePetHeal(S, att, amount, r);
    S.petOnDodge = (def, r) => battlePetOnDodge(S, def, r);
    S.markDodge = (r, def) => battleMarkDodge(S, r, def);
    S.petCleanse = (c, r) => battlePetCleanse(S, c, r);
    S.petDotRounds = (target, rounds) => battlePetDotRounds(S, target, rounds);
    S.petRoundBase = (actor, pet, rule) => battlePetRoundBase(S, actor, pet, rule);
    S.petAssist = (actor, target, pushRound) => battlePetAssist(S, actor, target, pushRound);
    S.flushPetReactions = (owner, foe, pushRound) => battleFlushPetReactions(S, owner, foe, pushRound);
    // NPC / 反击
    S.npcUlt = (att, def) => battleNpcUlt(S, att, def);
    S.npcMechTurnStart = (att, def) => battleNpcMechTurnStart(S, att, def);
    S.npcMechAfter = (att, def) => battleNpcMechAfter(S, att, def);
    S.npcAction = (att, def) => battleNpcAction(S, att, def);
    S.maybeCounter = (att, def, r, trigger) => battleMaybeCounter(S, att, def, r, trigger);
    S.applyClubDot = (def, w, r) => battleApplyClubDot(S, def, w, r);
    // 玩家动作 / 回合限制
    S.playerLikeAction = (att, def, followup) => battlePlayerLikeAction(S, att, def, followup);
    S.tickRestrictions = (actor) => battleTickRestrictions(S, actor);
    S.freezeIfHit = (att, def, from) => battleFreezeIfHit(S, att, def, from);
    S.takeMainAction = (unit, foe, continuation) => battleTakeMainAction(S, unit, foe, continuation);
    S.tryTimeoutRevive = () => battleTryTimeoutRevive(S);
    return battleRun(S);
  }
