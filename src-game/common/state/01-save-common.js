  function normalizeItems(items, map) {
    const seen = new Set();
    return (Array.isArray(items) ? items : []).map((item) => {
      const parts = String(item).split(/[:,]/);
      const id = Number(parts[0]);
      if (!map.getValue(id) || seen.has(id)) return null;
      seen.add(id);
      return id + ':' + Math.min(15, integer(parts[1], 1, 1));
    }).filter(Boolean);
  }

  function normalizePurchases(raw) {
    const out = {};
    if (!object(raw)) return out;
    for (const id of Object.keys(raw)) {
      const count = integer(raw[id], 0);
      if (/^\d+$/.test(id) && count > 0) out[id] = count;
    }
    return out;
  }

  // 保留所有显式键，补键时不能抢占后面装备或出战幻兽的引用。
  function savedKeys(entries, fallback, maxLength) {
    if (!entries.length) return [];
    const keys = entries.map((item) => typeof item.key === 'string' ? item.key.slice(0, maxLength) : '');
    const reserved = new Set(keys), used = new Set();
    return keys.map((key, index) => {
      if (!key || used.has(key)) {
        const base = fallback(entries[index], index, key);
        key = base;
        let suffix = 1;
        while (reserved.has(key) || used.has(key)) key = base + '_' + suffix++;
      }
      used.add(key);
      return key;
    });
  }

  function normalizePets(next, raw) {
    ensurePetTables();
    next.hatchPoint = integer(raw.hatchPoint, 1000);
    next.petsCapacity = Math.min(PET_MAX_CAPACITY, integer(raw.petsCapacity, 6, 1));
    const list = (Array.isArray(raw.pets) ? raw.pets : []).filter(object).slice(0, PET_MAX_CAPACITY)
      .filter((p) => PET_BY_ID.has(Number(p.id)));
    const keys = savedKeys(list, (p, i) => 'pet' + Number(p.id) + '_' + (i + 1), 40);
    next.pets = list.map((p, i) => {
      const def = PET_BY_ID.get(Number(p.id));
      const level = Math.min(def.maxLevel, integer(p.level, 1, 1));
      return {
        key: keys[i], id: def.id, name: def.name, grade: def.grade, maxLevel: def.maxLevel,
        leadership: def.leadership, skillId: def.skillId,
        level, exp: integer(p.exp, 0), nextExp: petNextExp(level),
      };
    });
    const existing = new Set(keys);
    next.petsTeam = [...new Set((Array.isArray(raw.petsTeam) ? raw.petsTeam : []).map(String))]
      .filter((key) => existing.has(key)).slice(0, 3);
  }

  function savedChoiceCode(choice) {
    if (!object(choice) || (choice.kind !== 'weapon' && choice.kind !== 'skill')) return null;
    return fruitCode(choice.kind, choice.id);
  }

  function normalizeSavedVillage(next, raw, altarBuffCount = 3) {
    // 升级完成由进村时的 settleBuildings 结算。读档只校验升级记录。
    {
      const raw2 = object(raw.buildings) ? raw.buildings : {};
      next.buildings = {};
      for (const key of ['altar', 'miracle', 'beast']) {
        const b = object(raw2[key]) ? raw2[key] : {};
        const add = object(b.add) ? b.add : {};
        const upgrading = b.upgrading === true && Number(b.doneAt) > 0;
        next.buildings[key] = {
          level: Math.max(1, Math.min(BUILDING_MAX_LEVEL, integer(b.level, 1, 1))),
          upgrading: upgrading,
          doneAt: upgrading ? Math.max(0, integer(b.doneAt, 0)) : 0,
          buffId: Math.max(0, Math.min(key === 'altar' ? altarBuffCount : 3, integer(b.buffId, 0))),
          buffDate: validLocalDate(b.buffDate) ? b.buffDate : '',
          add: key === 'miracle'
            ? { power: Math.max(0, integer(add.power, 0)), agility: Math.max(0, integer(add.agility, 0)), speed: Math.max(0, integer(add.speed, 0)), hp: Math.max(0, integer(add.hp, 0)) }
            : null,
          addType: Number.isFinite(Number(b.addType)) ? Number(b.addType) : -1,
        };
      }
    }

    normalizePets(next, raw);
    {
      const v = object(raw.vip) ? raw.vip : {};
      next.vip = {
        level: Math.max(1, Math.min(VIP_MAX_LEVEL, integer(v.level, 1) || 1)),
        exp: Math.max(0, integer(v.exp, 0)),
        until: Math.max(0, integer(v.until, 0)),
        capAdded: Math.max(0, integer(v.capAdded, 0)),
        capApplied: v.capApplied === true,
        lastDaily: typeof v.lastDaily === 'string' ? v.lastDaily : '',
      };
    }
  }

  function normalizeSavedTower(next, raw) {
    // 这里只恢复塔进度的基本形状，层数、增益和重试资格由 tower.js 校验。
    const runShape = (r) => {
      if (!object(r)) return null;
      const layer = Math.floor(Number(r.layer));
      if (!Number.isFinite(layer) || layer < 1 || !Array.isArray(r.plan) || !r.plan.length) return null;
      const copy = Object.assign({}, r);
      delete copy.attempt;
      copy.choices = Array.isArray(copy.choices) ? copy.choices : null;
      copy.choiceQueue = Array.isArray(copy.choiceQueue) ? copy.choiceQueue : [];
      return copy;
    };
    const tw = object(raw.tower) ? raw.tower : {};
    next.tower = {
      maxLayer: Math.max(0, integer(tw.maxLayer, 0)),
      retry: (object(tw.retry) && Math.floor(Number(tw.retry.layer)) >= 1)
        ? { layer: Math.floor(Number(tw.retry.layer)), date: typeof tw.retry.date === 'string' ? tw.retry.date : '' }
        : null,
      run: runShape(tw.run),
    };
    const en = object(raw.endless) ? raw.endless : {};
    next.endless = {
      best: Math.max(0, integer(en.best, 0)), weekBest: Math.max(0, integer(en.weekBest, 0)),
      weekKey: typeof en.weekKey === 'string' ? en.weekKey : '',
      bestLayer: Math.max(0, integer(en.bestLayer, 0)),
      heroBest: Math.max(0, integer(en.heroBest, 0)),
      heroWeekBest: Math.max(0, integer(en.heroWeekBest, 0)),
      heroBestLayer: Math.max(0, integer(en.heroBestLayer, 0)),
      shieldDate: typeof en.shieldDate === 'string' ? en.shieldDate : '',
      // endless 新增持久字段时同步更新此处，否则重载会丢失。
      storySeen: (() => {
        const src = object(en.storySeen) ? en.storySeen : {};
        const out = {};
        for (const k of Object.keys(src)) if (src[k] === true || src[k] === 1) out[String(k)] = true;
        return out;
      })(),
      // 剧情 / 挑战模式的开关（默认剧情模式）：同样不能在重载后被打回默认。
      storyOn: en.storyOn !== false,
      // 最近一局战报只展示既有结算，重载后不能丢失，也不能再次发奖。
      lastSummary: object(en.lastSummary) && en.lastSummary.version === 1
        ? Object.assign({}, en.lastSummary) : null,
      run: runShape(en.run),
    };
  }
