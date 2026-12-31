  function towerBlackCards(layer) {
    layer = Math.max(1, Math.floor(Number(layer) || 1));
    if (layer % 100 === 0) return 0;
    let n = 0;
    if (layer % 20 === 0) n += 1;
    if (layer % 50 === 0) n += 1;
    return n;
  }

  function endlessBlackCardLayer(layer) {
    layer = Math.max(1, Math.floor(Number(layer) || 1));
    return layer % 50 === 0;
  }

  function settleBlackTowerRewards() {

    if (ONLINE) return { cards: 0, box: 0 };
    const t = tower();
    const s = S();

    if (!State.blackGearEnabled()) return { cards: 0, box: 0 };
    const paid = Math.max(0, Math.min(t.maxLayer, Math.floor(Number(s.blackTowerLayer) || 0)));
    let cards = 0;
    for (let layer = paid + 1; layer <= t.maxLayer; layer++) cards += towerBlackCards(layer);
    let box = 0;
    if (t.maxLayer >= 100 && !s.blackBox100) { box = 1; s.blackBox100 = true; }
    if (cards) s.props[80] = (s.props[80] || 0) + cards;
    if (box) s.props[89] = (s.props[89] || 0) + box;
    s.blackTowerLayer = t.maxLayer;
    if (cards || box) save();
    return { cards, box };
  }

  // 勇者每通过 5 层：生命上限 +50、回复 50、力/敏/速 各 +5。
  function grantHeroLayerBonus(run, out) {
    if (!isHeroRun(run) || !run.hero || !run.hero.base) return;
    const layer = Math.max(1, Math.floor(Number(run.layer) || 1));
    if (layer % 5 !== 0) return;
    const beforeHp = currentHp(run).hp;
    // 开局四维分配有「合计 195」的校验，直接加 base 会在下一次 normalize 被回滚；
    const bonus = run.hero.towerBonus || (run.hero.towerBonus = { power: 0, agility: 0, speed: 0, maxHp: 0 });
    bonus.power = Math.max(0, Number(bonus.power) || 0) + 5;
    bonus.agility = Math.max(0, Number(bonus.agility) || 0) + 5;
    bonus.speed = Math.max(0, Number(bonus.speed) || 0) + 5;
    bonus.maxHp = Math.max(0, Number(bonus.maxHp) || 0) + 50;
    run.baseMaxHp = Math.max(1, Math.round(Number(heroBaseHp(run)) || 0));
    if (Number(run.lastMaxHp) > 0) run.lastMaxHp += 50;
    if (Number(run.refMaxHp) > 0) run.refMaxHp += 50;
    const cap = Math.max(1, currentMaxHp(run));
    run.hpAbs = Math.min(cap, Math.max(0, beforeHp + 50));
    run.carry = clamp01(run.hpAbs / cap);
    run.hero.log = (Array.isArray(run.hero.log) ? run.hero.log : []).concat([
      '第' + layer + '层通过：生命上限 +50、回复 50、力/敏/速 +5',
    ]).slice(-20);
    out.heroLayerBonus = { layer, maxHp: 50, heal: 50, power: 5, agility: 5, speed: 5 };
  }

  function layerClear(mode, run, out, shopPct, mintShop) {
    out.layerComplete = true;
    out.layer = run.layer;
// 本层已全清：留一份快照，主界面在商店/结算点阶段仍能看到「最后一个敌人 已战胜」
    if (mode === 'endless') run.finished = { layer: run.layer, count: run.plan.length, at: Date.now() };

    if (mode === 'endless' && out.win === true && run.layer % 10 === 0) {
      run.retryToken = Math.max(0, Number(run.retryToken) || 0) + 1;
      noteRunIncome(run, 'mintEarned', 1);
      run.lastMintGained = Math.max(0, Number(run.lastMintGained) || 0) + 1;
      out.mintGained = 1;
    }
    if (mode === 'tower') {
      const gold = run.pot;

      if (!ONLINE) {
        State.addGold(gold);
        tower().maxLayer = run.layer;
        tower().retry = null;

        if (Math.random() < GData.stageFragmentChance(6) * Number(GData.BLUE_SHARD_DROP_MUL)) {
          const count = GData.stageFragmentCount();
          const id = 26;
          S().props[id] = (S().props[id] || 0) + count;
          out.drop = { id, count, name: propMap.getValue(id).name };
        }
        out.prizes = settlePrizes(run);
        out.gold = gold;

        if (State.blackGearEnabled()) {
          const blackCards = towerBlackCards(run.layer);
          if (blackCards) {
            S().props[80] = (S().props[80] || 0) + blackCards;
            out.black = { cards: blackCards };
          }
          S().blackTowerLayer = Math.max(Number(S().blackTowerLayer) || 0, run.layer);
          if (run.layer === 100) {
            S().props[89] = (S().props[89] || 0) + 1;
            S().blackBox100 = true;
            out.blackBox = 1;
          }
        }
      } else {
        tower().maxLayer = run.layer;
        tower().retry = null;
        out.prizes = [];
        out.gold = 0;
        out.noRewards = true;
      }
      tower().run = null;
      save();
      return out;
    }
    const g = globalMul(run);
    const stats = ensureRunStats(run);
    stats.layersCleared = Math.max(0, Number(stats.layersCleared) || 0) + 1;

    stats.victoryLayer = out.win === true && isX00Plan(run.plan) && run.layer % 100 === 0 ? run.layer : 0;
    addScore(run, D().SCORE.layer, '通过第 ' + run.layer + ' 层');
    run.coins += D().COINS.layer;
    noteRunIncome(run, 'trialCoinsEarned', D().COINS.layer);
    run.bestLayer = Math.max(run.bestLayer, run.layer);
    // 勇者每通过 5 层：+50 生命上限 / 回复 50 / 力敏速 +5（真实胜利才发）。
    if (out.win === true) grantHeroLayerBonus(run, out);

    if (!ONLINE && run.layer % D().MILESTONE_EVERY === 0) {
      const rollLucky = () => {
        const cands = [D().rollMilestone(), D().rollMilestone(), D().rollMilestone()].filter(Boolean);
        const rank = (r) => (r.kind === 'pill' ? 2 : r.kind === 'skill' ? 1 : 0);
        return cands.sort((a, b) => rank(b) - rank(a))[0] || null;
      };
      const FALLBACK = { kind: 'skill', propId: 21, count: 10, name: '技能卷轴' };
      const reward = (run.layer % 10 === 0 ? rollLucky() : D().rollMilestone()) || FALLBACK;
      S().props[reward.propId] = (S().props[reward.propId] || 0) + reward.count;
      const def = propMap.getValue(reward.propId);
      reward.name = def ? def.name : (reward.name || '奖励');
      out.milestone = reward;
    }
    out.score = run.score; out.coins = run.coins;

    if (!ONLINE && State.blackGearEnabled() && endlessBlackCardLayer(run.layer)) {
      out.black = State.grantEndlessBlackCard(1);
    }
    if (run.layer % 5 === 0) {
      // 于是这一层只有「觐见魔王」三连战，中途不插店。走 advanceLayer 而不是干等 ——
      // 否则整局会卡在「本层已清空、却没有下一步」。
      if (D().layerNoShop(run.layer)) {

        if (D().isMirrorLayer(run.layer)) {
          run.phase = 'mirror';
          delete run.mirrorTaken;
          out.phase = 'mirror';
          out.mirror = { layer: run.layer, stacks: mirrorStacks(run) + 1 };
          save();
          return out;
        }
        advanceLayer(run, 'endless');
        save();
        return out;
      }
      // E16 替换本次结算商店，离店时仍须走原边界流程。
      if (mintShop) {
        openMintShop(run, run.layer, { noGroup: true, byBuff: true, boundary: true });
        out.mintShop = true;
      } else {
        run.shop = makeShop(run, shopPct);
        if (run.shop) run.shop.boundary = true;
      }
      run.phase = 'shop';
      out.phase = 'shop';
    } else {
      advanceLayer(run, 'endless');
    }
    save();
    return out;
  }

  function settlePrizes(run) {
    const Drops = window.BattleDrops;
    if (!Drops || typeof Drops.plan !== 'function') return { items: [], ups: [] };
    const battles = Math.max(0, Number(D().SETTLE_DROP_BATTLES) || 3);
    const skipped = Math.max(0, Math.floor(Number(run && run.skippedBattles) || 0));
    const list = [], lost = [];
    for (let i = 0; i < battles; i++) {
      const pack = Drops.plan();
      if (i >= skipped || typeof Drops.trimOne !== 'function') { list.push(...pack); continue; }
      const cut = Drops.trimOne(pack);
      list.push(...cut.list);
      if (cut.lost) lost.push({ id: cut.lost.id, name: cut.lost.name, count: cut.lost.count });
    }
    const out = Drops.grant(list);
    if (lost.length) out.lost = lost;
    return out;
  }
