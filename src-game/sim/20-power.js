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
