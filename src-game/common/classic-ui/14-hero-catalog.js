  const HERO_PICK_LIMIT = 3;
  const heroLevelText = (level) => {
    const n = Math.max(1, Math.min(15, Math.floor(Number(level) || 1)));
    return n > 10 ? '真' + (n - 10) : 'Lv.' + n;
  };
  function heroSourceStats(hero) {
    const raw = (typeof hero.stats === 'function' ? hero.stats() : hero.stats) || {};
    const maxHp = Math.max(0, Math.round(Number(raw.maxHp != null ? raw.maxHp : raw.hp) || 0));
    return { power: Math.max(0, Math.round(Number(raw.power) || 0)),
      agility: Math.max(0, Math.round(Number(raw.agility) || 0)),
      speed: Math.max(0, Math.round(Number(raw.speed) || 0)), maxHp, hp: maxHp };
  }
  function heroRefItems(hero) {
    const out = [];
    for (const kind of ['weapon', 'skill']) {
      const list = Array.isArray(hero[kind === 'weapon' ? 'weapons' : 'skills'])
        ? hero[kind === 'weapon' ? 'weapons' : 'skills'] : [];
      for (const raw of list) {
        const hit = /^(\d+):(\d+)$/.exec(String(raw));
        if (!hit) continue;
        const id = Number(hit[1]), level = Math.max(1, Math.min(15, Number(hit[2]) || 1));
        const def = kind === 'weapon'
          ? (State.weaponInst ? State.weaponInst(id + ':' + level) : null)
          : (State.skillInst ? State.skillInst(id + ':' + level) : null);
        out.push({ kind, id, level, ref: (kind === 'weapon' ? 'w:' : 's:') + id,
          name: (def && def.name) || ((kind === 'weapon' ? '武器 ' : '技能 ') + id),
          desc: (def && (def.remark || def.desc)) || '' });
      }
    }
    return out;
  }
  function heroCatalogOf(kind) {
    try {
      if (!window.TowerHero || typeof TowerHero.catalog !== 'function') return [];
      return TowerHero.catalog().filter((it) => it.kind === kind);
    } catch (e) { return []; }
  }
  function heroPickRefs(hero) {
    return (Array.isArray(hero.picks) ? hero.picks : []).map((it) => ({ kind: it.kind, id: Number(it.id) }));
  }
  function heroPickKey(it) { return it.kind + ':' + Number(it.id); }
