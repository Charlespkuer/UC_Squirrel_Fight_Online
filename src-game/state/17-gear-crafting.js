  const GEAR_COST_BY_QUALITY = Object.freeze([30, 40, 50, 60, 200, 1000]);
  // 联机融合价单独一档：普通/优秀/杰出/卓越/传说/黑色。
  const ONLINE_FUSION_COST_BY_QUALITY = Object.freeze([30, 40, 50, 100, 200, 200]);
  const gearCostOf = (quality) => GEAR_COST_BY_QUALITY[
    Math.max(0, Math.min(GEAR_COST_BY_QUALITY.length - 1, integer(quality, 0)))] || GEAR_COST_BY_QUALITY[0];
  // 融合一次的费用 —— 唯一真值。页面（原版融合页 / DOM 融合页）必须读它；
  // 联机 30/40/50/100/200/200，单机沿用 GEAR_COST_BY_QUALITY。
  function fusionCostOf(quality) {
    const table = ONLINE_RULES ? ONLINE_FUSION_COST_BY_QUALITY : GEAR_COST_BY_QUALITY;
    return table[Math.max(0, Math.min(table.length - 1, integer(quality, 0)))] || table[0];
  }

  function finishGearComposition(propId, id, quality, cost) {
    const gear = insertGear(id, randomExtForQuality(quality));
    if (!gear) return { ok: false, msg: '合成失败：装备数据异常，材料未消耗' };
    S.props[propId] -= 10;
    if (S.props[propId] <= 0) delete S.props[propId];
    S.goldPoint -= cost;
    bumpDaily('merge', 1, true);
    save();
    return { ok: true, gear };
  }

  function composeGear(propId) {
    propId = Number(propId);
    if (S.gears.length >= gearCapacity()) return { ok: false, msg: '装备已满（' + S.gears.length + '/' + gearCapacity() + '），先卖掉或融合几件' };
    const blackSet = (typeof GData !== 'undefined' && GData.BLACK_SHARD_SET) ? Number(GData.BLACK_SHARD_SET[propId]) : 0;
    if (blackSet) {
      if (!blackGearEnabled()) return { ok: false, msg: '现代界面没有黑装内容' };
      if ((S.props[propId] || 0) < 10) return { ok: false, msg: '碎片不足10个！' };
      const cost = gearCostOf(5);
      if (S.goldPoint < cost) return { ok: false, msg: '金松果不足' + cost + '！' };
      const ids = gearIdsForSet(blackSet);
      if (ids.length !== 4) return { ok: false, msg: '黑装数据不完整' };

      const typeOf = (id) => Number((gearMap.getValue(id) || {}).type);
      const owned = new Set((S.gears || []).filter((g) => ids.includes(Number(g.id))).map((g) => typeOf(g.id)));
      let gid = ids[Math.floor(Math.random() * ids.length)];
      if (owned.size < 4) {
        for (let tries = 0; tries < 2 && owned.has(typeOf(gid)); tries++) {
          gid = ids[Math.floor(Math.random() * ids.length)];
        }
        if (owned.has(typeOf(gid))) {
          const missing = ids.filter((id) => !owned.has(typeOf(id)));
          if (missing.length) gid = missing[Math.floor(Math.random() * missing.length)];
        }
      }
      return finishGearComposition(propId, gid, 5, cost);
    }
    if (![24, 25, 26].includes(propId)) return { ok: false, msg: '请选择装备碎片' };
    if ((S.props[propId] || 0) < 10) return { ok: false, msg: '碎片不足10个！' };
    const quality = { 24: 0, 25: 1, 26: 2 }[propId];
    const cost = gearCostOf(quality);
    if (S.goldPoint < cost) return { ok: false, msg: '金松果不足' + cost + '！' };
    const candidates = [];
    gearSetMap.each((k, v) => { if (parseInt(v.quality) === quality) candidates.push(parseInt(v.id)); });
    if (!candidates.length) return { ok: false, msg: '装备数据异常，请稍后再试' };
    const setId = candidates[Math.floor(Math.random() * candidates.length)];
    const gearsOfSet = gearIdsForSet(setId);
    if (!gearsOfSet.length) return { ok: false, msg: '装备数据异常，请稍后再试' };
    const gid = gearsOfSet[Math.floor(Math.random() * gearsOfSet.length)];
    return finishGearComposition(propId, gid, quality, cost);
  }
