  const FUSION_SAME_NAME_RATE = { 2: 0.50, 3: 0.97 };
  const FUSION_MUTANT_RATE = { 2: 0.03, 3: 0.03 };
  // 变异池按目标品质分组：48/49 深海·机器猫 q3，51 狂战 q3；
  // 45 怒战 q4，50/53 深海·机器猫 q4，52 狂战 q4；67~70 黑装四套。
  const FUSION_MUTANT_SETS = Object.freeze([48, 49, 51]);
  const FUSION_ORANGE_MUTANT_SETS = Object.freeze([45, 50, 52, 53]);
  const FUSION_BLACK_MUTANT_SETS = Object.freeze([67, 68, 69, 70]);
  // 5 品狂战的小概率变异只出凤凰 / 圣熊（71 / 72，就是碎片合成的两套隐藏黑装），
  // 不再落到怒战 / 深海 / 机器猫。只影响「产物是 5 品且材料家族是狂战」这一条路径。
  const FUSION_RARE_MUTANT_FAMILY = '狂战';
  const FUSION_RARE_MUTANT_SETS = Object.freeze([71, 72]);
  // 兼容旧导出；新逻辑只读上面的数组。
  const FUSION_MUTANT_SET = 51;
  const FUSION_ORANGE_MUTANT_SET = 52;
  const fusionMutantSets = (quality) => Number(quality) === 5 ? FUSION_BLACK_MUTANT_SETS
    : Number(quality) === 4 ? FUSION_ORANGE_MUTANT_SETS : FUSION_MUTANT_SETS;
  // 联机融合的变异率：常规 2%，三件材料互不同套且互不同部位时 5%（见 `fusionScattered`）。
  const FUSION_ONLINE_MUTANT_RATE = 0.02;
  const FUSION_SCATTERED_MUTANT_RATE = 0.05;
  // · 继承后仍按 50% 概率升 1 星（上限 3 星）。
  // 此时产物会保留全部必继承条目 —— 这是用户“一定继承”的硬要求，不能为了槽位数丢掉词条。
  const FUSION_EXT_INHERIT_RATE = 0.5;
  const FUSION_EXT_UPGRADE_RATE = 0.5;
  const FUSION_EXT_MAX_LEVEL = 3;

  const FUSION_EXT_SLOTS = { 1: 0, 2: 1, 3: 2, 4: 3 };
  const fusionSlots = (quality) => FUSION_EXT_SLOTS[Math.max(0, Math.min(4, integer(quality, 0)))] || 0;
  // 按目标品质随机生成词条（蓝 1 条 ≤2 星、紫/橙 2~3 条；`maxLevel` 供征战按首领压低词条星级）。
  function randomExtForQuality(quality, maxLevel) {
    const slots = fusionSlots(quality);
    const cap = Number(maxLevel) > 0 ? Math.min(3, Number(maxLevel)) : (quality >= 3 ? 3 : 2);
    return slots ? randomExt(slots, cap) : [];
  }
  // 融合产物的词条：
  // ② 剩余槽位再按 50% 概率从材料池继承，否则随机补一条；
  function mergeExt(gs, targetQuality) {
    const slots = fusionSlots(targetQuality);
    if (!slots) return [];
    if (ONLINE_RULES) {

      const sharedCounts = new Map(), sharedLevels = new Map();
      for (const g of gs) {
        const seen = new Set();
        for (const e of normalizeExt(g.ext)) {
          const id = Number(e.id);
          sharedLevels.set(id, Math.max(sharedLevels.get(id) || 0, Number(e.level) || 1));
          if (seen.has(id)) continue;
          seen.add(id);
          sharedCounts.set(id, (sharedCounts.get(id) || 0) + 1);
        }
      }
      const shared = [...sharedCounts.entries()].filter(([, n]) => n >= 2).map(([id]) => id);
      // 隐藏机制：黑装产物（3 橙→黑 / 3 黑→黑）在材料恰好有 4 个共有词条时，
      // 允许突破 3 槽生成 4 词条；其余情况仍按槽位封顶。帮助页不写这条。
      if (targetQuality === 5 && shared.length === 4) {
        return shared.map((id) => {
          let level = sharedLevels.get(id) || 1;
          if (level < FUSION_EXT_MAX_LEVEL && Math.random() < FUSION_EXT_UPGRADE_RATE) level += 1;
          return { id, level };
        });
      }
      if (shared.length > slots) {
        const out = [], rest = shared.slice();
        while (out.length < slots && rest.length) {
          const at = Math.floor(Math.random() * rest.length);
          const id = rest.splice(at, 1)[0];
          let level = sharedLevels.get(id) || 1;
          if (level < FUSION_EXT_MAX_LEVEL && Math.random() < FUSION_EXT_UPGRADE_RATE) level += 1;
          out.push({ id, level });
        }
        return out;
      }
      // 同一词条可能来自多件材料：先按 id 取最高星、只留第一次出现的位置，再按星级/材料
      // 顺序排；否则前两条会取到同一个词条，产物出现两行同名（+40% / +10%）。
      const best = new Map();
      let order = 0;
      for (const g of gs) {
        for (const entry of normalizeExt(g.ext)) {
          const id = Number(entry.id);
          const cur = best.get(id);
          if (!cur) best.set(id, { id, level: entry.level, index: order++ });
          else if (entry.level > cur.level) cur.level = entry.level;
        }
      }
      const ordered = [...best.values()].sort((a, b) => b.level - a.level || a.index - b.index);
      const inherit = entry => ({ id: entry.id, level: entry.level < 3 && Math.random() < FUSION_EXT_UPGRADE_RATE ? entry.level + 1 : entry.level });
      const first = ordered.slice(0, Math.min(2, slots));
      const out = first.map(inherit);
      const selected = new Set(first.map(e => e.index));
      const remaining = ordered.filter(e => !selected.has(e.index));
      const used = new Set(out.map(e => Number(e.id)));
      while (out.length < slots) {
        if (remaining.length) {
          const picked = remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0];
          out.push(inherit(picked)); used.add(Number(picked.id));
        } else {
          const [extra] = randomExt(1, 1, used);
          if (!extra) break;
          out.push(inherit(extra)); used.add(Number(extra.id));
        }
      }
      return out;
    }
    const level = new Map(), counts = new Map(), pool = [];
    for (const g of gs) {
      const seen = new Set();
      for (const e of normalizeExt(g.ext)) {
        const id = Number(e.id);
        level.set(id, Math.max(level.get(id) || 0, e.level));
        if (seen.has(id)) continue;
        seen.add(id);
        counts.set(id, (counts.get(id) || 0) + 1);
        pool.push(id);
      }
    }
    const inherit = (id) => {
      let lv = level.get(id) || 1;
      if (lv < FUSION_EXT_MAX_LEVEL && Math.random() < FUSION_EXT_UPGRADE_RATE) lv += 1;
      return { id, level: lv };
    };
    const out = [], used = new Set();

    const must = [...counts.entries()].filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || (level.get(b[0]) || 0) - (level.get(a[0]) || 0))
      .map(([id]) => id);
    for (const id of must) {
      if (used.has(id)) continue;
      out.push(inherit(id));
      used.add(id);
    }
    while (out.length < slots) {
      const candidates = pool.filter((id) => !used.has(id));

      if (candidates.length && Math.random() < FUSION_EXT_INHERIT_RATE) {
        const id = candidates[Math.floor(Math.random() * candidates.length)];
        out.push(inherit(id));
        used.add(id);
        continue;
      }
      const [extra] = randomExt(1, targetQuality >= 3 ? 3 : 2, used);
      if (!extra) break;
      out.push(extra);
      used.add(Number(extra.id));
    }
    return out;
  }
  // 融合产物的目标装备。名称按「三件材料的同名情况」三选一：
  // 判定顺序 = 先掷变异、再掷保名，剩下的走随机其它；这样三段的概率就是字面值。
  // ⚠ 三件同套的保底在 `familyUpgradeTarget` 里先处理；这里只服务跨套 / 无下一档的情况。
  function pickMergeTarget(gs, part, targetQuality) {
    const pool = gearIdsOf(part, targetQuality);
    if (!pool.length) return null;
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const names = gs.map((g) => gearName(g.id));
    const dup = names.filter((n) => n === names[0]).length;
    const same = dup >= 2 ? names[0] : (names[1] === names[2] ? names[1] : null);
    if (same) {
      const hit = pool.filter((id) => gearName(id) === same);
      const mutantSets = fusionMutantSets(targetQuality);
      const mutants = pool.filter((id) => mutantSets.includes(gearSetOf(id)));
      const others = pool.filter((id) => gearName(id) !== same);
      const key = dup === 3 ? 3 : 2;
      // 只有目标品质确实有变异套件时才掷变异，否则那 3% 归到「随机其它」。
      const mutantRate = mutants.length ? Math.max(0, Number(FUSION_MUTANT_RATE[key]) || 0) : 0;
      const sameRate = Math.max(0, Number(FUSION_SAME_NAME_RATE[key]) || 0);
      const roll = Math.random();
      if (mutantRate > 0 && roll < mutantRate) return { id: pick(mutants), mutant: true };
      if (hit.length && roll < mutantRate + sameRate) return { id: pick(hit), mutant: false };
      if (others.length) return { id: pick(others), mutant: false };
      if (hit.length) return { id: pick(hit), mutant: false };
    }
    return { id: pick(pool), mutant: false };
  }
  // 「同套装」判定（融合保底用）：取该 setId 下四件装备名去掉部位后缀后的公共前缀。
  // 不能直接用 `gearSetFamily(单件)`：它按单件名去后缀，"机器猫头 / 机器猫拳" 会各自成族，
  const FUSION_PART_SUFFIXES = ['头巾', '头饰', '头盔', '护额', '拳套', '拳甲', '手套', '铠甲', '短靴', '服', '鞋', '头', '拳'];
  const FUSION_SET_FAMILY = new Map();
  function stripFusionPart(name) {
    let s = String(name == null ? '' : name);
    for (const suffix of FUSION_PART_SUFFIXES) {
      if (s.length > suffix.length && s.slice(-suffix.length) === suffix) return s.slice(0, -suffix.length);
    }
    return s;
  }

  function fusionSetFamily(setId) {
    const key = Number(setId);
    if (!Number.isFinite(key)) return '';
    if (FUSION_SET_FAMILY.has(key)) return FUSION_SET_FAMILY.get(key);
    const names = gearIdsForSet(key).map((id) => stripFusionPart(gearName(id)));
    let family = names[0] || '';
    for (const name of names.slice(1)) {
      while (family && name.indexOf(family) !== 0) family = family.slice(0, -1);
    }
    FUSION_SET_FAMILY.set(key, family);
    return family;
  }
  // 三件材料互不同套、也互不同部位：产物没有可保的套装 / 部位，变异率 2% → 5%。
  // 「同套」按融合家族算（黑装 46/67 同属狂战），与 `familyUpgradeTarget` 一致。
  function fusionScattered(gs) {
    if (!Array.isArray(gs) || gs.length !== 3) return false;
    const parts = new Set(), families = new Set();
    for (const g of gs) {
      const id = Number(g && g.id);
      const part = gearPart(id), family = fusionSetFamily(gearSetOf(id));
      if (part < 0 || !family) return false;
      parts.add(part);
      families.add(family);
    }
    return parts.size === 3 && families.size === 3;
  }
  // 三件同套装的融合目标：下一品质、首件材料部位、同一套装家族。
  // · 三件材料必须同属一个套装家族（狂战头盔/拳甲/铠甲 = 狂战；黑装 46/67 也算同一套）；
  function familyUpgradeTarget(gs, part, targetQuality) {
    if (!Array.isArray(gs) || gs.length !== 3) return null;
    const families = gs.map((g) => {
      const def = gearMap.getValue(g && g.id);
      return def ? fusionSetFamily(def.setId) : '';
    });
    if (!families[0] || families.some((f) => f !== families[0])) return null;
    const pool = gearIdsOf(part, targetQuality).filter((id) => {
      const def = gearMap.getValue(id);
      return def && fusionSetFamily(def.setId) === families[0];
    });
    if (!pool.length) return null;
    return { id: Math.min.apply(null, pool), mutant: false, family: families[0] };
  }
  // 融合页提示用：三件材料同套且下一品质存在该家族时返回目标信息，否则 null。
  function fusionFamilyInfo(gears) {
    if (ONLINE_RULES) return null;
    if (!Array.isArray(gears) || gears.length !== 3) return null;
    const first = gears[0];
    if (!first || !Number.isFinite(Number(first.id))) return null;
    const quality = gearQuality(first);
    if (!(quality >= 0 && quality < 5)) return null;
    if (gears.some((g) => gearQuality(g) !== quality)) return null;
    const part = gearPart(first.id);
    if (part < 0) return null;
    const target = familyUpgradeTarget(gears, part, quality + 1);
    if (!target) return null;
    return { id: target.id, family: target.family, part: part, quality: quality + 1 };
  }

  function pickBlackMergeTarget(gs, part) {
    const pool = gearIdsOf(part, 5);
    if (!pool.length) return null;
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const family = gearSetFamily(gs[0].id);
    const same = pool.filter((id) => gearSetFamily(id) === family);
    const others = pool.filter((id) => gearSetFamily(id) !== family);
    const rare = others.filter((id) => FUSION_BLACK_MUTANT_SETS.includes(gearSetOf(id)));
    const mutants = rare.length ? rare : others;
    const roll = Math.random();
    if (mutants.length && roll < 0.03) return { id: pick(mutants), mutant: true };
    if (same.length && roll < 0.73) return { id: pick(same), mutant: false };
    return { id: pick(pool), mutant: false };
  }

  function mergeGears(keys, opts) {
    if (!Array.isArray(keys) || keys.length !== 3 || new Set(keys).size !== 3) return { ok: false, msg: '请选择三件不同的装备' };
    const gs = keys.map((k) => S.gears.find((x) => x.key === k)).filter(Boolean);
    if (gs.length !== 3) return { ok: false, msg: '装备不存在' };
    if (!blackGearEnabled() && gs.some((g) => isBlackGearId(g.id))) return { ok: false, msg: '现代界面没有黑装内容' };
    if (gs.some((g) => g.used)) return { ok: false, msg: '不能融合已穿戴的装备' };

    if (gs.some((g) => isGearStarred(g))) {
      return { ok: false, msg: '有装备已加星标（防误合），先取消星标再融合' };
    }
    const q = gearQuality(gs[0]);
    const sourceGear = gs[ONLINE_RULES ? Math.floor(Math.random() * gs.length) : 0];
    const part = gearPart(sourceGear.id);
    if (part < 0) return { ok: false, msg: '装备数据异常' };
    if (gs.some((g) => gearQuality(g) !== q)) return { ok: false, msg: '需要三件同品质的装备' };
    const partName = ['头巾', '手套', '衣服', '鞋子'][part] || '装备';
    const cost = fusionCostOf(q);
    if (S.goldPoint < cost) return { ok: false, msg: '融合费用不足（需要 ' + cost + ' 金松果）' };
    // 融合净减两格，超出当前容量的旧档也能靠融合腾位置。
    const replaceMaterials = (id, quality) => {
      const gear = insertGear(id, mergeExt(gs, quality));
      if (!gear) return null;
      S.goldPoint -= cost;
      for (const material of gs) {
        if (material.gem && gemLevel(material.gem.id)) {
          S.props[material.gem.id] = (S.props[material.gem.id] || 0) + 1;
        }
      }
      S.gears = S.gears.filter(g => !keys.includes(g.key));
      return gear;
    };
    if (ONLINE_RULES) {
      const targetQuality = Math.min(5, q + 1);
      const pool = gearIdsOf(part, targetQuality);
      if (!pool.length) return { ok: false, msg: '该部位没有可融合的目标装备' };
      const family = fusionSetFamily(gearSetOf(sourceGear.id));
      const inherited = pool.filter(id => fusionSetFamily(gearSetOf(id)) === family);
      const mutationSets = fusionMutantSets(targetQuality);
      const alternatives = pool.filter(id => fusionSetFamily(gearSetOf(id)) !== family);
      // 狂战在 5 品的变异只出凤凰 / 圣熊；其它家族仍按本品质的常规变异池。
      const rare = (targetQuality === 5 && family === FUSION_RARE_MUTANT_FAMILY)
        ? alternatives.filter(id => FUSION_RARE_MUTANT_SETS.includes(gearSetOf(id)))
        : [];
      const special = alternatives.filter(id => mutationSets.includes(gearSetOf(id)));
      const mutants = rare.length ? rare : (special.length ? special : alternatives);
      const mutationRate = fusionScattered(gs) ? FUSION_SCATTERED_MUTANT_RATE : FUSION_ONLINE_MUTANT_RATE;
      const mutated = mutants.length > 0 && Math.random() < mutationRate;
      const available = mutated ? mutants : (inherited.length ? inherited : pool.filter(id => !mutants.includes(id)));
      const candidates = available.length ? available : pool;
      const id = candidates[Math.floor(Math.random() * candidates.length)];
      const made = replaceMaterials(id, targetQuality);
      if (!made) return { ok: false, msg: '融合失败：装备数据异常' };
      const card = q >= 5 && Math.random() < 0.2 ? 1 : 0;
      if (card) S.props[80] = (S.props[80] || 0) + card;
      bumpDaily('merge', 1, true);
      save();
      return { ok: true, gear: Object.assign(made, { quality: targetQuality, mutant: mutated }), card };
    }
    if (q >= 5) {
      // 3 件黑装 → 同部位黑装（洗 3 条附加），20% 额外返 1 张黑色卡片。
      // 3 橙 → 黑在下面的 q===4 分支；这里只处理 3 黑洗练。
      const target = pickBlackMergeTarget(gs, part);
      if (target == null) return { ok: false, msg: '这个部位还没有可融合的黑装' + partName + '。' };
      const made = replaceMaterials(target.id, 5);
      if (!made) return { ok: false, msg: '融合失败：装备数据异常' };
      const card = Math.random() < 0.2 ? 1 : 0;
      if (card) S.props[80] = (S.props[80] || 0) + card;
      bumpDaily('merge', 1, true);
      save();
      return { ok: true, gear: Object.assign(made, { quality: 5, mutant: target.mutant }), card };
    }

    if (q === 4) {
      if (!blackGearEnabled()) return { ok: false, msg: '现代界面没有黑装内容' };

      const target = familyUpgradeTarget(gs, part, 5) || pickMergeTarget(gs, part, 5);
      if (target == null) return { ok: false, msg: '这个部位还没有可合成的黑色' + partName + '。' };
      const made = replaceMaterials(target.id, 5);
      if (!made) return { ok: false, msg: '融合失败：装备数据异常' };
      bumpDaily('merge', 1, true);
      save();
      return { ok: true, gear: Object.assign(made, { quality: 5, mutant: target.mutant }), card: 0 };
    }
    if (q === 3) {

      const target = familyUpgradeTarget(gs, part, 4) || pickMergeTarget(gs, part, 4);
      if (target == null) return { ok: false, msg: '这个部位还没有可合成的传说' + partName + '。' };
      const made = replaceMaterials(target.id, 4);
      if (!made) return { ok: false, msg: '融合失败：装备数据异常' };
      bumpDaily('merge', 1, true);
      save();
      return { ok: true, gear: Object.assign(made, { quality: 4, mutant: target.mutant }) };
    }

    const target = familyUpgradeTarget(gs, part, q + 1) || pickMergeTarget(gs, part, q + 1);
    if (target == null) return { ok: false, msg: '这个部位还没有更高品质的' + partName + '。' };
    const g = replaceMaterials(target.id, q + 1);
    if (!g) return { ok: false, msg: '融合失败：装备数据异常' };
    bumpDaily('merge', 1, true);
    save();
    return { ok: true, gear: Object.assign(g, { mutant: target.mutant }) };
  }
