  function fragileBonus(run, key) {
    const base = Math.max(0, Number((run.fragileBase || {})[key]) || 0);
    const burned = Math.max(0, Number((run.fragileBurned || {})[key]) || 0);
    return { base: base, burned: burned, value: base + burned };
  }

  function fragileFinalMul(run) {
    const b = Math.max(0, Math.floor(Number(run && run.fragileMulBase) || 0));
    const k = Math.max(0, Math.floor(Number(run && run.fragileMulBurned) || 0));
    if (!b && !k) return 1;
    const mA = D().BUFF_BY_ID.C49.mods;
    const alive = Number(mA.fragileAddAlive) || 0.25;
    const burned = Number(mA.fragileAddBurned) || 0.5;
    return 1 + alive * b + burned * k;
  }

  function fragileHealBonus(run) {

    const b = Math.max(0, Math.floor(Number(run && run.fragileHealBase) || 0));
    const list = Array.isArray(run && run.fragileHealBurned) ? run.fragileHealBurned : [];
    if (!b && !list.length) return 0;
    const m = D().BUFF_BY_ID.C52.mods;
    let sum = (Number(m.fragileHealAddAlive) || 0.10) * b;
    for (const v of list) sum += Math.max(0, Number(v) || 0);
    // 每层 0.1 / 0.2 反复相加会得到 4.800000000000001；照影快照与面板都显示这个尾巴。
    return Math.round(sum * 10000) / 10000;
  }

  // 淘金烙印（C53「淘金烙印」）的战斗代币加成：按层加算（存在 +15%/层、损毁 +30%/层）。
  // 注意它不复用 run.fragileMulBase —— 那个字段是「终乘烙印」的倍率层数
  function fragileCoinBonus(run) {
    const base = Math.max(0, Math.floor(Number(run && run.fragileCoinBase) || 0));
    const list = Array.isArray(run && run.fragileCoinBurned) ? run.fragileCoinBurned : [];
    if (!base && !list.length) return 0;
    const m = D().BUFF_BY_ID.C53.mods;
    let sum = (Number(m.fragileCoinAddAlive) || 0.15) * base;
    for (const v of list) sum += Math.max(0, Number(v) || 0);
    return sum;
  }

  // 把明细重新汇总成「合计值」（移除明细后必须重算）。
  function rebuildFragileTotals(run) {
    if (!run) return;
    run.fragileBurned = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBurned || {});
    run.fragileBurned.power = 0; run.fragileBurned.agility = 0; run.fragileBurned.speed = 0;
    run.fragileHealBurned = [];
    run.fragileCoinBurned = [];
    for (const m of run.brokenMarks || []) {
      if (m.kind === 'stat' && m.stat) {
        if (run.fragileBurned[m.stat] === undefined) run.fragileBurned[m.stat] = 0;
        run.fragileBurned[m.stat] += Math.max(0, Number(m.pct) || 0);
      } else if (m.kind === 'heal') {
        run.fragileHealBurned.push(Math.max(0, Number(m.burned) || 0));
      } else if (m.kind === 'coin') {
        run.fragileCoinBurned.push(Math.max(0, Number(m.burned) || 0));
      }
    }
  }

  function loseRandomBrokenMark(run) {
    const pool = (run.brokenMarks || []).filter((m) => !m.legacy);
    if (!pool.length) return null;
    const idx = Math.floor(Math.random() * pool.length);
    const m = pool[idx];
    run.brokenMarks.splice((run.brokenMarks || []).indexOf(m), 1);
    let label = '碎裂烙印';
    if (m.kind === 'stat') {
      const statName = { power: '力量', agility: '敏捷', speed: '速度' }[m.stat] || m.stat;
      label = statName + '烙印（已损毁 +' + Math.round((Number(m.pct) || 0) * 100) + '%）';
    } else if (m.kind === 'heal') {
      label = '涌泉烙印（已损毁 +' + Math.round((Number(m.burned) || 0) * 100) + '% 治疗）';
    } else if (m.kind === 'coin') {

      label = '淘金烙印（已损毁 +' + Math.round((Number(m.burned) || 0) * 100) + '% 试炼币）';
    } else if (m.kind === 'final') {
      label = '终焉烙印（已损毁 +' + Math.round((Number(m.burned) || 0) * 100) + '%）';
      run.fragileMulBurned = Math.max(0, Math.floor(Number(run.fragileMulBurned) || 0) - 1);
    }
    rebuildFragileTotals(run);
    return { label: label, kind: m.kind, stat: m.stat };
  }

  // 破碎随机状态按栏保存，旧档可从 run.fragileSeeds[id] 初始化。
  function fragileRoll(run, row, pct) {
    if (!row) return false;
    run.fragileSeeds = Object.assign({}, run.fragileSeeds || {});
    const id = row.id;
    let st = Math.max(0, Math.floor(Number(row.fragileSeed) || 0));
    if (!st) {
      const legacy = run.fragileSeeds[id];
      if (Number.isFinite(legacy)) {
        st = (Math.floor(legacy) >>> 0);
        delete run.fragileSeeds[id];
      }
    }
    if (!st) {

      const key = String(run.salt == null ? 'run' : run.salt) + '#' + (Number(run.layer) || 0)
        + '#' + id + '#' + Math.max(0, Math.floor(Number(row.uid) || 0));
      let h = 0x811c9dc5;
      for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
      h ^= (Date.now() & 0xffff) << 13;
      st = h >>> 0 || 1;
    }
    st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
    row.fragileSeed = st;
    return (st / 4294967296) * 100 < pct;
  }

  // 烙印碎裂时飘一条过程提示：「XX烙印已融入身躯」。
  // 三条碎裂路径（易碎判定 / 碎裂铭文 C61 / 烙印升华 E20）都走 breakOneFragileCopy，这里只排一次。
  function queueBrandBreakToast(run, def) {
    if (!run || !def) return;
    const name = String(def.name || '烙印');

    const label = /烙印/.test(name) ? name : name + '烙印';
    run.pendingToasts = (run.pendingToasts || []).concat([label + '已融入身躯']).slice(-12);
  }

  function breakOneFragileCopy(run, def, row) {
    queueBrandBreakToast(run, def);
    if (def.mods.fragileStat) {

      const alive = Math.max(0, Number(def.mods.fragilePct) || 0);
      const burnedPct = Math.max(0, Number(def.mods.fragileBurnedPct != null
        ? def.mods.fragileBurnedPct : alive) || 0);
      run.fragileBase = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBase || {});
      run.fragileBurned = Object.assign({ power: 0, agility: 0, speed: 0 }, run.fragileBurned || {});
      run.fragileBase[def.mods.fragileStat] = Math.max(0, (Number(run.fragileBase[def.mods.fragileStat]) || 0) - alive);
      run.fragileBurned[def.mods.fragileStat] = Math.max(0, Number(run.fragileBurned[def.mods.fragileStat]) || 0) + burnedPct;
    }

    if (def.mods.fragileFinalMul) {
      run.fragileMulBase = Math.max(0, Math.floor(Number(run.fragileMulBase) || 0) - 1);
      run.fragileMulBurned = Math.max(0, Math.floor(Number(run.fragileMulBurned) || 0)) + 1;
    }

    if (def.mods.fragileCoinAddAlive !== undefined) {
      run.fragileCoinBase = Math.max(0, Math.floor(Number(run.fragileCoinBase) || 0) - 1);
      run.fragileCoinBurned = (Array.isArray(run.fragileCoinBurned) ? run.fragileCoinBurned : [])
        .concat([Math.max(0, Number(def.mods.fragileCoinAddBurned) || 0)]);
    }
    if (def.mods.fragileHealAddAlive !== undefined) {
      run.fragileHealBase = Math.max(0, Math.floor(Number(run.fragileHealBase) || 0) - 1);
      run.fragileHealBurned = (Array.isArray(run.fragileHealBurned) ? run.fragileHealBurned : [])
        .concat([Math.max(0, Number(def.mods.fragileHealAddBurned) || 0)]);
    }

    run.brokenMarks = Array.isArray(run.brokenMarks) ? run.brokenMarks : [];
    if (def.mods.fragileStat) {

      run.brokenMarks.push({ kind: 'stat', stat: def.mods.fragileStat,
        pct: Math.max(0, Number(def.mods.fragileBurnedPct != null
          ? def.mods.fragileBurnedPct : def.mods.fragilePct) || 0) });
    } else if (def.mods.fragileHealAddAlive !== undefined) {
      run.brokenMarks.push({ kind: 'heal',
        alive: Math.max(0, Number(def.mods.fragileHealAddAlive) || 0),
        burned: Math.max(0, Number(def.mods.fragileHealAddBurned) || 0) });
    } else if (def.mods.fragileCoinAddAlive !== undefined) {
      run.brokenMarks.push({ kind: 'coin',
        alive: Math.max(0, Number(def.mods.fragileCoinAddAlive) || 0),
        burned: Math.max(0, Number(def.mods.fragileCoinAddBurned) || 0) });
    } else if (def.mods.fragileFinalMul) {
      run.brokenMarks.push({ kind: 'final',
        alive: Math.max(0, Number(def.mods.fragileAddAlive) || 0),
        burned: Math.max(0, Number(def.mods.fragileAddBurned) || 0) });
    }
  }

  function isBrandBuff(def) { return !!(def && def.mods && def.mods.fragileBreakPct); }

  function unbrokenBrandCount(run) {
    let n = 0;
    for (const row of (run && run.limited) || []) {
      const def = D().BUFF_BY_ID[row && row.id];
      if (row && isBrandBuff(def)) n += Math.max(0, Math.floor(Number(row.stacks) || 0));
    }
    return n;
  }

  function breakBrandRow(run, row) {
    const def = D().BUFF_BY_ID[row && row.id];
    if (!run || !row || !isBrandBuff(def)) return 0;
    const copies = Math.max(0, Math.floor(Number(row.stacks) || 0));
    for (let i = 0; i < copies; i++) {
      breakOneFragileCopy(run, def, row);
      logBuff(run, row.id, 'break', { uid: row.uid, detail: '碎裂铭文：立刻破碎（升级为全额并永久保留）' });
    }
    row.stacks = 0;
    return copies;
  }

  // 巡逻失败不结算失败，而是让玩家交出一个本局最高稀有度的增益：
  // 交接记录留在 `run.patrolTolls`（x0 层的魔王会按快照吃这些加成）。

  function markSpecOf(def) {
    const m = (def && def.mods) || {};
    if (m.fragileStat) return { kind: 'stat', stat: m.fragileStat,
      per: Math.max(0, Number(m.fragileBurnedPct != null ? m.fragileBurnedPct : m.fragilePct) || 0) };
    if (m.fragileFinalMul) return { kind: 'final', stat: null, per: Math.max(0, Number(m.fragileAddBurned) || 0.5) };
    if (m.fragileHealAddAlive !== undefined) return { kind: 'heal', stat: null, per: Math.max(0, Number(m.fragileHealAddBurned) || 0) };
    if (m.fragileCoinAddAlive !== undefined) return { kind: 'coin', stat: null, per: Math.max(0, Number(m.fragileCoinAddBurned) || 0) };
    return null;
  }

  function brandDefOfMark(mark) {
    if (!mark || !mark.kind) return null;
    for (const b of (D().BUFFS || [])) {
      const spec = markSpecOf(b);
      if (!spec || spec.kind !== mark.kind) continue;
      if (mark.kind === 'stat' && spec.stat !== mark.stat) continue;
      return b;
    }
    return null;
  }

  function brokenCopiesOf(run, def) {
    const spec = markSpecOf(def);
    if (!spec || !run) return 0;
    let n = 0;
    for (const m of (run.brokenMarks || [])) {
      if (!m || m.kind !== spec.kind) continue;
      if (spec.kind === 'stat' && m.stat !== spec.stat) continue;
      if (!m.legacy) { n += 1; continue; }
      const v = Number(spec.kind === 'stat' ? m.pct : m.burned) || 0;
      n += spec.per > 0 ? Math.round(v / spec.per) : (v > 0 ? 1 : 0);
    }
    return n;
  }

  // 收回一层时必须同时改动明细，合计重算不能恢复已交出的层数。
  function loseOneBrokenCopy(run, def) {
    const spec = markSpecOf(def);
    if (!spec || !run) return false;
    const marks = Array.isArray(run.brokenMarks) ? run.brokenMarks : (run.brokenMarks = []);
    const hit = (m) => m && m.kind === spec.kind && (spec.kind !== 'stat' || m.stat === spec.stat);
    let idx = marks.findIndex((m) => hit(m) && !m.legacy);
    if (idx >= 0) {
      marks.splice(idx, 1);
    } else {

      idx = marks.findIndex(hit);
      if (idx < 0) return false;
      const m = marks[idx];
      const cur = Number(spec.kind === 'stat' ? m.pct : m.burned) || 0;
      const left = Math.max(0, cur - spec.per);
      if (left <= 1e-9) marks.splice(idx, 1);
      else if (spec.kind === 'stat') m.pct = left;
      else m.burned = left;
    }
    if (spec.kind === 'final') run.fragileMulBurned = Math.max(0, Math.floor(Number(run.fragileMulBurned) || 0) - 1);
    rebuildFragileTotals(run);
    return true;
  }

  function returnBuffToPool(run, id) {
    if (!run || !id) return false;
    let changed = false;
    const refund = (key) => {
      const t = run[key];
      const cur = Math.max(0, Math.floor(Number(t && t[id]) || 0));
      if (cur <= 0) return;
      run[key] = Object.assign({}, t);
      if (cur - 1 > 0) run[key][id] = cur - 1; else delete run[key][id];
      changed = true;
    };
    refund('fragileGot');
    refund('pickGot');
    return changed;
  }

  function rollFragileBuffs(run) {    const broken = [];
    run.limited = (run.limited || []).filter((b) => {
      const def = D().BUFF_BY_ID[b.id];
      const pct = def && def.mods && def.mods.fragileBreakPct;
      if (!pct || b.on === false) return true;

      const copies = Math.max(1, Math.floor(Number(b.stacks) || 1));
      for (let i = 0; i < copies; i++) {
        if (!fragileRoll(run, b, Number(pct))) continue;
        broken.push(def.name);
        breakOneFragileCopy(run, def, b);
        b.stacks = Math.max(0, Math.floor(Number(b.stacks) || 1) - 1);
        logBuff(run, b.id, 'break', { uid: b.uid, detail: '易碎损毁（这一份升级为全额并永久保留）' });
      }
      return (Math.floor(Number(b.stacks) || 0)) > 0;
    });
    return broken;
  }
