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
