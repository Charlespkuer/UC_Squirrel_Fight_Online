  function reportBattle(mode, token, win, hpAbs, effMaxHp, result) {
    const box = mode === 'tower' ? tower() : endless();
    const run = box.run;
    if (!run || run.attempt !== token) return { ok: false };
    delete run.attempt;

    if (stacksOf(run, 'C14') && result && Array.isArray(result.rounds)) {
      const revives = result.rounds.filter((r) => r && r.deathSave && r.revive).length;
      if (revives > 0) {
        if ((run.reviveLayer || 0) !== run.layer) { run.reviveLayer = run.layer; run.reviveUsed = 0; }
        run.reviveUsed = Math.max(0, Math.floor(Number(run.reviveUsed) || 0)) + revives;
      }
    }

    if (result && result.skipped) run.skippedBattles = Math.max(0, Math.floor(Number(run.skippedBattles) || 0)) + 1;

    run.lastCoinsGained = 0;

    run.lastMintGained = 0;
    const entry = run.plan[run.idx];
    const wasLastBattle = run.idx === run.plan.length - 1;
    const isElite = isEliteEntry(entry, run.layer, wasLastBattle);
    if (!win) {
      // 巡视战败进入收缴，整百层的觐见魔王战败则直接结算。
      if (entry && entry.kind === 'patrol' && !entry.x00) {
        run.phase = 'patrolToll';
        run.patrolTollAt = { layer: run.layer, idx: run.idx };

        notePatrolResultStory(run, false);
        logBuff(run, 'patrol', 'lose', { detail: '巡逻失败：需要上交一个最高稀有度的增益' });
        save();
        return { ok: true, win: false, patrol: true, phase: 'patrolToll', entryKind: entry.kind,
          msg: '巡逻失败：交出一个最高稀有度的增益即可继续（血量与增益层数都保留）' };
      }
      const fail = mode === 'tower' ? towerFail(run) : endlessFail(run);
      if (fail && fail.retryable) { fail.battleNo = run.idx + 1; fail.battleCount = run.plan.length; }
      return fail;
    }
    const rawHp = Math.max(1, Math.round(Number(hpAbs) || 0));
    const endCap = Math.max(1, Math.round(Number(effMaxHp) || 0));
    // 全局实际血量计数器：被上限压下来的部分要真正写进去。
    // 战斗中的上限可能因为「空血上限」（浴血重生 / 濒死觉悟 / 血之契约）等临时加成
    // 远高于局外上限。如果直接把战斗内的剩余血量原样记进计数器，那份「多出来的血」
    const outCap = currentMaxHp(run);
    const endHp = (outCap > 0) ? Math.min(rawHp, outCap) : rawHp;
    run.hpAbs = endHp;
    run.carry = clamp01(endHp / endCap);
    // 本场参考上限：本场结束时记下的真实 maxHp（「回 X% 最大生命」都按它换算）。
    const refMax = Math.max(1, Number(run.refMaxHp) || Number(run.lastMaxHp) || endCap);
    const battleLayer = Math.max(1, Math.floor(Number(run.layer) || 1));

    const battleIdx = Math.max(0, Math.floor(Number(run.idx) || 0));
    const out = { ok: true, win: true, elite: isElite, entryKind: entry.kind };
    // 本场掉落的固定种子：先取下来再清字段（下一场重新生成）。
    // 同一场反复重打时 `run.battleChoiceSeed` 会由快照恢复，抽到的选项因此不变。
    const battleSeed = battleChoiceSeedOf(run);
    delete run.battleChoiceSeed;

    if (mode === 'endless' && entry && entry.kind === 'patrol' && !entry.x00) {
      markPatrolDone(run, battleLayer);
      out.patrolDone = { block: run.patrolDoneBlock, wins: run.patrolDoneWins };
    }
    if (isHeroRun(run)) {
      out.heroGrowth = TowerHero.grow(run.hero, { layer: battleLayer, elite: isElite, patrol: entry.kind === 'patrol',
        lastBattle: wasLastBattle });
      run.baseMaxHp = heroBaseHp(run);
      // 先记本场成长，再按新的休息期上限计算回复。
      const restMax = currentMaxHp(run);
      out.heroRestHeal = healAbs(run, 0.05, restMax);
      run.carry = clamp01(run.hpAbs / Math.max(1, restMax));
    }

    if (mode === 'endless' && result && Array.isArray(result.rounds)) {
      const saves = result.rounds.filter((r) => r.deathSave).length;
      if (saves > 0) {
        run.deathSaves = Math.max(0, Math.floor(Number(run.deathSaves) || 0)) + saves;
        const tier = D().reviveScoreAt(run.deathSaves);

        if (tier > (Number(run.reviveTierPaid) || 0)) {
          const gained = tier - (Number(run.reviveTierPaid) || 0);
          run.reviveTierPaid = tier;
          run.reviveCount = (Number(run.reviveCount) || 0) + 1;
          addScore(run, gained, '隐藏成就·死而复生（累计 ' + run.deathSaves + ' 次）');
          // 原成就提示保留档位面值；结算账本另记本次实际补发的分数，不能把档位面值相加。
          const item = markAchievement(run, 'revive:' + run.reviveCount,
            '死而复生 · 累计 ' + run.deathSaves + ' 次', tier, gained);
          out.achievement = item || null;
          out.reviveScore = gained;
        }
      }
    }
    const debuff = applyHeroDebuff(run, entry, result);
    if (debuff) { out.debuff = debuff; save(); }
    if (mode === 'tower') {
      healAbs(run, D().AUTO_HEAL_PCT, refMax);
      const shares = D().towerGoldShares(run.layer, run.plan.length);
      run.pot += shares[run.idx];
      out.potGold = run.pot;
    } else {
      const g = globalMul(run);
      const stats = ensureRunStats(run);
      stats.enemiesDefeated = Math.max(0, Number(stats.enemiesDefeated) || 0) + 1;
      addScore(run, D().SCORE.battle, '战斗胜利');

      const coinBoostPct = Math.max(0, runModTotal(run, 'coinBoostPct') || 0);
      const coinFragilePct = fragileCoinBonus(run);
      let coinGreedPct = 0;

      {
        const fx = envEffective(run);
        if (fx.mine.includes('greed')) coinGreedPct = Math.max(0, envModTotal(run, 'coinBonus', { mineOnly: true }));
      }
      const coinMul = 1 + coinBoostPct + coinFragilePct + coinGreedPct;

      const eachRow = (fn) => {
        for (const row of (run.permanent || [])) {
          const def = row && D().BUFF_BY_ID[row.id];
          if (def) fn(row, def, Math.max(1, Math.floor(Number(row.stacks) || 1)));
        }
      };
      eachRow((row, def, st) => {
        const m = def.mods || {};

        const em = rowEnchMulOf(row);
        const emul = buffEffectMulOf(row, g);
        if (m.sellGrowthPerWin) addGrow(run, row, 'sellBonus', m.sellGrowthPerWin * st * emul);
        if (m.winMaxHpFlat) addGrow(run, row, 'winHpFlat', m.winMaxHpFlat * st * emul);

        if (m.winTakenMulPct) {
          const cap = (Number(m.winTakenMulCap) || 0.25) * st * em;
          const cur = growOf(row, 'winTakenMul');
          const next = Math.min(cap, cur + (Number(m.winTakenMulPct) || 0.01) * st * em);
          addGrow(run, row, 'winTakenMul', next - cur);
        }

        if (m.winStatAfter10 && battleLayer >= 10) {
          const per = Math.max(0, Number(m.winStatAfter10) || 1) * st * em;
          addGrow(run, row, 'winStatPower', per);
          addGrow(run, row, 'winStatAgility', per);
          addGrow(run, row, 'winStatSpeed', per);
        }
        // 猎杀时刻（C06）：每杀一个敌人攻击 +2%，上限 +30% × 层数。
        if (m.killPowerPct) {
          const cap = (m.killPowerCap || 0.40) * st * emul;
          const cur = growOf(row, 'killPower');
          const next = Math.min(cap, cur + (m.killPowerPct || 0.02) * st * emul);
          addGrow(run, row, 'killPower', next - cur);
        }
        // 吞噬成长（C07）：每胜一场生命上限 +2%，上限 +30% × 层数。
        if (m.winMaxHpPct) {
          const cap = (m.winMaxHpCap || 0.30) * st * emul;
          const cur = growOf(row, 'winMaxHp');
          const next = Math.min(cap, cur + (m.winMaxHpPct || 0.02) * st * emul);
          addGrow(run, row, 'winMaxHp', next - cur);
        }
      });

      const coinsBeforeBattle = Math.max(0, Number(run.coins) || 0);
      const coinBase = D().coinBattleBase(battleLayer);
      const eliteMul = isElite ? Math.max(1, Number(D().COINS.eliteMul) || 3) : 1;

      const patrolMul = (entry.kind === 'patrol') ? Math.max(1, Number(D().PATROL.winCoinMul) || 1) : 1;
      let coinGain = Math.round(coinBase * coinMul * eliteMul * patrolMul);

      if (result && result.skipped && mode === 'endless') coinGain = Math.round(coinGain * 2 / 3);
      run.coins += coinGain;
      noteRunIncome(run, 'trialCoinsEarned', coinGain);

      run.lastCoinBreak = {
        base: coinBase, layer: battleLayer, band: D().coinBattleTierLabel(battleLayer),
        elite: !!isElite, eliteMul,
        boosts: [
          { name: '战利品', pct: coinBoostPct },
          { name: '淘金烙印', pct: coinFragilePct },
          { name: '贪婪裂隙', pct: coinGreedPct },
        ].filter((b) => b.pct > 0),
      };
      const c11 = stacksOf(run, 'C11');
      if (c11) healAbs(run, 0.03 * c11 * g * healBonusMul(run), refMax);
      if (isElite) {
        addScore(run, D().SCORE.elite, '击败精英');
        const c13 = stacksOf(run, 'C13');
        if (c13) {
          healAbs(run, D().BUFF_BY_ID.C13.mods.eliteHealAfter * g * healBonusMul(run), refMax);

          const addHp = Number(D().BUFF_BY_ID.C13.mods.eliteMaxHpAfter) || 0;
          if (addHp > 0) run.hpBonus = Math.max(0, Number(run.hpBonus) || 0) + addHp * c13 * g;
        }
      }

    run.lastCoinsGained = Math.max(0, Math.round((Number(run.coins) || 0) - coinsBeforeBattle));
    out.coinsGained = run.lastCoinsGained;
    out.score = run.score; out.coins = run.coins;
    }
    // 幻影回响（三侠战）：胜利后按概率立刻再战同一场。
    // · 层号不变，所以不会触发跨层回血，也不会提前进下一层
    const echoP = (entry.kind === 'hero') ? echoRepeatChance(run) : 0;
    run.idx++;

    const layerCleared = run.idx >= run.plan.length;

    const shopCreditPct = activeShopCredit(run);
    const mintCredit = activePostBattleMintShop(run);
    const layerRestart = hasActiveLayerRestart(run);

    const shopCreditRows = snapshotShopCredits(run);
    consumeLimited(run, out);
    consumeEventRegen(run);
    const brokenFragile = rollFragileBuffs(run);
    if (brokenFragile.length) out.fragileBroken = brokenFragile;
    // 每场结束都要推进环境剩余场数和补抽。
    rollEnvAfterBattle(run);

    if (layerRestart) {
      const restart = restartLayer(run);
      out.layerRestart = { layer: restart.layer, battleNo: battleIdx + 1, battleCount: run.plan.length,
        patrolSkipped: !!restart.patrolSkipped };

      if (!D().layerNoShop(run.layer)) {
        if (mintCredit) {
          openMintShop(run, battleLayer, { noGroup: true, byBuff: true });
          out.phase = 'shop';
          out.mintShop = true;
        } else if (shopCreditPct > 0) {
          run.shop = makeShop(run, shopCreditPct);
          if (run.shop) {
            run.shop.postBattle = true;
            run.shop.byBuff = true;
            run.phase = 'shop';
            out.phase = 'shop';
            out.postBattleShop = true;
          }
        }
      }
      save();
      return out;
    }
    // 整百层场间剧情必须在 idx 递增后、回响与开店分支前登记。
    if (mode === 'endless' && isX00Plan(run.plan)) noteX00BetweenStory(run);

    const echoBattleKey = battleLayer * 1000 + battleIdx;
    if (echoP > 0 && run.idx < run.plan.length &&
        Number(run.repeatAt) !== echoBattleKey &&
        Math.random() < echoP) {
      run.idx--;
      run.repeatAt = echoBattleKey;

      const keptCredit = restoreShopCredits(run, shopCreditRows);
      out.repeat = { chance: echoP, name: (echoDef() || {}).name || '幻影回响', layer: run.layer, battleNo: run.idx + 1 };
      if (keptCredit > 0) out.repeat.shopCreditKept = keptCredit;
      run.repeatCount = Math.max(0, Number(run.repeatCount) || 0) + 1;
      save();
      return out;
    }

    const mintRoll = (mode === 'endless' && shopCreditPct <= 0 && !mintCredit && !noMintShop) && rollMintShop(run, battleLayer);
    if (layerCleared) {

      // 巡视剧情先于 layerClear 登记，避免被下一层的入场剧情抢占。
      const patrolLast = !!(mode === 'endless' && entry && entry.kind === 'patrol' && !entry.x00);
      if (patrolLast) notePatrolResultStory(run, true);
      const cleared = layerClear(mode, run, out, shopCreditPct, mintCredit);
      if (mintCredit && !run.shop) {
        openMintShop(run, battleLayer, { noGroup: true, byBuff: true });
        out.phase = 'shop';
        out.mintShop = true;
        save();
      } else if (mintRoll && !run.shop) {

        if (heroMentorReplacesMint(run, battleLayer)) {
          out.heroMentor = true;
          save();
        } else {
          openMintShop(run, battleLayer);
          out.phase = 'shop';
          out.mintShop = true;
          save();
        }
      }
      // E01「立即进货」在整层最后一场也必须开出来。
      if (mode === 'endless' && shopCreditPct > 0 && !mintCredit && !run.shop) {
        run.shop = makeShop(run, shopCreditPct);
        if (run.shop) {
          run.shop.postBattle = true;
          run.shop.byBuff = true;
          run.phase = 'shop';
          out.phase = 'shop';
          out.postBattleShop = true;
        }
        save();
      }
      // advanceLayer 会清空候选牌，必须在其执行后再发巡视奖励。
      if (patrolLast) {
        if (!bladeRowOf(run)) {
          grantBlade(run);
          out.bladeGranted = true;
          out.patrolReward = { legendaries: 0, blade: true, coinMul: Math.max(1, Number(D().PATROL.winCoinMul) || 1) };
        } else {
          const n = grantPatrolLegendary(run);
          out.patrolReward = { legendaries: n, coinMul: Math.max(1, Number(D().PATROL.winCoinMul) || 1) };
        }
        maybeQueueBladeEvent(run);
        save();
      }
      return cleared;
    }
    // 战后临时小店（层还没打完）：E16「铸币商队」优先 —— 它顶掉 E01 的试炼商店；
    // 既不挂 phase（否则界面会停在「进入商店」而店里什么都没有），也不折腾限次。
    if (mode === 'endless' && !D().layerNoShop(run.layer)) {
      if (mintCredit) {
        openMintShop(run, battleLayer, { noGroup: true, byBuff: true });
        out.phase = 'shop';
        out.mintShop = true;
      } else if (shopCreditPct > 0) {
        run.shop = makeShop(run, shopCreditPct);

        if (run.shop) {
          run.shop.postBattle = true;
          run.shop.byBuff = true;
          run.phase = 'shop';
          out.phase = 'shop';
          out.postBattleShop = true;
        }
      } else if (mintRoll) {

        if (heroMentorReplacesMint(run, battleLayer)) out.heroMentor = true;
        else {
          openMintShop(run, battleLayer);
          out.phase = 'shop';
          out.mintShop = true;
        }
      }
    }
    const won = run.idx, len = run.plan.length;
    const choiceAfter = 3;
    const extraChoice = len === 5;
    // 巡视战先播放剧情，再显示传奇奖励。
    if (mode === 'endless' && entry.kind === 'patrol') {
      if (!entry.x00) notePatrolResultStory(run, true);

      if (!bladeRowOf(run)) {
        grantBlade(run);
        out.bladeGranted = true;
        out.patrolReward = { legendaries: 0, blade: true, coinMul: Math.max(1, Number(D().PATROL.winCoinMul) || 1) };
        maybeQueueBladeEvent(run);
      } else {
        const n = grantPatrolLegendary(run, battleSeed ^ 0x27d4eb2d);
        out.patrolReward = { legendaries: n, coinMul: Math.max(1, Number(D().PATROL.winCoinMul) || 1) };
      }
    }
    // 普通战斗掉落与巡逻传奇并存：巡逻先写进 run.choices，这一批由 setRunChoices
    // 抽卡用本场固定种子 —— 退出重进 / 铸币回滚重打同一场不会换一组。
    if (won === choiceAfter || (extraChoice && won === 4)) {
      setRunChoices(run, withSeededRandom(battleSeed ^ 0x5bd1e995, () => rollChoices(mode, run)), 'normal');
    }
    out.achievements = takeAchievementToasts(run);
    out.choices = run.choices;
    out.choicesKind = run.choicesKind;
    out.choiceQueue = (run.choiceQueue || []).map((q) => ({ choices: (q.choices || []).slice(), kind: q.kind }));
    out.permanent = (run.permanent || []).length;
    out.limited = (run.limited || []).map((b) => ({ id: b.id, uses: b.uses, on: b.on }));
    save();
    return out;
  }
