  function grantRunSkill(run, id) {
    const n = Number(id);
    if (!run || isHeroRun(run) || !(n > 0)) return false;
    run.grantedSkills = Array.isArray(run.grantedSkills) ? run.grantedSkills : [];
    if (run.grantedSkills.some((x) => Number(x) === n)) return false;
    run.grantedSkills.push(n);
    return true;
  }
  const ownsSkill = (run, id) => {
    const sid = Number(String(id).split(':')[0]);
    if (((isHeroRun(run) ? run.hero : S()).skills || [])
      .some((sk) => Number(String(sk).split(':')[0]) === sid)) return true;
    return !!(run && Array.isArray(run.grantedSkills) && run.grantedSkills.some((x) => Number(x) === sid));
  };

  function applyPickBuff(kind, id) {
    const run = endless().run;
    if (!run) return { ok: false, msg: '当前没有无尽塔对局。' };
    // `pendingPick` 为空时，允许退回「留着等目标」的那一条（deferredPicks）——
    // 那种情况下候选与拒绝理由仍然要按那张铭文的规则算（否则「同一张铭文不能重复附」
    let pend = run.pendingPick;
    if ((!pend || pend.kind !== kind) && ['permBuff', 'brandBuff', 'limitedBuff'].indexOf(kind) >= 0) {
      const def = (Array.isArray(run.deferredPicks) ? run.deferredPicks : []).find((x) => x && x.kind === kind);
      if (def) pend = def;
    }
    if (!pend || pend.kind !== kind) return { ok: false, msg: '现在没有待选取的强化。' };
    if (kind === 'permBuff') {

      const row = findRow(run, id);
      if (!row) return { ok: false, msg: '你还没有这个永久增益。' };
      const inscriptionId = pend.buffId || 'C37';
      if (!inscriptionEligible(row, run, inscriptionId)) {
        const isFree = !!(D().BUFF_BY_ID[inscriptionId] || {}).mods && !!(D().BUFF_BY_ID[inscriptionId] || {}).mods.pickPermanentFree;
        return { ok: false, msg: isFree
          ? '【' + (D().BUFF_BY_ID[row.id] || {}).name + '】已经有一条被虚空铭文附魔了 —— 同名件里只能附魔一条，这一条不行。'
          : '【' + (D().BUFF_BY_ID[row.id] || {}).name + '】这一条已经吃过这张铭文了 —— 同一张铭文不能重复附在同一条上。' };
      }
      const r = applyInscription(run, row, inscriptionId, pend.mul);
      run.pickBuffIds = (run.pickBuffIds || []).concat([inscriptionId]).filter((v, i, a) => a.indexOf(v) === i);
      run.pendingPick = null;
      save();
      return { ok: true, kind, id: row.id, uid: row.uid, slotFree: rowFreeOf(row), enchMul: rowEnchMulOf(row),
        inscription: inscriptionId, enchants: (r && r.enchants) || rowEnchantsOf(row) };
    }

    if (kind === 'brandBuff' || kind === 'limitedBuff') {
      const row = (run.limited || []).find((b) => b && Number(b.uid) === Number(id)) ||
        (run.limited || []).find((b) => b && b.id === id);
      if (!row) return { ok: false, msg: '你还没有这个增益。' };
      const def = D().BUFF_BY_ID[row.id] || {};
      if (kind === 'brandBuff') {
        if (!isBrandBuff(def)) return { ok: false, msg: '只能对烙印使用。' };
        const n = breakBrandRow(run, row);
        run.limited = (run.limited || []).filter((b) => Math.max(0, Math.floor(Number(b.stacks) || 0)) > 0);
        run.pickBuffIds = (run.pickBuffIds || []).concat([pend.buffId || 'C61']).filter((v, i, a) => a.indexOf(v) === i);
        run.pendingPick = null;
        save();
        return { ok: true, kind, id: row.id, uid: row.uid, broken: n, name: def.name };
      }
      if (isBrandBuff(def)) return { ok: false, msg: '烙印类限次增益不能用延续铭文。' };
      // 旧档或直接调用也必须遵守 noExtend。
      if (def.noExtend) return { ok: false, msg: '【' + (def.name || row.id) + '】是流程类增益，延续铭文不能延长它。' };
      const add = Math.max(1, Math.floor(Number(pend.addUses) || 1));
      row.uses = Math.max(0, Math.floor(Number(row.uses) || 0)) + add;
      run.pickBuffIds = (run.pickBuffIds || []).concat([pend.buffId || 'C62']).filter((v, i, a) => a.indexOf(v) === i);
      run.pendingPick = null;
      save();
      return { ok: true, kind, id: row.id, uid: row.uid, addUses: add, uses: row.uses, name: def.name };
    }
    const key = kind === 'skill' ? 'skillBoost' : 'weaponBoost';
    run[key] = run[key] || {};
    let pct = pend.pct;
    if (kind === 'skill' && isPickableCosmos(id)) {

      if (!ownsSkill(run, id)) {
        if (isHeroRun(run)) run.hero.skills.push(Number(id) + ':1');
        else if (ONLINE) grantRunSkill(run, id);
        else State.setWS('skill', Number(id), 1);
      }
      run[key][Number(id)] = COSMOS_PICK_BOOST;
      pct = COSMOS_PICK_BOOST;
    } else if (kind === 'skill' && isPickableDefense(id)) {

      if (!ownsSkill(run, id)) {
        if (isHeroRun(run)) run.hero.skills.push(Number(id) + ':1');
        else if (ONLINE) grantRunSkill(run, id);
        else State.setWS('skill', Number(id), 1);
      }
      const before = Number(run[key][Number(id)]) || 0;
      run[key][Number(id)] = before + defensePickBoostOf(id);
      pct = run[key][Number(id)];
    } else {
      run[key][Number(id)] = Math.max(Number(run[key][Number(id)]) || 0, pct);
    }
    if (pend.buffId) run.pickBuffIds = (run.pickBuffIds || []).concat([pend.buffId]).filter((v, i, a) => a.indexOf(v) === i);
    run.pendingPick = null;
    save();
    return { ok: true, kind, id: Number(id), pct: pct };
  }

  function instantOwnedCount(run, id) {
    return TowerData.instantOwned(run, id);
  }
