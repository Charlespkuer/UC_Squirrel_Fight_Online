  function gearPart(id) {
    const def = gearMap.getValue(id);
    return def ? Number(def.type) : -1;
  }

  function gearPartQuality(id) {
    const def = gearMap.getValue(id);
    const set = def ? gearSetMap.getValue(parseInt(def.setId)) : null;
    return set ? parseInt(set.quality) : -1;
  }

  // gamedata 注册完所有装备后再建索引，保留字典顺序以兼容固定种子的抽取。
  let gearIndex;
  function indexedGears() {
    if (gearIndex) return gearIndex;
    const bySet = new Map(), bySlot = new Map();
    gearMap.each((_, row) => {
      const id = Number(row.id), setId = Number(row.setId);
      const slot = Number(row.type) + ':' + gearPartQuality(id);
      if (!bySet.has(setId)) bySet.set(setId, []);
      if (!bySlot.has(slot)) bySlot.set(slot, []);
      bySet.get(setId).push(id);
      bySlot.get(slot).push(id);
    });
    gearIndex = { bySet, bySlot };
    return gearIndex;
  }
  function gearIdsForSet(setId) {
    return indexedGears().bySet.get(setId) || [];
  }
  function gearIdsOf(part, quality, allow) {
    const ids = indexedGears().bySlot.get(Number(part) + ':' + Number(quality)) || [];
    return typeof allow === 'function' ? ids.filter((id) => allow(id)) : ids.slice();
  }
  function gearName(id) { const d = gearMap.getValue(id); return d ? d.name : ''; }
  function gearSetOf(id) { const d = gearMap.getValue(id); return d ? parseInt(d.setId) : -1; }

  const GEAR_PART_SUFFIX = /(头巾|头饰|头盔|护额|手套|拳套|拳甲|服|铠甲|衣服|鞋|短靴)$/;
  function gearSetFamily(id) {
    const d = gearMap.getValue(id);
    return d ? String(d.name).replace(GEAR_PART_SUFFIX, '') : '';
  }
