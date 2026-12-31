  function permSlots(run) { return (D().PERMANENT_SLOTS || 5) + Math.max(0, Number(run && run.permSlots) || 0); }

  // 下一场把它放进「非战斗期间算出的上限」，所以进场血量不会高于局外上限。
  // 参考上限：战斗中用本场实际 maxHp；换层等「还没有下一场」的时机用上一场记下的
  // run.lastMaxHp（就是玩家看到的那条血上限）。
  function hpAbsOf(run, fallbackMaxHp) {
    if (!run) return Math.max(1, Math.round(Number(fallbackMaxHp) || 1));
    const v = Number(run.hpAbs);
    if (Number.isFinite(v) && v > 0) return Math.max(1, Math.round(v));
    const ref = Math.max(1, Math.round(Number(run.refMaxHp) || Number(run.lastMaxHp) || Number(fallbackMaxHp) || 0));
    return Math.max(1, Math.round(ref * clamp01(run.carry == null ? 1 : run.carry)));
  }

  // 治疗加成只作用于技能与持续治疗，层间回复和药丸等规则回血另算。
  function healBonusMul(run) {
    const saved = run && run.mode === 'endless' && run.mirrorSnapshot && run.mirrorSnapshot.combat;
    const inherited = saved && Number.isFinite(Number(saved.healMul)) ? Number(saved.healMul) - 1 : 0;
    return Math.round(Math.max(0, 1 + fragileHealBonus(run) + inherited) * 10000) / 10000;
  }

  // 非战斗期间按「最大生命的百分比」回血：换算成绝对值后累加（自动受上限约束）。
  function healAbs(run, pct, refMaxHp) {
    const p = Math.max(0, Number(pct) || 0);
    if (!p) return 0;
    const ref = Math.max(1, Math.round(Number(refMaxHp) || Number(run && run.refMaxHp) || Number(run && run.lastMaxHp) || 0));
    const gain = Math.max(1, Math.round(ref * p));
    run.hpAbs = hpAbsOf(run) + gain;
    return gain;
  }

  function occupiesPermSlot(buff) {
    if (!buff || buff.kind !== 'permanent') return false;
    const m = buff.mods || {};
    if (m.pickWeaponPct || m.pickSkillPct || m.pickPermanentFree || m.pickPermanentMul || m.pickBrandBreak || m.pickLimitedUses || m.permSlot) return false;
    return true;
  }

  function winTakenMulOf(run) {
    if (!run) return 0;
    const c48 = stacksOf(run, 'C48');
    if (!c48) return 0;
    const cap = (Number(D().BUFF_BY_ID.C48.mods.winTakenMulCap) || 0.25) * c48;
    return Math.min(cap, Math.max(0, Number(run.winTakenMul) || 0));
  }

  // 上限按每一栏算：层数 ×（增幅水晶 + 本条水晶铭文，加算）。
  function winMaxHpOf(run) {
    if (!run) return 0;
    const g = globalMul(run);
    let cap = 0;
    for (const row of (run.permanent || [])) {
      if (!row || row.id !== 'C07') continue;
      const st = Math.max(1, Math.floor(Number(row.stacks) || 1));
      cap += (D().BUFF_BY_ID.C07.mods.winMaxHpCap || 0.30) * st * buffEffectMulOf(row, g);
    }
    return Math.min(cap, Math.max(0, Number(run.winMaxHp) || 0));
  }

  function bumpInstant(run, id) {
    if (!run || !id) return;
    run.instantIds = Array.isArray(run.instantIds) ? run.instantIds : [];
    const row = run.instantIds.find((x) => x && x.id === id);
    if (row) row.count = Math.max(1, Math.floor(Number(row.count) || 1)) + 1;
    else run.instantIds.push({ id: id, count: 1 });
  }

  function buffCountOf(run, id) {
    if (!run) return 0;
    let n = 0;
    for (const row of run.permanent || []) if (row && row.id === id) n += Math.max(1, Math.floor(Number(row.stacks) || 1));
    for (const row of run.limited || []) if (row && row.id === id) n += Math.max(1, Math.floor(Number(row.stacks) || 1));
    return n;
  }

  // 已破碎的烙印仍算获得过，防止叠层上限和重复降权回退。

  function pickGotOf(run, id) {
    const t = run && run.pickGot;
    return Math.max(0, Math.floor(Number(t && t[id]) || 0));
  }

  function notePickGot(run, id) {
    if (!run || !id) return 0;
    const n = pickGotOf(run, id) + 1;
    run.pickGot = Object.assign({}, run.pickGot || {}, { [id]: n });
    return n;
  }

  function fragileGotOf(run, id) {
    const t = run && run.fragileGot;
    return Math.max(0, Math.floor(Number(t && t[id]) || 0));
  }

  function obtainedCountOf(run, id) {
    return Math.max(buffCountOf(run, id), fragileGotOf(run, id), pickGotOf(run, id));
  }

  function permUsed(run) {
    const list = (run && run.permanent) || [];

    let used = 0;
    for (const row of list) {
      const def = D().BUFF_BY_ID[row && row.id];
      if (def && D().hasTag(def, 'story')) continue;
      if (!rowFreeOf(row)) used++;
    }
    return Math.max(0, used);
  }

  function repairPermanentSlots(run, list) {
    const cap = permSlots(run);
    const used = permUsed(run);
    if (used > cap && typeof console !== 'undefined' && console.warn) {
      console.warn('[tower] 永久增益占用槽位超过上限：' + used + '/' + cap +
        '（列表 ' + list.length + ' 项，含免占位 ' + (list.length - used) + ' 项）—— 保留不丢弃，请检查 addBuff 的满格判定');
    }
    return list;
  }

  function currentMaxHp(run) {
    const base = Number(run && run.baseMaxHp) || 0;
    if (!(base > 0)) return 0;
    const stickyHp = Math.max(0, Number(run.hpBonus) || 0);
    const winMaxHp = winMaxHpOf(run);
    const flat = Math.max(0, Number(run.winHpFlat) || 0) +
      (run.spendGain ? Math.max(0, Number(run.spendGain.hp) || 0) : 0);
    const mirrored = mirrorStatValue(run, 'maxHp', base);
    return Math.max(1, Math.round(mirrored * (1 + stickyHp + winMaxHp)) + flat);
  }

  function currentHp(run) {
    // 战斗中按本场临时上限裁剪。战斗结束后由 reportBattle 按局外上限裁剪。
    const longCap = currentMaxHp(run);
    const battleCap = Math.max(0, Math.round(Number(run && run.lastMaxHp) || 0));
    const live = !!(run && run.attempt);
    const cap = live && battleCap > 0 ? battleCap : (longCap > 0 ? longCap : battleCap);
    const hp = hpAbsOf(run, cap);
    // 同步全局计数器：局外上限如果比计数器低（卖掉/失去永久上限增益、
    // 否则局外显示虽然按上限裁过，计数器里却还留着「多出来的血」，
    // 下次上限一变高它又会冒出来。
    if (cap > 0 && Number(run.hpAbs) > cap) run.hpAbs = cap;
    return { hp: cap > 0 ? Math.min(hp, cap) : hp, maxHp: cap };
  }
