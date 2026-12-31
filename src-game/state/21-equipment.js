  function autoEnergyPotion(need) {
    const s = state();
    const deficit = Math.max(0, (Number(need) || 0) - s.energy);
    if (!deficit) return { ok: true, used: 0 };
    const order = deficit <= 10 ? [1, 2] : [2, 1];
    for (const id of order) {
      if (!(s.props[id] > 0)) continue;
      const res = useProp(id);
      if (res && res.ok) return { ok: true, used: id, msg: res.msg };
    }
    return { ok: false, msg: '体力不足，也没有体力药剂。' };
  }
  function randomExt(n, maxLevel, exclude) {
    maxLevel = Math.max(1, Math.min(3, Number(maxLevel) || 3));
    const ext = [];
    const used = new Set((exclude ? [...exclude] : []).map(Number));
    const ids = attachmentMap.keys.map(Number).filter((id) => Number.isFinite(id) && !used.has(id));
    for (let i = 0; i < n && ids.length; i++) {
      const aid = ids.splice(Math.floor(Math.random() * ids.length), 1)[0];
      ext.push({ id: aid, level: 1 + Math.floor(Math.random() * maxLevel) });
    }
    return ext;
  }

  function extText(ext, units) {
    const list = normalizeExt(ext);
    return list.map((e, i) => {
      const id = LEGACY_EXT_ID[Number(e.id)] || e.id;
      const a = attachmentMap.getValue(id);
      if (!a) return '';
      const unit = Array.isArray(units) ? (units[i] || 0) : units;
      const v = attachmentValue(id, e.level, unit);
      return a.name.replace('N', String(v.total));
    }).filter(Boolean);
  }

  function extTextForGear(gear, detail) {
    const list = normalizeExt(gear && gear.ext);
    const units = gemUnitsForGear(gear);
    return list.map((e, i) => {
      const id = LEGACY_EXT_ID[Number(e.id)] || e.id;
      const a = attachmentMap.getValue(id);
      if (!a) return '';
      const v = attachmentValue(id, e.level, units[i] || 0);
      return a.name.replace('N', String(v.total)) + (detail && v.extra > 0 ? '（基础' + v.base + '+增幅' + v.extra + '）' : '');
    }).filter(Boolean);
  }

  // 与 extText 一一对应：没有增幅也返回空串占位，状态页两列才不会错行。
  function extExtraText(ext, units) {
    const list = normalizeExt(ext);
    const listUnits = Array.isArray(units) ? units : [];
    return list.map((e, i) => {
      const id = LEGACY_EXT_ID[Number(e.id)] || e.id;
      const a = attachmentMap.getValue(id);
      if (!a) return '';
      const v = attachmentValue(id, e.level, listUnits[i] || 0);
      if (!v.extra) return '';
      const name = String(a.name || '');
      const sign = name.indexOf('-N%') >= 0 ? '-' : '+';
      const unit = name.indexOf('N点') >= 0 ? '点' : name.indexOf('N倍') >= 0 ? '倍' : '%';
      return sign + v.extra + unit;
    });
  }
  function extExtraTextForGear(gear) {
    return extExtraText(gear && gear.ext, gemUnitsForGear(gear));
  }
  function addGear(id, ext, attr) {
    if (!S || S.gears.length >= gearCapacity()) return null;
    const gear = insertGear(id, ext, attr);
    if (gear) save();
    return gear;
  }

  // 由外层检查背包容量，融合时允许替换材料，扣账与发放完成后统一保存。
  function insertGear(id, ext, attr) {
    if (!blackGearEnabled() && isBlackGearId(id)) return null;
    const rolled = attr == null ? rollGearAttr(id) : (integer(attr, 0, 0) || rollGearAttr(id));
    const info = gearInst(id, ext, rolled);
    if (!info) return null;
    let key;
    do { key = 'g' + Date.now() + '_' + (gearKeySeq++); } while (S.gears.some((g) => g.key === key));
    S.gears.push({ id: info.id, used: false, key, ext: info.ext, attr: rolled });
    return Object.assign(info, { key, used: false, attr: rolled });
  }
  // 5 级更换装备教程的随机白装：只从 5 级可穿的白色装备里抽一件。
  // 必须落存档（`starterGearGiven`）：不然每次重开游戏第一次进换装页都会再送一件。
  function grantStarterGear() {
    if (!S || S.starterGearGiven === true || (ONLINE_RULES && Number(S.level) < 5)) return null;
    if (S.gears.length >= gearCapacity()) return null;
    const ids = [];
    gearMap.each((k, v) => {
      const id = parseInt(k, 10);
      const gi = gearInst(id);
      if (gi && Number(gi.quality) === 0 && Number(gi.useLevel) <= 5) ids.push(id);
    });
    if (!ids.length) return null;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const gear = insertGear(id, randomExtForQuality(0));
    if (!gear) return null;
    S.starterGearGiven = true;
    save();
    return gear;
  }

  function setTutorialStep(step) {
    const value = Number(step);
    if (!S || !Number.isInteger(value) || !((value >= 1 && value <= 26) || value === 99)) return false;
    S.tutorial = Object.assign({}, object(S.tutorial) ? S.tutorial : {}, { step: value });
    save();
    return true;
  }

  function equipmentEffects() {
    const effects = {};
    for (const gear of S.gears) {
      if (!gear.used) continue;
      if (!blackGearEnabled() && isBlackGearId(gear.id)) continue;
      const info = gearInst(gear.id, gear.ext, gear.attr);
      if (!info || S.level < info.useLevel) continue;
      const ext = normalizeExt(gear.ext);
      const units = gemUnitsForGear(gear);
      for (let i = 0; i < ext.length; i++) {
        const v = attachmentValue(ext[i].id, ext[i].level, units[i] || 0);
        effects[ext[i].id] = Math.max(effects[ext[i].id] || 0, v.total);
      }
    }
    return effects;
  }
