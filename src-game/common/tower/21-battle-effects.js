  function layerStartHeal(run, mode) {
    const ref = Math.max(1, Number(run.lastMaxHp) || 0);
    if (mode === 'endless') healAbs(run, D().ENDLESS_LAYER_HEAL_PCT, ref);
  }

  // 深拷贝一份对局状态（优先用 structuredClone，退回 JSON —— 用 Object.assign 会被 __proto__ 坑到）。
  function cloneRun(run) {
    if (typeof structuredClone === 'function') { try { return structuredClone(run); } catch (e) {  } }
    return JSON.parse(JSON.stringify(run));
  }

  function snapshotBattle(run) {
    if (!run || run.mode !== 'endless') return null;
    const snap = cloneRun(run);
    delete snap.retrySnap;
    delete snap.attempt;          // 令牌不能带回来，否则回滚后就「这场还没结束」了
    run.retrySnap = snap;
    return snap;
  }

  function skipPlaybackAllowed(mode, layer) {
    if (mode !== 'endless') return false;
    const from = Math.max(1, Math.floor(Number(D().ENDLESS_SKIP_LAYER) || 10));
    return Math.max(1, Math.floor(Number(layer) || 1)) >= from;
  }

  // 手上有没有铸币（以及有没有可用的快照）。
  function canRetry(run) {
    return !!(run && run.mode === 'endless' && Number(run.retryToken) > 0 && run.retrySnap);
  }

  function retryBattle() {
    const e = endless(), run = e.run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    if (!(Number(run.retryToken) > 0)) return { ok: false, msg: '没有铸币（可在试炼商店购买）。' };
    if (!run.retrySnap) return { ok: false, msg: '没有可回滚的战斗记录。' };
    const snap = cloneRun(run.retrySnap);
    snap.retryToken = Number(run.retryToken) - 1;
    snap.retrySnap = null;                           // 回滚后旧快照作废，下一场会重新拍
    delete snap.attempt;
    delete snap.pendingRetry;
    e.run = snap;
    save();
    return { ok: true, layer: snap.layer, left: snap.retryToken };
  }

  function interruptBattle(mode, token) {
    const run = mode === 'tower' ? tower().run : endless().run;
    if (!run || run.attempt !== token) return false;
    delete run.attempt;
    save();
    return true;
  }
  const HERO_SOURCE = Object.freeze({
    tl: { hero: '螳螂大侠', short: '螳螂', color: '#2f7a52' },
    xh: { hero: '仙鹤大侠', short: '仙鹤', color: '#2f5f9e' },
    xm: { hero: '熊猫大侠', short: '熊猫', color: '#8a5a20' },
  });

  function ultHitsOf(result, def) {
    if (!result || !Array.isArray(result.rounds) || !def) return 0;
    let n = 0;
    for (const r of result.rounds) {
      if (!r || r.ultName !== def.ult) continue;
      if (r.dodge || r.jueDui || r.reboundHurt || r.fakeDie) continue;
      if (!(Number(r.dmg) > 0)) continue;
      n++;
    }
    return n;
  }

  // 三侠大招留下的「本层削弱」：按实际命中次数逐次累加，数值随机浮动并各有本层上限。
  // · 螳螂「重伤」：每次 −pctRange 的生命上限，本层累计最多 −capPct（多层相乘后不超过这个总量）；
  function applyHeroDebuff(run, entry, result) {
    if (!entry || entry.kind !== 'hero') return null;
    const def = D().HERO_DEBUFF[entry.anim];
    if (!def) return null;
    const hits = ultHitsOf(result, def);
    if (hits <= 0) return null;
    if (!Array.isArray(run.debuffs)) run.debuffs = [];
    const src = HERO_SOURCE[entry.anim] || { hero: '大侠', short: '大侠', color: '#7a4a18' };
    const layer = Math.max(1, Math.floor(Number(run.layer) || 1));
    const mine = run.debuffs.filter((d) => d && d.from === entry.anim);
    const range = Array.isArray(def.pctRange) && def.pctRange.length === 2
      ? [Math.max(0, Number(def.pctRange[0]) || 0), Math.max(0, Number(def.pctRange[1]) || 0)]
      : [Math.max(0, Number(def.pct) || 0), Math.max(0, Number(def.pct) || 0)];
    const rollPct = () => range[0] + Math.random() * Math.max(0, range[1] - range[0]);
    const maxTimes = Math.max(1, Math.floor(Number(def.maxTimes) || 1));
    const added = [];
    for (let i = 0; i < hits; i++) {
      const soFar = mine.length + added.length;
      let d = null;
      if (def.kind === 'stat') {
        if (soFar >= maxTimes) break;
        const stat = ['power', 'agility', 'speed'][Math.floor(Math.random() * 3)];
        const label = { power: '力量', agility: '敏捷', speed: '速度' }[stat];
        const pct = rollPct();
        d = { from: entry.anim, hero: src.hero, short: src.short, color: src.color,
          kind: 'stat', stat, pct, name: def.name, times: soFar + 1,
          text: label + ' −' + Math.round(pct * 100) + '%' };
      } else if (def.kind === 'lock') {
        if (soFar >= maxTimes) break;

        const locked = mine.concat(added).map((x) => x && x.what + ':' + x.id);
        const st = isHeroRun(run) ? run.hero : S(), pool = [];
        const nameOf = (map, id) => { const dd = map && map.getValue(id); return dd ? dd.name : ('#' + id); };
        for (const raw of st.weapons || []) {
          const id = Number(String(raw).split(':')[0]);
          if (locked.indexOf('weapon:' + id) >= 0) continue;
          pool.push({ what: 'weapon', id, name: nameOf(weaponsMap, id) });
        }
        for (const raw of st.skills || []) {
          const id = Number(String(raw).split(':')[0]);
          if (id === 13) continue;
          if (locked.indexOf('skill:' + id) >= 0) continue;
          pool.push({ what: 'skill', id, name: nameOf(skillsMap, id) });
        }
        if (!pool.length) break;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        d = { from: entry.anim, hero: src.hero, short: src.short, color: src.color,
          kind: 'lock', what: pick.what, id: pick.id, name: def.name, times: soFar + 1,
          text: '锁住' + (pick.what === 'weapon' ? '武器' : '技能') + '「' + pick.name + '」' };
      } else {
        // 生命上限：按累计削减总量封顶（多层是相乘的，所以要按 1−Π(1−p) 算）。
        // 余量不足 1 个百分点就不再落新条目了 —— 否则会堆出一串 0.3% / 0.04% 的废条目。
        const cap = Math.max(0, Number(def.capPct) || 0);
        const used = 1 - mine.concat(added).reduce((a, x) => a * (1 - (Number(x.pct) || 0)), 1);
        const left = cap - used;
        if (left < 0.01) break;                             // 本层已经削到上限（或只差不到 1%）
        const pct = Math.min(left, rollPct());
        d = { from: entry.anim, hero: src.hero, short: src.short, color: src.color,
          kind: 'maxHp', pct, name: def.name, times: soFar + 1,
          text: '生命上限 −' + Math.round(pct * 100) + '%' };
      }
      if (!d) break;
      // 记下是哪一层吃的削弱（正常流程里进新层就会被 advanceLayer 清掉；
      // 这个字段主要用于存档校对与调试台观察）。
      d.layer = layer;
      run.debuffs.push(d);
      added.push(d);
    }
    // 返回这一场新落下的最后一条（界面拿它飘字 / 存档）；一条都没落下就返回 null。
    return added.length ? added[added.length - 1] : null;
  }
