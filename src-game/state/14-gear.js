  let gearKeySeq = 1;
  // 旧档/网页版 32「龟甲术N%几率抵挡2次」在 ssfight 表里已改为 44「龟甲术防降属性效果+N%」；
  // 读档时按同星级迁移，避免旧装备的词条被 normalize 直接丢掉。
  const LEGACY_EXT_ID = Object.freeze({ 32: 44 });
  function normalizeExt(ext) {
    const out = [], seen = new Map();
    for (const e of (Array.isArray(ext) ? ext : [])) {
      if (!object(e)) continue;
      const id = LEGACY_EXT_ID[Number(e.id)] || Number(e.id);
      if (!attachmentMap.getValue(id)) continue;
      const level = Math.min(3, integer(e.level, 1, 1));
      const prev = seen.get(id);
      // 同名词条只留一条（取最高星）：战斗侧本来就按 id 取最大值，重复条目只会让详情页
      // 多出一行「+40% / +10%」；旧档和融合产物都在这里收口。
      if (prev) { if (level > prev.level) prev.level = level; continue; }
      const entry = { id, level };
      seen.set(id, entry);
      out.push(entry);
    }
    return out;
  }
  // 旧橙装是「紫装 id + orange:true」的实例级模拟；107 起 q4 行已按原版补齐。
  // 必须在 gearMap 过滤前执行，否则 q4 id 还不在 map 里会被丢掉。
  let orangeGearLookupCache = null;
  function orangeGearLookup() {
    if (orangeGearLookupCache) return orangeGearLookupCache;
    orangeGearLookupCache = new Map();
    try {
      gearMap.each((k, v) => {
        const set = gearSetMap.getValue(v.setId);
        if (set && Number(set.quality) === 4) orangeGearLookupCache.set(String(v.name) + '|' + Number(v.type), Number(k));
      });
    } catch (e) {}
    return orangeGearLookupCache;
  }
  function migrateLegacyOrangeGear(g) {
    if (!object(g) || g.orange !== true) return g;
    const old = gearInst(g.id);
    if (!old) return g;
    const target = orangeGearLookup().get(String(old.name) + '|' + Number(old.type));
    if (!target) return g;
    return Object.assign({}, g, { id: target, attr: gearBaseAttr(target), orange: undefined });
  }

  function gearBaseAttr(id) {
    const table = (typeof GData !== 'undefined' && GData && GData.GEAR_BASE_ATTR) || null;
    const hit = table ? table[Number(id)] : undefined;
    if (Number.isFinite(hit)) return hit;
    const g = gearMap.getValue(id);
    return g ? parseInt(g.abilities.split(',')[parseInt(g.type)]) || 0 : 0;
  }
  // 装备产出时写入一次 ±5% 主属性随机值；旧档缺 attr 时使用基准值。
  const GEAR_ATTR_JITTER = 0.05;
  function rollGearAttr(id) {
    const base = gearBaseAttr(id);
    if (!base) return 0;
    const factor = 1 - GEAR_ATTR_JITTER + Math.random() * GEAR_ATTR_JITTER * 2;
    return Math.max(1, Math.round(base * factor));
  }
  function gearInst(id, ext, attr) {
    const g = gearMap.getValue(id);
    if (!g) return null;
    const set = gearSetMap.getValue(g.setId);
    const type = parseInt(g.type);
    const base = gearBaseAttr(id);
    const rolled = attr == null ? base : integer(attr, base, 0) || base;
    const abilityVal = rolled > 0 ? rolled : base;
    const attrName = ['敏捷', '力量', '生命', '速度'][type];
    const quality = parseInt(set ? set.quality : 0);
    // 白装 5 级可穿戴；高品质保留套装使用等级。
    const setLevel = parseInt(set ? set.level : 1);
    return {
      id: parseInt(id), name: g.name, type, attrName, abilityVal, attrBase: base, quality,
      useLevel: quality === 0 ? 5 : Math.max(5, Number.isFinite(setLevel) ? setLevel : 5),
      price: parseInt(set ? set.price : 10),
      setId: parseInt(g.setId), ext: normalizeExt(ext),
    };
  }
  function myGears() {
    return S.gears.map((g) => {
      const info = gearInst(g.id, g.ext, g.attr);
      if (!info) return null;
      const out = Object.assign(info, { used: g.used, key: g.key });
      if (g.orange === true) { out.orange = true; out.quality = 4; }   // 兼容旧档的实例级橙标记
      if (g.gem && gemLevel(g.gem.id)) out.gem = { id: Number(g.gem.id), units: gemUnitsForGear(g) };
      return out;
    }).filter(Boolean).filter((g) => blackGearEnabled() || Number(g.quality) !== 5);
  }

  function gearAttrText(gear, opts) {
    if (!gear) return '';
    const value = Math.max(0, Math.round(Number(gear.abilityVal) || 0));
    const rawPct = Number(gear.attrPct);
    const hasPct = Number.isFinite(rawPct);
    const pct = hasPct ? Math.max(-99, Math.min(99, Math.round(rawPct))) : 0;
    const body = pct
      ? value + '(' + (pct >= 0 ? '+' : '-') + Math.abs(pct) + '%)'
      : String(value);
    if (!(opts && opts.name)) return body;
    return (gear.attrName ? gear.attrName + ' ' : '') + body;
  }
  function wear(gearKey) {
    const g = S.gears.find((x) => x.key === gearKey);
    if (!g) return false;
    if (!blackGearEnabled() && isBlackGearId(g.id)) return false;
    const gi = gearInst(g.id);
    if (!gi || S.level < gi.useLevel) return false;
    for (const o of S.gears) if (o.used && gearPart(o.id) === gi.type) o.used = false;
    g.used = true; save(); return true;
  }
  function unwear(gearKey) {
    const g = S.gears.find((x) => x.key === gearKey);
    if (g) { g.used = false; save(); }
  }

  const GEAR_SELL_RANGE = Object.freeze([[35, 40], [45, 50], [55, 60], [95, 105], [190, 210], [550, 650]]);
  // 1.0.70 及更早客户端本地预测用这组旧区间；服务端一参路径必须回同一中点，否则每次出售都会触发整档重同步。
  const LEGACY_GEAR_SELL_RANGE = Object.freeze([[55, 60], [60, 65], [65, 70], [90, 110], [180, 220], [500, 700]]);
  const gearSellRange = (quality) => GEAR_SELL_RANGE[Math.max(0, Math.min(GEAR_SELL_RANGE.length - 1, integer(quality, 0)))] || GEAR_SELL_RANGE[0];
  const gearSellPrice = (quality) => { const [lo, hi] = gearSellRange(quality); return lo + Math.floor(Math.random() * (hi - lo + 1)); };

  function gearQuality(gear) { return gear && gear.orange === true ? 4 : (gearInst(gear.id) || {}).quality || 0; }

  function starEnabled() { return slotMode() !== 'classic'; }

  function toggleGearStar(gearKey) {
    if (!starEnabled()) return { ok: false, starred: false, msg: '经典模式没有星标' };
    const g = S.gears.find((x) => x.key === gearKey);
    if (!g) return { ok: false, msg: '装备不存在' };
    g.starred = g.starred !== true;
    save();
    return { ok: true, starred: g.starred === true,
      msg: g.starred ? '已加星标：不会被误融合或误出售' : '已取消星标' };
  }
  function isGearStarred(gear) {
    if (!starEnabled() || !gear) return false;
    if (gear.starred === true) return true;
    const key = gear.key;
    if (!key) return false;
    const g = (S.gears || []).find((x) => x.key === key);
    return !!(g && g.starred === true);
  }
  function sellGear(gearKey, randomPrice) {
    const i = S.gears.findIndex((x) => x.key === gearKey);
    if (i < 0) return 0;

    if (isGearStarred(S.gears[i])) return 0;
    // 旧客户端只传 key：返回区间中点，保证 sync 预测与服务端一致。
    // 新客户端传 true：由服务端掷随机价，页面必须走 StateCall，不能本地预测。
    const quality = gearQuality(S.gears[i]);
    const legacy = LEGACY_GEAR_SELL_RANGE[Math.max(0, Math.min(LEGACY_GEAR_SELL_RANGE.length - 1, quality))] || LEGACY_GEAR_SELL_RANGE[0];
    const gold = randomPrice === true
      ? gearSellPrice(quality)
      : Math.max(1, Math.floor((legacy[0] + legacy[1]) / 2));
    S.gears.splice(i, 1);
    addGold(gold); save();
    return gold;
  }
  // 「更换装备」页的展示顺序：穿着中 > 星标（仅现代） > 获得顺序。
  // 经典模式星标已整体移除，等价于「穿着中 > 获得顺序」。
  function gearsInDisplayOrder(list) {
    const src = Array.isArray(list) ? list : myGears();
    const stars = starEnabled() ? new Set() : null;
    if (stars) {
      for (const gear of (S && S.gears) || []) if (gear.starred === true) stars.add(gear.key);
    }
    const buckets = [[], [], [], []];
    for (const gear of src) {
      const starred = stars && (gear.starred === true || (gear.key && stars.has(gear.key)));
      buckets[(gear.used ? 0 : 2) + (starred ? 0 : 1)].push(gear);
    }
    return buckets[0].concat(buckets[1], buckets[2], buckets[3]);
  }

  // 把一份对手穿戴表规整成 `[{id, ext, type}]`（`type` 缺失时按装备字典反查）。
  // 原版这些都由服务端下发；复刻的 `genAI` 抽出来的装备没有 `type`，
  function normalizeFoeGears(list) {
    return (Array.isArray(list) ? list : []).map((g) => {
      const id = Number(g && g.id != null ? g.id : g);
      if (!Number.isFinite(id) || id <= 0) return null;
      const out = {
        id: id,
        ext: Array.isArray(g && g.ext) ? g.ext.slice(0, 3) : [],
        attr: g && g.attr ? g.attr : undefined,
        type: g && g.type != null ? Number(g.type) : gearPart(id),
      };
      // 历史快照可能以紫装 ID 加橙标记存储，重放时保留快照原值。
      if (g && g.orange === true) out.orange = true;
      const gemLv = g && g.gem && gemLevel(g.gem.id);
      if (gemLv) out.gem = { id: 100 + gemLv, units: normalizeGemUnits(g.gem.units, normalizeExt(out.ext), gemLv) };
      return out;
    }).filter(Boolean);
  }
