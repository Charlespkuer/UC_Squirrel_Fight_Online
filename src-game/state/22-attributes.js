  function permanentStatTotal(source) {
    const s = object(source) ? source : S;
    if (!s) return 0;
    const num = (v) => Math.max(0, Number(v) || 0);
    return num(s.power) + num(s.agility) + num(s.speed) + num(s.maxHp) / 5;
  }
  // 还差多少才到 651 硬上限（离线版；联机版不再设硬上限，返回 Infinity）。
  function statCapRoom(source) {
    if (ONLINE) return Infinity;
    return Math.max(0, STAT_HARD_CAP - permanentStatTotal(source));
  }
  // 把离线版永久属性点收口到 651；联机版只做非负/整数清洗，不设总上限。所有写盘与读档路径都必须经过这里：
  // 只要保存或重载就会被拉回上限。返回本次被收掉的点数。
  function clampPermanentStats(source) {
    const s = object(source) ? source : S;
    if (!s) return 0;
    let power = Math.max(1, integer(s.power, 1, 1));
    let agility = Math.max(1, integer(s.agility, 1, 1));
    let speed = Math.max(1, integer(s.speed, 1, 1));
    let hp = Math.max(5, integer(s.maxHp, 5, 5));
    // 生命按 5 点一格收口；旧档/调试写入的零头不参与上限计算。
    let hpPoints = Math.floor(hp / 5);

    if (ONLINE) {
      s.power = power; s.agility = agility; s.speed = speed; s.maxHp = hpPoints * 5;
      if (Number(s.hp) > s.maxHp) s.hp = s.maxHp;
      return 0;
    }
    const used = () => power + agility + speed + hpPoints;
    let excess = used() - STAT_HARD_CAP;
    let removed = 0;
    let guard = 0;
    while (excess > 0 && guard++ < 4096) {
      const pools = [
        { key: 'power', get: () => power, set: (v) => { power = v; } },
        { key: 'agility', get: () => agility, set: (v) => { agility = v; } },
        { key: 'speed', get: () => speed, set: (v) => { speed = v; } },
        { key: 'hp', get: () => hpPoints, set: (v) => { hpPoints = v; } },
      ].sort((a, b) => b.get() - a.get());
      let progressed = false;
      for (const pool of pools) {
        const take = Math.min(excess, Math.max(0, pool.get() - 1));
        if (take <= 0) continue;
        pool.set(pool.get() - take);
        excess -= take;
        removed += take;
        progressed = true;
        if (excess <= 0) break;
      }
      if (!progressed) break;
    }
    s.power = power; s.agility = agility; s.speed = speed; s.maxHp = hpPoints * 5;
    if (Number(s.hp) > s.maxHp) s.hp = s.maxHp;
    return removed;
  }
  function totalStats(opts) {
    opts = opts || {};

    clampPermanentStats();
    let power = S.power, agility = S.agility, speed = S.speed, hp = S.maxHp;
    for (const g of S.gears) {
      if (!g.used) continue;
      if (!blackGearEnabled() && isBlackGearId(g.id)) continue;
      const gi = gearInst(g.id, g.ext, g.attr);
      if (!gi || S.level < gi.useLevel) continue;
      let val = gi.abilityVal;
      if (g.gem) val = Math.round(val * (1 + gemPercent(gemLevel(g.gem.id)) / 100));
      if (gi.type === 0) agility += val;
      else if (gi.type === 1) power += val;
      else if (gi.type === 2) hp += val;
      else speed += val;
    }

    const sk = mySkills();
    const has = (id) => sk.find((x) => x.id === id);
    const effects = equipmentEffects();
    let t;
    if ((t = has(1))) power += GData.passiveBonus(1, t.level) * (1 + (effects[27] || 0) / 100);
    if ((t = has(2))) agility += GData.passiveBonus(2, t.level) * (1 + (effects[28] || 0) / 100);
    if ((t = has(3))) speed += GData.passiveBonus(3, t.level) * (1 + (effects[29] || 0) / 100);
    if ((t = has(4))) hp += GData.passiveBonus(4, t.level) * (1 + (effects[30] || 0) / 100);
    if (opts.useProps !== false) {
      const st = S.propsStates || {};
      if (st[3] > 0) power += Math.max(Math.floor(power * 0.2), 5);
      if (st[4] > 0) agility += Math.max(Math.floor(agility * 0.2), 5);
      if (st[5] > 0) speed += Math.max(Math.floor(speed * 0.2), 5);
      if (st[41] > 0) power += Math.max(Math.floor(power * 0.4), 10);
      if (st[42] > 0) agility += Math.max(Math.floor(agility * 0.4), 10);
      if (st[43] > 0) speed += Math.max(Math.floor(speed * 0.4), 10);
    }
    return { power: Math.round(power), agility: Math.round(agility), speed: Math.round(speed), hp: Math.round(hp) };
  }
