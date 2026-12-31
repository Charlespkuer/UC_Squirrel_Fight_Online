  function bladeRowOf(runArg) {
    const run = runArg || endless().run;
    if (!run) return null;
    return (run.limited || []).find((row) => row && D().isBladeId(row.id)) || null;
  }

  // 界面 / 状态机共用的剑信息快照。
  function bladeInfoOf(runArg) {
    const run = runArg || endless().run;
    const row = bladeRowOf(run);
    if (!row) return null;
    const def = D().BUFF_BY_ID[row.id] || {};
    const cfg = D().BLADE;
    const stacks = Math.max(1, Math.min(cfg.maxStacks, Math.floor(Number(row.stacks) || 1)));
    const uses = Math.floor(Number(row.uses));
    const finalForm = row.id === cfg.finalId;
    const dead = row.id === cfg.deadId;
    const round4 = (v) => Math.round(v * 10000) / 10000;
    const on = row.on !== false;

    const cutT = cfg.maxStacks > 1 ? (stacks - 1) / (cfg.maxStacks - 1) : 0;
    const lerpCut = (min, max) => round4(min + (max - min) * cutT);
    const powerCut = finalForm && on
      ? Math.min(cfg.mirrorPowerCutMax, lerpCut(cfg.mirrorPowerCut, cfg.mirrorPowerCutMax)) : 0;
    const hpCut = finalForm && on
      ? Math.min(cfg.mirrorHpCutMax, lerpCut(cfg.mirrorHpCut, cfg.mirrorHpCutMax)) : 0;
    return {
      id: row.id, uid: row.uid, name: def.name || '渴血之剑', desc: def.desc || '',
      stage: D().bladeStageOf(row.id), final: finalForm, dead: dead,
      stacks: stacks, uses: Number.isFinite(uses) ? uses : -1, unlimited: !(uses > 0),
      on: on, forced: row.forced === true,
      idleBattles: Math.max(0, Math.floor(Number(row.idleBattles) || 0)),
      idleLimit: cfg.idleLimit,
      suppressStreak: Math.max(0, Math.floor(Number(row.suppressStreak) || 0)),
      sacrificePending: run && run.bladeSacrificePending === true,
      nextId: D().bladeNextId(row.id),
      powerCut: powerCut, hpCut: hpCut,
    };
  }

  // 兼容旧界面 / 旧回归的出口：返回剑的层数与对镜之魔王的削减幅度。
  function heroBladeOf(run) {
    return bladeInfoOf(run);
  }

  function queueRunStory(run, id) {
    if (!run || !id) return null;
    const key = String(id);
    if (!storyEnabled()) {
      run.pendingToasts = (run.pendingToasts || []).concat(['渴血之剑：' + key]).slice(-12);
      save();
      return null;
    }
    if (run.story === key || run.pendingStory === key) return key;
    if (!run.story && !run.pendingStory) { setRunStory('endless', key); return key; }
    run.storyQueue = (Array.isArray(run.storyQueue) ? run.storyQueue : [])
      .filter((x) => x !== key).concat([key]).slice(-4);
    save();
    return key;
  }

  function grantBlade(run) {
    if (!run || bladeRowOf(run)) return null;
    const cfg = D().BLADE;
    const def = D().BUFF_BY_ID[cfg.initialId];
    if (!def) return null;
    const row = { id: cfg.initialId, stacks: 1, uses: Math.max(1, Number(def.uses) || 8), on: true,
      at: nextAcqSeq(run), uid: nextUid(run), idleBattles: 0, forced: false, suppressStreak: 0 };
    run.limited = Array.isArray(run.limited) ? run.limited : [];
    run.limited.push(row);
    logBuff(run, cfg.initialId, 'get', { detail: '第一次巡视胜利 · 渴血之剑' });
    queueRunStory(run, 'bladeGet');
    save();
    return row;
  }

  function starveBlade(run, out) {
    const row = bladeRowOf(run);
    if (!row) return null;
    const cfg = D().BLADE;
    const consumed = Math.max(1, Math.floor(Number(cfg.starveUses) || 1));
    if (!(row.uses > 0)) return null;
    const oldId = row.id;
    row.uses = Math.max(0, Math.floor(Number(row.uses) || 0) - consumed);
    let evolved = null;
    if (!(row.uses > 0)) {
      const next = D().bladeNextId(row.id);
      if (next && next !== row.id) {
        const nextDef = D().BUFF_BY_ID[next] || {};
        row.id = next;
        row.uses = Number(nextDef.uses) < 0 ? -1 : Math.max(1, Number(nextDef.uses) || 1);
        evolved = { id: next, name: nextDef.name || next };
        if (out) out.bladeEvolved = evolved;
        run.pendingToasts = (run.pendingToasts || []).concat(['渴血之剑进化为「' + (nextDef.name || next) + '」']).slice(-12);
      }
    }
    const name = (D().BUFF_BY_ID[row.id] || {}).name || '渴血之剑';
    const left = row.uses > 0 ? ('剩余 ' + row.uses + ' 场') : ('已进化为' + name);
    run.pendingToasts = (run.pendingToasts || []).concat([
      '没有可献祭的增益：' + name + ' 自动吞噬 ' + consumed + ' 次使用次数（' + left + '）',
    ]).slice(-12);
    logBuff(run, oldId, 'lose', { detail: '没有祭品：自动吞噬 ' + consumed + ' 次使用次数' });
    return { starved: true, consumed: consumed, uses: row.uses, evolved: evolved };
  }

  function bladeAfterBattle(run, out) {
    const row = bladeRowOf(run);
    if (!row || (out && out.bladeGranted)) return null;
    const cfg = D().BLADE;
    const finalForm = row.id === cfg.finalId || row.id === cfg.deadId;
    if (finalForm) { row.idleBattles = 0; row.forced = false; return null; }

    if (row.on === false) {
      row.idleBattles = Math.max(0, Math.floor(Number(row.idleBattles) || 0)) + 1;
      if (row.idleBattles >= cfg.idleLimit) {
        row.idleBattles = 0;
        row.on = true;
        row.forced = true;
        if (out) out.bladeForced = true;
        run.pendingToasts = (run.pendingToasts || []).concat(['渴血之剑强制苏醒：它已经等了 20 场。']).slice(-12);
        queueRunStory(run, 'bladeForce');
      }
      return null;
    }
    row.idleBattles = 0;
    row.forced = false;
    if (row.uses > 0) row.uses -= 1;
    if (!(row.uses > 0)) {
      const next = D().bladeNextId(row.id);
      if (next && next !== row.id) {
        const nextDef = D().BUFF_BY_ID[next] || {};
        row.id = next;
        row.uses = Number(nextDef.uses) < 0 ? -1 : Math.max(1, Number(nextDef.uses) || 1);
        if (out) out.bladeEvolved = { id: next, name: nextDef.name || '渴血之剑' };
        run.pendingToasts = (run.pendingToasts || []).concat(['渴血之剑进化为「' + (nextDef.name || next) + '」']).slice(-12);
      }
    }
    if (row.id !== cfg.finalId && row.id !== cfg.deadId) {

      // 增益和「10 级以上的武技」都能喂它；只有两边都没有时才自动挨饿。
      const offerings = bladeSacrificeCandidates(run);
      if (offerings.list.length || offerings.skills.length) {
        run.bladeSacrificePending = true;
        if (out) out.bladeSacrifice = true;
      } else {
        const s = starveBlade(run, out);
        if (s && out) out.bladeStarved = s;
        delete run.bladeSacrificePending;
      }
    }
    return bladeInfoOf(run);
  }

  function heroSkillLevelText(level) {
    const lv = Math.max(1, Math.round(Number(level) || 1));
    return lv > 10 ? '真' + (lv - 10) + '级' : lv + '级';
  }

  function consumeBladeOffering(run, cand) {
    if (!cand) return null;
    if (cand.kind === 'skill' || cand.kind === 'weapon') {
      if (!window.TowerHero || typeof TowerHero.forgetSkill !== 'function') return null;
      const out = TowerHero.forgetSkill(run.hero, cand.id, cand.kind);
      if (!out || !out.ok) return null;
      return { kind: cand.kind, id: out.id, name: out.name, level: out.level, removed: true };
    }
    if (cand.kind === 'permanent' && cand.inscription) {
      const row = (run.permanent || []).find((b) => b && Number(b.uid) === Number(cand.uid));
      if (!row) return null;
      if (cand.inscription === 'C60') {
        const ench = rowEnchantsOf(row);
        const at = ench.indexOf('C60');
        if (at >= 0) ench.splice(at, 1);
        row.enchants = ench;
        let mul = 1;
        for (const eid of ench) {
          const ed = D().BUFF_BY_ID[eid] || {};
          mul *= Math.max(1, Number(ed.mods && ed.mods.pickPermanentMul) || 1);
        }
        row.enchMul = mul;
      } else {
        row.slotFree = false;
        syncSlotFree(run);
      }
      return { kind: 'inscription', id: cand.inscription, rowId: row.id };
    }

    if (cand.kind === 'limited' && cand.stacks <= 1) {
      const row = (run.limited || []).find((b) => b && Number(b.uid) === Number(cand.uid));
      if (!row) return null;
      const def = D().BUFF_BY_ID[row.id] || {};
      const per = Math.max(1, Math.floor(Number(def.uses) || 1));
      const left = Math.max(0, Math.floor(Number(row.uses) || 0));
      if (left > per) {
        row.uses = left - per;
        row.on = true;
        return { kind: 'limited', id: row.id, uses: row.uses, consumed: per, partial: true };
      }
    }

    if (cand.stacks > 1) {
      const row = cand.kind === 'permanent'
        ? (run.permanent || []).find((b) => b && Number(b.uid) === Number(cand.uid))
        : (run.limited || []).find((b) => b && Number(b.uid) === Number(cand.uid));
      if (!row) return null;
      row.stacks = Math.max(1, Math.floor(Number(row.stacks) || 1) - 1);
      return { kind: cand.kind, id: row.id, stacks: row.stacks };
    }
    const row = (run.permanent || []).find((b) => b && Number(b.uid) === Number(cand.uid))
      || (run.limited || []).find((b) => b && Number(b.uid) === Number(cand.uid));
    if (!row) return null;
    const detail = '献祭给渴血之剑';
    if (!takeOwnedBuff(run, Number(row.uid) > 0 ? Number(row.uid) : row.id, detail)) return null;
    return { kind: cand.kind, id: row.id, removed: true };
  }

  function sacrificeBlade(ref) {
    const run = endless().run;
    if (!run || !run.bladeSacrificePending) return { ok: false, msg: '现在不需要献祭。' };
    const row = bladeRowOf(run);
    if (!row) { delete run.bladeSacrificePending; save(); return { ok: false, msg: '当前没有渴血之剑。' }; }
    const got = bladeSacrificeCandidates(run);
    if (!ref) {
      if (got.list.length) return { ok: false, msg: '必须选择一件祭品。' };

      const s = starveBlade(run, null);
      delete run.bladeSacrificePending;
      save();
      return { ok: true, starved: true, name: (D().BUFF_BY_ID[row.id] || {}).name || '渴血之剑',
        uses: row.uses, consumed: s ? s.consumed : 0, evolved: s ? s.evolved : null };
    }
    const cand = got.list.find((c) => c.ref === String(ref)) || (got.skills || []).find((c) => c.ref === String(ref));
    if (!cand) return { ok: false, msg: '这件祭品已经不在手里了。' };
    const used = consumeBladeOffering(run, cand);
    if (!used) return { ok: false, msg: '献祭失败，请重试。' };
    row.stacks = Math.min(D().BLADE.maxStacks, Math.max(1, Math.floor(Number(row.stacks) || 1) + 1));
    delete run.bladeSacrificePending;
    // 武技被摘掉可能改变生命上限，成长记录 + 血上限一起刷新。
    if ((used.kind === 'skill' || used.kind === 'weapon') && isHeroRun(run)) noteHero(run, '献祭武技《' + cand.name + '》：本局不再领悟');
    logBuff(run, row.id, 'stack', { stacks: row.stacks,
      detail: (used.kind === 'skill' || used.kind === 'weapon' ? '献祭武技《' : '献祭《') + cand.name + '》' +
        (used.kind === 'inscription' ? '（铭文）' : '') + ' · 成长 ×' + row.stacks });
    save();
    return { ok: true, name: cand.name, used: used, stacks: row.stacks,
      blade: (D().BUFF_BY_ID[row.id] || {}).name || '渴血之剑' };
  }

  function bladeEventDue(run) {
    const row = bladeRowOf(run);
    if (!row || row.id === D().BLADE.finalId || row.id === D().BLADE.deadId) return false;
    if (!D().bladeEventLayer(run.layer)) return false;
    return Math.floor(Number(run.bladeEventDone) || 0) !== run.layer;
  }

  function maybeQueueBladeEvent(run) {
    if (!run || !bladeEventDue(run)) return false;
    run.bladeEventPending = { layer: run.layer, id: 'bladeEvent' };
    save();
    return true;
  }

  function resolveBladeEvent(choice) {
    const run = endless().run;
    if (!run || !run.bladeEventPending) return { ok: false, msg: '现在没有需要处理的剑之活性。' };
    const row = bladeRowOf(run);
    if (!row) { delete run.bladeEventPending; save(); return { ok: false, msg: '当前没有渴血之剑。' }; }
    const cfg = D().BLADE;
    const out = { ok: true, choice: choice };
    if (choice === 'suppress') {
      row.suppressStreak = Math.min(3, Math.max(0, Math.floor(Number(row.suppressStreak) || 0)) + 1);
      out.streak = row.suppressStreak;
      if (row.suppressStreak >= 3) {
        row.id = cfg.deadId;
        row.uses = -1;
        row.on = true;
        row.forced = false;
        row.suppressStreak = 0;
        out.dead = true;
        queueRunStory(run, 'bladeDead');
        run.pendingToasts = (run.pendingToasts || []).concat(['渴血之剑彻底失活，化为「涸血之剑」']).slice(-12);
        logBuff(run, cfg.deadId, 'get', { detail: '连续抑制 3 次 · 彻底失活' });
      } else {
        run.pendingToasts = (run.pendingToasts || []).concat(['你压制了剑的活性（' + row.suppressStreak + '/3）']).slice(-12);
      }
    } else if (choice === 'enhance') {
      row.suppressStreak = 0;
      if (row.uses > 0) row.uses = Math.max(0, row.uses - cfg.enhanceUses);
      if (!(row.uses > 0) && row.id !== cfg.finalId) {
        const next = D().bladeNextId(row.id);
        if (next) {
          const nextDef = D().BUFF_BY_ID[next] || {};
          row.id = next;
          row.uses = Number(nextDef.uses) < 0 ? -1 : Math.max(1, Number(nextDef.uses) || 1);
          out.evolved = { id: next, name: nextDef.name || next };
          run.pendingToasts = (run.pendingToasts || []).concat(['剑的活性大增，进化为「' + (nextDef.name || next) + '」']).slice(-12);
        }
      } else {
        run.pendingToasts = (run.pendingToasts || []).concat(['你增强了剑的活性（使用次数 −' + cfg.enhanceUses + '）']).slice(-12);
      }
      out.uses = row.uses;
    } else return { ok: false, msg: '只能选择抑制或增强。' };
    run.bladeEventDone = run.layer;
    delete run.bladeEventPending;
    logBuff(run, row.id, 'stack', { stacks: row.stacks || 1, detail: '活性事件：' + (choice === 'suppress' ? '抑制' : '增强') });
    save();
    return out;
  }

  function bladePendingOf(runArg) {
    const run = runArg || endless().run;
    if (!run) return null;
    if (run.bladeSacrificePending) return 'sacrifice';
    if (run.bladeEventPending) return 'event';
    return null;
  }
