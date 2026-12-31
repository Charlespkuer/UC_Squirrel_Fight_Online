// 由 src-game/sim/ 生成，改源文件后运行 node tools/build-game.cjs
(function () {
  'use strict';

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

  // sim 只实现这 7 个主动技：出招池只从这张表挑，数据里抄错的 id 会被跳过、不会空过一回合。
  const ACTIVE_SKILLS = [8, 12, 14, 15, 17, 18, 23];
  const LUCKY_MULTIPLIERS = Object.freeze([1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 6]);
  // 幻兽：原版 petsInfo/petsSkills 只负责播服务端下发的片段，触发与数值在服务端（MainMovie.as:19146）。
  // 这里按 GData.PETS / PET_SKILL_RULES 重建：行动时 1/6/7/8/9/10/11，装死后 2/4，
  // 常驻被动 3（低血增伤）/5（闪避回血）；maxTimes=1 即一场一次。
  // 触发后发 action:'pet' 且 isRound:0，回放层按 attacks 第 29+petId 帧播原版动画，不占 60 手上限。
  const PET_INFO_BY_ID = (() => {
    const map = new Map();
    const list = (window.GData && Array.isArray(GData.PETS)) ? GData.PETS : [];
    for (const p of list) map.set(Number(p.id), p);
    return map;
  })();
  const petRule = (skillId) => {
    const rules = window.GData && GData.PET_SKILL_RULES;
    return (rules && rules[Number(skillId)]) || null;
  };
  const petValue = (skillId, level) => {
    if (window.GData && GData.petSkillValue) return GData.petSkillValue(skillId, level);
    const r = petRule(skillId);
    return r ? r.base + r.step * (Math.max(1, Number(level) || 1) - 1) : 0;
  };
  const petTrigger = (skillId, level) => {
    if (window.GData && GData.petSkillTrigger) return GData.petSkillTrigger(skillId, level);
    const r = petRule(skillId);
    return r ? (r.trigger == null ? petValue(skillId, level) : r.trigger) : 0;
  };
  function normalizePetTeam(list) {
    const out = [];
    for (let i = 0; i < (Array.isArray(list) ? list.length : 0) && out.length < 3; i++) {
      const p = list[i];
      if (!p || typeof p !== 'object') continue;
      const info = PET_INFO_BY_ID.get(Number(p.id)) || {};
      const skillId = Number(p.skillId) || Number(info.skillId) || 0;
      if (!skillId) continue;
      out.push({
        slot: out.length, id: Number(p.id) || Number(info.id) || 0,
        name: String(p.name || info.name || '幻兽'),
        grade: Math.max(1, Number(p.grade) || Number(info.grade) || 1),
        level: Math.max(1, Number(p.level) || 1),
        skillId,
      });
    }
    return out;
  }

  // 调试开关「无敌模式」：只对玩家侧（side 0）生效。
  function godSave(def) {
    try { return !!(def && def.side === 0 && window.Debug && window.Debug.enabled('godMode')); } catch (e) { return false; }
  }
  /* 无敌必须名副其实：60 手超时按血量比例判负，所以玩家 hp 只增不减（任何更小的赋值直接丢弃），
   * 否则吸血/持续伤害/自伤/反伤等旁路都能把血打低、超时反而判负。WeakSet 记已装过的战斗体。 */
  const godHpGuarded = new WeakSet();
  function guardGodHp(def) {
    if (!def || def.side !== 0 || godHpGuarded.has(def)) return def;
    godHpGuarded.add(def);
    let hp = Math.max(1, Math.round(Number(def.hp) || 1));
    Object.defineProperty(def, 'hp', {
      configurable: true, enumerable: true,
      get() { return hp; },
      set(value) {
        const next = Math.max(0, Math.round(Number(value) || 0));
        if (next < hp && godSave(def)) return;    // 掉血一律吃掉（开关中途打开也立刻生效）
        hp = next;
      },
    });
    return def;
  }

  // fighter 输入：{name, level, power, agility, speed, hp, maxHp?, weapons[], skills[],
  //   baseStats?, masterLevel?, npcType?, mech?, mods?, setFx?, pets?, pattern?}（塔字段见调用方）。
  // mods 副本：只深拷 sim 会 shift() 的 deathSaves，其余浅拷贝，避免吃掉调用方的复活次数。
  function cloneModsForBattle(mods) {
    const out = Object.assign({}, mods);
    if (Array.isArray(mods.deathSaves)) {
      out.deathSaves = mods.deathSaves.map((sv) => (sv && typeof sv === 'object') ? Object.assign({}, sv) : sv);
    }
    return out;
  }

  function makeCombatant(f, side) {
    const stat = (value, fallback) => Number.isFinite(Number(value)) ? Math.max(1, Number(value)) : fallback;
    const skills = {};
    for (let s of f.skills || []) {
      if (typeof s === 'string') { const p = s.split(/[:,]/); s = { id: +p[0], level: +(p[1] || 1) }; }
      if (s && Number.isFinite(Number(s.id))) skills[Number(s.id)] = clamp(stat(s.level, 1), 1, 15);
    }
    const weapons = (f.weapons || []).map((w) => {
      if (typeof w === 'string') { const p = w.split(/[:,]/); w = { id: +p[0], level: +(p[1] || 1) }; }
      const base = weaponsMap.getValue(w.id);
      if (!base) return null;
      w = Object.assign({}, w, { id: Number(w.id), level: clamp(stat(w.level, 1), 1, 15) });
      let lo = w.harmLo, hi = w.harmHi;
      if (lo == null) {
        const [bLo, bHi] = base.harm.split('-').map(Number);
        let add = 0;
        if (w.level <= 10) add = parseInt(base.harmAdd) * (w.level - 1);
        else { add = parseInt(base.harmAdd) * 9; const ex = base.harmAdd1.split('|').map(Number); for (let i = 0; i < w.level - 10 && i < ex.length; i++) add += ex[i]; }
        lo = bLo + add; hi = bHi + add;
      }
      return { id: w.id, level: w.level, name: base.name, type: base.type, lo, hi };
    }).filter(Boolean);
// 关卡连战会带一个「入场血量比例」进来：hp 是当前血量，maxHp 才是上限。
    const fullHp = stat(f.maxHp != null ? f.maxHp : f.hp, 1);
    const mech = Array.isArray(f.mech) ? f.mech.slice() : (f.mech ? [f.mech] : []);
    // ⚠ `mods` 里的 `deathSaves` 必须拷一份：sim 会 `shift()` 掉免死条目，
    const mods = f.mods && typeof f.mods === 'object' ? cloneModsForBattle(f.mods) : null;

    const pets = normalizePetTeam(f.pets);
    let petRagePct = 0, petDodgeHeal = 0;
    for (const p of pets) {
      const rule = petRule(p.skillId);
      if (!rule) continue;
      if (rule.kind === 'rage') petRagePct = Math.max(petRagePct, petValue(p.skillId, p.level));
      else if (rule.kind === 'dodgeHeal') petDodgeHeal += petValue(p.skillId, p.level);
    }
    return {
      side, name: f.name, level: stat(f.level, 1), npcType: f.npcType || null,

      xhSkillMul: Number.isFinite(Number(f.xhSkillMul)) ? Math.max(0.1, Math.min(1.5, Number(f.xhSkillMul))) : 1,
      xhEarlyMul: Number.isFinite(Number(f.xhEarlyMul)) ? Math.max(1, Math.min(1.3, Number(f.xhEarlyMul))) : null,
      power: stat(f.power, 1), agility: stat(f.agility, 1), speed: stat(f.speed, 1),
      maxHp: fullHp, hp: Math.max(1, Math.min(stat(f.hp, 1), fullHp)),
      weapons, skills, usedWeapons: {}, weaponUseCount: {}, usedSkills: {},
      skillUseCount: {}, lastWeaponId: null, lastSkillId: null,
      // 完整技能表的稳定顺序（skills 是「id → 等级」的对象，不是数组！）。

      skillOrder: (function () {
        const own = Array.isArray(f.castable) ? f.castable.map(Number) : Object.keys(skills).map(Number);
        const usable = own.filter((id) => ACTIVE_SKILLS.includes(id) && skills[id]);
        return (usable.length ? usable : ACTIVE_SKILLS.filter((id) => skills[id] || usable.length === 0)).sort((a, b) => a - b);
      })(),
      patternSkillIdx: 0,

      turnId: 0, lastTurnId: -1, turnSkills: {},

      skillCd: {},
      effects: f.effects || {}, masterLevel: Math.max(0, Number(f.masterLevel) || 0),
      heroTrueBase: !!f.heroTrueBase,
      baseStats: Object.fromEntries(['power', 'agility', 'speed'].map((key) => [key, stat(f.baseStats == null ? undefined : f.baseStats[key], stat(f[key], 1))])),
      ap: 0, restNext: false, pendingWeapon: null, stun: 0, silence: 0, disarm: 0, shellCharges: 0,
      mustHitNext: !!(mods && mods.mustHitFirst), stripTurns: 0, stripPending: 0, usedFakeDie: false, usedMaster: false, shellCount: 0, shellTail: 0, usedCosmos: false, jueDuiCount: 0,

      healMul: Number.isFinite(Number(f.healMul)) && Number(f.healMul) >= 0 ? Number(f.healMul) : 1,

      pets, petRagePct, petDodgeHeal, petUsed: {},

      petSkillUsed: {},
      petWeakPct: 0, petDotPlus: false, petHealCut: false, petNextCrit: false,
      petSealWeapons: {}, petSealSkills: {},

      petAfterFakeDie: false,
      healMulBase: Number.isFinite(Number(f.healMul)) && Number(f.healMul) >= 0 ? Number(f.healMul) : 1,

      skillBoost: f.skillBoost && typeof f.skillBoost === 'object' ? Object.assign({}, f.skillBoost) : {},
      usedUlt: false, acted: false, usedFreeSkill: false,
      swordDodge: 0, meteorDodge: 0, debuffs: { power: 0, agility: 0, speed: 0 },
      dot: null,
      buffFlat: { power: 0, agility: 0, speed: 0 },
      mech, mods,
      // 首领身份要带进战斗体：狼牙棒被闪避仍挂 DOT 只对狼王开放（`campaign_wolf`）。
      campaign: f.campaign && typeof f.campaign === 'object' ? Object.assign({}, f.campaign) : null,

      practice: !!f.practice,
      practiceRounds: Math.max(0, Math.floor(Number(f.practiceRounds) || 0)),

      practiceHealPending: 0,

      mechParams: f.mechParams && typeof f.mechParams === 'object' ? f.mechParams : null,
      pattern: Array.isArray(f.pattern) && f.pattern.length ? f.pattern.slice() : null,
      patternStep: 0,
      mechState: { basePower: stat(f.power, 1), berserk: false, core: false, coreStack: 0, bfStep: 0, erode: 0 },
      shell: Math.round(fullHp * ((mech.includes('shell') ? 0.30 : 0) + (mods && mods.shellPct || 0))),
      pendingNote: null,
    };
  }

  // 任何扣血途径致死的兜底：涅槃/金蝉脱壳/无敌模式——所有致死路径都必须走这里。
  // 反噬豁免：免疫一切反伤（荆棘/镜鳞/绝对防御）；判据在被打的一方（att）。
  // 「闪亮登场」强化期内的武器也免疫反伤：一次性标记挂在出手方，由武器分支设置。
  function reflectImmune(c) {
    if (!c) return false;
    if (c.weaponBoostImmune) return true;
    return !!(c.mods && Number(c.mods.reflectImmune) > 0);
  }
  /* 免死条目（涅槃/涅槃plus/金蝉脱壳）的唯一结算点：tryDeathSave 与 applyDamage 共用，
   * 顺序 = 抬上限 → 按 healPct 回血 → 减伤并进 mods.takenMul → 加本场力/敏/速；
   * 两处各写一份会让「被打死」与「被毒死」效果不一致。 */
  function consumeDeathSave(def, sv, r) {
    const plusMax = Math.max(0, Number(sv.maxHpMul) || 0);
    if (plusMax > 0) def.maxHp = Math.max(1, Math.round((Number(def.maxHp) || 1) * (1 + plusMax)));
    const plusTaken = Number(sv.takenMul) || 0;
    if (plusTaken) {
      // 减伤按倍率相乘，不能相加（否则 60%+60% 会变成 100% 免疫）。
      const oldTaken = Number(def.mods.takenMul) || 0;
      def.mods.takenMul = Math.max(-0.95, (1 + oldTaken) * (1 + plusTaken) - 1);
      if (r) r.reviveTakenMul = def.mods.takenMul;
    }
    def.hp = sv.healPct ? Math.max(1, Math.round(def.maxHp * sv.healPct)) : 1;
    // 复活后的力/敏/速加成累加到 buffFlat，只影响本场（combatant 每场新建）。
    const mul = Math.max(0, Number(sv.statMul) || 0);
    if (mul > 0) {
      for (const key of ['power', 'agility', 'speed']) {
        def.buffFlat[key] = (def.buffFlat[key] || 0) + Math.max(1, Math.round((Number(def[key]) || 0) * mul));
      }
    }
    if (!r) return;
    r.deathSave = true;
    r.reviveStatMul = mul > 0 ? mul : undefined;
    // r.revive 只标复活甲：塔按它数「涅槃用掉几次」（C14 叠层时每层有次数）。
    r.revive = sv.revive ? 1 : undefined;
    r.noteText = (r.noteText ? r.noteText + '·' : '') + (sv.name || (sv.healPct ? '涅槃' : '金蝉脱壳'));
    r.noteSide = def.side;
  }
  function tryDeathSave(def, r) {
    if (!def || def.hp > 0) return false;
    if (def.mods && Array.isArray(def.mods.deathSaves) && def.mods.deathSaves.length) {
      consumeDeathSave(def, def.mods.deathSaves.shift(), r);
      return true;
    }
    if (godSave(def)) { def.hp = 1; if (r) r.godSave = true; return true; }
    return false;
  }

  // fakeDieSide 必须带到外层回合，否则回放把「装死」画在挨打的那位（见 battle.js）。
  function inheritFakeDie(r, rr) {
    r.fakeDie = true;
    if (rr.fakeDieSide != null) r.fakeDieSide = rr.fakeDieSide;
    if (rr.fakeDieReflect) r.fakeDieReflect = true;
  }
  // 真·色诱之术：脱光期间装备属性与附加能力全部失效（回到裸属性）。
  function stripped(c) { return Number(c.stripTurns) > 0; }
  function statOf(c, key) { return stripped(c) ? c.baseStats[key] : c[key]; }
  function healOf(c, amount) { return Math.max(0, Math.round(Number(amount) * (c.healMul == null ? 1 : c.healMul))); }

  // 空手 = 虚拟拳套白值 × (1 + 力量/120)：拳套白值随等级成长（3 + 0.55×等级），
  // 保证徒手始终弱于同级中位武器；武器走半乘半加，不再与徒手共用力量斜率。
  function fistDamage(c, roll) {
    const lv = Math.max(1, Number(c.level) || 1);
    return (3 + 0.55 * lv) * (1 + effPower(c) / 120) * (roll == null ? 1 : roll);
  }
  function effPower(c) {
    let p = statOf(c, 'power') * (1 - c.debuffs.power / 100) + c.buffFlat.power;
    const rage = c.mods && Number(c.mods.lowHpPowerMul) || 0;
    if (rage > 0 && lowHpActive(c)) p *= 1 + rage;
    // 塔 buff「开局狂热」：按本次战斗的出手次数分档 ——
    // 玩家与敌人共用这段逻辑，但只有拿到该 buff 的一方 mods 里才有这两个字段。
    if (c.mods) {
      const boost = Number(c.mods.openerPowerMul) || 0;
      const fatigue = Number(c.mods.fatiguePowerMul) || 0;
      if (boost || fatigue) {
        const rounds = Math.max(1, Number(c.mods.openerRounds) || 5);
        p *= (Number(c.acts) || 1) <= rounds ? 1 + boost : 1 - fatigue;
      }

      const wFatigue = Number(c.mods.weaponBoostFatigueMul) || 0;
      const wCap = Number(c.mods.weaponBoostUses) || 0;
      if (wFatigue > 0 && wCap > 0 && (Number(c.weaponUses) || 0) > wCap) p *= 1 - wFatigue;
    }

    return Math.max(1, Math.round(p));
  }

  // 低血门槛判定：塔 buff 的攻/敏/速加成都共用它。
  function lowHpActive(c) {
    const th = c.mods && Number(c.mods.lowHpAt);
    return !!(th > 0 && c.maxHp > 0 && c.hp <= c.maxHp * th);
  }
  /* 回合开始类增益（塔 buff）：roundStatPct 越战越勇累加力/敏/速；catchUpPct 后发制人补差距
   * 并把对手同项压回同样的量；roundMaxHpMul 玉石俱焚乘双方上限。
   * 都写在 buffFlat/maxHp 上，每个 combatant 每场新建 → 战斗结束自动清零。 */
  function applyRoundAuras(actor, foe, push) {
    const m = actor.mods || {};
    const statPct = Number(m.roundStatPct) || 0;
    if (statPct > 0) {
      for (const key of ['power', 'agility', 'speed']) {
        const base = Number(statOf(actor, key)) || 0;
        actor.buffFlat[key] = (actor.buffFlat[key] || 0) + Math.max(1, Math.round(base * statPct));
      }
      if (push) push({ attacker: actor.side, action: 'buff', noteText: '越战越勇', noteSide: actor.side });
    }
    const catchPct = Number(m.catchUpPct) || 0;
    if (catchPct > 0 && foe && foe.hp > 0) {
      const eff = { power: effPower, agility: effAgility, speed: effSpeed };
      let best = null;
      for (const key of ['power', 'agility', 'speed']) {
        const gap = eff[key](foe) - eff[key](actor);
        if (gap > 0 && (!best || gap > best.gap)) best = { key: key, gap: gap };
      }
      if (best) {
        const gain = Math.max(1, Math.round(best.gap * catchPct));
        actor.buffFlat[best.key] = (actor.buffFlat[best.key] || 0) + gain;
        /* 镜像削弱：我方补多少，对手那一项就掉多少（写 foe.buffFlat 负数）；
         * gain ≤ 差距，所以对手最多被压到与我方持平，eff 出口另有 Math.max(1, …) 兜底。 */
        if (foe && foe.buffFlat) foe.buffFlat[best.key] = (foe.buffFlat[best.key] || 0) - gain;
        if (push) push({ attacker: actor.side, action: 'buff', noteText: '后发制人', noteSide: actor.side,
          aura: { key: best.key, gain: gain, drain: gain, drainSide: foe ? foe.side : null } });
      }
    }
    const hpMul = Number(m.roundMaxHpMul) || 0;
    if (hpMul > 0 && hpMul < 1) {
      for (const c of [actor, foe]) {
        if (!c || c.hp <= 0) continue;
        c.maxHp = Math.max(1, Math.floor(c.maxHp * hpMul));
        if (c.hp > c.maxHp) c.hp = c.maxHp;
      }
      // 上限/血量变化要写进这一回合事件，回放据此更新血条。
      const bySide = (pick) => (actor.side === 0 ? [pick(actor), pick(foe)] : [pick(foe), pick(actor)]);
      if (push) push({ attacker: actor.side, action: 'buff', noteText: '玉石俱焚', noteSide: actor.side,
        maxHp: bySide((c) => c.maxHp), hp: bySide((c) => c.hp) });
    }
  }
  /* 低血减伤：把一次伤害按 lowHpAt 阈值线切两段，阈值以上全额、越线部分 ×(1+mul)。
   * 已低于阈值时整段吃减伤；多段攻击由调用方逐段传当前血量，第二段自然整段吃。 */
  function lowHpTakenDamage(def, dmg, mul, at) {
    const d = Math.max(0, Number(dmg) || 0);
    const cut = Math.max(0, 1 + (Number(mul) || 0)); // 减伤后的倍率（0~1）
    // 阈值默认取塔 buff 的 lowHpAt；套装（幕府）传自己的 lowHpAt 进来。
    const th = Number(at != null ? at : (def.mods && def.mods.lowHpAt)) || 0;
    const maxHp = Math.max(0, Number(def.maxHp) || 0);
    const hp = Math.max(0, Number(def.hp) || 0);
    if (!(th > 0) || !(maxHp > 0)) return Math.round(d * cut); // 没阈值：整段减伤
    // 不做 cut<=0 的提前返回：减伤 100% 也要先把阈值以上那段打完，else 会变成一击归零。
    const line = maxHp * th; // 阈值线（绝对血量）
    const above = Math.max(0, hp - line); // 打到线之前的那一段
    if (d <= above) return d; // 这一击打不到线 → 全额
    const below = d - above; // 越过线的那一段
    return Math.round(above + below * cut);
  }
  function effAgility(c) {
    let a = statOf(c, 'agility') * (1 - c.debuffs.agility / 100) + c.buffFlat.agility;
    const m = c.mods && Number(c.mods.lowHpAgilityMul) || 0;
    if (m > 0 && lowHpActive(c)) a *= 1 + m;
    return Math.max(1, Math.round(a));
  }

  function effSpeed(c) {
    let v = statOf(c, 'speed') * (1 - c.debuffs.speed / 100) + c.buffFlat.speed;
    const m = c.mods && Number(c.mods.lowHpSpeedMul) || 0;
    if (m > 0 && lowHpActive(c)) v *= 1 + m;
    return Math.max(1, Math.round(v));
  }
  // 行动条速率的唯一出口：面板速度先做幂律压缩再进 AP 累积（speedExp 见 RULES）。
  // 不改 effSpeed 本身：技能 / 面板 / 降速度词条仍按真实速度值结算。
  function apRateOf(c) {
    const s = (c && c.baseStats && c.debuffs) ? effSpeed(c) : Math.max(1, Number(c && c.speed) || 1);
    return RULES.apBase * Math.pow(s / RULES.apBase, RULES.speedExp);
  }
  function effect(c, id) { return stripped(c) ? 0 : Math.max(0, Number(c.effects[id]) || 0); }
  const trueVal = (id, level) => (window.GData && GData.trueSkillValue ? GData.trueSkillValue(id, level) : 0);
  const trueW = (w, key) => (window.GData && GData.trueWeaponBonus ? GData.trueWeaponBonus(w, key) : 0);

  const trueBaseMul = (level) => {
    const lv = Math.max(1, Math.min(15, Math.floor(Number(level) || 1)));
    return lv >= 15 ? 1.5 : lv >= 11 ? 1.2 : 1;
  };
  const heroBaseMul = (att, level) => att && att.heroTrueBase ? trueBaseMul(level) : 1;
  // 勇者真化白值：武技 真1~真4 ×1.2、真5 ×1.5；野球拳（12）不吃这档倍率，真1~真5 都按原白值。
  const HERO_TRUE_BASE_SKIP_SKILLS = new Set([12]);
  function skill(c, id) { return c.silence > 0 && id > 4 ? 0 : c.skills[id] || 0; }

  function weaponEffect(w, base, perLevel) {
    return base + perLevel * (Math.min(w.level, 10) - 1);
  }


  function rawCritChance(att) {
    let c = 5;
    if (skill(att, 9)) c += 2 * Math.min(10, skill(att, 9));
    if (att.mods && att.mods.critBonus) c += Number(att.mods.critBonus);
    return c;
  }

  function critOverflow(att) {
    return Math.max(0, rawCritChance(att) - RULES.critCap);
  }
  function critChanceAgainst(att, def) {
    const antiCrit = def && def.skills ? trueVal(10, def.skills[10]) : 0;
    return clamp(Math.max(0, critChance(att) - antiCrit), 0, RULES.critCap);
  }
  function critDmgBonus(att) {
    const base = (att.mods && Number(att.mods.critDmgBonus) || 0) / 100;

    return base + critOverflow(att) / 100;
  }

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

  function skillWeight(att, id) {

    if (ONLINE_COMBAT && skillUseCountOf(att, id) >= 1) return 0;
    let w = att.usedSkills[id] ? repeatRateOf(id, skillUseCountOf(att, id)) : UNUSED_WEIGHT;

    const boost = Number(att.skillBoost && att.skillBoost[id]) || 0;
    if (boost > 0) w *= 1 + boost;
    return w;
  }

  function weaponWeight(att, w) {
    const id = w && typeof w === 'object' ? w.id : w;
    const weapon = w && typeof w === 'object'
      ? w
      : ((att.weapons || []).find((x) => Number(x.id) === Number(id)) || null);
    const used = !!(att.usedWeapons && att.usedWeapons[id]);
    const count = att.weaponUseCount && att.weaponUseCount[id] != null
      ? Math.max(0, Math.floor(Number(att.weaponUseCount[id]) || 0))
      : (used ? 1 : 0);
    const specialThrowRepeat = Number(id) === 7 || Number(id) === 10;
    if (ONLINE_COMBAT) {

      const maxUses = DOUBLE_THROW_IDS.has(Number(id)) ? 2 : 1;
      if (count >= maxUses) return 0;
    }
    if (weapon && weapon.type === '投掷' && !specialThrowRepeat) {
      return count < 2 ? UNUSED_WEIGHT : RULES.repeatWeapon;
    }
    return used ? RULES.repeatWeapon : UNUSED_WEIGHT;
  }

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

  function pickWeapon(att, pool) {
    return pickWeighted(pool && pool.length ? pool : att.weapons, (w) => weaponWeight(att, w));
  }


  function dodgeChance(att, def) {
    // 练功木桩不闪避：原版 `Stakes.beAttack()` 只有 `reduceBlood(currentRound.harm)`，
    // 这里从唯一的闪避出口挡住，武器/技能/幻兽的所有闪避判定一起生效。
    if (def && (def.practice || def.npcType === 'wood')) return 0;
    if (att.mods && (att.mods.mustHitAll || att.mods.firstStrikeAll)) return 0;
    const wMust = att.mustHitNext;
    if (wMust) return 0;
    let d = 9 + 36 * effAgility(def) / (effAgility(def) + effAgility(att) + 20);
    const shift = skill(def, 11)
      ? (5 + 2 * (Math.min(skill(def, 11), 10) - 1) + trueVal(11, skill(def, 11))) * (1 + effect(def, 35) / 100)
      : 0;
    d *= 1 + (shift + def.swordDodge + def.meteorDodge) / 100;
    if (def.mods && def.mods.dodgeBonus) d += Number(def.mods.dodgeBonus);
    if (def.mods && def.mods.dodgeMul) d *= 1 + Number(def.mods.dodgeMul);
    return clamp(d, 0, RULES.dodgeCap);
  }

  function critChance(att) {
    return clamp(rawCritChance(att), 0, RULES.critCap);
  }

  /* 秘技通神的被动加成值：只认 skillBoost['技能ID']（不读 effects——键位属于装备词条/武器槽）。
   * 绝对防御/龟甲术不进出手池，所以触发判定处必须在这里单独乘一次；
   * C33 抽中小宇宙爆发不走这里（见 mods.cosmosFirst）。 */
  function passiveSkillBoost(f, id) {
    if (!f) return 0;
    const v = Number(f.skillBoost && f.skillBoost[id]);
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  }
  const BOOSTED_AGAIN_CAP = 45;
  const BOOSTED_FIRST_CAP = 90;
  // 熔核减伤层数上限 = 封顶 / 每层。
  function coreMaxStacks() {
    const per = Math.max(0.01, Number(RULES.coreReducePerRound) || 0.10);
    return Math.max(1, Math.round((Number(RULES.coreReduceCap) || 0.70) / per));
  }
  // 熔核减伤 = min(回合数 × 10%, 70%)，纯函数供测试核对曲线。
  function coreReduceOf(count) {
    const per = Math.max(0, Number(RULES.coreReducePerRound) || 0);
    const cap = Math.max(0, Number(RULES.coreReduceCap) || 0);
    const n = Math.max(0, Math.min(coreMaxStacks(), Math.floor(Number(count) || 0)));
    return Math.round(Math.min(cap, n * per) * 100) / 100;
  }

  // 绝对防御每场能触发的次数由等级决定（唯一真值，`jueDuiChanceOf` 与面板/测试都读它）。
  function jueDuiMaxUsesOf(def) {
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[16]) || 1));
    return lv > 10 ? RULES.jueDuiTrueMaxUses : RULES.jueDuiFirstMaxUses;
  }
  // 1~10 级首次 20+0.5×(级−1)；11~15 级首次 24.5、第二次 5/10/15/20/24。到上限一律 0。
  function jueDuiChanceOf(def, count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[16]) || 1));
    if (n >= jueDuiMaxUsesOf(def)) return 0;
    const base = n === 0
      ? (lv <= 10 ? RULES.jueDuiFirstBase + RULES.jueDuiFirstStep * (lv - 1) : RULES.jueDuiTrueFirst)
      : Math.min(RULES.jueDuiTrueSecondMax, RULES.jueDuiTrueSecond + RULES.jueDuiTrueSecondStep * (Math.max(1, Math.min(5, lv - 10)) - 1));
    const boost = passiveSkillBoost(def, 16);
    const out = base * (1 + boost);
    if (!boost) return out;
    return Math.max(base, Math.min(out, n === 0 ? BOOSTED_FIRST_CAP : BOOSTED_AGAIN_CAP));
  }

  // 只算第 1/2 次；第 3 次起走 shellTailChanceOf 的一次性尾链。
  function shellChanceOf(def, count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n >= 2) return 0;
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[7]) || 1));
    if (lv <= 10 && n >= 1) return 0;
    let base;
    if (lv <= 10) {
      base = RULES.shellFirstBase + RULES.shellFirstStep * (lv - 1);
    } else {
      base = n === 0 ? RULES.shellTrueFirst : trueVal(7, lv);
    }
    const boost = passiveSkillBoost(def, 7);
    const out = base * (1 + boost);
    if (!boost) return out;
    return Math.max(base, Math.min(out, n === 0 ? BOOSTED_FIRST_CAP : BOOSTED_AGAIN_CAP));
  }

  // 真化尾链起点：第 3 次 = 真化 N% × shellTailDecay；普通 1~10 级不启用。
  function shellTailChanceOf(def) {
    const lv = Math.max(1, Math.floor(Number(def && def.skills && def.skills[7]) || 1));
    if (lv <= 10) return 0;
    const base = trueVal(7, lv) * RULES.shellTailDecay;
    const boost = passiveSkillBoost(def, 7);
    const out = base * (1 + boost);
    if (!boost) return out;
    return Math.max(base, Math.min(out, BOOSTED_AGAIN_CAP));
  }

  // 龟甲术一次出手只判一次：多段攻击（螳螂大招 / 双击 / 单机口径的流星锤）沿用同一结果，
  // 否则每一段各掷一次会把首触 22.5% 抬到 50% 以上，并让 shellCount 一拍加多次。
  // 第 3 次起只掷一次，失败即结束。
  function shellDecide(def) {
    if (!def || !def.skills || !def.skills[7]) return null;
    if (Number(def.silence) > 0) return null;
    const n = Math.max(0, Math.floor(Number(def.shellCount) || 0));
    if (n >= 1 && Number(def.skills[7]) <= 10) return 'miss';
    if (n >= RULES.shellMaxUses) return 'miss';
    if (n >= 2) {
      if (!(def.shellTail > 0)) return 'miss';
      if (!chance(def.shellTail * 100)) { def.shellTail = 0; return 'miss'; }
      def.shellCount = n + 1;
      // 第三次之后每层都按同一个衰减率续触：无条件概率 30%、9%、2.7%…
      def.shellTail = RULES.shellTailDecay;
      return 'block';
    }
    if (!(def.shellCharges > 0) && !chance(shellChanceOf(def, n))) return 'miss';
    if (def.shellCharges > 0) def.shellCharges--;
    def.shellCount = n + 1;
    if (n === 1) def.shellTail = shellTailChanceOf(def) / 100;
    return 'block';
  }

  /* 绝对防御一次出手只判一次：多段攻击（西瓜刀/螳螂双击/镰刀舞）整段挡或整段不挡，
   * 由出手方在循环外判好、经 opts.jueDuiLock 传给每一段。返回 'block'|'miss'|null，
   * 整段挡下 jueDuiCount 只 +1；投掷类不适用（见下）。 */
  function jueDuiDecide(def, weaponType) {
    if (!def || !def.skills || !def.skills[16]) return null;
    if (Number(def.silence) > 0) return null;
    // 投掷类攻击完全不触发绝对防御：不挡、不反弹、也不推高降权计数。
    if (weaponType === '投掷') return null;
    if (!chance(jueDuiChanceOf(def, def.jueDuiCount || 0))) return 'miss';
    def.jueDuiCount = Math.max(0, Math.floor(Number(def.jueDuiCount) || 0)) + 1;
    return 'block';
  }
  /** 挡下：伤害归零，按 40%+4%/级+真化加成+词条 47 反弹给出击方。 */
  function jueDuiBlock(def, dmg, out) {
    const pct = 40 + 4 * (Math.min(def.skills[16], 10) - 1) + trueVal(16, def.skills[16]) +
      Math.max(0, Number(effect(def, 47)) || 0);
    out.jueDui = dmg;
    out.rebound = Math.round(dmg * pct / 100);
    out.dmg = 0;
    return out;
  }

  function agilityDR(def) {
    if (def && (def.practice || def.npcType === 'wood')) return 0;
    // dmgReduce 会被工具用最小 fighter 直接调用（没有 baseStats / debuffs），此时按裸敏捷算。
    const a = (def && def.baseStats && def.debuffs) ? effAgility(def) : Math.max(0, Number(def && def.agility) || 0);
    const tier = Math.min(Math.floor(a / 10), RULES.agiDrSteps.length - 1);
    return RULES.agiDrSteps[tier];
  }
  function dmgReduce(def, dmg, opts) {
    opts = opts || {};
    let out = { dmg, guiJia: 0, jueDui: 0, rebound: 0 };
    const gearReduction = opts.action === 'weapon' ? effect(def, opts.weaponType === '投掷' ? 10 : 9) : opts.action === 'skill' ? effect(def, 11) : 0;
    out.dmg = Math.round(out.dmg * (1 - clamp(gearReduction, 0, 80) / 100));

    const jueDui = opts.counter ? 'miss' : (opts.jueDuiLock === undefined ? jueDuiDecide(def, opts.weaponType) : opts.jueDuiLock);
    if (jueDui === 'block') return jueDuiBlock(def, out.dmg, out);
    const shell = opts.shellLock === undefined ? shellDecide(def) : opts.shellLock;
    if (shell === 'block') {
      const pct = clamp(20 + 5 * (Math.min(def.skills[7], 10) - 1), 0, 100);
      out.guiJia = Math.round(out.dmg * pct / 100);
      out.dmg -= out.guiJia;
    }
    if (skill(def, 10)) {
      const pct = clamp((5 + (Math.min(skill(def, 10), 10) - 1)) * (1 + effect(def, 34) / 100), 0, 80);
      out.dmg = Math.round(out.dmg * (100 - pct) / 100);
    }
    const agiDr = agilityDR(def);
    if (agiDr > 0) out.dmg = Math.round(out.dmg * (1 - agiDr));
    if (def.mods && def.mods.takenMul) out.dmg = Math.round(out.dmg * (1 + Number(def.mods.takenMul)));
    if (def.mods && Number(def.mods.lowHpTakenMul)) {
      out.dmg = lowHpTakenDamage(def, out.dmg, Number(def.mods.lowHpTakenMul));
    }
    if (def.mech.includes('trialCore')) {

      const dr = coreReduceOf(def.mechState.coreStack || 0);
      if (dr > 0) out.dmg = Math.round(out.dmg * (1 - dr));
    }
    out.dmg = Math.max(1, out.dmg);
    return out;
  }

  function battlePushRound(S, r) {
    const { A, B, rounds, options } = S;
    if (A.hp <= 0 && godSave(A)) A.hp = 1;
    if (B.hp <= 0 && godSave(B)) B.hp = 1;
    if (r && r.attacker != null) {
      const c = r.attacker === 0 ? A : B;
      if (c.pendingNote) { r.noteText = (r.noteText ? r.noteText + '·' : '') + c.pendingNote; c.pendingNote = null; }
    }
    r.hpAfter = [Math.max(0, A.hp), Math.max(0, B.hp)];
    // 调试用实时三维：只有调用方显式要才落快照，避免每场战斗都多存对象。
    // 快照取这一拍结算之后的有效值（含降低属性/增益），现代战斗的调试层直接读它。
    if (options.collectStats) {
      r.effStats = [
        { power: effPower(A), agility: effAgility(A), speed: effSpeed(A) },
        { power: effPower(B), agility: effAgility(B), speed: effSpeed(B) },
      ];
      r.apAfter = [A.ap, B.ap];
    }
    r.shellAfter = [Math.max(0, A.shell || 0), Math.max(0, B.shell || 0)];

    r.stripLeft = [Math.max(0, Number(A.stripTurns) || 0), Math.max(0, Number(B.stripTurns) || 0)];

    if (A.practiceHealPending) { r.practiceHeal = (Number(r.practiceHeal) || 0) + A.practiceHealPending; A.practiceHealPending = 0; }
    if (B.practiceHealPending) { r.practiceHeal = (Number(r.practiceHeal) || 0) + B.practiceHealPending; B.practiceHealPending = 0; }
    rounds.push(r);
  }
  function battleQueueImmediate(S, entry) {
    const { pendingImmediate } = S;
    if (!entry || !entry.actor || entry.actor.hp <= 0) return;
    const queue = pendingImmediate;
    const same = queue.findIndex((x) => x.actor === entry.actor);
    if (entry.reason === 'fakeDie' && same >= 0) {
      if (queue[same].reason === 'fakeDie') return;
      queue.splice(same, 1);
    } else if (same >= 0) {
      if (queue[same].reason === 'fakeDie') return;
      queue[same] = entry;
      return;
    }
    const firstOther = queue.findIndex((x) => x.reason !== 'fakeDie');
    queue.splice(firstOther < 0 ? queue.length : firstOther, 0, entry);
  }
  function battleTryFakeDie(S, def, dmg, r, deferredDot) {
    if (def.practice || def.hp <= 0 || def.hp - dmg > 0 ||
        !def.skills[6] || def.silence > 0 || def.usedFakeDie) return false;
    def.usedFakeDie = true;
    def.hp = 1;
    def.stun = 0;
    r.fakeDie = true;
    r.fakeDieSide = def.side;
    S.queueFakeDiePets(def);
    S.queueImmediate({ actor: def, reason: 'fakeDie', deferredDot });
    return true;
  }
  // 反伤 / 反噬打到出手方：和普通伤害走同一条致死保护链。
  function battleReflectHurt(S, target, amount, r, opts) {
    const { queueImmediate, queueFakeDiePets } = S;
    let dmg = Math.max(0, Math.round(Number(amount) || 0));
    if (!target || dmg <= 0 || target.hp <= 0) return 0;
    if (opts && opts.noKill) {
      dmg = Math.min(dmg, Math.max(0, Math.floor(Number(target.hp) || 0) - 1));
      target.hp -= dmg;
      return dmg;
    }
    if (target.hp - dmg <= 0 && target.skills && target.skills[6] && target.silence <= 0 && !target.usedFakeDie) {
      target.usedFakeDie = true;
      target.hp = 1;
      target.stun = 0;
      r.fakeDie = true;
      r.fakeDieSide = target.side;
      r.fakeDieReflect = true;
      queueFakeDiePets(target);
      queueImmediate({ actor: target, reason: 'fakeDie' });
      return dmg;
    }
    target.hp -= dmg;
    tryDeathSave(target, r);
    return dmg;
  }
  function battlePracticeHurt(S, def, dmg) {
    const { practice } = S;
    if (!def || !def.practice) return dmg;
    def.hp = Math.max(1, def.hp - dmg);
    return dmg;
  }
  function battleApplyDamage(S, att, def, rawDmg, r, opts) {
    const {
      rounds, pendingImmediate, practice, queueImmediate, reflectHurt, practiceHurt, petRageActive,
      markDodge,
    } = S;
    opts = opts || {};

    if (r.crit) {
      const cut = clamp(Number(effect(def, 46)) || 0, 0, 80);
      if (cut > 0) { rawDmg = Math.round(rawDmg * (1 - cut / 100)); r.critCut = cut; }
    }
    const action = opts.action || r.action;

    if (att.heroTrueBase && action === 'skill' && !HERO_TRUE_BASE_SKIP_SKILLS.has(Number(r.id))) {
      rawDmg = Math.round(rawDmg * heroBaseMul(att, att.skills[Number(r.id)]));
    }
    if (att.mods && att.mods.dmgMul) rawDmg = Math.round(rawDmg * Number(att.mods.dmgMul));

    if (petRageActive(att) && rawDmg > 0) {
      rawDmg = Math.round(rawDmg * (1 + att.petRagePct / 100));
      r.petRage = att.petRagePct;
    }

    if (action === 'weapon' && def.petWeakPct > 0 && rawDmg > 0) {
      rawDmg = Math.round(rawDmg * (1 + def.petWeakPct / 100));
      r.petWeak = def.petWeakPct;
    }
    if (action === 'skill') {
      rawDmg = Math.round(rawDmg * (1 + effect(att, 8) / 100));

      const cc = critChanceAgainst(att, def);

      if (att.petNextCrit) {
        att.petNextCrit = false;
        r.crit = true; r.petCrit = true;
        rawDmg = Math.round(rawDmg * (2 + effect(att, 45) / 100 + effect(att, 4) / 100 + critDmgBonus(att)));
      } else if (chance(cc)) {
        const quad = trueVal(9, att.skills[9]);
        const quadHit = quad > 0 && chance(quad);
        const mul = quadHit ? 3 : 2;
        if (quadHit) r.crit4 = true;
        rawDmg = Math.round(rawDmg * (mul + effect(att, 45) / 100 + effect(att, 4) / 100 + critDmgBonus(att)));
        r.crit = true;
      }
    }
    const red = dmgReduce(def, rawDmg, { action, weaponType: opts.weaponType, jueDuiLock: opts.jueDuiLock, shellLock: opts.shellLock, counter: !!opts.counter });
    let dmg = red.dmg;

    if (dmg > 0 && att.mods && Number(att.mods.lowHpFinalMul) > 0 && lowHpActive(att)) {
      dmg = Math.round(dmg * (1 + Number(att.mods.lowHpFinalMul)));
      r.rageFinalMul = Number(att.mods.lowHpFinalMul);
    }
    // 塔 buff「先机预判」：每场战斗敌方第一次攻击必定闪避，随后我方立刻额外行动一次。
    // 不能被先机预判 / 风影身法这类“第一次攻击”机制吃掉。
    if (!opts.noDodge && dmg > 0 && def.mods && Number(def.mods.firstDodge) > 0 && !def.mods.firstDodgeUsed) {
      def.mods.firstDodgeUsed = true;
      dmg = 0;
      markDodge(r, def);
      r.firstDodge = true;
      r.noteText = (r.noteText ? r.noteText + '·' : '') + (def.mods.firstDodgeName || '先机预判'); r.noteSide = def.side;
      // 先机预判：闪避这一击之后，我方立刻额外行动一次且不消耗回合。
      // 与「装死」同一条路径 —— 把追加行动排给受击方，主循环下一轮直接让它出手。
      if (def.mods.firstDodgeFreeTurn && def.hp > 0) {
        r.firstDodgeFreeTurn = true;
        if (!pendingImmediate.some((x) => x.actor === def)) queueImmediate({ actor: def, reason: 'firstDodge' });
      }
    }
    if (!opts.noDodge && dmg > 0 && def.mods && def.mods.firstHitZero && !def.mods.firstHitZeroUsed) {
      def.mods.firstHitZeroUsed = true;
      dmg = 0;
      r.firstHitZero = true;
      r.noteText = (r.noteText ? r.noteText + '·' : '') + (def.mods.firstHitZeroName || '先机预判'); r.noteSide = def.side;
      // 兼容旧字段：若还有带 `firstHitZeroFreeTurn` 的来源，仍然给额外行动。
      if (def.mods.firstHitZeroFreeTurn && def.hp > 0) {
        r.firstHitZeroFreeTurn = true;
        if (!pendingImmediate.some((x) => x.actor === def)) queueImmediate({ actor: def, reason: 'firstHitZero' });
      }
    }
    if (red.jueDui) { r.jueDui = true; r.rebound = red.rebound; }
    if (red.guiJia) r.guiJia = red.guiJia;
    if (def.shell > 0 && dmg > 0) {
      const absorbed = Math.min(def.shell, dmg);
      def.shell -= absorbed; dmg -= absorbed;
      r.shellAbsorb = absorbed;
    }
    // 木桩的血量保护不能截掉测得的伤害，亦不走装死 / 复活 / 倒地分支。
    const hpBefore = def.hp;
    if (def.practice) {
      dmg = practiceHurt(def, dmg);
    } else if (!opts.ignoreFakeDie && battleTryFakeDie(S, def, dmg, r)) {
      dmg = Math.max(0, hpBefore - 1);
    } else if (def.hp - dmg <= 0 && def.mods && Array.isArray(def.mods.deathSaves) && def.mods.deathSaves.length) {
      // 与 tryDeathSave 共用同一份触发逻辑（含涅槃plus 的抬上限 / 减伤）。
      consumeDeathSave(def, def.mods.deathSaves.shift(), r);
    } else if (def.hp - dmg <= 0 && godSave(def)) {
      dmg = Math.max(0, def.hp - 1);
      def.hp = 1;
      r.godSave = true;
    } else {
      def.hp -= dmg;
    }
    att.mustHitNext = false;
    r.dmg = (r.dmg || 0) + dmg;
    if (red.rebound) {
      // 反击（`opts.noReflect`）：反击伤害是对出手方的直接回应，不再让原出手方的
      // 不结算反弹伤害 —— 否则玩家会看到“我反击，掉血的却是我这边”。
      if (opts.noReflect) {
        r.reflectBlocked = (r.reflectBlocked || 0) + red.rebound;
      } else if (reflectImmune(att)) {

        r.reflectBlocked = (r.reflectBlocked || 0) + red.rebound;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '反噬豁免'; r.noteSide = att.side;
      } else {
        // 绝对防御的反弹只打到 1 血为止（`noKill`）：实际扣多少就记多少，
        // 回放层用 `reboundHurt` 反推出手方血量，不能记成没打出去的理论值。
        r.reboundHurt = reflectHurt(att, red.rebound, r, { noKill: true });
      }
    }
    if (dmg > 0) {

      const noReflect = !!opts.noReflect || reflectImmune(att);
      if (def.mech.includes('thorns') && att.hp > 0 && !noReflect) {
        const reflect = Math.max(1, Math.round(dmg * 0.15));
        r.thornsDmg = (r.thornsDmg || 0) + reflect;
        reflectHurt(att, reflect, r);
      }
      const modThorns = def.mods && Number(def.mods.thornsPct) || 0;
      const thornsPct = modThorns;
      if (thornsPct > 0 && att.hp > 0 && !noReflect) {
        const reflect = Math.max(1, Math.round(dmg * thornsPct));
        r.thornsDmg = (r.thornsDmg || 0) + reflect;

        if (modThorns > 0) { r.noteText = (r.noteText ? r.noteText + '·' : '') + '荆棘之甲'; r.noteSide = def.side; }
        reflectHurt(att, reflect, r);
      }
      const mp = (def.mechParams && def.mechParams.trialMirror) || null;
      const threshold = (mp && Number(mp.threshold)) || 0.15;
      const reflectPct = (mp && Number(mp.reflect)) || 0.6;
      if (def.mech.includes('trialMirror') && att.hp > 0 && !noReflect && dmg >= def.maxHp * threshold) {
        const reflect = Math.max(1, Math.round(dmg * reflectPct));
        r.thornsDmg = (r.thornsDmg || 0) + reflect;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '镜鳞·反噬'; r.noteSide = def.side;

        reflectHurt(att, reflect, r);
      }

      const ov = (def.mechParams && def.mechParams.trialOverflow) || null;
      const ovThreshold = (ov && Number(ov.threshold)) || 0.25;
      if (def.mech.includes('trialOverflow') && att.hp > 0 && !noReflect && dmg > def.maxHp * ovThreshold) {
        const excess = Math.max(1, Math.round(dmg - def.maxHp * ovThreshold));
        r.thornsDmg = (r.thornsDmg || 0) + excess;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '沉默之壁·溢出反弹'; r.noteSide = def.side;
        reflectHurt(att, excess, r);
      }
      if (def.mech.includes('poison') && !att.dot && chance(30)) {
        att.dot = { pct: 0.03, rounds: 3 };
        r.poisonApplied = true;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '毒藤缠绕'; r.noteSide = def.side;
      }
      let lsPct = (att.mech.includes('lifesteal') ? 0.30 : 0) + (att.mods && Number(att.mods.lifestealPct) || 0);

      if (att.mods && att.mods.lowHpLifestealPct && lowHpActive(att)) lsPct += Number(att.mods.lowHpLifestealPct) || 0;
      if (lsPct > 0 && att.hp > 0) {
        const heal = Math.min(att.maxHp - att.hp, healOf(att, dmg * lsPct));
        if (heal > 0) { att.hp += heal; r.lifesteal = (r.lifesteal || 0) + heal; }
      }
    }
    return dmg;
  }

  function battlePetRageActive(S, c) {
    return !!(c && Number(c.petRagePct) > 0 && c.hp > 0 && c.hp < 200);
  }
  function battleQueueFakeDiePets(S, c) {
    if (!c || c.hp <= 0 || c.petAfterFakeDie) return;
    for (const p of c.pets || []) {
      if (c.petUsed[p.slot]) continue;
      const rule = petRule(p.skillId);
      if (rule && rule.onFakeDie) { c.petAfterFakeDie = true; return; }
    }
  }
  function battlePetSkillName(S, id) {
    const info = window.GData && GData.PET_SKILLS && GData.PET_SKILLS[Number(id)];
    return (info && info.name) || '幻兽技能';
  }
  function battlePetSealCandidates(S, target) {
    const out = [];
    // 本局已经出手过的武技不进封印池：封了也不会再被选中，等于白封。
    const usedWeapon = (id) => !!(target.usedWeapons && target.usedWeapons[id]) ||
      (target.weaponUseCount && Number(target.weaponUseCount[id]) > 0);
    const usedSkill = (id) => !!(target.usedSkills && target.usedSkills[id]) ||
      (target.skillUseCount && Number(target.skillUseCount[id]) > 0);
    for (const w of target.weapons || []) {
      if (!w || target.petSealWeapons[w.id] || usedWeapon(w.id)) continue;
      out.push({ kind: 'weapon', id: Number(w.id), name: String(w.name || ('武器' + w.id)) });
    }

    const usableSkills = new Set((target.skillOrder || []).map(Number));
    for (const id of Object.keys(target.skills || {})) {
      const sid = Number(id);
      if (!sid || target.petSealSkills[sid] || usedSkill(sid)) continue;
      if (usableSkills.size && !usableSkills.has(sid)) continue;
      let name = '技能' + sid;
      try { const d = skillsMap.getValue(sid); if (d && d.name) name = d.name; } catch (e) {}
      out.push({ kind: 'skill', id: sid, name });
    }
    return out;
  }
  function battlePetDirectDamage(S, att, def, amount, r) {
    const { practice, queueImmediate, practiceHurt, queueFakeDiePets } = S;
    let dmg = Math.max(0, Math.round(Number(amount) || 0));
    if (!def || def.hp <= 0 || dmg <= 0) { r.dmg = 0; return 0; }
    if (def.practice) {
      dmg = practiceHurt(def, dmg);
    } else if (def.hp - dmg <= 0 && def.skills && def.skills[6] && def.silence <= 0 && !def.usedFakeDie) {
      def.usedFakeDie = true;
      dmg = Math.max(0, def.hp - 1);
      def.hp = 1;
      def.stun = 0;
      r.fakeDie = true;
      r.fakeDieSide = def.side;
      queueFakeDiePets(def);
      queueImmediate({ actor: def, reason: 'fakeDie' });
    } else {
      def.hp = Math.max(0, def.hp - dmg);
      if (def.hp <= 0) tryDeathSave(def, r);
    }
    r.dmg = (r.dmg || 0) + dmg;
    return dmg;
  }
  function battlePetHeal(S, att, amount, r) {
    if (!att || att.hp <= 0) return 0;
    const heal = Math.min(att.maxHp - att.hp, healOf(att, amount));
    if (heal > 0) att.hp += heal;
    r.healSelf = (r.healSelf || 0) + heal;
    return heal;
  }
  function battlePetOnDodge(S, def, r) {
    if (!def || !(def.petDodgeHeal > 0) || def.hp <= 0 || def.hp >= def.maxHp) return 0;
    const heal = Math.min(def.maxHp - def.hp, healOf(def, def.petDodgeHeal));
    if (heal > 0) {
      def.hp += heal;
      r.dodgeHeal = (r.dodgeHeal || 0) + heal;
      r.dodgeHealPet = '凌波微步';
    }
    return heal;
  }
  function battleMarkDodge(S, r, def) {
    const { petOnDodge } = S;
    r.dodge = true;
    petOnDodge(def, r);
  }
  function battlePetCleanse(S, c, r) {
    const { petCleanse } = S;
    if (!c) return false;
    const had = !!(c.debuffs.power || c.debuffs.agility || c.debuffs.speed || c.dot ||
      c.stun > 0 || c.silence > 0 || c.disarm > 0 || c.stripTurns > 0 || c.stripPending > 0 ||
      c.petWeakPct > 0 || c.petDotPlus || c.petHealCut ||
      Object.keys(c.petSealWeapons || {}).length || Object.keys(c.petSealSkills || {}).length);
    c.debuffs.power = 0; c.debuffs.agility = 0; c.debuffs.speed = 0;
    c.dot = null; c.stun = 0; c.silence = 0; c.disarm = 0; c.stripTurns = 0; c.stripPending = 0;
    c.petWeakPct = 0; c.petDotPlus = false;
    c.petSealWeapons = {}; c.petSealSkills = {};
    if (c.petHealCut) { c.healMul = Math.min(c.healMulBase, c.healMul * 2); c.petHealCut = false; }
    if (had) r.petCleanse = true;
    return had;
  }
  function battlePetDotRounds(S, target, rounds) {
    return Math.max(1, Number(rounds) || 1) + (target && target.petDotPlus ? 1 : 0);
  }
  function battlePetRoundBase(S, actor, pet, rule) {
    const { petSkillName } = S;
    return {
      attacker: actor.side, action: 'pet', isRound: 0,
      petId: pet.id, petSlot: pet.slot, petName: pet.name, petGrade: pet.grade, petLevel: pet.level,
      petSkillId: pet.skillId, petSkillName: petSkillName(pet.skillId), petKind: rule.kind,
      noteText: pet.name + '·' + petSkillName(pet.skillId), noteSide: actor.side,
      attackPetIds: String(pet.id),
    };
  }
  function battlePetAssist(S, actor, target, pushRound) {
    const {
      rounds, petSealCandidates, petDirectDamage, petCleanse, petDotRounds, petRoundBase,
      petAssist, flushPetReactions,
    } = S;
    if (!actor || !target || !actor.pets.length || actor.hp <= 0 || target.hp <= 0) return false;
    const ready = [];
    for (const pet of actor.pets) {
      if (actor.petUsed[pet.slot]) continue;
      const rule = petRule(pet.skillId);
      if (!rule || !rule.onAction) continue;
      if (rule.duplicateOnce && actor.petSkillUsed[pet.skillId]) continue;
      if (rule.hpBelow && actor.hp >= actor.maxHp * rule.hpBelow) continue;
      const value = petValue(pet.skillId, pet.level);
      if (rule.kind === 'healCut' && (target.petHealCut || target.healMul <= 0)) continue;
      if (rule.kind === 'weak' && target.petWeakPct >= value) continue;
      if (rule.kind === 'seal' && !petSealCandidates(target).length) continue;
      if (rule.kind === 'petPoison' && target.petPoison) continue;
      if (rule.kind === 'nextCrit' && actor.petNextCrit) continue;
      if (rule.kind === 'dotPlus' && target.petDotPlus) continue;
      if (rule.kind === 'cleanse' && !(actor.debuffs.power || actor.debuffs.agility || actor.debuffs.speed ||
        actor.dot || actor.stun > 0 || actor.silence > 0 || actor.disarm > 0 || actor.stripTurns > 0 ||
        actor.petWeakPct > 0 || actor.petDotPlus || actor.petHealCut ||
        Object.keys(actor.petSealWeapons || {}).length || Object.keys(actor.petSealSkills || {}).length)) continue;
      if (!chance(petTrigger(pet.skillId, pet.level))) continue;
      ready.push({ pet, rule, value });
    }
    if (!ready.length) return false;
    const chosen = ready.length === 1 ? ready[0] : ready[Math.floor(Math.random() * ready.length)];
    const { pet, rule, value } = chosen;
    actor.petUsed[pet.slot] = true;
    if (rule.duplicateOnce) actor.petSkillUsed[pet.skillId] = true;
    const r = petRoundBase(actor, pet, rule);
    if (rule.kind === 'damage') {
      petDirectDamage(actor, target, value, r);
    } else if (rule.kind === 'healCut') {
      target.petHealCut = true;
      target.healMul = Math.max(0, target.healMul * 0.5);
      r.petHealCut = 1;
    } else if (rule.kind === 'weak') {
      target.petWeakPct = Math.max(target.petWeakPct, value);
      r.petWeakPct = target.petWeakPct;
    } else if (rule.kind === 'seal') {
      const pick = pickOne(petSealCandidates(target));
      if (pick.kind === 'weapon') {
        target.petSealWeapons[pick.id] = true;
        if (target.pendingWeapon && Number(target.pendingWeapon.id) === pick.id) target.pendingWeapon = null;
      } else {
        target.petSealSkills[pick.id] = true;
      }
      r.petSeal = pick;
    } else if (rule.kind === 'nextCrit') {
      actor.petNextCrit = true;
      r.petNextCrit = true;
    } else if (rule.kind === 'cleanse') {
      petCleanse(actor, r);
    } else if (rule.kind === 'petPoison') {
      // 与武器流血分开计时，净化只移除普通持续伤害。
      target.petPoison = { dmg: value, rounds: petDotRounds(target, 4) };
      r.petPoison = value;
    } else if (rule.kind === 'dotPlus') {
      if (target.petPoison) target.petPoison.rounds++;
      target.petDotPlus = true;
      r.petDotPlus = true;
      if (target.dot) target.dot.rounds = Math.max(target.dot.rounds, petDotRounds(target, target.dot.rounds));
      if (target.stun > 0) target.stun += 1;
      if (target.silence > 0) target.silence += 1;
      if (target.disarm > 0) target.disarm += 1;
      if (target.stripTurns > 0) target.stripTurns += 1;
      if (target.stripPending > 0) target.stripPending += 1;
    }
    pushRound(r);
    // 这一下把对手打进装死时，先让对手的逆向推倒/回光术结算完；主行动已经挂起，
    // 等装死方自己行动完再由 resumeTurn 补（见 petAssist 之后的入队）。
    if (target.petAfterFakeDie) flushPetReactions(target, actor, pushRound);
    return true;
  }
  // 装死之后补发逆向推倒 / 回光术；同一技能一场只结算一次，按队伍顺序取第一只。
  function battleFlushPetReactions(S, owner, foe, pushRound) {
    const { petDirectDamage, petHeal, petRoundBase } = S;
    if (!owner || !owner.petAfterFakeDie || owner.hp <= 0) return false;
    owner.petAfterFakeDie = false;
    for (const pet of owner.pets) {
      if (owner.petUsed[pet.slot]) continue;
      const rule = petRule(pet.skillId);
      if (!rule || !rule.onFakeDie) continue;
      if (owner.petSkillUsed[pet.skillId]) continue;
      owner.petUsed[pet.slot] = true;
      owner.petSkillUsed[pet.skillId] = true;
      const r = petRoundBase(owner, pet, rule);
      const value = petValue(pet.skillId, pet.level);
      if (rule.kind === 'damage') petDirectDamage(owner, foe, value, r);
      else if (rule.kind === 'healPct') petHeal(owner, owner.maxHp * value / 100, r);
      pushRound(r);
      if (owner.hp <= 0 || foe.hp <= 0) return true;
    }
    return false;
  }

  function battleNpcUlt(S, att, def) {
    const { pushRound, applyDamage, markDodge } = S;
    const r = { attacker: att.side, action: 'skill', npcSkill: true, ult: true };
    if (att.npcType === 'tl') {
      r.ultName = '疾风镰刀舞'; r.multiHit = 4;
      if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }

      const jueDuiLock = jueDuiDecide(def, undefined);
      const shellLock = jueDuiLock === 'block' ? 'miss' : shellDecide(def);
      let total = 0;
      for (let i = 0; i < 4; i++) {
        const rr = { dmg: 0 };
        applyDamage(att, def, Math.round(effPower(att) * 0.6), rr, { action: 'skill', jueDuiLock: jueDuiLock, shellLock: shellLock });
        total += rr.dmg;
        if (rr.jueDui) r.jueDui = true;
        if (rr.reboundHurt) { r.reboundHurt = (r.reboundHurt || 0) + rr.reboundHurt; r.jueDui = true; }
        if (rr.thornsDmg) r.thornsDmg = (r.thornsDmg || 0) + rr.thornsDmg;
        if (rr.shellAbsorb) r.shellAbsorb = (r.shellAbsorb || 0) + rr.shellAbsorb;
        if (rr.lifesteal) r.lifesteal = (r.lifesteal || 0) + rr.lifesteal;
        if (rr.guiJia) r.guiJia = rr.guiJia;
        if (rr.fakeDie) inheritFakeDie(r, rr);
        if (rr.fakeDie || def.hp <= 0 || att.hp <= 0) break;
      }
      r.dmg = total; pushRound(r); return;
    }
    if (att.npcType === 'xh') {
      r.ultName = '仙鹤展翅';

      const raw = Math.round((effPower(att) + effSpeed(att) * RULES.xhSpeedShare) * 1.35);
      if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }
      applyDamage(att, def, raw, r, { action: 'skill' });
      pushRound(r); return;
    }
    r.ultName = '熊掌震地';
    const raw = Math.round(effPower(att) * 2.2);
    if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }
    applyDamage(att, def, raw, r, { action: 'skill' });
    if (def.hp > 0 && !r.fakeDie) { def.stun = Math.max(def.stun, 1); r.stunApplied = true; }
    pushRound(r);
  }
  function battleNpcMechTurnStart(S, att, def) {
    const { freezeIfHit, pushRound, practiceHurt } = S;
    if (att.mech.includes('berserk') && !att.mechState.berserk && att.hp > 0 && att.hp < att.maxHp * 0.5) {
      att.mechState.berserk = true;
      att.buffFlat.power += att.power;
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '血性狂暴';
    }
    // 寒冰禁锢要等这一拍真的命中才落（见 `freezeIfHit`）：只在这里挂起，
    // 被闪避 / 先机预判 / 风影身法归零时不能把对手冻住。
    if (att.mech.includes('freeze') && (att.npcActs || 0) % 3 === 0) att.freezePending = true;

    const acts = att.npcActs || 0;

    if (att.mech.includes('trialCore')) {
      const stack = Math.min(coreMaxStacks(), Math.max(0, Math.floor(Number(att.mechState.coreStack) || 0)) + 1);
      if (stack !== att.mechState.coreStack) {
        att.mechState.coreStack = stack;
        att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') +
          '熔核·减伤 ' + Math.round(coreReduceOf(stack) * 100) + '%';
      }
    }
    if (att.mech.includes('trialCore') && !att.mechState.core && acts >= 7) {
      att.mechState.core = true;
      for (const key of ['power', 'agility', 'speed']) att.buffFlat[key] += Math.max(1, Math.round(att[key] * 0.5));
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '熔核成型';
    }
    if (att.mech.includes('trialBloodfang') && att.maxHp > 0) {
      const step = Math.floor((1 - att.hp / att.maxHp) / 0.25);
      if (step > att.mechState.bfStep) {
        const add = step - att.mechState.bfStep;
        att.mechState.bfStep = step;
        att.buffFlat.power += Math.max(1, Math.round(att.mechState.basePower * 0.20)) * add;
        att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '血牙·狂怒';
      }
    }
    if (att.mech.includes('trialFrost') && (acts - 1) % 3 === 0) {
      def.stun = Math.max(def.stun, 1);
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '霜缚';
    }
    if (att.mech.includes('trialDry')) {
      def.healMul = 0;
      if (acts % 3 === 0 && def.hp > 0) {
        const drain = Math.max(1, Math.round(def.hp * 0.1));
        // 吸血也要落一条可见回合：否则玩家只看到血条掉，没有红字。
        const drainRound = { attacker: att.side, action: 'dot', dmg: drain,
          noteText: '枯泉·吸血', noteSide: att.side };
        if (def.practice) practiceHurt(def, drain);
        else def.hp = Math.max(0, def.hp - drain);
        tryDeathSave(def, drainRound);
        const before = att.hp;
        att.hp = Math.min(att.maxHp, att.hp + drain);
        if (att.hp > before) drainRound.heal = att.hp - before;
        pushRound(drainRound);
      }
    }
    if (att.mech.includes('trialMoss') && att.hp > 0 && att.hp < att.maxHp) {
      const heal = Math.min(att.maxHp - att.hp, Math.max(1, Math.round(att.maxHp * 0.06)));
      if (heal > 0) {
        att.hp += heal;
        pushRound({ attacker: att.side, action: 'regen', heal, noteText: '苔甲再生', noteSide: att.side });
      }
    }
  }
  function battleNpcMechAfter(S, att, def) {
    const { pushRound, applyDamage } = S;
    if (att.hp <= 0 || def.hp <= 0) return;
    if (att.mech.includes('wolf') && (att.npcActs || 0) % 2 === 0) {
      const wr = { attacker: att.side, action: 'skill', npcSkill: true, wolf: true, ultName: '唤狼协战' };
      applyDamage(att, def, Math.round(effPower(att) * 0.5), wr, {});
      pushRound(wr);
    }
    const devourPct = (att.mech.includes('devour') ? 0.02 : 0) + (att.mods && Number(att.mods.devourPct) || 0);
    if (devourPct > 0) {
      att.buffFlat.power += Math.max(1, Math.round(att.mechState.basePower * devourPct));
      att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '无尽吞噬';
    }
  }
  function battleNpcAction(S, att, def) {
    const { pushRound, applyDamage, markDodge, npcUlt, npcMechTurnStart, maybeCounter } = S;
    const firstAction = !att.acted; att.acted = true;
    att.npcActs = (att.npcActs || 0) + 1;

    const xhEarly = att.npcType === 'xh' && att.npcActs <= 3
      ? (att.xhEarlyMul != null ? att.xhEarlyMul : 1.3) : 1;
    npcMechTurnStart(att, def);
    const rhythm = att.mech.includes('rhythmCrit') && att.npcActs % 4 === 0;
    if (rhythm) att.pendingNote = (att.pendingNote ? att.pendingNote + '·' : '') + '瞬杀节奏';
    if (!att.usedUlt && (att.npcType === 'xh' ? firstAction
      : att.npcType === 'tl' ? att.hp < att.maxHp * 0.2
      : att.npcType === 'xm' ? att.hp < att.maxHp * 0.4 : false)) {
      att.usedUlt = true; npcUlt(att, def); return;
    }
    const skillIds = Object.keys(att.skills).map(Number).filter((id) => id && !att.petSealSkills[id]);
    const useSkill = skillIds.length > 0 && pickNpcKind() === 'skill';
    const r = { attacker: att.side, action: 'common', npcSkill: false };
    if (useSkill) {
      r.action = 'skill'; r.npcSkill = true;
      const sid = skillIds[0];
      const lv = att.skills[sid];
      r.id = sid; r.level = lv;
      let raw;
      if (att.npcType === 'tl') { raw = Math.round(effPower(att) * (0.6 + Math.random() * 0.3)); r.multiHit = 2; }
      else if (att.npcType === 'xh') {
        raw = Math.round((effPower(att) + effSpeed(att) * RULES.xhSpeedShare) * (0.9 + lv * 0.1));

        if (att.xhSkillMul != null) raw = Math.round(raw * att.xhSkillMul);
      }
      else { raw = Math.round(effPower(att) * (1.3 + lv * 0.1)); }
      if (xhEarly !== 1) raw = Math.round(raw * xhEarly);
      if (att.petNextCrit) { att.petNextCrit = false; raw = Math.round(raw * 2.5); r.crit = true; r.petCrit = true; }
      else if (rhythm) { raw = Math.round(raw * 2.5); r.crit = true; }
      if (chance(dodgeChance(att, def))) { markDodge(r, def); pushRound(r); return; }

      const jueDuiLock = jueDuiDecide(def, undefined);
      const shellLock = jueDuiLock === 'block' ? 'miss' : shellDecide(def);
      let total = 0;
      const hits = r.multiHit || 1;
      for (let i = 0; i < hits; i++) {
        const rr = { dmg: 0 };
        applyDamage(att, def, raw, rr, { action: 'skill', jueDuiLock: jueDuiLock, shellLock: shellLock });
        total += rr.dmg;
        if (rr.jueDui) r.jueDui = true;
        if (rr.reboundHurt) { r.reboundHurt = (r.reboundHurt || 0) + rr.reboundHurt; r.jueDui = true; }
        if (rr.thornsDmg) r.thornsDmg = (r.thornsDmg || 0) + rr.thornsDmg;
        if (rr.shellAbsorb) r.shellAbsorb = (r.shellAbsorb || 0) + rr.shellAbsorb;
        if (rr.lifesteal) r.lifesteal = (r.lifesteal || 0) + rr.lifesteal;
        if (rr.guiJia) r.guiJia = rr.guiJia;
        if (rr.fakeDie) inheritFakeDie(r, rr);
        if (rr.deathSave) {
          r.deathSave = true; r.noteText = rr.noteText; r.noteSide = rr.noteSide;
          // 涅槃的属性加成标记也要一起带上来，否则界面上看不到「复活后变强」这条提示。
          if (rr.reviveStatMul) r.reviveStatMul = rr.reviveStatMul;

          if (rr.reviveTakenMul) r.reviveTakenMul = rr.reviveTakenMul;
        }
        if (rr.crit) r.crit = true;
        if (rr.fakeDie || def.hp <= 0 || att.hp <= 0) break;
      }
      r.dmg = total;
      if (att.npcType === 'xm' && sid === 22 && def.hp > 0 && !r.fakeDie && !r.dodge && !r.firstDodge && !r.firstHitZero) {
        def.stun = Math.max(def.stun, 1);
        r.stunApplied = true;
      }
      maybeCounter(att, def, r, 'skill');
      pushRound(r);
      return;
    }
    if (chance(dodgeChance(att, def))) { markDodge(r, def); maybeCounter(att, def, r, 'common'); pushRound(r); return; }
    let raw = Math.round(fistDamage(att, 0.9 + Math.random() * 0.2));
    if (xhEarly !== 1) raw = Math.round(raw * xhEarly);
    if (att.npcType === 'tl' && att.hp < att.maxHp * 0.25) raw = Math.round(raw * 1.3);
    if (att.petNextCrit) { att.petNextCrit = false; raw = Math.round(raw * 2.5); r.crit = true; r.petCrit = true; }
    else if (rhythm) { raw = Math.round(raw * 2.5); r.crit = true; }
    applyDamage(att, def, raw, r, {});
    maybeCounter(att, def, r, 'common');
    pushRound(r);
  }

  function battleMaybeCounter(S, att, def, r, trigger) {
    const { practice, applyDamage } = S;
    if (trigger !== 'melee' && trigger !== 'common') return;
    // 练功木桩不还手：原版 `Stakes.attackBack()` 也是空函数，不能凭空反击。
    if (def.practice) return;

    if (r.fakeDie || def.hp <= 0 || att.hp <= 0) return;
    // 先机预判 / 风影身法归零的攻击不触发反击；普通闪避仍可反击（原版闪避动画同样进入反击帧）。
    if (r.firstDodge || r.firstHitZero) return;

    if (r.thornsDmg || (r.reboundHurt && !r.jueDui)) return;

    let chanceBase = 25 + Math.max(0, Number(effect(def, 49)) || 0);
    if (def.npcType === 'xm') chanceBase = 45 + Math.max(0, Number(effect(def, 49)) || 0);
    if (!chance(clamp(chanceBase, 0, 100))) return;
    let raw = Math.round(effPower(def) * (0.6 + Math.random() * 0.4) * (1 + effect(def, 5) / 100));
    if (skill(def, 24)) raw = Math.round(raw * (1 + 0.5 + 0.06 * (Math.min(skill(def, 24), 10) - 1) + trueVal(24, skill(def, 24)) / 100));
    // 反击伤害只打原出手方：传 `noReflect` 禁止绝对防御 / 荆棘把这一下弹回反击者

    const counter = { action: 'common' };
    applyDamage(def, att, raw, counter, { noDodge: true, noReflect: true, counter: true, ignoreFakeDie: true });
    r.counterDmg = counter.dmg;

    if (counter.shellAbsorb) r.counterAbsorb = counter.shellAbsorb;

    if (!(counter.dmg > 0)) {
      if (counter.jueDui || counter.guiJia) {
        r.counterBlocked = counter.jueDui ? '绝对防御' : '龟甲术';
      } else if (counter.shellAbsorb) {
        r.counterBlocked = '护盾';
      }
    }
    if (counter.fakeDie) {
      r.counterFakeDie = true;

      if (counter.fakeDieSide != null) r.counterFakeDieSide = counter.fakeDieSide;
    }
    if (counter.deathSave) {

      r.counterDeathSave = true;
      if (counter.revive) r.counterRevive = true;
      if (counter.noteText) { r.noteText = (r.noteText ? r.noteText + '·' : '') + counter.noteText; r.noteSide = counter.noteSide; }
    }
    if (counter.reboundHurt) r.counterRebound = counter.reboundHurt;
    if (counter.thornsDmg) r.counterThorns = counter.thornsDmg;
  }
  // 狼牙棒（12）的 DOT：命中才按 35% 挂（狼王进攻时被闪避也挂），之后跳 4 回合；
  // 首跳计入命中回合总伤害，并另记分段数据供回放使用。
  function battleApplyClubDot(S, def, w, r) {
    const { petDotRounds } = S;
    if (!def || def.hp <= 0 || !chance(35)) return 0;
    const dmg = weaponEffect(w, 4, 3) + trueW(w, 'dot');
    def.dot = { dmg: dmg, rounds: petDotRounds(def, 4) };
    r.dotApplied = true;
    return dmg;
  }
  function battlePlayerLikeAction(S, att, def, followup) {
    const {
      pendingImmediate, rules, pushRound, queueImmediate, applyDamage, markDodge, petDotRounds,
      maybeCounter, applyClubDot,
    } = S;
    const r = { attacker: att.side };
    const forcedThrow = ONLINE_COMBAT && followup && followup.reason === 'doubleThrow' ? followup.weapon : null;
    // 连击追加的那一拍：同一把武器再打一次，不再掷连击（连锁最多两下）。
    const forcedCombo = followup && followup.reason === 'combo' ? followup.weapon : null;
    // 真·野球拳「有N%几率可多使用一次」= 同一手再打一次野球拳，不是追加一次任意行动。
    const forcedSkill = followup && followup.reason === 'skillAgain' ? Number(followup.skill) : 0;
    // 师父只在濒危主行动中尝试救场，不能替换已确定的连投、连击或第二拳。
    if (!att.pendingWeapon && !forcedThrow && !forcedCombo && !forcedSkill && att.skills[13] && !att.usedMaster && att.masterLevel > 0 && att.silence <= 0 &&
        att.hp <= att.maxHp * rules.masterHpRatio && chance(rules.masterChance)) {
      att.usedMaster = true;
      const heal = Math.min(att.maxHp - att.hp, healOf(att, att.masterLevel * 4));
      att.hp += heal;
      att.mustHitNext = true;
      pushRound({ attacker: att.side, action: 'skill', id: 13, level: att.skills[13], healSelf: heal, noDmg: true });
      return;
    }
    // 幻兽·整蛊专家：被封住的武器/技能整场不能再用。这里先过滤，
    const usableWeapons = att.weapons.filter((w) => w && !att.petSealWeapons[w.id] &&
      (!ONLINE_COMBAT || weaponWeight(att, w) > 0 || (att.pendingWeapon && att.pendingWeapon.id === w.id) ||
        (forcedThrow && forcedThrow.id === w.id) || (forcedCombo && forcedCombo.id === w.id)));
    const canWeapon = usableWeapons.length > 0 && att.disarm <= 0;

    // 可用技能从「这个 fighter 实际拥有的技能」里筛（att.skillOrder），
    // 而不是原版玩家那份硬编码的 ACTIVE_SKILLS 表 ——
    // 排除规则：小宇宙爆发每场一次、来点松果满血不放、本回合已用过的不能再用。
    const actives = (att.skillOrder || ACTIVE_SKILLS).filter((id) => att.skills[id] &&
      !att.petSealSkills[id] &&
      !(id === 14 && att.usedCosmos) && !(id === 17 && att.hp >= att.maxHp) &&
      !(att.pattern && att.skillCd && att.skillCd[id] > 0) &&
      !att.turnSkills[id] && (!ONLINE_COMBAT || skillWeight(att, id) > 0));
    const canSkill = actives.length > 0 && att.silence <= 0;
    const forceCosmos = !!(att.mods && att.mods.cosmosFirst) && !att.usedCosmos && canSkill &&
      actives.some((id) => Number(id) === 14);
    let kind;
    if (forceCosmos) {
      kind = 'skill';
    } else if (att.pattern) {
      const want = att.pattern[att.patternStep % att.pattern.length];
      att.patternStep++;
      if (want === 'weapon' && !canWeapon) kind = canSkill ? 'skill' : 'common';
      else if (want === 'skill' && !canSkill) kind = canWeapon ? 'weapon' : 'common';
      else kind = (want === 'weapon' || want === 'skill') ? want : 'common';
    } else {
      kind = pickKind(att, canWeapon ? usableWeapons : [], canSkill ? actives : []);
    }
    if (att.pendingWeapon && canWeapon && !att.petSealWeapons[att.pendingWeapon.id]) kind = 'weapon';
    if (forcedThrow || forcedCombo) kind = 'weapon';
    if (forcedSkill && att.silence <= 0) kind = 'skill';

    if (kind === 'weapon') {
      const prepared = att.pendingWeapon && !att.petSealWeapons[att.pendingWeapon.id] ? att.pendingWeapon : null;
      let w;
      if (forcedThrow) w = forcedThrow;
      else if (forcedCombo) w = forcedCombo;
      else if (prepared) w = prepared;
      else if (usableWeapons.length > 1 && !att.pattern) w = pickWeapon(att, usableWeapons);
      else w = usableWeapons[0];
      if (forcedThrow) r.secondThrow = true;
      if (forcedCombo) r.comboFollow = true;
      att.lastWeaponId = w.id;
      att.pendingWeapon = null;
      if (w.id === 1 && !prepared) {
        att.pendingWeapon = w;
        pushRound({ attacker: att.side, action: 'rest', preparingWeapon: w.id });
        return;
      }
      att.usedWeapons[w.id] = true;
      att.weaponUseCount = att.weaponUseCount || {};
      att.weaponUseCount[w.id] = Math.max(0, Math.floor(Number(att.weaponUseCount[w.id]) || 0)) + 1;
      const throwNo = att.weaponUseCount[w.id];
      // 流星锤（10）前两投必定连投，第三投才掷三连几率 —— 唯一能出手三次的武器。
      // 连投只保证「投得出」：每一投照常掷闪避 / 暴击 / 龟甲，不是必中（与武器 9 / 15 不同）。
      // 随机数只在 throwNo === 2 时消费，别把它藏进条件表达式。
      let needsExtraThrow = ONLINE_COMBAT && throwNo === 1 && DOUBLE_THROW_IDS.has(Number(w.id));
      if (ONLINE_COMBAT && Number(w.id) === 10) {
        if (throwNo === 1) needsExtraThrow = true;
        else if (throwNo === 2) needsExtraThrow = chance(weaponEffect(w, 2, 2) + trueW(w, 'triple'));
      }
      // 这一拍把对手打进装死时，对手先拿到立即行动，连投的后续投掷直接吞掉：
      // 不只是不补发，武器本场的使用次数也一并扣满，之后不能再拿出来用。
      let followupBlocked = false;
      const queueExtraThrow = () => {
        if (!needsExtraThrow) return;
        if (followupBlocked) {
          att.weaponUseCount[w.id] = Math.max(2, Math.floor(Number(att.weaponUseCount[w.id]) || 0));
          r.secondThrowCancelled = true;
          return;
        }
        if (att.hp > 0 && def.hp > 0) queueImmediate({ actor: att, reason: 'doubleThrow', weapon: w });
      };
      r.action = 'weapon'; r.id = w.id; r.level = w.level; r.wtype = w.type;

      att.weaponUses = (Number(att.weaponUses) || 0) + 1;
      const wUse = att.weaponUses;
      const freeCap = Number(att.mods && att.mods.weaponFreeUses) || 0;
      const boostCap = Number(att.mods && att.mods.weaponBoostUses) || 0;
      const boosted = boostCap > 0 && wUse <= boostCap;
      att.weaponBoostImmune = boosted && Number(att.mods && att.mods.weaponBoostReflectImmune) > 0;
      const grantFreeTurn = () => {
        if (freeCap <= 0 || wUse > freeCap) return;
        att.usedFreeWeapon = wUse;
        r.actAgain = true;
        r.noteText = (r.noteText ? r.noteText + '·' : '') + '不消耗回合';
        r.noteSide = att.side;
      };
      const P = effPower(att);
      let raw = R(w.lo, w.hi);
      raw = Math.round(raw * (1 + P / 240) + P * GData.weaponMedianBase(w.level) / 240);
      if (skill(att, 5)) raw += (GData.passiveBonus(5, skill(att, 5)) * heroBaseMul(att, skill(att, 5))) * (1 + effect(att, 31) / 100);

      const specificId = w.id <= 15 ? w.id + 11 : (w.id === 16 ? 42 : w.id === 17 ? 43 : 0);
      raw = Math.round(raw * (1 + (effect(att, w.type === '投掷' ? 7 : 6) + (specificId ? effect(att, specificId) : 0)) / 100));
      if (boosted) {
        raw = Math.round(raw * (1 + (Number(att.mods.weaponBoostPowerMul) || 0)));

        r.weaponBoost = wUse;
      }
      const mustHit = [9, 15].includes(w.id) || att.mustHitNext ||
        (boosted && Number(att.mods.weaponBoostMustHit) > 0);
      att.mustHitNext = false;
      // 狼王（征战 / 塔内）例外：它的狼牙棒被闪避也照常给对手挂 DOT；其余角色闪避不挂。
      const wolfClubDodgeDot = w.id === 12 && !!(att.campaign && att.campaign.id === 'campaign_wolf');
      if (w.id === 10) def.meteorDodge = 20;
      let dodgePct = dodgeChance(att, def);
      if (!mustHit && chance(dodgePct)) {
        // 闪避不挂 DOT；狼王进攻例外只挂 DOT，不补首跳。
        if (wolfClubDodgeDot) applyClubDot(def, w, r);
        markDodge(r, def);
        maybeCounter(att, def, r, (w.type === '近战' && w.id !== 2) ? 'melee' : 'ranged');
        grantFreeTurn();
        pushRound(r);
        att.weaponBoostImmune = false;
        if (r.actAgain && att.hp > 0 && def.hp > 0 && !followupBlocked && !pendingImmediate.some((x) => x.actor === att)) queueImmediate({ actor: att, reason: 'freeAction' });
        queueExtraThrow();
        return;
      }
      let cc = critChanceAgainst(att, def);
      if (w.id === 11) cc += weaponEffect(w, 20, 2, 3) + trueW(w, 'crit');
      cc = clamp(cc, 0, RULES.critCap);
      // CONTRACT: 基础暴伤固定 2 倍（真·暴击 3 倍）；暴击率 / 暴伤词条只在此之后相加。
      // 不能再恢复「随机 3 倍」：单发上限会随力量/武技膨胀，和生命成长脱节。
      if (att.petNextCrit) {
        att.petNextCrit = false;
        // CONTRACT: 固定 2 倍后仍消耗一次随机数，回放随机流不能因公式调整而整体错位。
        Math.random();
        let mult = 2 + effect(att, 45) / 100 + effect(att, w.type === '投掷' ? 3 : 2) / 100 + critDmgBonus(att);
        raw = Math.round(raw * mult); r.crit = true; r.petCrit = true;
      } else if (chance(cc)) {

        Math.random();
        let mult = 2 + effect(att, 45) / 100 + effect(att, w.type === '投掷' ? 3 : 2) / 100 + critDmgBonus(att);
        const quad = trueVal(9, att.skills[9]);
        if (quad > 0 && chance(quad)) { mult = 3 + effect(att, 45) / 100 + effect(att, w.type === '投掷' ? 3 : 2) / 100 + critDmgBonus(att); r.crit4 = true; }
        raw = Math.round(raw * mult); r.crit = true;
      }
      let hits = 1;
      // 连击 = 这一拍打完后不消耗回合、再用同一把武器完整打一次；追加那一拍本身不掷连击。
      const combo = w.id === 4 && !forcedCombo && chance(weaponEffect(w, 10, 2, 5) + trueW(w, 'combo'));
      // 单机口径仍是「一次出手打 3 段」；联机口径走上面的连投，三连几率只决定第三投。
      if (w.id === 10 && !ONLINE_COMBAT && chance(weaponEffect(w, 2, 2) + trueW(w, 'triple'))) hits = 3;
      r.hits = hits;
      if (combo) r.combo = true;

      const jueDuiLock = jueDuiDecide(def, w.type);
      const shellLock = jueDuiLock === 'block' ? 'miss' : shellDecide(def);
      let total = 0, landedHits = 0, dodgedHits = 0;
      for (let i = 0; i < hits; i++) {
        const rr = { dmg: 0, crit: r.crit, crit4: r.crit4 };
        applyDamage(att, def, raw, rr, { ignoreFakeDie: w.id === 7 || trueW(w, 'ignoreFakeDie') > 0, action: 'weapon', weaponType: w.type, jueDuiLock: jueDuiLock, shellLock: shellLock });
        total += rr.dmg;
        if (rr.dmg > 0) landedHits++;
        if (rr.dodge) dodgedHits++;
        // 「绝对防御触发了」这条标记必须独立于反弹伤害传播：投掷类被挡下时刻意不反弹
        if (rr.jueDui) r.jueDui = true;
        if (rr.reboundHurt) r.reboundHurt = (r.reboundHurt || 0) + rr.reboundHurt;
        if (rr.thornsDmg) r.thornsDmg = (r.thornsDmg || 0) + rr.thornsDmg;
        if (rr.shellAbsorb) r.shellAbsorb = (r.shellAbsorb || 0) + rr.shellAbsorb;
        if (rr.lifesteal) r.lifesteal = (r.lifesteal || 0) + rr.lifesteal;
        if (rr.guiJia) r.guiJia = rr.guiJia;
        if (rr.fakeDie) inheritFakeDie(r, rr);
        if (rr.deathSave) {
          r.deathSave = true; r.noteText = rr.noteText; r.noteSide = rr.noteSide;
          // 涅槃的属性加成标记也要一起带上来，否则界面上看不到「复活后变强」这条提示。
          if (rr.reviveStatMul) r.reviveStatMul = rr.reviveStatMul;

          if (rr.reviveTakenMul) r.reviveTakenMul = rr.reviveTakenMul;
        }
        if (rr.fakeDie || def.hp <= 0 || att.hp <= 0) break;
      }
      r.dmg = total;
      // 连击 / 三扔每一段都被先机预判 / 风影身法归零时，这一手整体算闪避：
      // 回放播闪避，并且不能反过来触发对方反击（只要有一段真的打中就不算）。
      if (!landedHits && dodgedHits) r.dodge = true;
      if (w.id === 3 && att.hp > 0) { att.swordDodge = Math.max(att.swordDodge, weaponEffect(w, 3, 3)); r.dodgeBuff = att.swordDodge; }

      const shellAntiDrop = r.guiJia > 0 && skill(def, 7) && def.silence <= 0
        ? clamp(Number(effect(def, 44)) || 0, 0, 100) / 100 : 0;
      const dropMul = 1 - shellAntiDrop;
      if (shellAntiDrop > 0) r.debuffCut = Math.round(shellAntiDrop * 100);
      let clubFirstTick = 0;
      if (def.hp > 0 && !r.fakeDie) {
        // `debuffStat` 是给战斗动画用的结构化字段（`debuffText` 是给人看的中文）：
        if (w.id === 5) { def.debuffs.agility = Math.max(def.debuffs.agility, weaponEffect(w, 10, 2) * dropMul); r.debuffText = '敏捷降低！'; r.debuffStat = 'agility'; }
        if (w.id === 6) { def.debuffs.speed = Math.max(def.debuffs.speed, weaponEffect(w, 10, 2) * dropMul); r.debuffText = '速度降低！'; r.debuffStat = 'speed'; }
        if (w.id === 8) { def.debuffs.power = Math.max(def.debuffs.power, weaponEffect(w, 10, 1) * dropMul); r.debuffText = '力量降低！'; r.debuffStat = 'power'; }
        // 被闪避 / 先机预判 / 风影身法归零的一手不算命中，狼牙棒 DOT 一起不挂；
        // 狼王例外：闪避仍挂 DOT，但没有本体伤害，不补首跳。
        if (w.id === 12 && !r.dodge && !r.firstDodge && !r.firstHitZero) {
          clubFirstTick = applyClubDot(def, w, r);
        } else if (wolfClubDodgeDot) {
          applyClubDot(def, w, r);
        }
        // 板砖眩晕固定 1 回合：双投连续触发不叠加，也不吃幻兽的负面延长。
        if (w.id === 13 && chance(weaponEffect(w, 10, 3, 3) + trueW(w, 'stun'))) {
          def.stun = Math.max(def.stun, 1);
          r.stunApplied = true;
        }
        if (w.id === 16 && chance(weaponEffect(w, 10, 4, 4) + trueW(w, 'silence'))) { def.silence = Math.max(def.silence, petDotRounds(def, 4)); r.silenceApplied = true; }
      }

      if (w.id === 14 && att.hp > 0 && total > 0) {
        const pct = weaponEffect(w, 10, 4) + trueW(w, 'lifesteal');
        const heal = Math.min(att.maxHp - att.hp, healOf(att, raw * pct / 100));
        att.hp += heal;
        r.lifesteal = (r.lifesteal || 0) + heal;
      }
      if (w.id === 17 && att.hp > 0) { const self = Math.round(att.hp * 0.1); att.hp -= self; r.selfBurn = self; tryDeathSave(att, r); }
      // 首跳并入棒击后若致死，同样能触发装死；新挂的流血等反手结束后再跳。
      const hpBeforeClubTick = def.hp;
      if (clubFirstTick > 0 && battleTryFakeDie(S, def, clubFirstTick, r, def.dot)) {
        clubFirstTick = Math.max(0, hpBeforeClubTick - 1);
      } else {
        maybeCounter(att, def, r, (w.type === '近战' && w.id !== 2) ? 'melee' : 'ranged');
        if (clubFirstTick > 0 && def.hp > 0) {
          def.hp -= clubFirstTick;
          tryDeathSave(def, r);
        } else {
          clubFirstTick = 0;
        }
      }
      if (clubFirstTick > 0) {
        r.dmg += clubFirstTick;
        r.clubFirstTick = clubFirstTick;
        r.clubHpBeforeTick = hpBeforeClubTick;
      }
      // 反击 / 反伤也可能在这一拍把对手打进装死，追加行动要按最终队列判断。
      followupBlocked = pendingImmediate.some((x) => x.reason === 'fakeDie' && x.actor === def);
      grantFreeTurn();
      pushRound(r);
      att.weaponBoostImmune = false;
      if (r.combo) {
        // 装死抢到下一手时不再补这一下（与双投同口径），否则装死等于白触发。
        if (followupBlocked || att.hp <= 0 || def.hp <= 0) r.comboCancelled = true;
        else queueImmediate({ actor: att, reason: 'combo', weapon: w });
      }
      if (r.actAgain && att.hp > 0 && def.hp > 0 && !followupBlocked && !pendingImmediate.some((x) => x.actor === att)) queueImmediate({ actor: att, reason: 'freeAction' });
      queueExtraThrow();
      return;
    }

    if (kind === 'skill') {
      const sid = forcedSkill ? forcedSkill
        : forceCosmos ? 14
        : (att.pattern
          ? nextPatternSkill(att, actives)                            // 固定循环：按技能表的轮转顺序出
          : pickSkill(att, actives));
      att.usedSkills[sid] = true;
      att.skillUseCount[sid] = skillUseCountOf(att, sid) + 1;
      att.turnSkills[sid] = true;
      att.lastSkillId = sid;

      if (att.pattern) att.skillCd[sid] = Number(RULES.skillCooldown) + 1;
      const lv = att.skills[sid];
      r.action = 'skill'; r.id = sid; r.level = lv;
      if (forcedSkill) r.repeatUse = true;
      const freeSkill = att.mods && att.mods.firstSkillFree && !att.usedFreeSkill;
      switch (sid) {
        case 8: {
          const raw = Math.round((R(15, 25) + 7 * (Math.min(lv, 10) - 1)) * (1 + effect(att, 33) / 100));
          // 色诱之术不占本次行动：命中/闪避都立即追加一次行动；不再给对手挂眩晕。
          // 脱装在色诱成功后下一回合生效，持续只按目标自己的行动回合扣减。
          r.actAgain = true;
          if (chance(dodgeChance(att, def))) { att.mustHitNext = false; markDodge(r, def); break; }
          applyDamage(att, def, raw, r, {});
          if (def.hp > 0 && !r.fakeDie && !r.dodge) {
            const stripPct = trueVal(8, lv) * (ONLINE_COMBAT ? 1 : 100);
            if (stripPct > 0 && chance(stripPct)) {
              const turns = petDotRounds(def, 4);
              if (def.stripTurns > 0) def.stripTurns = turns;
              else def.stripPending = turns;
              def.stripVersion = (Number(def.stripVersion) || 0) + 1;
              r.stripApplied = Math.round(stripPct);
              r.specialEffect = 1;          // 原版日志字段：中了脱装备特效
            }
          }
          break;
        }
        case 12: {
          const raw = Math.round((effPower(att) + effSpeed(att) * 0.5) * (1.2 + 0.15 * (Math.min(lv, 10) - 1)));
          // 真阶只加「多使用一次」的几率，不加伤害；第二下是再一次野球拳（forcedSkill 那一拍不再掷）。
          // 第二拳只结算 60%：隐藏平衡项，不改 gamedata 的技能说明与更新公告。
          const hitRaw = forcedSkill ? Math.round(raw * SECOND_FIST_SCALE) : raw;
          const doublePct = forcedSkill ? 0 : trueVal(12, lv);
          // 命中判定必须先于真化判定：非真化野球拳不额外消耗随机数；第一下被闪避也要补第二下。
          const dodged = chance(dodgeChance(att, def) * 0.7);
          if (dodged) { att.mustHitNext = false; markDodge(r, def); }
          else applyDamage(att, def, hitRaw, r, {});
          if (doublePct > 0 && att.hp > 0 && (dodged || def.hp > 0) && chance(doublePct)) {
            r.actAgain = true; r.doubleHit = true; r.repeatSkill = 12;
          }
          break;
        }
        case 14: {
          att.usedCosmos = true;
          const cosmosPct = ((Math.min(lv, 10) + trueVal(14, lv)) / 100) * heroBaseMul(att, lv);
          for (const [key, id] of [['power', 36], ['agility', 37], ['speed', 38]]) {
            att.buffFlat[key] = Math.max(1, att.baseStats[key] * cosmosPct) + effect(att, id);
          }
          r.buffUp = true; r.noDmg = true; r.actAgain = true;
          r.statBonus = { ...att.buffFlat };
          break;
        }
        case 15: {
          const raw = Math.round(def.hp * (35 + 2 * (Math.min(lv, 10) - 1)) / 100) + 7 + effect(att, 39) + trueVal(15, lv);
          if (chance(dodgeChance(att, def))) { att.mustHitNext = false; markDodge(r, def); break; }
          applyDamage(att, def, raw, r, { ignoreFakeDie: false });
          break;
        }
        case 17: {
          const healBase = (20 + 2 * (Math.min(lv, 10) - 1) + trueVal(17, lv)) * Math.max(1, effect(att, 40));
          const heal = Math.min(att.maxHp - att.hp, healOf(att, healBase * heroBaseMul(att, lv)));
          att.hp += heal;
          r.healSelf = heal; r.noDmg = true; r.actAgain = true;
          break;
        }
        case 18: {
          // 原版 `skillsArray` 18 号「吸铁大法」没有“必中”：这里必须先走 `dodgeChance`。
          const raw = Math.round((R(5, 20) + 4 * (Math.min(lv, 10) - 1)) * (1 + effect(att, 41) / 100));
          if (chance(dodgeChance(att, def))) { att.mustHitNext = false; markDodge(r, def); break; }

          applyDamage(att, def, raw, r, { ignoreFakeDie: true });
          const disarmPct = 10 + 4 * (Math.min(lv, 10) - 1) + trueVal(18, lv);
          if (chance(disarmPct)) {
            def.disarm = Math.max(def.disarm, petDotRounds(def, 4));
            r.disarmApplied = true;
            r.specialEffect = 1;          // 原版日志字段：中了缴械特效
          }
          break;
        }
        case 23: {
          const mult = LUCKY_MULTIPLIERS[R(0, 11)];
          const raw = (15 + 8 * (Math.min(lv, 10) - 1) + trueVal(23, lv) + Math.max(0, Number(effect(att, 48)) || 0)) * mult;
          r.multiple = mult;
          // 原版协议第 15 字段 `boomCount` = 这一拍分裂成几个球（`MainMovie.as:17983`
          r.boomCount = mult;
          applyDamage(att, def, raw, r, {});
          break;
        }
      }
      if (freeSkill) { att.usedFreeSkill = true; r.actAgain = true; }

      maybeCounter(att, def, r, 'skill');
      pushRound(r);
      const followupBlocked = pendingImmediate.some((x) => x.reason === 'fakeDie' && x.actor === def);
      const canFollow = att.hp > 0 && def.hp > 0 && !followupBlocked && !pendingImmediate.some((x) => x.actor === att);
      // 装死抢到下一手时第二下野球拳作废（与双投同口径），不能留到之后的回合再补。
      if (r.repeatSkill) {
        if (canFollow) queueImmediate({ actor: att, reason: 'skillAgain', skill: r.repeatSkill });
        else r.repeatCancelled = true;
      } else if (r.actAgain && canFollow) {
        queueImmediate({ actor: att, reason: 'freeAction' });
      }
      return;
    }

    r.action = 'common';
    const dodge = chance(dodgeChance(att, def));
    att.mustHitNext = false;
    if (dodge) { markDodge(r, def); maybeCounter(att, def, r, 'common'); pushRound(r); return; }
    let raw = Math.round(fistDamage(att, 0.9 + Math.random() * 0.2) * (1 + effect(att, 5) / 100));
    if (att.petNextCrit) {
      att.petNextCrit = false;
      raw = Math.round(raw * (2 + Math.random() + effect(att, 45) / 100 + effect(att, 1) / 100 + critDmgBonus(att)));
      r.crit = true; r.petCrit = true;
    } else if (chance(critChance(att))) {
      raw = Math.round(raw * (2 + effect(att, 45) / 100 + effect(att, 1) / 100 + critDmgBonus(att))); r.crit = true;
    }
    applyDamage(att, def, raw, r, {});
    maybeCounter(att, def, r, 'common');
    pushRound(r);
  }
  // 缴械 / 沉默按「行动」扣：额外行动（小宇宙、装死、双投、连击）也算一回合，与 `actions++` 同口径。
  // 脱装只按被脱装者自己的行动回合扣，不把对方回合或受击被动算进去。
  function battleTickRestrictions(S, actor) {
    if (actor.silence > 0) actor.silence--;
    if (actor.disarm > 0) actor.disarm--;
    if (actor.stripTurns > 0) actor.stripTurns--;
  }
  // 寒冰禁锢等命中后再落；闪避 / 先机预判 / 没出手都不算命中。
  function battleFreezeIfHit(S, att, def, from) {
    const { rounds } = S;
    if (!att.freezePending) return;
    att.freezePending = false;
    if (att.hp <= 0 || def.hp <= 0) return;
    const hits = rounds.slice(from).filter((r) => r && r.attacker === att.side &&
      (r.action === 'weapon' || r.action === 'skill' || r.action === 'common') &&
      r.noDmg !== true && !r.dodge && !r.firstDodge && !r.firstHitZero);
    if (!hits.length) return;
    def.stun = Math.max(def.stun, 1);
    const hit = hits[hits.length - 1];
    hit.stunApplied = true;
    hit.noteText = (hit.noteText ? hit.noteText + '·' : '') + '寒冰禁锢';
  }
  // 一拍的主行动（NPC / 玩家共用）；装死打断时由 resumeTurn 补这一半。
  function battleTakeMainAction(S, unit, foe, continuation) {
    const { rounds, npcMechTurnStart, npcMechAfter, npcAction, playerLikeAction, freezeIfHit } = S;
    const from = rounds.length;
    if (unit.npcType) {
      npcAction(unit, foe);
      npcMechAfter(unit, foe);
      freezeIfHit(unit, foe, from);
      return;
    }
    if (unit.mech.length) { unit.npcActs = (unit.npcActs || 0) + 1; npcMechTurnStart(unit, foe); }
    playerLikeAction(unit, foe, continuation);
    if (unit.mech.length) npcMechAfter(unit, foe);
    freezeIfHit(unit, foe, from);
    if (foe.mech.includes('trialErode') && unit.hp > 0) {
      const stacks = Math.min(RULES.erodeMax, foe.mechState.erode + 1);
      if (stacks > foe.mechState.erode) {
        foe.mechState.erode = stacks;
        unit.buffFlat.power -= Math.max(1, Math.round(unit.mechState.basePower * 0.03));
      }
    }
  }
  function battleTryTimeoutRevive(S) {
    const { A, B, practice, pushRound } = S;
    if (practice) return false;
    if (A.hp <= 0 || B.hp <= 0) return false;
    if (A.hp / A.maxHp >= B.hp / B.maxHp) return false;
    const saves = A.mods && Array.isArray(A.mods.deathSaves) ? A.mods.deathSaves : null;
    if (!saves || !saves.length) return false;

    const rr = { attacker: A.side, action: 'regen', isRound: 0, timeoutRevive: 1 };
    const before = A.hp;
    consumeDeathSave(A, saves.shift(), rr);
    rr.heal = Math.max(0, A.hp - before);
    pushRound(rr);
    return true;
  }

  // 开打：开局先手 / 直接赢落回合，然后跑 60 手主循环，最后按死亡或血量比例判胜。
  function battleRun(S) {
    const {
      A, B, rounds, pendingImmediate, practice, actionCap, startShell,
      pushRound, queueImmediate, petAssist, flushPetReactions,
      tickRestrictions, takeMainAction, tryTimeoutRevive,
    } = S;
    let actions = 0;
    let timedOut = false;
    let lastApActor = null, apRun = 0;

    // 持续伤害在单位自己行动前跳一次；`extra` 用于木桩这种永远不会轮到自己的目标。
    const tickDot = (unit, extra, field = 'dot') => {
      const effect = unit && unit[field];
      if (!effect) return false;
      const dotDmg = effect.pct ? Math.max(1, Math.round(unit.hp * effect.pct)) : effect.dmg;
      // 木桩生命最低为 1，不能被 DOT 打死（与 `practiceHurt` 同口径）。
      if (unit.practice) unit.hp = Math.max(1, unit.hp - dotDmg);
      else unit.hp -= dotDmg;
      const dotRound = { attacker: unit.side, action: 'dot', dmg: dotDmg, selfDot: true };
      if (field === 'petPoison') {
        dotRound.petPoison = true;
        dotRound.noteText = '绝命毒师';
        dotRound.noteSide = unit.side;
      }
      if (extra) dotRound.isRound = 0;
      tryDeathSave(unit, dotRound);
      pushRound(dotRound);
      if (--effect.rounds <= 0) unit[field] = null;
      return unit.hp <= 0;
    };

    // 开局先手 / E17 直接赢：在进入主循环前就落回合，回放第一拍能看到。
    if (A.mods && A.mods.openStrikePct && B.hp > 1) {
      const dmg = Math.max(1, Math.round(B.maxHp * Number(A.mods.openStrikePct)));
      B.hp = Math.max(1, B.hp - dmg);
      pushRound({ attacker: 0, action: 'dot', dmg, noteText: '先手制敌' });
    }


    if (A.mods && A.mods.openKill && B.hp > 0) {
      const dmg = Math.max(1, Math.round(B.hp));
      const saves = (B.mods && Array.isArray(B.mods.deathSaves)) ? B.mods.deathSaves : [];
      const bossLife = saves.findIndex((sv) => sv && sv.bossLife);
      B.hp = 0;
      // E17 是「直接赢」，不是一次普通伤害：敌方护盾也一并作废，否则 HUD 会留下
      B.shell = 0;
      B.shellCharges = 0;
      const rr = { attacker: 0, action: 'dot', dmg: dmg, noteText: '假如我直接赢', noteSide: 0 };
      if (bossLife >= 0) consumeDeathSave(B, saves.splice(bossLife, 1)[0], rr);
      if (B.hp <= 0 && !godSave(B)) { A.shell = 0; A.shellCharges = 0; }
      pushRound(rr);
    }


    // 装死协战可能再把对方打进装死；新先手先结算，当前主行动留作续段。
    const deferForFakeDie = (actor, def, followup) => {
      if (!pendingImmediate.some((x) => x.reason === 'fakeDie' && x.actor === def)) return false;
      flushPetReactions(def, actor, pushRound);
      if (A.hp <= 0 && godSave(A)) A.hp = 1;
      if (B.hp <= 0 && godSave(B)) B.hp = 1;
      if (A.hp > 0 && B.hp > 0) {
        const resume = followup && followup.reason === 'doubleThrow' ? followup : null;
        queueImmediate({ actor, reason: 'resumeTurn', resume });
      }
      return true;
    };
    while (A.hp > 0 && B.hp > 0) {
      while (pendingImmediate.length && pendingImmediate[0].actor.hp <= 0) pendingImmediate.shift();
      // 一个窗口 = 60 手。窗口打满、双方都没死时不再补发任何追加行动或反应
      // （装死 / 补完主行动 / 双投 / 幻兽协战都不能越过上限），只有涅槃复活能开下一轮窗口；
      // 否则直接按此时双方剩余血量比例结算。
      if (actions >= actionCap) {
        if (A.hp <= 0 || B.hp <= 0) break;
        if (!tryTimeoutRevive()) { timedOut = true; break; }
        actions = 0;
      }
      const followup = pendingImmediate.shift() || null;
      // 装死只给先手、不给行动点：这一手消耗 100 行动条，不足部分留作负债继续恢复。
      if (followup && followup.reason === 'fakeDie') followup.actor.ap -= 100;
      const resumeTurn = !!(followup && followup.reason === 'resumeTurn');
      let actor = followup && followup.actor;
      if (!actor) {

        if (practice) {
          actor = practice === A ? B : A;
        } else {
          if (A.ap < 100 && B.ap < 100) {
            const elapsed = Math.min((100 - A.ap) / apRateOf(A), (100 - B.ap) / apRateOf(B));
            A.ap += elapsed * apRateOf(A); B.ap += elapsed * apRateOf(B);
          }
          let pick = A.ap >= B.ap ? A : B;

          if (pick === lastApActor && apRun >= RULES.maxConsecutiveActions) {
            const other = pick === A ? B : A;
            const gap = Math.max(0, 100 - other.ap);
            if (gap > 0) {
              const elapsed = gap / apRateOf(other);
              other.ap += elapsed * apRateOf(other);
              pick.ap += elapsed * apRateOf(pick);
            }
            other.ap = Math.max(other.ap, 100);
            if (pick.ap >= 100) pick.ap = 99;
            pick = other;
          }
          actor = pick;
          actor.ap -= 100;
          if (actor === lastApActor) apRun++;
          else { lastApActor = actor; apRun = 1; }
        }
      }
      const def = actor === A ? B : A;
      // 色诱脱装在成功后的下一回合生效，不再等目标自己行动；持续仍只按目标行动扣。
      for (const c of [A, B]) {
        if (c.stripPending > 0) {
          c.stripTurns = c.stripPending;
          c.stripPending = 0;
          c.stripVersion = (Number(c.stripVersion) || 0) + 1;
        }
      }
      if (resumeTurn) {
        takeMainAction(actor, def, followup.resume || followup);
        if (A.hp <= 0 && godSave(A)) A.hp = 1;
        if (B.hp <= 0 && godSave(B)) B.hp = 1;
        continue;
      }
      actions++;
      actor.turnId = Number(actor.turnId || 0) + 1;
      actor.acts = Number(actor.acts || 0) + 1;
      actor.turnSkills = {};
      for (const cdId of Object.keys(actor.skillCd || {})) if (actor.skillCd[cdId] > 0) actor.skillCd[cdId]--;

      // 练功木桩永远不会轮到自己的回合，DOT 改在玩家每次正常行动前补跳一次。
      if (practice && practice === def && !followup) {
        tickDot(def, true);
        tickDot(def, true, 'petPoison');
      }

      if (def.practice && def.hp < def.maxHp) {
        const heal = Math.max(0, def.maxHp - def.hp);
        def.hp = def.maxHp;
        def.practiceHealPending = (Number(def.practiceHealPending) || 0) + heal;
      }

      flushPetReactions(A, B, pushRound);
      flushPetReactions(B, A, pushRound);
      if (A.hp <= 0 || B.hp <= 0) break;

      applyRoundAuras(actor, def, pushRound);

      const drainPct = Math.max(0, Number(actor.mods && actor.mods.enemyHpDrainPct) || 0);
      if (drainPct > 0 && def.hp > 0) {
        const drainDmg = Math.max(1, Math.round(def.hp * Math.min(1, drainPct)));
        def.hp = Math.max(0, def.hp - drainDmg);
        const drainRound = { attacker: actor.side, action: 'dot', dmg: drainDmg,
          noteText: (actor.mods && actor.mods.enemyHpDrainNote) || '血蚀' };
        tryDeathSave(def, drainRound);
        pushRound(drainRound);
        if (def.hp <= 0) { if (godSave(def)) def.hp = 1; else break; }
      }
      const regenPct = (actor.mech.includes('regen') ? 0.03 : 0) + (actor.mods && Number(actor.mods.regenPct) || 0);

      const lrPct = (actor.mods && Number(actor.mods.lowHpRegenPct) || 0);
      if (lrPct > 0 && actor.hp > 0) {
        const gate = Number(actor.mods.lowHpRegenAt) || 0.5;
        if (actor.hp <= actor.maxHp * gate) {
          const ceil = Math.max(1, Math.round(actor.maxHp * gate));
          const room = Math.max(0, Math.min(actor.maxHp, ceil) - actor.hp);
          if (room > 0) {
            const heal = Math.min(room, healOf(actor, Math.max(1, Math.round(actor.maxHp * lrPct))));
            if (heal > 0) {
              actor.hp = Math.min(actor.maxHp, actor.hp + heal);
              pushRound({ attacker: actor.side, action: 'regen', heal: heal, lowHpRegen: true,
                noteText: '浴血重生', noteSide: actor.side });
              if (B.hp <= 0 || A.hp <= 0) break;
            }
          }
        }
      }
      if (regenPct > 0 && actor.hp > 0 && actor.hp < actor.maxHp) {
        const heal = Math.min(actor.maxHp - actor.hp, healOf(actor, Math.max(1, Math.round(actor.maxHp * regenPct))));
        actor.hp += heal;
        pushRound({ attacker: actor.side, action: 'regen', heal, noteText: actor.mech.includes('regen') ? '百草回春' : '回复' });
        if (B.hp <= 0 || A.hp <= 0) break;
      }
      if (!(followup && followup.deferredDot === actor.dot) && tickDot(actor)) break;
      if (tickDot(actor, true, 'petPoison')) break;
      if (actor.restNext) { actor.restNext = false; pushRound({ attacker: actor.side, action: 'rest' }); tickRestrictions(actor); continue; }
      if (actor.stun > 0) { actor.stun--; pushRound({ attacker: actor.side, action: 'stunned' }); tickRestrictions(actor); continue; }


      if (deferForFakeDie(actor, def, followup)) {
        tickRestrictions(actor);
        continue;
      }
      if (petAssist(actor, def, pushRound)) {
        if (A.hp <= 0 || B.hp <= 0) {
          if (A.hp <= 0 && godSave(A)) A.hp = 1;
          if (B.hp <= 0 && godSave(B)) B.hp = 1;
          if (A.hp <= 0 || B.hp <= 0) break;
        }
        // 幻兽协战把对手打进装死：先让装死方行动，这一拍的主行动等它打完再补，
        // 否则 1 血的目标在「立即行动」之前就被主行动补刀，装死等于白触发。
        if (deferForFakeDie(actor, def, followup)) {
          tickRestrictions(actor);
          continue;
        }
      }

      takeMainAction(actor, def, followup);
      tickRestrictions(actor);
      if (A.hp <= 0 && godSave(A)) A.hp = 1;
      if (B.hp <= 0 && godSave(B)) B.hp = 1;
    }

    // 超时结算必须止步于第 60 手结束时的血量；只有正常分出胜负时才补发挂起的幻兽协战。
    if (!timedOut) {
      flushPetReactions(A, B, pushRound);
      flushPetReactions(B, A, pushRound);
    }

    let winner;
    if (A.hp <= 0 && B.hp <= 0) winner = 0;
    else if (B.hp <= 0) winner = 0;
    else if (A.hp <= 0) winner = 1;
    // 超时按血量比例（前面已经把玩家侧能用的涅槃加时窗口打完，这里才是最终判负）。
    else winner = A.hp / A.maxHp >= B.hp / B.maxHp ? 0 : 1;

    return { rounds, winner, maxHp: [A.maxHp, B.maxHp], startShell: startShell, names: [A.name, B.name] };
  }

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

  window.Sim = {
    simulate, rules: RULES,
    // 幻兽技能数值 / 触发几率的唯一出口（State 的牧场详情也读 GData 同一份）。
    petSkillValueOf: petValue, petSkillTriggerOf: petTrigger,
// 供 tools/test-combat-rules.cjs 直接校验出手权重（不用统计近似）
    actionWeights: { skill: skillWeight, weapon: weaponWeight },
    // 三个「有效属性」的唯一出口（供测试/调参直接核对：终乘类加成到底乘在哪一层）。
    effStatsOf: (c) => ({ power: effPower(c), agility: effAgility(c), speed: effSpeed(c) }),
    // 行动条速率（速度经 speedExp 压缩后的实际攒条速度），调平衡时按它核对出手比。
    actionRateOf: (c) => apRateOf(c),

    _applyRoundAuras: applyRoundAuras,
    repeatRateOf, skillUseCountOf,

    kindWeights,

    coreReduceOf, coreMaxStacks,

    jueDuiChanceOf, jueDuiMaxUsesOf, shellChanceOf, shellTailChanceOf, passiveSkillBoost,

    dmgReduce,
    // 敏捷减伤的唯一出口（面板 / 测试直接读，避免复制公式）。
    agilityDROf: (c) => agilityDR(c),
    // 闪避率的唯一出口（同样供测试/调参直接核对，不用统计近似）。
    dodgeChanceOf: (att, def) => dodgeChance(att, def),
    // 暴击率 / 暴击伤害的唯一出口（供测试直接核对 70% 上限与 1:1 溢出转化）。
    critChanceOf: (att) => critChance(att),
    critChanceVs: critChanceAgainst,
    critDmgBonusOf: (att) => critDmgBonus(att),
    critCap: RULES.critCap,

    lowHpTakenDamage,
    defenseCaps: { again: BOOSTED_AGAIN_CAP, first: BOOSTED_FIRST_CAP },
  };
})();
