  // 装备按实例 key 记：只删调试时新生成的那几件，玩家原有的 key 不动。
  const DEBUG_LEDGER_MAX_HISTORY = 200;
  function debugLedgerEnsure() {
    if (!S) return null;
    if (!object(S.debugLedger)) {
      S.debugLedger = { v: 1, createdAt: Date.now(), props: {}, gold: null, goldCup: null, exp: null, weapons: {}, skills: {}, gears: [], history: [] };
    }
    const L = S.debugLedger;
    if (!object(L.props)) L.props = {};
    if (!object(L.weapons)) L.weapons = {};
    if (!object(L.skills)) L.skills = {};
    if (!Array.isArray(L.gears)) L.gears = [];
    if (!Array.isArray(L.history)) L.history = [];
    if (!Number.isFinite(Number(L.createdAt))) L.createdAt = Date.now();
    return L;
  }
  // 当前武器/技能列表 → {id: level}，给快照与回收判断共用。
  function debugLevelMap(list) {
    const out = {};
    for (const entry of Array.isArray(list) ? list : []) {
      const [id, lv] = String(entry).split(':').map(Number);
      if (Number.isFinite(id) && id > 0) out[id] = Math.max(0, Number(lv) || 0);
    }
    return out;
  }
  function debugLevelOf(list, id) {
    for (const entry of Array.isArray(list) ? list : []) {
      const [wid, lv] = String(entry).split(':').map(Number);
      if (wid === Number(id)) return Math.max(0, Number(lv) || 0);
    }
    return 0;
  }
  // 调试操作前的快照：只取会被发放/改动的字段，不深拷录像等大对象。
  function debugSnapshot() {
    if (!S) return null;
    return {
      props: Object.assign({}, S.props),
      goldPoint: Number(S.goldPoint) || 0,
      goldCup: Number(S.goldCup) || 0,
      exp: Number(S.exp) || 0,
      level: Number(S.level) || 1,
      power: Number(S.power) || 0, agility: Number(S.agility) || 0,
      speed: Number(S.speed) || 0, maxHp: Number(S.maxHp) || 0,
      weapons: debugLevelMap(S.weapons), skills: debugLevelMap(S.skills),
      gearKeys: (Array.isArray(S.gears) ? S.gears : []).map((g) => String(g.key)),
      wsPicks: Array.isArray(S.wsPicks) ? S.wsPicks.length : 0,
    };
  }
  function debugPushHistory(L, label, changes) {
    if (!L || !object(changes)) return;
    const entry = { at: Date.now(), label: String(label || '调试') };
    for (const key of ['props', 'weapons', 'skills', 'gears', 'gold', 'goldCup', 'exp', 'level', 'stats', 'picks', 'cleared']) {
      const v = changes[key];
      if (v == null) continue;
      if (Array.isArray(v) && !v.length) continue;
      if (object(v) && !Array.isArray(v) && !Object.keys(v).length) continue;
      if (typeof v === 'number' && !v) continue;
      entry[key] = v;
    }
    if (Object.keys(entry).length <= 2) return;
    L.history.push(entry);
    if (L.history.length > DEBUG_LEDGER_MAX_HISTORY) L.history.splice(0, L.history.length - DEBUG_LEDGER_MAX_HISTORY);
  }
  // 记录「操作前快照 → 操作后」的净增量。debug.js 在所有发放按钮外面包一层。
  function debugRecordDiff(before, label) {
    if (!before || !S) return null;
    const L = debugLedgerEnsure();
    if (!L) return null;
    const changes = {};
    const propChanges = {};
    for (const id of Object.keys(S.props || {})) {
      const now = Number(S.props[id]) || 0, was = Number(before.props[id]) || 0;
      if (now <= was) continue;
      const delta = now - was;
      let e = L.props[id];
      if (!object(e)) e = L.props[id] = { before: was, granted: 0 };
      if (!Number.isFinite(Number(e.before))) e.before = was;
      e.granted = Math.max(0, Number(e.granted) || 0) + delta;
      propChanges[id] = delta;
    }
    if (Object.keys(propChanges).length) changes.props = propChanges;

    const cur = (key, name) => {
      const now = Number(S[key]) || 0, was = Number(before[key]) || 0;
      if (now <= was) return;
      const delta = now - was;
      let e = L[name];
      if (!object(e)) e = L[name] = { before: was, granted: 0 };
      if (!Number.isFinite(Number(e.before))) e.before = was;
      e.granted = Math.max(0, Number(e.granted) || 0) + delta;
      changes[name] = delta;
    };
    cur('goldPoint', 'gold');
    cur('goldCup', 'goldCup');

    const levelGain = Math.max(0, (Number(S.level) || 1) - (Number(before.level) || 1));
    const expGain = levelGain ? 0 : Math.max(0, (Number(S.exp) || 0) - (Number(before.exp) || 0));
    const stats = {
      power: Math.max(0, (Number(S.power) || 0) - (Number(before.power) || 0)),
      agility: Math.max(0, (Number(S.agility) || 0) - (Number(before.agility) || 0)),
      speed: Math.max(0, (Number(S.speed) || 0) - (Number(before.speed) || 0)),
      maxHp: Math.max(0, (Number(S.maxHp) || 0) - (Number(before.maxHp) || 0)),
    };
    const hasStats = Object.values(stats).some((n) => n > 0);
    if (levelGain || expGain || hasStats) {
      let e = L.exp;
      if (!object(e)) e = L.exp = { beforeLevel: Number(before.level) || 1, beforeExp: Number(before.exp) || 0, grantedExp: 0, levels: 0, stats: { power: 0, agility: 0, speed: 0, maxHp: 0 } };
      if (!object(e.stats)) e.stats = { power: 0, agility: 0, speed: 0, maxHp: 0 };
      e.levels = Math.max(0, Number(e.levels) || 0) + levelGain;
      e.grantedExp = Math.max(0, Number(e.grantedExp) || 0) + expGain;
      for (const k of Object.keys(stats)) e.stats[k] = Math.max(0, Number(e.stats[k]) || 0) + stats[k];
      if (levelGain) changes.level = levelGain;
      if (expGain) changes.exp = expGain;
      if (hasStats) changes.stats = stats;
    }

    const diffList = (list, beforeMap, target, keyName) => {
      const out = {};
      for (const id of Object.keys(debugLevelMap(list))) {
        const now = debugLevelOf(list, id), was = Number(beforeMap[id]) || 0;
        if (now <= was) continue;
        let e = target[id];
        if (!object(e)) e = target[id] = { before: was, granted: 0 };
        if (!Number.isFinite(Number(e.before))) e.before = was;
        e.granted = Math.max(Number(e.granted) || 0, now);
        out[id] = now;
      }
      if (Object.keys(out).length) changes[keyName] = out;
      return out;
    };
    diffList(S.weapons, before.weapons, L.weapons, 'weapons');
    diffList(S.skills, before.skills, L.skills, 'skills');

    const gearChanges = [];
    const beforeGears = new Set(Array.isArray(before.gearKeys) ? before.gearKeys : []);
    for (const g of (Array.isArray(S.gears) ? S.gears : [])) {
      const key = String(g.key);
      if (!key || beforeGears.has(key)) continue;
      if (!L.gears.includes(key)) L.gears.push(key);
      gearChanges.push(key);
    }
    if (gearChanges.length) changes.gears = gearChanges;

    const pickGain = Math.max(0, (Array.isArray(S.wsPicks) ? S.wsPicks.length : 0) - (Number(before.wsPicks) || 0));
    if (pickGain) changes.picks = pickGain;

    if (!Object.keys(changes).length) return null;
    debugPushHistory(L, label, changes);
    save();
    return changes;
  }

  function debugForgetWS(kind, id) {
    if (!S || !object(S.debugLedger)) return;
    const map = kind === 'skill' ? S.debugLedger.skills : S.debugLedger.weapons;
    if (object(map)) delete map[Number(id)];
    save();
  }

  function debugLedgerSummary() {
    const L = S && object(S.debugLedger) ? S.debugLedger : null;
    if (!L) return { hasData: false, entries: [], history: [], removable: 0 };
    const entries = [];
    const addProp = (id, e, kind, name) => {
      const now = kind === 'gold' ? Number(S.goldPoint) || 0 : kind === 'goldCup' ? Number(S.goldCup) || 0 : Number(S.props[id]) || 0;
      const before = Math.max(0, Number(e && e.before) || 0);
      const granted = Math.max(0, Number(e && e.granted) || 0);
      const remove = Math.min(granted, Math.max(0, now - before));
      if (remove > 0) entries.push({ kind, id, name, remove, before, granted, current: now });
    };
    for (const id of Object.keys(L.props || {})) {
      const def = propMap.getValue(Number(id));
      addProp(id, L.props[id], 'prop', def ? def.name : ('道具#' + id));
    }
    if (object(L.gold)) addProp(8, L.gold, 'gold', '金松果');
    if (object(L.goldCup)) addProp(40, L.goldCup, 'goldCup', '金杯');
    const addWS = (map, kind) => {
      for (const id of Object.keys(map || {})) {
        const e = map[id];
        const list = kind === 'weapon' ? S.weapons : S.skills;
        const now = debugLevelOf(list, id);
        if (!now) continue;
        const before = Math.max(0, Number(e && e.before) || 0);
        const granted = Math.max(0, Number(e && e.granted) || 0);
        if (now > before && now <= granted) {
          const def = (kind === 'weapon' ? weaponsMap : skillsMap).getValue(Number(id));
          entries.push({ kind, id: Number(id), name: def ? def.name : (kind + '#' + id),
            mode: before > 0 ? 'restore' : 'remove', before, granted, current: now });
        }
      }
    };
    addWS(L.weapons, 'weapon');
    addWS(L.skills, 'skill');
    const gearKeys = new Set((Array.isArray(S.gears) ? S.gears : []).map((g) => String(g.key)));
    for (const key of (Array.isArray(L.gears) ? L.gears : [])) {
      if (!gearKeys.has(String(key))) continue;
      const g = (Array.isArray(S.gears) ? S.gears : []).find((x) => String(x.key) === String(key));
      const def = g && gearMap.getValue(g.id);
      entries.push({ kind: 'gear', key: String(key), name: def ? def.name : '装备', remove: 1 });
    }
    const exp = object(L.exp) ? {
      levels: Math.max(0, Number(L.exp.levels) || 0),
      grantedExp: Math.max(0, Number(L.exp.grantedExp) || 0),
      stats: object(L.exp.stats) ? L.exp.stats : null,
    } : null;
    const history = (Array.isArray(L.history) ? L.history : []).slice(-20);
    return { hasData: entries.length > 0 || history.length > 0, entries, history, removable: entries.length, exp, createdAt: Number(L.createdAt) || 0 };
  }

  function clearDebugGains() {
    if (!S) return { ok: false, msg: '还没有存档' };
    const sum = debugLedgerSummary();
    if (!sum.entries.length) return { ok: false, msg: '没有可回收的调试所得', summary: sum };
    const removed = [];
    for (const e of sum.entries) {
      if (e.kind === 'prop') {
        const left = Math.max(0, (Number(S.props[e.id]) || 0) - e.remove);
        if (left > 0) S.props[e.id] = left; else delete S.props[e.id];
        removed.push(e.name + '×' + e.remove);
      } else if (e.kind === 'gold') {
        S.goldPoint = Math.max(0, (Number(S.goldPoint) || 0) - e.remove);
        removed.push('金松果×' + e.remove);
      } else if (e.kind === 'goldCup') {
        S.goldCup = Math.max(0, (Number(S.goldCup) || 0) - e.remove);
        removed.push('金杯×' + e.remove);
      } else if (e.kind === 'weapon' || e.kind === 'skill') {
        const list = e.kind === 'weapon' ? S.weapons : S.skills;
        const at = list.findIndex((x) => Number(String(x).split(':')[0]) === Number(e.id));
        if (at >= 0) {
          if (e.mode === 'remove') list.splice(at, 1);
          else list[at] = Number(e.id) + ':' + e.before;
          removed.push(e.name + (e.mode === 'remove' ? '（移除）' : '（还原到 Lv' + e.before + '）'));
        }
      } else if (e.kind === 'gear') {
        const beforeLen = (Array.isArray(S.gears) ? S.gears : []).length;
        S.gears = (Array.isArray(S.gears) ? S.gears : []).filter((g) => String(g.key) !== String(e.key));
        if (S.gears.length !== beforeLen) removed.push(e.name + '（装备）');
      }
    }
    const L = debugLedgerEnsure();
    L.props = {}; L.gold = null; L.goldCup = null; L.exp = null;
    L.weapons = {}; L.skills = {}; L.gears = []; L.clearedAt = Date.now();
    L.history.push({ at: Date.now(), label: '清理调试所得', cleared: removed.length });
    if (L.history.length > DEBUG_LEDGER_MAX_HISTORY) L.history.splice(0, L.history.length - DEBUG_LEDGER_MAX_HISTORY);
    save();
    return { ok: true, removed, summary: debugLedgerSummary(), msg: '已清理 ' + removed.length + ' 项调试所得' };
  }
