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
