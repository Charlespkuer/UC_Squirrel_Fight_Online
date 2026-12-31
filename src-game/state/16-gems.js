  function gemLevel(id) { id = Number(id); return id >= 101 && id <= 107 ? id - 100 : 0; }

  function gemPercent(lv) { lv = integer(lv, 0, 0); return lv > 0 ? 5 * (lv * lv - lv + 2) : 0; }
  function gemAffixTotal(lv) { lv = integer(lv, 0, 0); return lv > 0 ? GEM_AFFIX_TOTALS[Math.min(7, lv) - 1] : 0; }
  // 原版镶嵌结果随机：总档逐个掷到某条词条上，单条到 12 档后不再接；
  // 抓包实证 5 级 8+8+1 / 8+2+7 = 17，7 级 11+11+8 = 30。
  function rollGemAffixUnits(lv, count) {
    count = Math.max(0, Math.min(3, integer(count, 0, 0)));
    const units = new Array(count).fill(0);
    let left = gemAffixTotal(lv);
    while (left > 0) {
      const open = [];
      for (let i = 0; i < count; i++) if (units[i] < GEM_AFFIX_CAP) open.push(i);
      if (!open.length) break;
      units[open[Math.floor(Math.random() * open.length)]] += 1;
      left -= 1;
    }
    return units;
  }
  // 旧档没有 units：按总档平均分（7 级 3 条 = 10/10/10），保证读档后总量仍是原版。
  function evenGemAffixUnits(lv, count) {
    count = Math.max(0, Math.min(3, integer(count, 0, 0)));
    const units = new Array(count).fill(0);
    if (!count) return units;
    let left = gemAffixTotal(lv);
    for (let i = 0; left > 0 && i < 1024; i++) {
      const slot = i % count;
      if (units[slot] < GEM_AFFIX_CAP) { units[slot] += 1; left -= 1; }
    }
    return units;
  }
  function normalizeGemUnits(units, ext, lv) {
    const count = Math.max(0, Math.min(3, Array.isArray(ext) ? ext.length : 0));
    if (!count) return [];
    const total = gemAffixTotal(lv);
    if (Array.isArray(units) && units.length === count) {
      const clean = units.map((u) => integer(u, 0, 0));
      if (clean.every((u) => u <= GEM_AFFIX_CAP) && clean.reduce((a, b) => a + b, 0) <= total) return clean;
    }
    return evenGemAffixUnits(lv, count);
  }
  function gemUnitsForGear(gear) {
    const lv = gemLevel(gear && gear.gem && gear.gem.id);
    return normalizeGemUnits(gear && gear.gem && gear.gem.units, normalizeExt(gear && gear.ext), lv);
  }

  function attachmentValue(id, star, units) {
    const def = attachmentMap.getValue(Number(id));
    if (!def) return { base: 0, extra: 0, total: 0 };
    const abilities = String(def.ability || '').split(',').map(Number);
    const extras = String(def.extra || '').split(',').map(Number);
    const starIdx = Math.max(0, Math.min(abilities.length - 1, (Number(star) || 1) - 1));
    const base = Number(abilities[starIdx]) || 0;
    const unitIdx = (Number(units) || 0) - 1;
    const extra = unitIdx >= 0 && unitIdx < extras.length ? (Number(extras[unitIdx]) || 0) : 0;
    return { base, extra, total: base + extra };
  }

  const gemMergeRate = (lv) => Math.pow(0.88, Math.max(1, Math.min(6, integer(lv, 1, 1))));

  function rollGemDrop(chancePct) {
    if (S.level < 45 || Math.random() * 100 >= chancePct) return null;
    const id = Math.random() < 0.25 ? 102 : 101;
    S.props[id] = (S.props[id] || 0) + 1;
    return { id, name: propMap.getValue(id).name };
  }

  function mergeGems(id) {
    id = Number(id);
    const lv = gemLevel(id);
    if (!lv) return { ok: false, msg: '请选择宝石' };
    if (lv >= 7) return { ok: false, msg: '七级宝石已是最高等级' };
    if ((S.props[id] || 0) < 3) return { ok: false, msg: '需要 3 个同级宝石' };
    if (S.goldPoint < 10) return { ok: false, msg: '金松果不足 10 个' };
    S.props[id] -= 3; S.goldPoint -= 10;
    bumpDaily('gem', 1, true);
    if (Math.random() < gemMergeRate(lv)) {
      S.props[id + 1] = (S.props[id + 1] || 0) + 1;
      save();
      return { ok: true, success: true, msg: '合成成功：' + propMap.getValue(id + 1).name + ' ×1' };
    }
    S.props[id] += 2;
    if (Math.random() < 0.5) {
      if (lv > 1) S.props[id - 1] = (S.props[id - 1] || 0) + 1;
      save();
      return { ok: true, success: false, msg: lv > 1 ? '合成失败！一颗宝石降为 ' + propMap.getValue(id - 1).name : '合成失败！一颗宝石碎裂了' };
    }
    S.props[id] += 1;
    save();
    return { ok: true, success: false, msg: '合成失败，宝石没有变化' };
  }

  const GEM_SOCKET_COST = 0;
  const GEM_UNSOCKET_COST = 5;
  function socketGem(gearKey, gemId) {
    const g = S.gears.find((x) => x.key === gearKey);
    if (!g) return { ok: false, msg: '装备不存在' };
    if (!canSocketGem(g)) return { ok: false, msg: '只有橙色（传说）或黑色装备可以镶嵌宝石' };
    if (g.gem) return { ok: false, msg: '每件装备最多镶嵌 1 颗宝石，请先卸下原有宝石' };
    const lv = gemLevel(gemId);
    if (!lv || !(S.props[gemId] > 0)) return { ok: false, msg: '没有该宝石' };
    S.props[gemId]--;
    const ext = normalizeExt(g.ext);
    const units = rollGemAffixUnits(lv, ext.length);
    g.gem = { id: Number(gemId), units };
    const first = ext[0];
    const firstDef = first ? attachmentMap.getValue(first.id) : null;
    const firstVal = first ? attachmentValue(first.id, first.level, units[0] || 0) : null;
    const sample = firstDef && firstVal ? '，' + firstDef.name.replace('N', String(firstVal.total)) : '';
    const total = gemAffixTotal(lv), applied = units.reduce((a, b) => a + b, 0);
    const detail = !units.length ? '该装备没有附加属性，档数无法分配'
      : (applied === total ? units.join('/') : '本件可分 ' + applied + ' 档：' + units.join('/') + '；总 ' + total + ' 档');
    save();
    return { ok: true, msg: propMap.getValue(gemId).name + ' 镶嵌成功（免费）：主属性 +' + gemPercent(lv) + '%，附加属性 +' + applied + ' 档（' + detail + '）' + sample };
  }
  function unsocketGem(gearKey) {
    const g = S.gears.find((x) => x.key === gearKey);
    if (!g || !g.gem) return { ok: false, msg: '该装备没有镶嵌宝石' };
    if (S.goldPoint < GEM_UNSOCKET_COST) return { ok: false, msg: '卸下需要 ' + GEM_UNSOCKET_COST + ' 金松果' };
    S.goldPoint -= GEM_UNSOCKET_COST;
    S.props[g.gem.id] = (S.props[g.gem.id] || 0) + 1;
    delete g.gem;
    save();
    return { ok: true, msg: '已卸下宝石（−' + GEM_UNSOCKET_COST + ' 金松果），宝石放回背包' };
  }
