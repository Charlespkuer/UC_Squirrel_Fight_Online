  function patrolTollRows(run) {
    if (!run) return [];
    const agg = Object.create(null);
    const touch = (id, def) => (agg[id] || (agg[id] = { id: id, def: def, row: null, alive: 0, broken: 0 }));

    for (const row of (run.permanent || []).concat(run.limited || [])) {
      const def = D().BUFF_BY_ID[row && row.id];
      if (!row || !def) continue;
      if (D().hasTag(def, 'hidden') || D().hasTag(def, 'story') || D().isBladeId(def.id) || def.kind === 'instant') continue;
      const stacks = Math.max(0, Math.floor(Number(row.stacks) || 0));
      if (stacks <= 0) continue;
      const a = touch(row.id, def);
      if (!a.row) a.row = row;
      a.alive += stacks;
    }

    for (const m of (run.brokenMarks || [])) {
      const def = brandDefOfMark(m);
      if (!def || D().hasTag(def, 'hidden')) continue;
      touch(def.id, def).broken = brokenCopiesOf(run, def);
    }
    const out = [];
    for (const id of Object.keys(agg)) {
      const a = agg[id];
      const stacks = a.alive + a.broken;
      if (stacks <= 0) continue;
      out.push({ ref: (a.row && a.row.uid != null) ? a.row.uid : ('brand:' + id), id: id,
        name: a.def.name, rarity: Number(a.def.rarity) || 0, cat: a.alive > 0 ? 'row' : 'brand',
        def: a.def, row: a.row, alive: a.alive, broken: a.broken, stacks: stacks,
        slotFree: a.row ? rowFreeOf(a.row) : false, enchMul: a.row ? rowEnchMulOf(a.row) : 1 });
    }

    const insc = Object.create(null);
    for (const row of (run.permanent || [])) {
      if (!row) continue;
      if (rowFreeOf(row)) insc.C37 = (insc.C37 || 0) + 1;
      for (const eid of rowEnchantsOf(row)) insc[eid] = (insc[eid] || 0) + 1;
    }
    for (const id of Object.keys(insc)) {
      const def = D().BUFF_BY_ID[id];
      // 隐藏的铭文仍可交给巡视魔王。
      if (!def || def.kind !== 'inscription') continue;
      out.push({ ref: 'insc:' + id, id: id, name: def.name, rarity: Number(def.rarity) || 0, cat: 'insc',
        def: def, row: null, alive: insc[id], broken: 0, stacks: insc[id], slotFree: false, enchMul: 1 });
    }
    return out;
  }

  function patrolTollCandidates(runArg) {
    const run = runArg || endless().run;
    if (!run) return { top: -1, list: [] };
    const rows = patrolTollRows(run);
    if (!rows.length) return { top: -1, list: [] };
    const top = rows.reduce((a, x) => Math.max(a, x.rarity), 0);
    const list = rows.filter((x) => x.rarity === top).map((x) => ({
      ref: x.ref, id: x.id, name: x.name, rarity: x.rarity, kind: x.def.kind, cat: x.cat,
      stacks: Math.max(1, x.stacks), alive: x.alive, broken: x.broken,

      slotFree: x.slotFree === true, enchMul: x.enchMul,
    }));
    return { top: top, list: list };
  }

  function payPatrolToll(a, b) {
    const byRun = !!(a && typeof a === 'object');
    const run = byRun ? a : endless().run;
    const ref = byRun ? b : a;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    const all = patrolTollRows(run);
    const cand = all.find((x) => String(x.ref) === String(ref)) || all.find((x) => x.id === ref);
    if (!cand) return { ok: false, msg: '找不到这个增益。' };
    const def = cand.def || {};
    const stacks = Math.max(1, Math.floor(Number(cand.stacks) || 1));
    const note = () => {
      run.patrolTolls = (Array.isArray(run.patrolTolls) ? run.patrolTolls : [])
        .concat([{ id: cand.id, name: def.name || cand.id, stacks: stacks, rarity: Number(def.rarity) || 0, layer: run.layer }]);
    };

    if (cand.cat === 'insc') {
      note();
      const free = !!(def.mods && def.mods.pickPermanentFree);
      let undone = null;
      if (free) {
        const enchanted = (run.permanent || []).filter((b) => b && rowFreeOf(b));
        if (enchanted.length) {
          undone = enchanted[Math.floor(Math.random() * enchanted.length)];
          undone.slotFree = false;
          syncSlotFree(run);
        }
      } else {

        const marked = (run.permanent || []).filter((b) => b && rowEnchantsOf(b).indexOf(cand.id) >= 0);
        if (marked.length) {
          undone = marked[Math.floor(Math.random() * marked.length)];
          undone.enchants = rowEnchantsOf(undone).filter((x) => x !== cand.id);
          let mul = 1;
          for (const eid of undone.enchants) {
            const ed = D().BUFF_BY_ID[eid] || {};
            mul *= Math.max(1, Number(ed.mods && ed.mods.pickPermanentMul) || 1);
          }
          undone.enchMul = mul;
        }
      }
      logBuff(run, cand.id, 'lose', { detail: '巡逻收缴：随机取消一份附魔（' +
        (undone ? (D().BUFF_BY_ID[undone.id] || {}).name : '无') + '）' });
      save();

      const over = free && permUsed(run) > permSlots(run);
      if (over) run.phase = 'patrolDiscard';
      return { ok: true, id: cand.id, name: def.name, undone: undone ? undone.id : null, needDiscard: over };
    }

    if (cand.broken > 0) {
      note();
      const done = loseOneBrokenCopy(run, def);
      if (!done) return { ok: false, msg: '这一份已损毁的烙印已经找不到了。' };

      const back = !poolFilter(run, def) ? returnBuffToPool(run, cand.id) : false;
      logBuff(run, cand.id, 'lose', { detail: '巡逻收缴：已损毁层 -1' + (back ? '（已退回 buff 池）' : '') });
      save();
      return { ok: true, id: cand.id, name: def.name, broken: true, backToPool: back,
        left: Math.max(0, stacks - 1) };
    }

    const row = cand.row;
    const hit = findRowRef(run, row && row.uid != null ? row.uid : cand.id);
    if (!row || !hit || !hit.row) return { ok: false, msg: '找不到这个增益。' };
    note();
    row.stacks = stacks - 1;
    let removed = false;
    if (row.stacks <= 0) {
      hit.list.splice(hit.list.indexOf(row), 1);
      removed = true;
      syncSlotFree(run);
      resetGrowth(run, row.id, stacks, row);

      if (!poolFilter(run, def)) returnBuffToPool(run, cand.id);
    }
    logBuff(run, row.id, 'lose', { detail: '巡逻收缴 -1 层' + (removed ? '（已交出整栏）' : '') });

    notePatrolTollDoneStory(run);
    save();
    return { ok: true, id: row.id, name: def.name, left: Math.max(0, row.stacks || 0), removed: removed };
  }

  function finishPatrolToll() {
    const run = endless().run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };

    const wasToll = run.phase === 'patrolToll' || run.phase === 'patrolDiscard';
    run.phase = null;
    run.patrolTollAt = null;
    if (!wasToll) { save(); return { ok: true }; }
    run.idx = Math.max(0, Math.floor(Number(run.idx) || 0)) + 1;
    const out = { ok: true, patrol: true, advanced: true, battleNo: run.idx + 1 };
    if (run.idx >= run.plan.length) return layerClear('endless', run, out, 0, false);
    save();
    return out;
  }

  // x0 层的魔王：额外持有玩家此前上交过的所有增益（按上交时的快照生效）。
  function applyPatrolTollToFoe(run, foe) {
    const list = Array.isArray(run && run.patrolTolls) ? run.patrolTolls : [];
    if (!foe || !list.length) return 0;
    let n = 0;
    const names = [];
    for (const it of list) {
      const def = D().BUFF_BY_ID[it.id];
      const m = (def && def.mods) || null;
      if (!def || !m) continue;
      const k = Math.max(1, Math.floor(Number(it.stacks) || 1));
      if (isPureOpsBuff(def)) { names.push(def.name + '（运营类·不生效）'); continue; }

      if (m.shopSpendStep) {
        run.patrolShopGift = { step: Number(m.shopSpendStep) || 5, stat: Number(m.shopSpendStat) || 1,
          hp: Number(m.shopSpendHp) || 5 };
        names.push(def.name + '（生效：你在商店每消费 ' + (Number(m.shopSpendStep) || 5) + ' 试炼币，魔王就长一点）');
        n++;
        continue;
      }
      if (m.powerMul) foe.power = Math.max(1, Math.round(foe.power * (1 + m.powerMul * k)));
      if (m.agilityMul) foe.agility = Math.max(1, Math.round(foe.agility * (1 + m.agilityMul * k)));
      if (m.speedMul) foe.speed = Math.max(1, Math.round(foe.speed * (1 + m.speedMul * k)));
      if (m.maxHpMul) { foe.hp = Math.max(1, Math.round(foe.hp * (1 + m.maxHpMul * k))); foe.maxHp = foe.hp; }
      // 暴击与减伤必须写 foe.mods，Sim 不读裸字段。
      foe.mods = foe.mods || {};
      if (m.critBonus) foe.mods.critBonus = Math.max(0, Number(foe.mods.critBonus) || 0) + m.critBonus * k;
      if (m.takenMul) foe.mods.takenMul = combineTakenMul(foe.mods.takenMul, m.takenMul * k);
      names.push(def.name);
      n++;
    }

    const gain = run.patrolFoeGain;
    if (gain) {
      foe.power = Math.max(1, Math.round(foe.power + (Number(gain.power) || 0)));
      foe.agility = Math.max(1, Math.round(foe.agility + (Number(gain.agility) || 0)));
      foe.speed = Math.max(1, Math.round(foe.speed + (Number(gain.speed) || 0)));
      if (Number(gain.hp) > 0) { foe.hp = Math.max(1, Math.round(foe.hp + Number(gain.hp))); foe.maxHp = foe.hp; }
      names.push('商店消费成长 +' + [gain.power, gain.agility, gain.speed, gain.hp].map((v) => Number(v) || 0).join('/'));
    }
    foe.tollBuffs = names;
    return n;
  }

  // 魔王额外命数 + x00 固定持有。
  // 死亡时回满血（100% 生命上限），并当场生命上限 +20%、受到伤害 −15%；
  // 第二件触发时这两项叠加（上限 +40%、减伤 30%）。于是它一共 3 条命。
  function applyDemonLordLives(foe, opts) {
    if (!foe) return null;
    const P = D().PATROL || {};
    const O = opts || {};
    const num = (v, fallback) => (v == null || !Number.isFinite(Number(v))) ? fallback : Number(v);
    const lives = Math.max(0, Math.floor(num(O.lives, P.bossLives) || 0));
    const brands = Math.max(0, Math.floor(num(O.brands, P.bossBrokenBrands) || 0));
    const perBrand = Math.max(0, num(O.perBrand, P.bossBrokenFinal) || 0);
    const healPct = Math.max(0, num(O.healPct, P.bossLifeHealPct) || 1);
    const lifeMaxHpMul = Math.max(0, num(O.maxHpMul, P.bossLifeMaxHpMul) || 0);
    const lifeTakenMul = num(O.takenMul, P.bossLifeTakenMul) || 0;
    foe.mods = Object.assign({}, foe.mods || {});
    // 命数直接摆回设计值（不是无脑追加）：
    // · 也是自愈 —— 万一上一次模拟/别的路径把命吃掉了几条，下一次 adjustMe 会把两条命摆回来；
    if (lives > 0) {
      const one = () => ({
        healPct: healPct,
        maxHpMul: lifeMaxHpMul,
        takenMul: lifeTakenMul,
        revive: true, bossLife: true, name: '涅槃+',
      });
      const list = [];
      for (let i = 0; i < lives; i++) list.push(one());
      const keep = (Array.isArray(foe.mods.deathSaves) ? foe.mods.deathSaves : []).filter((sv) => !(sv && sv.bossLife));
      foe.mods.deathSaves = list.concat(keep);
    }
    const mul = 1 + perBrand * brands;
    if (mul > 1) {
      const beforeMax = Math.max(1, Number(foe.maxHp) || 1);
      const ratio = Math.max(0, Math.min(1, (Number(foe.hp) || 1) / beforeMax));
      for (const k of ['power', 'agility', 'speed']) foe[k] = Math.max(1, Math.round((Number(foe[k]) || 1) * mul));
      foe.maxHp = Math.max(1, Math.round(beforeMax * mul));
      foe.hp = Math.max(1, Math.round(foe.maxHp * ratio));
      foe.brokenBrandFinalMul = mul;
    }
    foe.demonLives = lives + 1;
    return foe;
  }
  const PATROL_PURE_OPS_MODS = ['instantCoins', 'coinBoostPct', 'shopDiscount', 'sellValue',
    'sellGrowthPerWin', 'shopEnterCoins', 'instantRetry', 'rerollTiltMul', 'shopHalf',
    'postBattleShop', 'postBattleMintShop', 'postBattleShopDiscount', 'shopSpendLimited',
    'limitedDefaultRerollPaid', 'layerRestart', 'coinFragilePct'];

  function isPureOpsBuff(def) {
    const keys = Object.keys((def && def.mods) || {});
    if (!keys.length) return false;
    return keys.every((k) => PATROL_PURE_OPS_MODS.indexOf(k) >= 0);
  }

    function breakAllBrands(run) {
    const names = [];
    let total = 0;
    for (const row of (run && run.limited) || []) {
      if (!isBrandBuff(D().BUFF_BY_ID[row && row.id]) || row.on === false) continue;
      const n = breakBrandRow(run, row);
      if (n > 0) { names.push(D().BUFF_BY_ID[row.id].name + '×' + n); total += n; }
    }
    if (run && run.limited) run.limited = run.limited.filter((b) => Math.max(0, Math.floor(Number(b.stacks) || 0)) > 0);
    return { copies: total, names: names };
  }
