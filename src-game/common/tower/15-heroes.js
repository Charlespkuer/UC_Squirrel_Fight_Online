  function regionOf(entry) {
    if (entry.kind === 'campaign') {
      const b = D().CAMPAIGN_BOSS_BY_ID[entry.id];
      return b && b.region != null ? b.region : 0;
    }
    if (entry.kind === 'squirrel' || entry.kind === 'trial' || entry.kind === 'warlord') {
      const sq = entry.kind === 'warlord' ? D().warlordFor(entry._layer, entry._salt)
        : entry.kind === 'trial' ? D().TRIAL_BY_ID[entry.id] : D().SQUIRREL_BY_ID[entry.id];
      return sq && sq.region != null ? sq.region : 0;
    }

    if (entry.kind === 'patrol') return HERO_REGION[D().heroOrder(entry._layer || 1, entry._salt || 0)[0]] != null
      ? HERO_REGION[D().heroOrder(entry._layer || 1, entry._salt || 0)[0]] : 0;
    const anim = entry.kind === 'hero' ? entry.anim : D().NPC_BY_ID[entry.id].anim;
    return HERO_REGION[anim] != null ? HERO_REGION[anim] : 0;
  }

  function heroOwned(run) {
    if (!isHeroRun(run)) return [];
    const out = [];
    for (const kind of ['weapon', 'skill']) for (const raw of run.hero[kind === 'weapon' ? 'weapons' : 'skills']) {
      const [id, level] = raw.split(':').map(Number);
      out.push({ kind, id, level, ref: (kind === 'weapon' ? 'w:' : 's:') + id });
    }
    return out;
  }

  function heroTraining(run, attempts, guaranteed) {
    const pool = heroOwned(run).filter(it => it.level < 15 && !(it.kind === 'skill' && [6, 13].includes(it.id)));
    if (!pool.length) return { ok: false, msg: '所有可升级武技均已满级。' };
    const it = pool[Math.floor(Math.random() * pool.length)];
    return TowerHero.upgrade(run.hero, it.ref, { attempts, guaranteed });
  }

  function heroTrainingSpread(run, times) {
    const count = Math.max(1, Math.floor(Number(times) || 1));
    const results = [];
    for (let i = 0; i < count; i++) {
      const pool = heroOwned(run).filter(it => it.level < 15 && !(it.kind === 'skill' && [6, 13].includes(it.id)));
      if (!pool.length) break;
      const it = pool[Math.floor(Math.random() * pool.length)];
      const res = TowerHero.upgrade(run.hero, it.ref, { attempts: 1, guaranteed: true });
      if (!res || !res.ok) break;
      results.push(res);
    }
    if (!results.length) return { ok: false, msg: '所有可升级武技均已满级。' };
    return { ok: true, results, msg: results.map(it => it.label).join(' '),
      label: results.map(it => it.label).join(' ') };
  }

  function noteHero(run, text) {
    run.hero.log = (run.hero.log || []).concat([String(text)]).slice(-20);
    run.baseMaxHp = heroBaseHp(run);
  }

  function coinTrainHero(ref) {
    const e = endless(), run = e.run;
    if (!isHeroRun(run)) return { ok: false, msg: '当前不是勇者模式。' };
    if (run.attempt) return { ok: false, msg: '战斗中不能修炼。' };
    const tokens = Math.max(0, Math.floor(Number(run.retryToken) || 0));
    if (!freeCoinSpend() && tokens < 1) return { ok: false, msg: '铸币不足（需要 1 枚）。' };
    const item = heroOwned(run).find(it => it.ref === String(ref));
    if (!item) return { ok: false, msg: '勇者尚未掌握这个武技。' };
    if (item.level >= 15) return { ok: false, msg: '该武技已达到真5上限。' };
    if (item.kind === 'skill' && [6, 13].includes(item.id)) return { ok: false, msg: '该技能不能升级。' };
    // CONTRACT: 等级分布唯一真值；改表必须同步 js/classic-ui.js 与 js/ssfight/ui-status.js 的「+1~3 级」文案及 tools/test-tower-hero.cjs 断言。
    const gain = COIN_TRAIN_LEVEL_TABLE[Math.floor(Math.random() * COIN_TRAIN_LEVEL_TABLE.length)];
    if (!freeCoinSpend()) run.retryToken = tokens - 1;
    const out = TowerHero.addLevels(run.hero, item.ref, gain);
    if (!out.ok) {
      if (!freeCoinSpend()) run.retryToken = tokens;
      save();
      return out;
    }
    noteHero(run, '铸币修炼：' + out.msg);
    save();
    return Object.assign({}, out, { cost: freeCoinSpend() ? 0 : 1, left: run.retryToken });
  }

  function setHeroAppearance(appearance) {
    const e = endless();
    if (!isHeroRun(e.run)) return { ok: false, msg: '当前不是勇者模式。' };
    const clean = TowerHero.normalize(Object.assign({}, e.run.hero, { appearance: appearance }));
    if (!clean) return { ok: false, msg: '外观数据无效。' };
    e.run.hero.appearance = clean.appearance;
    save();
    return { ok: true, appearance: clean.appearance.map((g) => Object.assign({}, g)) };
  }

  // 勇者专属即时货品的落地。`opts.heroChoice` 是界面在购买前收集的自选目标：
  // 旧调用（调试 / 无界面）不传 choice 时仍退回随机目标，保证 API 不空转。
  function applyHeroGoods(run, buff, opts) {
    if (!isHeroRun(run)) return { ok: false, msg: '仅勇者模式可使用。' };
    const m = buff.mods || {}, choice = (opts && opts.heroChoice) || {};
    let out;
    if (m.heroTraining) out = heroTraining(run, m.heroTraining || 1, false);
    else if (m.heroLevelUp) {
      const levels = Math.max(1, Math.min(15, Math.floor(Number(m.heroLevelUp) || 5)));
      const pool = heroOwned(run).filter(it => it.level < 15 && !(it.kind === 'skill' && [6, 13].includes(it.id)));
      const chosen = choice.ref && pool.find(it => it.ref === String(choice.ref));
      if (chosen) out = TowerHero.addLevels(run.hero, chosen.ref, levels);
      else if (pool.length) out = TowerHero.addLevels(run.hero, pool[Math.floor(Math.random() * pool.length)].ref, levels);
      else out = { ok: false, msg: '没有可升级的武技。' };
    } else if (m.heroGuaranteed) out = heroTraining(run, 1, true);
    else if (m.heroSecret) out = TowerHero.learn(run.hero, { special: true, level: 5, uncapped: true });
    else if (m.heroReplace) {
      const pool = heroOwned(run);
      const forget = choice.forgetRef && pool.find(it => it.ref === String(choice.forgetRef));
      if (forget) {
        out = choice.learnRef ? TowerHero.replace(run.hero, forget.ref, { learnRef: choice.learnRef })
          : TowerHero.replace(run.hero, forget.ref);
      } else if (pool.length) {
        out = TowerHero.replace(run.hero, pool[Math.floor(Math.random() * pool.length)].ref);
      } else out = { ok: false, msg: '没有可替换的武技。' };
    } else return { ok: false, msg: '这份勇者物品不能直接使用。' };
    if (out.ok) noteHero(run, buff.name + '：' + out.msg);
    return out;
  }

  // 首次自然刷出的铸币商店可被勇者授业替换。返回 true 时不得再次开店。
  function heroMentorReplacesMint(run, layer) {
    if (!isHeroRun(run) || !run.hero) return false;
    const seen = run.hero.events || {};
    if (run.heroMentorMintDone === true || seen.mentor) return false;
    run.heroMentorMintDone = true;
    run.heroMentorPending = true;

    run.mintGroup = D().mintGroupOf(layer);
    return true;
  }

  function heroEventFor(run) {
    if (!isHeroRun(run) || run.attempt) return null;
    const h = run.hero, seen = h.events || {}, wins = Number(h.wins) || 0;
    const scene = (id, title, lines, choices) => seen[id] ? null : { id, title,
      lines: lines.slice(), text: lines.join(''),
      choices: choices.map(c => ({ id: id + ':' + c[0], label: c[1], desc: c[2], effect: c[0] })) };

    if (run.heroMentorPending === true) {
      const event = scene('mentor', '阶前的盲眼师',
        ['石阶尽头坐着一位蒙眼老人，膝上横着三枚磨钝的棋子。',
         '他不看你的脸，只把棋子排成三条路。',
         '「勇者，旧路走深，还是把新路带上塔？」'],
        [['training', '复盘旧招', '随机升级4次武技；每次从可升级武技中随机。'],
          ['learn', '记下陌生一招', '随机学会一个5级武技；遵守普通24项上限。']]);
      if (event) return event;
    }
    if (wins >= 25) {
      const event = scene('campfire', '倒燃的营火',
        ['石阶中央有一堆倒着燃烧的营火：火苗向下，灰烬向上。',
         '火边的砖上刻着一行被烟熏黑的小字：',
         '「勇者不是不会倒下，是倒下后还记得自己为什么站起来。」',
         '你把手伸进火里，影子却没有跟着动。'],
        [['regen5', '借火重整气息', '接下来10次战斗，每回合开始回复5%生命上限。'],
          ['mint', '带走火中的铸币', '获得1枚铸币。']]);
      if (event) return event;
    }
    if (run.layer >= 41) {
      const event = scene('reflection', '巡镜者',
        ['一具与你等高的镜甲挡在阶前。',
         '它没有脸，胸口却映着你的每一次胜利。',
         '镜甲抬起手，先你一步摆出了你惯用的起手式。',
         '「我记住的不是你的招式，是你以为自己不会输的那一瞬。」'],
        [['coins', '记住破绽，暂避其锋', '获得180试炼币；用运营迎接下一次照影。']]);
      if (event) return event;
    }
    if (run.layer >= 80) {
      const event = scene('last-lesson', '钟声之前',
        ['第80层的钟声第一次传到脚边。',
         '老武师留下的最后一页没有招式，只有一行被水浸开的墨：',
         '「你无需掌握世间一切，也能决定自己如何挥剑。」',
         '钟声第二次响起时，你听见自己的呼吸与它重叠。'],
        [['maximize', '把这一式练到极处', '自选一个武技，直接升到真5满级。'],
          ['coins', '为最后的补给留余地', '获得300试炼币。']]);
      if (event) return event;
    }
    if (run.layer > 100) return scene('cycle-' + Math.floor((run.layer - 1) / 100), '镜外的新雪',
      ['你发现自己已经能听见镜外落雪的声音。',
       '旧日补给不再相随，可剑上的裂痕记得每一次巡逻。',
       '重新收集，重新选择——登塔的不是旧日的你，而是仍愿出发的勇者。'],
      [['regen10', '以新一轮旅途为名', '接下来10次战斗，每回合开始回复10%生命上限。']]);
    return null;
  }

  function resolveHeroEvent(choiceId, opts) {
    const run = endless().run, event = heroEventFor(run), choiceOpts = opts || {};
    const choice = event && event.choices.find(c => c.id === choiceId);
    if (!choice) return { ok: false, msg: '这个勇者事件已结束或选项已失效。' };
    let out = { ok: true, msg: '你记住了这一段旅途。' };
    if (choice.effect === 'sword') {
      const row = grantBlade(run);
      out.msg = row ? '获得「渴血之剑」：已放入限次增益，第一次巡视胜利的固定奖励。' : '你已持有渴血之剑。';
    } else if (choice.effect === 'coins') {
      const amount = event.id === 'last-lesson' ? 300 : 180;
      run.coins += amount; noteRunIncome(run, 'trialCoinsEarned', amount); out.msg = '获得' + amount + '试炼币。';
    } else if (choice.effect === 'mint') {
      run.retryToken += 1; noteRunIncome(run, 'mintEarned', 1); out.msg = '获得1枚铸币。';
    } else if (choice.effect === 'regen5' || choice.effect === 'regen10') {
      const pct = choice.effect === 'regen10' ? 0.10 : 0.05;
      grantEventRegen(run, event.id, pct, 10);
      out.msg = '接下来10次战斗，每回合开始回复' + Math.round(pct * 100) + '%生命上限。';
    } else if (choice.effect === 'maximize') {
      const pool = heroOwned(run).filter(it => it.level < 15 && !(it.kind === 'skill' && [6, 13].includes(it.id)));
      const want = choiceOpts.heroChoice && choiceOpts.heroChoice.ref;
      const chosen = want && pool.find(it => it.ref === String(want));
      const target = chosen || pool[Math.floor(Math.random() * pool.length)];
      out = target ? TowerHero.maxOut(run.hero, target.ref) : { ok: false, msg: '没有可升级的武技。' };
    } else if (choice.effect === 'heal') { healAbs(run, 0.5, currentMaxHp(run)); out.msg = '已回复50%生命上限。'; }
    else if (choice.effect === 'training') {
      out = event.id === 'mentor' ? heroTrainingSpread(run, 4) : heroTraining(run, 1, true);
    }
    else if (choice.effect === 'learn') out = TowerHero.learn(run.hero);
    if (event.id === 'mentor') { run.heroMentorPending = false; run.heroMentorMintDone = true; }
    run.hero.events = Object.assign({}, run.hero.events, { [event.id]: true });
    noteHero(run, event.title + '：' + out.msg); save();
    return Object.assign({}, out, { ok: true, eventId: event.id });
  }
