  // 联机战报在服务端 `combats` 里已有完整录像；存档只需保留消息列表用的摘要。
  // `online.combatId` 是「服务端可重放」的凭证，缺它的离线战报仍保留整段 result。
  function compactOnlineBattle(entry) {
    const ref = ONLINE && object(entry) && object(entry.online)
      && typeof entry.online.combatId === 'string' && entry.online.combatId;
    if (!ref) return entry;

    if (object(entry.result) && !Array.isArray(entry.result.rounds)
      && object(entry.me) && Object.keys(entry.me).length <= 2
      && object(entry.foe) && Object.keys(entry.foe).length <= 2
      && (entry.winner === 0 || entry.winner === 1)) return entry;
    const source = object(entry.result) ? entry.result : {};
    const winner = (source.winner === 0 || source.winner === 1) ? source.winner
      : (entry.winner === 0 ? 0 : 1);
    entry.me = object(entry.me) ? { name: String(entry.me.name || ''), level: Math.max(1, integer(entry.me.level, 1, 1)) } : null;
    entry.foe = object(entry.foe) ? { name: String(entry.foe.name || ''), level: Math.max(1, integer(entry.foe.level, 1, 1)) } : null;
    entry.result = {
      winner,
      maxHp: Array.isArray(source.maxHp) && source.maxHp.length === 2 ? source.maxHp.slice(0, 2) : null,
    };
    entry.online = Object.assign({}, entry.online);
    entry.winner = winner;
    return entry;
  }
  function validBattle(entry) {
    if (!object(entry) || !object(entry.me) || !object(entry.foe)) return false;

    if (ONLINE && object(entry.online) && typeof entry.online.combatId === 'string' && entry.online.combatId) return true;
    return object(entry.result)
      && Array.isArray(entry.result.rounds) && entry.result.rounds.length > 0 && entry.result.rounds.length <= 240
      && Array.isArray(entry.result.maxHp) && entry.result.maxHp.length === 2 && entry.result.maxHp.every((hp) => Number.isFinite(hp) && hp > 0)
      && entry.result.rounds.every((round) => object(round) && (round.attacker === 0 || round.attacker === 1)
        && Array.isArray(round.hpAfter) && round.hpAfter.length === 2 && round.hpAfter.every((hp) => Number.isFinite(hp) && hp >= 0))
      && (entry.result.winner === 0 || entry.result.winner === 1);
  }
  function normalizeBattleHistory(list) {
    return (Array.isArray(list) ? list : []).filter(validBattle).slice(0, BATTLE_HISTORY_LIMIT);
  }
  function trimBattleHistory(slot) {
    if (!Array.isArray(slot.battles)) slot.battles = [];
    else if (slot.battles.length > BATTLE_HISTORY_LIMIT) slot.battles.splice(BATTLE_HISTORY_LIMIT);
    return slot.battles;
  }
  function battlePayloadNeedsTrim(raw) {
    if (!object(raw)) return false;
    const slots = [raw, raw.__dualOther];
    if (object(raw.__dualSaves)) for (const mode of SAVE_SLOTS) slots.push(raw.__dualSaves[mode]);
    return slots.some((slot) => object(slot) && Array.isArray(slot.battles) && slot.battles.length > BATTLE_HISTORY_LIMIT);
  }
  function normalizeWoodBest(raw) {
    if (!object(raw)) return null; // 旧档没有分项，不能从总伤害猜出三类。
    return {
      handDamage: integer(raw.handDamage, 0),
      weaponDamage: integer(raw.weaponDamage, 0),
      skillDamage: integer(raw.skillDamage, 0),
    };
  }

  function recordWoodBattle(result) {
    if (!S || !result || !Array.isArray(result.rounds) || !result.rounds.length) return null;
    const current = { handDamage: 0, weaponDamage: 0, skillDamage: 0, total: 0 };
    const types = { common: 'handDamage', weapon: 'weaponDamage', skill: 'skillDamage' };
    for (const round of result.rounds) {
      if (!round || round.attacker !== 0 || round.selfDot) continue;
      const damage = integer(round.dmg, 0);
      current.total += damage;
      if (types[round.action]) current[types[round.action]] += damage;
    }
    const best = normalizeWoodBest(S.woodBest) || { handDamage: 0, weaponDamage: 0, skillDamage: 0 };
    for (const key of Object.keys(best)) best[key] = Math.max(best[key], current[key]);
    S.woodBest = best;
    S.woodCount = integer(S.woodCount, 0) + 1;
    S.woodDamage = Math.max(integer(S.woodDamage, 0), current.total);
    save();
    return { current, best: clone(best), totalBest: S.woodDamage, count: S.woodCount };
  }
  let battleKeySeq = 1;
  function recordBattle(entry) {
    if (!validBattle(entry)) return null;
    let snapshot;
    try {

      const compact = ONLINE && object(entry) && object(entry.online)
        && typeof entry.online.combatId === 'string' && entry.online.combatId;
      snapshot = compact ? compactOnlineBattle(Object.assign({}, entry)) : clone(entry);
    } catch (e) { return null; }
    const history = trimBattleHistory(S);
    do { snapshot.id = 'b' + Date.now() + '_' + battleKeySeq++; } while (history.some((battle) => battle && battle.id === snapshot.id));
    snapshot.createdAt = Date.now();
    snapshot.kind = typeof snapshot.kind === 'string' ? snapshot.kind : '挑战';
    snapshot.region = integer(snapshot.region, 0);
    snapshot.winner = (object(snapshot.result) && (snapshot.result.winner === 0 || snapshot.result.winner === 1))
      ? snapshot.result.winner
      : (snapshot.winner === 0 ? 0 : 1);
    // 联机战报只留摘要：完整录像已经在服务端 `combats`（`/api/replay/:id`）。
    compactOnlineBattle(snapshot);
    S.battles = [snapshot].concat(history).slice(0, BATTLE_HISTORY_LIMIT);
    bumpBattleDaily(snapshot.winner === 0, snapshot.kind);
    save();

    return snapshot;
  }
  function battleHistory() { return clone(S ? trimBattleHistory(S) : []); }

  function msgSeenAt() { return Math.max(0, integer(S && S.msgSeenAt, 0, 0)); }
  function markMessagesSeen() {
    const newest = (S && Array.isArray(S.battles) && S.battles.length) ? (Number(S.battles[0].createdAt) || 0) : 0;
    // 没有消息时不动记账：否则开一次消息页会把时间戳推到现在，
    if (!newest) return 0;
    if (newest > msgSeenAt()) { S.msgSeenAt = newest; save(); }
    return S.msgSeenAt;
  }
