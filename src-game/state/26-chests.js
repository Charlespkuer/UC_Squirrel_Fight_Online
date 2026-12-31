  // 原版客户端只负责「展示奖品 + 播放动画」，真正的奖品由服务端 `chest.do` 下发。
  function rollBlackChestGear() {
    const roll = Math.random();
    let setId;
    if (roll < 0.10) setId = Math.random() < 0.5 ? 71 : 72;
    else if (roll < 0.40) setId = 46;
    else setId = 47;
    const ids = gearIdsForSet(setId);
    if (!ids.length) return null;
    const id = ids[Math.floor(Math.random() * ids.length)];
    const def = gearMap.getValue(id);
    return { kind: 'gear', id, count: 1, name: def ? def.name : '黑装' };
  }

  function rollChestReward(kind) {
    const r = Math.random();
    const prop = (id, count) => {
      const p = propMap.getValue(id);
      return { kind: 'prop', id, count, name: p ? p.name : '道具' };
    };

    if (kind === 'gold') {

      if (!blackGearEnabled()) {
        if (r < 0.04) return prop(106, 1);
        if (r < 0.14) return prop(105, 2);
        if (r < 0.26) return prop(105, 1);
        if (r < 0.51) return { kind: 'gold', count: 500 + Math.floor(Math.random() * 3) * 250, name: '金松果' };
        if (r < 0.54) return { kind: 'points', count: 12, name: '基础属性点' };
        if (r < 0.62) return { kind: 'points', count: 10, name: '基础属性点' };
        if (r < 0.76) return { kind: 'points', count: 8, name: '基础属性点' };
        return { kind: 'points', count: 6, name: '基础属性点' };
      }

      if (r < 0.04) return prop(106, 1);
      if (r < 0.14) return prop(105, 2);
      if (r < 0.26) return prop(105, 1);
      if (r < 0.41) return { kind: 'gold', count: 500 + Math.floor(Math.random() * 3) * 250, name: '金松果' };
      if (r < 0.49) return prop(80, 1);
      if (r < 0.51) return rollBlackChestGear() || prop(80, 1);
      if (r < 0.54) return { kind: 'points', count: 12, name: '基础属性点' };
      if (r < 0.62) return { kind: 'points', count: 10, name: '基础属性点' };
      if (r < 0.76) return { kind: 'points', count: 8, name: '基础属性点' };
      return { kind: 'points', count: 6, name: '基础属性点' };
    }
    if (r < 0.03) return prop(106, 1);
    if (r < 0.18) return prop(105, 1);
    if (r < 0.33) return prop(26, 5 + Math.floor(Math.random() * 6));
    if (r < 0.50) return prop(87, 1 + Math.floor(Math.random() * 2));
    if (r < 0.75) return { kind: 'gold', count: 300 + Math.floor(Math.random() * 5) * 50, name: '金松果' };
    return { kind: 'hatch', count: 100, name: '孵化点' };
  }

  // 联机金宝箱的“其它奖励”池：只收非属性奖励；属性点由 beginChest 固定发。
  const CHEST_OTHER_ROWS = Object.freeze({
    gem6: Object.freeze({ weight: 4, label: '6 级宝石 ×1' }),
    gem5x2: Object.freeze({ weight: 10, label: '5 级宝石 ×2' }),
    gem5x1: Object.freeze({ weight: 12, label: '5 级宝石 ×1' }),
    gold: Object.freeze({ weight: 15, label: '金松果 500/750/1000' }),
    card: Object.freeze({ weight: 8, label: '黑色卡片 ×1' }),
    blackGear: Object.freeze({ weight: 2, label: '完整黑装 ×1' }),
  });
  function chestOtherRows() {
    const black = blackGearEnabled();
    const keys = ['gem6', 'gem5x2', 'gem5x1', 'gold'].concat(black ? ['card', 'blackGear'] : []);
    return keys.map((key) => {
      const row = CHEST_OTHER_ROWS[key];
      return {
        key,
        weight: key === 'gold' && !black ? 25 : row.weight,
        label: row.label,
      };
    });
  }
  function rollChestOtherReward() {
    const rows = chestOtherRows();
    if (!rows.length) return null;
    const total = rows.reduce((sum, row) => sum + row.weight, 0);
    let r = Math.random() * total;
    let picked = rows[rows.length - 1];
    for (const row of rows) {
      r -= row.weight;
      if (r < 0) { picked = row; break; }
    }
    const prop = (id, count) => {
      const p = propMap.getValue(id);
      return { kind: 'prop', id, count, name: p ? p.name : '道具' };
    };
    if (picked.key === 'gem6') return prop(106, 1);
    if (picked.key === 'gem5x2') return prop(105, 2);
    if (picked.key === 'gem5x1') return prop(105, 1);
    if (picked.key === 'gold') {
      return { kind: 'gold', count: 500 + Math.floor(Math.random() * 3) * 250, name: '金松果' };
    }
    if (picked.key === 'card') return prop(80, 1);
    if (picked.key === 'blackGear') return rollBlackChestGear() || prop(80, 1);
    return null;
  }
  function chestOtherOdds() {
    if (!ONLINE) return [];
    const rows = chestOtherRows();
    const total = rows.reduce((sum, row) => sum + row.weight, 0);
    if (!total) return [];
    return rows.map((row) => ({ key: row.key, label: row.label, chance: row.weight / total }));
  }

  // 金宝箱固定属性点：先掷出完整分配并落 pending，界面第一页展示的就是最终值；
  // 领取时按同一份分配入账。
  function rollPointGain(count) {
    const out = { power: 0, agility: 0, speed: 0, hp: 0 };
    const n = Math.max(0, Math.floor(Number(count) || 0));
    for (let i = 0; i < n; i++) {
      const target = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
      out[target] += STAT_GAIN[target];
    }
    return out;
  }
  function applyPointGain(save, gain) {
    if (!object(save) || !object(gain)) return;
    for (const key of ['power', 'agility', 'speed']) save[STAT_FIELDS[key]] += Math.max(0, integer(gain[key], 0));
    save.maxHp += Math.max(0, integer(gain.hp, 0));
  }
  function normalizePointGain(raw) {
    if (!object(raw)) return null;
    const out = {
      power: Math.max(0, integer(raw.power, 0)),
      agility: Math.max(0, integer(raw.agility, 0)),
      speed: Math.max(0, integer(raw.speed, 0)),
      hp: Math.max(0, integer(raw.hp, 0)),
    };
    if (out.hp % 5 !== 0) return null;
    if (out.power + out.agility + out.speed + out.hp / 5 !== CHEST_FIXED_POINTS) return null;
    return out;
  }

  // 金宝箱等来源的属性点直接落到四维，避免再产生待分配点。
  function allocateRandomPointsTo(save, count) {
    const out = { power: 0, agility: 0, speed: 0, hp: 0 };
    if (!save || !(Number(count) > 0)) return out;
    let n = Math.max(0, Math.floor(Number(count) || 0));
    if (!ONLINE) {
      const used = save.power + save.agility + save.speed + Math.floor(save.maxHp / 5);
      n = Math.min(n, Math.max(0, STAT_HARD_CAP - used));
    }
    for (let i = 0; i < n; i++) {
      const target = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
      save[STAT_FIELDS[target]] += STAT_GAIN[target];
      out[target] += STAT_GAIN[target];
    }
    return out;
  }

  function canGrantChestReward(reward) {
    if (!reward || !(Number(reward.count) > 0)) return false;
    if (reward.kind === 'prop') return !!propMap.getValue(Number(reward.id));
    if (reward.kind === 'gear') return S.gears.length < gearCapacity();
    return ['points', 'gold', 'hatch'].includes(String(reward.kind));
  }
  function grantChestReward(reward) {
    if (!reward || !(Number(reward.count) > 0)) return false;
    if (reward.kind === 'prop') {
      const id = Number(reward.id);
      if (!propMap.getValue(id)) return false;
      S.props[id] = (S.props[id] || 0) + Number(reward.count);
    } else if (reward.kind === 'points') {
      allocateRandomPointsTo(S, reward.count);
    } else if (reward.kind === 'gold') {
      addGold(Number(reward.count));
    } else if (reward.kind === 'hatch') {
      S.hatchPoint = (S.hatchPoint || 0) + Number(reward.count);
    } else if (reward.kind === 'gear') {
      if (!blackGearEnabled() && isBlackGearId(reward.id)) return false;
      if (S.gears.length >= gearCapacity()) return false;
      if (!insertGear(Number(reward.id), randomExtForQuality(5))) return false;
    } else return false;
    return true;
  }

  function chestState() { return S && S.chestPending ? clone(S.chestPending) : null; }

  function beginChest(id) {
    id = Number(id) || 90;
    if (id !== 90) return { ok: false, msg: '只有金宝箱可以打开' };
    if (S.chestPending) return { ok: false, msg: '还有未领取的开箱结果，请先领取' };
    if ((S.props[90] || 0) <= 0) return { ok: false, msg: '没有金宝箱' };
    S.props[90]--;
    if (S.props[90] <= 0) delete S.props[90];
    if (ONLINE) {
      const other = rollChestOtherReward() || chestOtherDefaultReward();
      const pointsGain = rollPointGain(CHEST_FIXED_POINTS);
      S.chestPending = { propId: 90, points: CHEST_FIXED_POINTS, pointsGain, reward: other };
      save();
      return { ok: true, pending: chestState(),
        msg: '打开金宝箱：基础属性点 ×' + CHEST_FIXED_POINTS + '（自动随机分配） + ' + other.name + ' ×' + other.count };
    }
    const reward = rollChestReward('gold');
    S.chestPending = { propId: 90, reward };
    save();
    return { ok: true, pending: chestState(), msg: '打开金宝箱：' + reward.name + ' ×' + reward.count };
  }

  function confirmChest() {
    const p = S.chestPending;
    if (!p) return { ok: false, msg: '没有待领取的开箱结果' };
    const reward = p.reward;
    const points = Math.max(0, Math.floor(Number(p.points) || 0));
    const pointsGain = points > 0 ? (normalizePointGain(p.pointsGain) || rollPointGain(points)) : null;
    if (!canGrantChestReward(reward)) return { ok: false, msg: '开箱奖励暂时无法领取（装备栏已满或数据异常）' };
    const roomBefore = reward.kind === 'points' ? Math.max(0, Math.floor(statCapRoom())) : null;
    if (!grantChestReward(reward)) return { ok: false, msg: '开箱奖励无效' };
    if (pointsGain) applyPointGain(S, pointsGain);
    delete S.chestPending;
    save();
    const capped = roomBefore != null && roomBefore < Number(reward.count);
    const parts = [];
    if (pointsGain) parts.push('基础属性点 ×' + points + '（已自动随机分配）');
    parts.push(reward.name + ' ×' + reward.count + (reward.kind === 'points' ? '（已自动随机分配）' : ''));
    return { ok: true, points, pointsGain, reward,
      msg: '领取' + parts.join(' + ') +
        (capped ? '（属性点已达硬上限 ' + STAT_HARD_CAP + '，超出部分未入账）' : '') };
  }

  function settlePendingChest(opts) {
    if (!S || !S.chestPending) return false;
    const p = S.chestPending;
    const points = Math.max(0, Math.floor(Number(p.points) || 0));
    const pointsGain = points > 0 ? (normalizePointGain(p.pointsGain) || rollPointGain(points)) : null;
    if (!canGrantChestReward(p.reward)) return false;
    if (!grantChestReward(p.reward)) return false;
    if (pointsGain) applyPointGain(S, pointsGain);
    delete S.chestPending;
    if (!(opts && opts.save === false)) save();
    return true;
  }

  function openChestProp(id) {
    id = Number(id);
    if (id === 79) {
      if ((S.props[79] || 0) <= 0) return { ok: false, msg: '没有该道具' };
      S.props[79]--;
      if (S.props[79] <= 0) delete S.props[79];
      const reward = rollChestReward('magic');
      grantChestReward(reward);

      const card = blackGearEnabled() ? 1 : 0;
      if (card) S.props[80] = (S.props[80] || 0) + card;
      save();
      return {
        ok: true, id, reward, card,
        msg: '打开魔法袋：' + reward.name + ' ×' + reward.count + (card ? '；额外获得黑色卡片 ×1' : ''),
      };
    }
    if (id !== 90) return { ok: false, msg: '不是可开启的宝箱' };
    if (S.chestPending) return { ok: false, msg: '还有未领取的开箱结果，请先领取' };
    const begin = beginChest(90);
    if (!begin.ok) return begin;
    return confirmChest();
  }
