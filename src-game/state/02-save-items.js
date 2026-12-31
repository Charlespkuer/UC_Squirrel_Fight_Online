  // 联机版金宝箱是「固定 10 点基础属性 + 1 件非属性其它奖励」；旧档/旧版本的
  // 单项结果在联机读档时迁成同一形状。离线版仍保留原来的单项结果。
  function chestOtherDefaultReward() {
    const p = propMap.getValue(105);
    if (p) return { kind: 'prop', id: 105, count: 1, name: p.name };
    return { kind: 'gold', count: 500, name: '金松果' };
  }
  function normalizeChestReward(raw, allowPoints) {
    if (!object(raw)) return null;
    const kind = String(raw.kind);
    if (!['prop', 'points', 'gold', 'hatch', 'gear'].includes(kind)) return null;
    if (!allowPoints && kind === 'points') return null;
    const count = Math.min(1000000, integer(raw.count, 0));
    if (!(count > 0)) return null;
    const out = { kind, count, name: String(raw.name || '') };
    if (kind === 'prop' || kind === 'gear') {
      out.id = integer(raw.id, 0);
      if (!(kind === 'prop' ? propMap.getValue(out.id) : gearMap.getValue(out.id))) return null;
    }
    return out;
  }
  function normalizeChestPending(raw) {
    if (!object(raw) || Number(raw.propId) !== 90) return null;
    if (ONLINE) {
      let reward = null;
      if (raw.points != null) {
        reward = normalizeChestReward(raw.reward, false);
      } else {
        const legacy = normalizeChestReward(raw.reward, true);
        if (legacy) reward = legacy.kind === 'points' ? chestOtherDefaultReward() : legacy;
      }
      if (!reward) return null;
      return { propId: 90, points: CHEST_FIXED_POINTS, pointsGain: normalizePointGain(raw.pointsGain), reward };
    }
    const reward = normalizeChestReward(raw.reward, true);
    if (!reward) return null;
    return { propId: 90, reward };
  }

  // 每日成长按关卡各记一份：键 = 关卡号（1..36），值 = 当天通关整轮的次数。
  // 旧存档的全局 `count` 不折算到每关 —— 它是惩罚项，宁可归零也不让 36 关一起变难。
  function normalizeChallengeCounts(raw) {
    const out = {};
    if (!object(raw)) return out;
    const max = GData.STAGE_TYPES.length * 6;
    for (const key of Object.keys(raw)) {
      const stageId = Math.floor(Number(key));
      if (!(stageId >= 1 && stageId <= max)) continue;
      const n = Math.max(0, integer(raw[key], 0));
      if (n > 0) out[stageId] = n;
    }
    return out;
  }

  function normalizeGears(raw, level) {
    const gears = [], infos = [];
    for (const item of Array.isArray(raw) ? raw : []) {
      if (!object(item)) continue;
      const gear = migrateLegacyOrangeGear(item);
      const info = gearInst(gear.id);
      if (!info) continue;
      gears.push(gear);
      infos.push(info);
    }
    if (!gears.length) return [];
    const keys = savedKeys(gears, (_, index, key) => (key || 'legacy') + '_' + index);
    const usedSlots = new Set();
    return gears.map((g, index) => {
      const info = infos[index];
      const used = g.used === true && info.useLevel <= level && !usedSlots.has(info.type);
      if (used) usedSlots.add(info.type);
      const attr = integer(g.attr, 0, 0) || info.attrBase;
      const entry = { id: info.id, key: keys[index], used, ext: normalizeExt(g.ext), attr };
      if (g.orange === true) entry.orange = true;
      if (g.starred === true) entry.starred = true;
      const gemLv = g.gem && gemLevel(g.gem.id);
      if (gemLv) entry.gem = { id: 100 + gemLv, units: normalizeGemUnits(g.gem.units, entry.ext, gemLv) };
      return entry;
    });
  }

  function normalizeWSChoices(next) {
    const owned = new Set([
      ...next.weapons.map((w) => 'w' + parseInt(w)),
      ...next.skills.map((s) => 's' + parseInt(s)),
    ]);
    const picks = [];
    for (const group of Array.isArray(next.wsPicks) ? next.wsPicks : []) {
      if (!Array.isArray(group)) continue;
      const seen = new Set(), options = [];
      for (const choice of group) {
        const code = savedChoiceCode(choice);
        if (!code || owned.has(code) || seen.has(code)) continue;
        const info = wsInfo(code);
        if (!info) continue;
        seen.add(code);
        options.push(info);
      }
      if (options.length) picks.push(options);
      if (picks.length >= 40) break;
    }
    next.wsPicks = picks;

    // 旧档可能有多个候选，只取第一个有效结果，不能在读档时重抽。
    const rawChoices = object(next.fruitChoices) ? next.fruitChoices : {};
    const rawSeen = object(next.fruitSeen) ? next.fruitSeen : {};
    next.fruitChoices = {};
    next.fruitSeen = {};
    for (const id of [47, 48]) {
      const seen = new Set();
      for (const code of Array.isArray(rawSeen[id]) ? rawSeen[id] : []) {
        if (typeof code === 'string' && /^[ws]\d+$/.test(code)) seen.add(code);
        if (seen.size >= 500) break;
      }
      next.fruitSeen[id] = [...seen];

      const pending = rawChoices[id];
      if (!object(pending) || !Array.isArray(pending.options)) continue;
      const mode = pending.mode === 'lose' ? 'lose' : 'gain';
      for (const choice of pending.options) {
        const code = savedChoiceCode(choice);
        if (!code || owned.has(code) !== (mode === 'lose')) continue;
        if (code === 's' + MASTER_SKILL_ID) continue;
        const info = wsInfo(code);
        if (!info) continue;
        next.fruitChoices[id] = { mode, options: [info], at: Number(pending.at) || 0 };
        break;
      }
    }
    // 服务端待确认的果实候选同样不能保留「师父驾到」；否则旧候选还会在弹窗里出现。
    if (object(next.__onlineFruitChoices)) {
      const online = {};
      for (const id of [47, 48]) {
        const p = next.__onlineFruitChoices[id];
        if (!object(p) || !Array.isArray(p.options)) continue;
        const options = p.options.filter((c) => !(c && c.kind === 'skill' && Number(c.id) === MASTER_SKILL_ID));
        if (options.length) online[id] = Object.assign({}, p, { options });
      }
      next.__onlineFruitChoices = online;
    }
  }
