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
