  const PICKABLE_DEFENSE = [16, 7];
  const isPickableDefense = (id) => PICKABLE_DEFENSE.indexOf(Number(id)) >= 0;
  const PICKABLE_COSMOS = 14;
  const isPickableCosmos = (id) => Number(id) === PICKABLE_COSMOS;
  const COSMOS_PICK_BOOST = 1;
  const DEFENSE_PICK_BOOST = 2.0;
  const JUE_DUI_PICK_BOOST = 1.5;
  const defensePickBoostOf = (id) => (Number(id) === 16 ? JUE_DUI_PICK_BOOST : DEFENSE_PICK_BOOST);
  const PICK_NOTE = { 14: '开战第一招必放', 16: '触发概率提升', 7: '触发概率提升' };

  // 读档归一化也会检查铭文，此处不得调用 endless() 触发递归。
  function activeInscriptionId(kind, run, pending) {
    const pend = pending || (run && run.pendingPick) || null;
    if (pend && pend.kind === kind && pend.buffId) return pend.buffId;
    const def = (run && Array.isArray(run.deferredPicks) ? run.deferredPicks : [])
      .find((x) => x && x.kind === kind);
    if (def && def.buffId) return def.buffId;
    return kind === 'permBuff' ? 'C37' : null;
  }

  function pickableSkillId(id) {
    const map = (typeof skillsMap !== 'undefined' && skillsMap) ? skillsMap : (window.skillsMap || null);
    const it = map && map.getValue ? map.getValue(Number(id)) : null;
    const t = it && it.type ? String(it.type) : '';
    if (t === '主动') return true;
    return isPickableDefense(Number(id)) || isPickableCosmos(Number(id));
  }

  function rollPickCandidates(run, kind) {
    if (!run) return [];
    if (kind === 'permBuff') {

      const inscriptionId = activeInscriptionId('permBuff', run) || 'C37';
      const pool = (run.permanent || [])
        .filter((b) => b && inscriptionEligible(b, run, inscriptionId))
        .map((b) => ({ id: b.id, uid: b.uid, buff: D().BUFF_BY_ID[b.id], stacks: b.stacks || 1, free: rowFreeOf(b),
          enchMul: rowEnchMulOf(b), enchants: rowEnchantsOf(b).slice() }))
        .filter((x) => x.buff && !D().hasTag(x.buff, 'hidden'));
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }

      return pool.slice(0, 3).map((x) => ({ id: x.id, uid: x.uid, name: x.buff.name, rarity: x.buff.rarity,
        stacks: x.stacks, slotFree: x.free, enchMul: x.enchMul, enchants: x.enchants }));
    }

    // 延续 / 碎裂铭文的候选：只看「还在手里」（有未用尽的份数），
    // 延续铭文也必须能选到它 —— 关掉只是「这场先不用」，不代表这条增益不存在）。
    if (kind === 'brandBuff' || kind === 'limitedBuff') {
      const wantBrand = kind === 'brandBuff';
      const list = (run.limited || [])
        .filter((row) => row && Math.max(0, Math.floor(Number(row.stacks) || 0)) > 0)

        .filter((row) => !(D().BUFF_BY_ID[row.id] || {}).noExtend)
        // 渴血之剑的场次是阶段生命线：不能被延续铭文 +5（否则进化节奏被打乱）。
        .filter((row) => !D().isBladeId(row.id))
        .filter((row) => {
          const def = D().BUFF_BY_ID[row.id];
          if (!def) return false;
          return wantBrand ? isBrandBuff(def) : !isBrandBuff(def);
        })
        .map((row) => ({ uid: row.uid, id: row.id, name: (D().BUFF_BY_ID[row.id] || {}).name || row.id,
          rarity: (D().BUFF_BY_ID[row.id] || {}).rarity || 0, stacks: Math.max(1, Math.floor(Number(row.stacks) || 1)),
          uses: Math.max(0, Math.floor(Number(row.uses) || 0)), off: row.on === false }));
      const pool = list.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      return pool.slice(0, 3);
    }
    // 技能候选必须与 hasPickTargets 共用 pickableSkillId。
    let list;
    if (kind === 'skill') {
      list = runSkills(run).filter((sk) => sk && pickableSkillId(sk.id));

      const have = new Set(list.map((sk) => Number(sk.id)));
      const map = (typeof skillsMap !== 'undefined' && skillsMap) ? skillsMap : (window.skillsMap || null);
      for (const id of PICKABLE_DEFENSE.concat([PICKABLE_COSMOS])) {
        if (have.has(id)) continue;
        const it = map && map.getValue ? map.getValue(id) : null;
        if (it) list = list.concat([{ id: id, level: 1, name: it.name, type: it.type }]);
      }

      list = list.map((sk) => {
        const note = PICK_NOTE[Number(sk.id)];
        return note ? Object.assign({}, sk, { note: note }) : sk;
      });
    } else {
      list = runWeapons(run);
    }
    const pool = list.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, 3);
  }

  function pickCandidates(kind) {
    const run = endless().run;
    if (!run) return [];
    let pending = run.pendingPick && run.pendingPick.kind === kind ? run.pendingPick : null;
    if (!pending && ['permBuff', 'brandBuff', 'limitedBuff'].indexOf(kind) >= 0) {
      pending = (Array.isArray(run.deferredPicks) ? run.deferredPicks : []).find((x) => x && x.kind === kind) || null;
    }
    if (pending && Array.isArray(pending.candidates)) return pending.candidates;
    const candidates = rollPickCandidates(run, kind);
    // 同一次领取只发一付候选；退出重进与读档都不得重新随机。
    if (pending) { pending.candidates = candidates; save(); }
    return candidates;
  }
