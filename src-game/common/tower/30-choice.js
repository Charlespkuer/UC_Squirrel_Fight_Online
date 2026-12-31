  function poolFilter(run, buff) {

    if (D().hasTag(buff, 'story')) return false;
    if (D().hasTag(buff, 'hero') && !isHeroRun(run)) return false;
    if (D().hasTag(buff, 'hero') && buff.kind === 'instant') {
      const owned = heroOwned(run);
      // 可学习池空了才算「学不了」：献祭掉的武技永远不在池里，不能靠「已掌握数 < 目录数」误判。
      const canLearn = TowerHero.learnPool(run.hero).length > 0;
      if (buff.mods.heroSecret && !canLearn) return false;
      if (buff.mods.heroReplace && !canLearn) return false;
      if ((buff.mods.heroTraining || buff.mods.heroGuaranteed || buff.mods.heroLevelUp) && !owned.some(it => it.level < 15 && !(it.kind === 'skill' && [6, 13].includes(it.id)))) return false;
    }
    const cap = D().stackCap(buff);

    if (buff && buff.mods && buff.mods.brandGate != null &&
      unbrokenBrandCount(run) <= Math.max(0, Math.floor(Number(buff.mods.brandGate) || 0))) return false;

    if (permanentRestackable(buff)) return true;
    // noRestack（涅槃 / 后发制人 / 挥金如土这一组）：拿满上限后出池。
    // 有 maxStacks 的按上限判；没有的（后发制人）按「同名唯一」判。
    if (D().hasTag(buff, 'noRestack')) {
      if (buff.maxStacks) return obtainedCountOf(run, buff.id) < Math.max(1, Math.floor(buff.maxStacks));
      return !(run.permanent || []).some((b) => b.id === buff.id);
    }

    if (D().hasTag(buff, 'stackable') && obtainedCountOf(run, buff.id) >= cap) return false;
    // maxUses：限次类的「本局最多获得 N 次」上限（例：终焉烙印最多 3 次）。
    // 所以不能只靠上面那条 stackable 判断。
    if (!D().hasTag(buff, 'stackable') && buff.maxStacks) {

      const got = obtainedCountOf(run, buff.id) + instantOwnedCount(run, buff.id);
      if (got >= Math.max(1, Math.floor(buff.maxStacks))) return false;
    }
    if (D().hasTag(buff, 'repeatable')) return true;
    if (!D().hasTag(buff, 'unique')) return true;
    if ((run.pickBuffIds || []).includes(buff.id)) return false;
    if ((run.permSlotIds || []).includes(buff.id)) return false;
    if (run.pendingPick && run.pendingPick.buffId === buff.id) return false;

    if (instantOwnedCount(run, buff.id) > 0) return false;
    return !(run.permanent || []).some((b) => b.id === buff.id);
  }
  const CHOICE_TILT_PAID = 10;

  // 调试/测试开关：把「会改变层内流程」的增益从场间选择里排除
  // 模块级、不进存档；正式玩法永远为 false。
  let noFlowBuffs = false;

  // 调试/测试开关 2：关掉「铸币商店」的自动刷出（模块级、不进存档）。
  // 注意只掐自动那一次掷骰（reportBattle 里的调用），`mintRollOf`（测试/探针读概率）
  let noMintShop = false;
  const FLOW_BUFF_MODS = ['postBattleShop', 'postBattleMintShop', 'layerRestart'];

  function isFlowBuff(b) {
    const m = (b && b.mods) || {};
    return FLOW_BUFF_MODS.some((k) => m[k]);
  }

  // 「同名再获得 = 直接叠加场次」的限次件。
  // `ownable`（能不能继续刷出来）与 `addBuff`（再获得怎么算）共用这一个判据，别各写一份。
  function usesStackable(b) {
    if (!b || b.kind !== 'limited') return false;
    if (b.unlimitedStacks || b.maxStacks) return false;
    if (D().hasTag(b, 'unique')) return false;
    if (isFlowBuff(b)) return false;
    return true;
  }

  // 按层扣减只在无尽塔中生效。
  function choiceSlotsOf(run, mode) {
    const base = 3, cap = 6;
    const extra = Math.max(0, Math.floor(runModTotal(run, 'choiceCount') || 0));
    const m = mode || (run && run.mode) || 'endless';
    const cut = m === 'tower' ? 0 : D().choiceCut(run && run.layer);
    return Math.max(1, Math.min(cap, base + extra - cut));
  }

  function setRunChoices(run, choices, kind) {
    if (!run || !Array.isArray(choices) || !choices.length) return false;
    const stamp = kind === 'patrolLegendary' ? 'patrolLegendary' : 'normal';
    if (Array.isArray(run.choices) && run.choices.length) {
      run.choiceQueue = Array.isArray(run.choiceQueue) ? run.choiceQueue : [];
      run.choiceQueue.push({ choices: choices, kind: stamp });
      return false;
    }
    run.choices = choices;
    run.choicesKind = stamp;
    return true;
  }

  function advanceChoiceQueue(run) {
    if (!run || (Array.isArray(run.choices) && run.choices.length)) return false;
    const queue = Array.isArray(run.choiceQueue) ? run.choiceQueue : [];
    while (queue.length) {
      const next = queue.shift();
      const list = next && Array.isArray(next.choices) ? next.choices : [];
      if (!list.length) continue;
      run.choices = list;
      run.choicesKind = next.kind === 'patrolLegendary' ? 'patrolLegendary' : 'normal';
      run.choiceQueue = queue;
      return true;
    }
    run.choiceQueue = queue;
    run.choices = null;
    run.choicesKind = null;
    return false;
  }

  function clearRunChoices(run) {
    if (!run) return;
    run.choices = null;
    run.choicesKind = null;
    if (Array.isArray(run.choiceQueue)) run.choiceQueue.length = 0;
  }

  // 同一场战斗反复重打（退出重进 / 铸币回滚）时，抽卡必须落在同一组：
  // 种子在 nextBattle 里算好并存进 run（随快照回滚），reportBattle 抽完即清。
  function hashSeedText(text) {
    let h = 2166136261 >>> 0;
    const src = String(text == null ? '' : text);
    for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 16777619) >>> 0;
    return h >>> 0;
  }

  function withSeededRandom(seed, fn) {
    const original = Math.random;
    let s = (Number(seed) >>> 0) || 0x9e3779b9;
    Math.random = function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    try { return fn(); } finally { Math.random = original; }
  }

  // 这一场战斗的掉落种子：优先用 nextBattle 存在 run 上的那份（随快照回滚）。
  function battleChoiceSeedOf(run) {
    const v = Math.floor(Number(run && run.battleChoiceSeed));
    if (Number.isFinite(v) && v > 0) return v >>> 0;
    return (hashSeedText(['battle', run && run.salt, run && run.layer, run && run.idx,
      run && run.battleSerial].join('|')) % 0xFFFFFFFE) + 1;
  }

  function rollChoices(mode, run) {
    const TD = D();

    const rawPool = mode === 'tower' ? TD.towerPool : TD.endlessPool;
    const pool = noFlowBuffs ? rawPool.filter((b) => !isFlowBuff(b)) : rawPool;
    const picked = [];
    const taken = new Set();
    const limitedLeft = () => pool.filter((b) => b.kind === 'limited' && b.id !== 'N08' &&
      !taken.has(b.id) && ownable(run, b) && poolFilter(run, b));

    const baseTier = TD.battleTierWeights(TD.rerollTilt(CHOICE_TILT_PAID), run);

    const slots = choiceSlotsOf(run, mode);
    let pitySlot = -1;
    for (let slot = 0; slot < slots; slot++) {
      const candidates = pool.filter((b) => !taken.has(b.id) && ownable(run, b) && poolFilter(run, b));
      if (!candidates.length) break;
      const got = rollOneCandidate(run, candidates, baseTier);
      const buff = got.buff;
      if (!buff) break;
      if (got.pity) pitySlot = picked.length;
      taken.add(buff.id);
      picked.push({ type: 'buff', id: buff.id });
    }
    const hasLimited = picked.some((c) => { const b = TD.BUFF_BY_ID[c.id]; return b && b.kind === 'limited' && b.id !== 'N08'; });
    if (picked.length && !hasLimited) {
      const list = limitedLeft();
      const at = (pitySlot >= 0 && picked.length - 1 === pitySlot) ? pitySlot - 1 : picked.length - 1;
      if (list.length && at >= 0) {
        const buff = pickByShopWeight(list, run);
        taken.delete(picked[at].id);
        picked[at] = { type: 'buff', id: buff.id };
        taken.add(buff.id);
      }
    }
    return picked;
  }

  function rollLegendaryChoices(run) {
    const TD = D();

    const slots = choiceSlotsOf(run, 'endless');
    // 「会改变层内流程」的牌）必须一起排除，否则巡逻奖励会把它们放回来。
    const pool = TD.endlessPool.filter((b) => b.rarity === 3 && ownable(run, b) && poolFilter(run, b) &&
      !(noFlowBuffs && isFlowBuff(b)));
    const picked = [], taken = new Set();
    for (let i = 0; i < slots; i++) {
      const cands = pool.filter((b) => !taken.has(b.id));
      if (!cands.length) break;

      const weights = cands.map((b) => Math.max(0.0001, buffWeightOf(run, b)));
      const sum = weights.reduce((a, v) => a + v, 0);
      let roll = Math.random() * sum, hit = cands[0];
      for (let k = 0; k < cands.length; k++) { roll -= weights[k]; if (roll <= 0) { hit = cands[k]; break; } }
      taken.add(hit.id);
      picked.push({ type: 'buff', id: hit.id });
    }
    return picked;
  }

  function grantPatrolLegendary(run, seed) {
    if (!run) return 0;
    const picked = seed != null && Number.isFinite(Number(seed))
      ? withSeededRandom(seed, () => rollLegendaryChoices(run))
      : rollLegendaryChoices(run);
    if (!picked.length) return 0;
    setRunChoices(run, picked, 'patrolLegendary');
    return picked.length;
  }

  function hasPickTargets(run, kind, inscriptionIdArg) {
    if (!run) return false;
    // 判定可选目标时必须和候选池一致，否则空弹窗会反复打开。
    if (kind === 'weapon') return runWeapons(run).length > 0;
    if (kind === 'skill') {
      const list = runSkills(run).filter((sk) => sk && pickableSkillId(sk.id));
      return list.length > 0 || PICKABLE_DEFENSE.concat([PICKABLE_COSMOS]).length > 0;
    }
    if (kind === 'brandBuff' || kind === 'limitedBuff') {
      const wantBrand = kind === 'brandBuff';
      return (run.limited || []).some((row) => {
        const def = D().BUFF_BY_ID[row && row.id];
        if (!row || !def || Math.max(0, Math.floor(Number(row.stacks) || 0)) <= 0) return false;
        if (isBrandBuff(def) !== wantBrand) return false;
        // 延长次数的候选必须和 pickCandidates 一样排除 noExtend。
        if (!wantBrand && def.noExtend) return false;
        return true;
      });
    }
    if (kind === 'permBuff') {
      // 铭文身份：调用方显式传进来的优先 —— 发牌那一刻 run.pendingPick 还没挂上，
      // 只靠待选推断会误判成虚空铭文（C37），于是「同一张铭文不能重复附」这类规则会被绕过。
      const inscriptionId = inscriptionIdArg || activeInscriptionId('permBuff', run) || 'C37';
      return (run.permanent || []).some((row) => {
        const def = D().BUFF_BY_ID[row && row.id];
        if (!row || !def || D().hasTag(def, 'hidden')) return false;
        return inscriptionEligible(row, run, inscriptionId);
      });
    }
    return false;
  }

  function deferPick(run, buff, kind) {
    const label = kind === 'brandBuff' ? '烙印' : kind === 'limitedBuff' ? '限次增益'
      : kind === 'weapon' ? '武器' : kind === 'skill' ? '可强化的技能' : '永久增益';
    const entry = { kind: kind, buffId: buff.id };
    if (buff.mods && buff.mods.pickLimitedUses) entry.addUses = Math.max(1, Math.floor(Number(buff.mods.pickLimitedUses) || 1));
    if (buff.mods && buff.mods.pickPermanentMul) entry.mul = Number(buff.mods.pickPermanentMul) || 0;
    if (buff.mods && buff.mods.pickWeaponPct) entry.pct = Number(buff.mods.pickWeaponPct) || 0;
    if (buff.mods && buff.mods.pickSkillPct) entry.pct = Number(buff.mods.pickSkillPct) || 0;
    run.deferredPicks = (Array.isArray(run.deferredPicks) ? run.deferredPicks : [])
      .filter((x) => !(x && x.buffId === buff.id)).concat([entry]);
    save();
    return { ok: true, deferred: true, icon: 'warn',
      msg: buff.name + '：现在还没有可以挑的目标，先替你留着 —— 之后拿到' + label + '时会自动弹出。' };
  }

  function resolveDeferredPicks(runArg) {
    const run = runArg || endless().run;
    if (!run || run.pendingPick) return null;
    const list = Array.isArray(run.deferredPicks) ? run.deferredPicks : [];
    if (!list.length) return null;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.kind) continue;

      if (it.kind === 'permBuff') run.pendingPick = { kind: 'permBuff', buffId: it.buffId, mul: it.mul };
      if (!hasPickTargets(run, it.kind)) {
        if (it.kind === 'permBuff') run.pendingPick = null;
        continue;
      }
      if (it.kind === 'permBuff') {
        run.pendingPick = { kind: 'permBuff', buffId: it.buffId };
        if (it.mul) run.pendingPick.mul = it.mul;
      } else if (it.kind === 'brandBuff') {
        run.pendingPick = { kind: 'brandBuff', buffId: it.buffId };
      } else if (it.kind === 'weapon' || it.kind === 'skill') {

        const def = D().BUFF_BY_ID[it.buffId] || {};
        const pct = it.kind === 'weapon' ? ((def.mods || {}).pickWeaponPct || it.pct) : ((def.mods || {}).pickSkillPct || it.pct);
        run.pendingPick = { kind: it.kind, buffId: it.buffId, pct: pct };
      } else {
        run.pendingPick = { kind: 'limitedBuff', buffId: it.buffId, addUses: Math.max(1, Math.floor(Number(it.addUses) || 1)) };
      }
      run.deferredPicks = list.filter((x, k) => k !== i);
      save();
      return run.pendingPick;
    }
    return null;
  }

  // 把「已经没有可选目标」的 pendingPick 收进 deferredPicks（软锁第二道防线）：
  // 返回是否真的收走了（界面据此决定要不要提示「先留着」）。
  function parkStalePendingPick(runArg) {
    const run = runArg || endless().run;
    if (!run || !run.pendingPick || !run.pendingPick.kind) return false;
    const kind = run.pendingPick.kind;
    // 武器 / 技能强化也在内：没有可强化的目标时同样要收进 deferredPicks（否则弹窗关不掉）。
    if (['permBuff', 'brandBuff', 'limitedBuff', 'weapon', 'skill'].indexOf(kind) < 0) return false;
    if (hasPickTargets(run, kind)) return false;
    const def = D().BUFF_BY_ID[run.pendingPick.buffId];
    if (def) {
      const entry = { kind: kind, buffId: run.pendingPick.buffId };
      if (run.pendingPick.mul) entry.mul = run.pendingPick.mul;
      if (run.pendingPick.addUses) entry.addUses = run.pendingPick.addUses;
      if (run.pendingPick.pct) entry.pct = run.pendingPick.pct;
      run.deferredPicks = (Array.isArray(run.deferredPicks) ? run.deferredPicks : [])
        .filter((x) => !(x && x.buffId === entry.buffId)).concat([entry]);
    }
    run.pendingPick = null;
    save();
    return true;
  }

  function ownable(run, buff) {
    // 即时类不进 permanent / limited，ownedEntry 永远查不到 —— 必须先单独判上限，
    // 否则会在第一行被 `if (!owned) return true` 直接放行
    if (buff.kind === 'instant' && buff.maxStacks) {
      const got = instantOwnedCount(run, buff.id);
      return got < Math.max(1, Math.floor(buff.maxStacks));
    }
    // 所以这里不能加「叠满即出池」的闸 —— 只有 `unique` / `noRestack` 那两类才出去
    if (permanentRestackable(buff)) return true;
    if (buff.maxStacks && obtainedCountOf(run, buff.id) >= Math.max(1, Math.floor(buff.maxStacks))) return false;
    // 带 repeatable 标签的不适用「同名唯一」：它们的数量由 maxStacks（上面的早返回）
    if (D().hasTag(buff, 'repeatable')) return true;
    const owned = ownedEntry(run, buff.id);
    if (!owned) return true;
    // 再获得 = 直接叠加场次（见 addBuff 的同名分支），所以这里不能因为「已经有一条」就
    // 把它踢出池子 —— 否则商店 / 场间三选一 里再也刷不到它，「持有时还能刷新」就成了空话。
    if (usesStackable(buff)) return true;
    if (!D().hasTag(buff, 'stackable')) {
      // 既没有 stackable 也没有 maxStacks 的才是「同名唯一」；
      // 带 maxStacks 的烙印类（C49 等）可以叠到上限 —— 上限在前置判断里已把过关。
      if (!buff.maxStacks) return false;
      return obtainedCountOf(run, buff.id) < Math.max(1, Math.floor(buff.maxStacks));
    }
    const cap = D().stackCap(buff);
    return obtainedCountOf(run, buff.id) < cap;
  }

  function rollRarity(weights) {
    const w = (weights && weights.length) ? weights : D().RARITY_WEIGHTS;
    const total = w.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < w.length; i++) { if (r < w[i]) return i; r -= w[i]; }
    return 0;
  }

  function pickChoice(mode, index, replaceId) {
    const run = mode === 'tower' ? tower().run : endless().run;
    if (!run || !run.choices) return { ok: false };
    const choice = run.choices[index];
    if (!choice) return { ok: false };
    const res = addBuff(run, choice.id, replaceId);
    if (!res.ok) return res;
    const gained = res.buff || D().BUFF_BY_ID[choice.id];
    const pts = scoreBuffAcquire(run, gained);
    run.choices = null;
    run.choicesKind = null;

    advanceChoiceQueue(run);
    save();
    return Object.assign({}, res, pts ? { score: pts } : null,
      { achievements: takeAchievementToasts(run), nextChoices: run.choices, choicesKind: run.choicesKind });
  }
