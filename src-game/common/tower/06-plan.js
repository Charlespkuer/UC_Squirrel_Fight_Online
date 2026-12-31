  function bossEntry(layer, salt, squirrelsOnly) { return D().bossFor(layer, salt, squirrelsOnly); }

  // 预告与实战必须使用同一套按层号生成的配装。
  function gearKeyOf(layer, sq) {
    const L = Math.max(1, Number(layer) || 1);
    const key = (sq && sq.gear) ? sq.gear : 'ninja1';
    if (L % 10 === 0) return key;
    return D().gearKeyForLayer ? D().gearKeyForLayer(L, key) : key;
  }

  function isEliteEntry(entry, layer, isLast) {
    if (entry && entry.kind === 'warlord') return true;

    if (entry && entry.kind === 'campaign') return true;

    if (entry && entry.kind === 'patrol') return true;
    const L = Number(layer) || 0;
    return !!isLast && L > 0 && L % 5 === 0 && L % 10 !== 0;
  }

  function patrolBlockKey(layer) {
    const n = Math.max(1, Math.floor(Number(layer) || 1));
    const cycle = Math.max(1, Math.min(100, Math.floor(Number(D().cycleLayer(n)) || 1)));
    const len = Math.max(1, Number(D().LAYER_CYCLE) || 100);
    const round = Math.max(0, Math.floor((n - 1) / len));
    return (round + 1) * 100 + Math.floor(cycle / 10);
  }

  function patrolDoneInBlock(run, layer) {
    return !!run && Number(run.patrolDoneWins) > 0 &&
      Number(run.patrolDoneBlock) === patrolBlockKey(layer);
  }

  function markPatrolDone(run, layer) {
    if (!run) return;
    const key = patrolBlockKey(layer);
    if (Number(run.patrolDoneBlock) !== key) {
      run.patrolDoneBlock = key;
      run.patrolDoneWins = 1;
    } else {
      run.patrolDoneWins = Math.max(1, Math.floor(Number(run.patrolDoneWins) || 0) + 1);
    }
  }

  // 造一层的战斗计划。
  // 'tower' / 省略时保持原样（挑战塔的层结构是另一套，不能动）。
  function buildPlan(layer, salt, squirrelsOnly, mode, options) {
    const endlessMode = mode !== 'tower';
    const opts = options || {};
    // 整十层和整百层使用不同的出场顺序。
    if (endlessMode && Math.floor(Number(layer) || 0) % 100 === 0 && Number(layer) > 0 && D().PATROL) {
      const g1 = D().warlordFor(layer, salt);
      // 两名近卫必须是不同的变体（同一位站两道门太敷衍）—— 撞了就换盐重取。
      let salt2 = (Number(salt) || 0) + 4177, g2 = D().warlordFor(layer, salt2);
      for (let i = 0; i < 6 && g1 && g2 && g1.name === g2.name; i++) {
        salt2 += 977;
        g2 = D().warlordFor(layer, salt2);
      }
      return noteEntryStory([
        { kind: 'warlord', id: 'warlord', _layer: layer, _salt: salt, audience: 'guard', guardNo: 1, noReward: true,
          guardName: (g1 && g1.name) || '魔王近卫' },
        { kind: 'warlord', id: 'warlord', _layer: layer, _salt: salt2, audience: 'guard', guardNo: 2, noReward: true,
          guardName: (g2 && g2.name) || '魔王近卫' },
        { kind: 'patrol', id: 'patrol', _layer: layer, _salt: salt, x00: true, audience: 'king', replacedIndex: 2,
          replacedKind: 'boss' },
      ], layer);
    }
    // 同层的三侠顺序必须固定，避免预告与重试的削弱顺序不一致。
    const plan = D().heroOrder(layer, salt).map((anim) => ({ kind: 'hero', anim }));

    const campaign = endlessMode ? D().campaignBossFor(layer) : null;
    if (campaign) {
      plan.push({ kind: 'warlord', id: 'warlord', _layer: layer, _salt: salt });
      plan.push({ kind: 'campaign', id: campaign.id, _layer: layer, _salt: salt });
    } else {
      const boss = bossEntry(layer, salt, squirrelsOnly);

      if (boss && boss.kind === 'warlord') { boss._layer = layer; boss._salt = salt; }
      plan.push(boss);
      if (layer % 10 === 0) plan.push({ kind: 'warlord', id: 'warlord', _layer: layer, _salt: salt });
    }
    // 巡逻只替换无尽塔已有场次，不增加战斗场数。
    if (endlessMode && !opts.skipPatrol && D().isPatrolLayer(layer, salt)) {
      const seed = (Math.max(1, Math.floor(Number(layer) || 1)) * 6151 + Math.abs(Math.floor(Number(salt) || 0)) * 3571) % 100003;
      const at = Math.abs(seed) % plan.length;
      const victim = plan[at];
      plan[at] = { kind: 'patrol', id: 'patrol', _layer: layer, _salt: salt,
        replacedIndex: at, replacedKind: victim && victim.kind, replacedAnim: victim && victim.anim,
        replacedId: victim && victim.id };
    }

    if (!endlessMode) return plan;
    return noteEntryStory(plan, layer);
  }

  // 图鉴只展示无尽塔的候选，同稀有度沿用当天的稳定顺序。
  function bossPool() {
    const TD = D();
    const list = [];
    for (const pick of (TD.ENDLESS_BOSS_POOL || [])) {
      if (pick.kind === 'warlord') continue;
      const entry = { kind: pick.kind, id: pick.id };
      const tier = TD.bossGearTier ? TD.bossGearTier(pick) : 2;
      list.push(Object.assign({ kind: pick.kind, tier, rarity: (TD.BOSS_GEAR_RARITY || [])[tier] || '' }, entryInfo(entry)));
    }
    for (const w of (TD.WARLORD_POOL || [])) {
      list.push({
        kind: 'warlord', id: 'warlord', name: w.name, type: w.type, elite: true, squirrel: true,
        tier: 4, rarity: (TD.BOSS_GEAR_RARITY || [])[4] || '传说',
        mechDesc: w.mechDesc, patternDesc: w.patternDesc, mechs: (w.mech || []).slice(),
      });
    }
    const kingName = ((TD.PATROL && TD.PATROL.kingPrefix) || '') + ((TD.PATROL && TD.PATROL.name) || '魔王');
    list.push({
      // 魔王卡在 UI 上要显示成「？？？」，但 `hidden` 是增益标签名、已列为禁止的冗余字段
      kind: 'patrol', id: 'patrol', name: kingName, type: '？？？', tier: null, rarity: '',
      secret: true, king: true, mechDesc: '？？？', patternDesc: '？？？', mechs: [],
    });
    let seed = 0x9e3779b9;
    const seedText = (typeof State !== 'undefined' && State.localDate) ? State.localDate() : 'endless';
    for (let i = 0; i < seedText.length; i++) seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619) >>> 0;
    for (let i = list.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    // 洗牌之后再按稀有度稳定排序（Array#sort 是稳定排序）：
    // 档位之间严格递增，档位内部保持上面洗出来的当天顺序；魔王（tier 为 null）永远最后。
    const tierOf = (b) => (b.tier == null ? Number.MAX_SAFE_INTEGER : Number(b.tier));
    list.sort((a, b) => tierOf(a) - tierOf(b));
    return list;
  }

  // 入口页预告：当前层的全部对手（与 buildPlan 同源，所以预告 = 实战）。
  function preview(layer, salt, squirrelsOnly, mode) {
    const plan = buildPlan(layer, salt, squirrelsOnly, mode);
    return plan.map((entry, i) => Object.assign({ kind: entry.kind }, entryInfo(entry, layer, i === plan.length - 1)));
  }

  function planInfo(mode) {
    return describePlan((mode === 'tower' ? tower() : endless()).run);
  }

  function describePlan(run) {
    if (!run || !Array.isArray(run.plan) || !run.plan.length) return [];
    return run.plan.map((entry, i) => Object.assign({ kind: entry.kind }, entryInfo(entry, run.layer, i === run.plan.length - 1)));
  }
