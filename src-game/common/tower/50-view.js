  function towerInfo() {
    settleBlackTowerRewards();
    const t = tower(), s = S();
    const layer = t.maxLayer + 1;
    return { maxLayer: t.maxLayer, nextLayer: layer, books: s.props[BOOK_PROP] || 0,
      gold: D().towerGold(layer), battles: layer % 10 === 0 ? 5 : 4,
      level: D().towerLevel(layer), mult: D().towerMult(layer),
      retry: t.retry || null,
      run: t.run ? { layer: t.run.layer, battleNo: t.run.idx + 1, battleCount: t.run.plan.length, carry: t.run.carry,
        curMaxHp: currentMaxHp(t.run), curHp: currentHp(t.run).hp, hpAbs: hpAbsOf(t.run), pot: t.run.pot, failedAt: t.run.failedAt == null ? null : t.run.failedAt,
        choices: t.run.choices ? t.run.choices.slice() : null,
        debuffs: (t.run.debuffs || []).slice(),
        // 挑战塔与无尽塔共用环境展示，需返回实际数值。
        env: (t.run.env || []).map((x) => {
          const raw = D().ENDLESS_ENV_BY_ID[x.id] || { id: x.id, name: x.id, desc: '' };
          const def = D().envDefFor(raw, 'tower');
          const values = envValues(t.run, x);
          const text = D().envText(raw, values, 'tower');
          return Object.assign({}, def, {
            left: x.left, values: values, text: text.text,
            rangeText: D().envRangeText(raw, 'tower'), mech: !!def.mech,
          });
        }),
        lastMaxHp: Math.max(0, Number(t.run.lastMaxHp) || 0),
        lastHp: Math.max(0, Number(t.run.lastHp) || 0),
        curMaxHp: currentMaxHp(t.run),
        next: t.run.plan[t.run.idx] ? Object.assign({ kind: t.run.plan[t.run.idx].kind }, entryInfo(t.run.plan[t.run.idx], t.run.layer, t.run.idx === t.run.plan.length - 1)) : null } : null,
      preview: preview(layer) };
  }

  function progressOf(run, id, row) {
    const g = globalMul(run);
    // 进度和效果说明要使用同一附魔倍率。
    const em = row ? rowEnchMulOf(row) : 1;

    const gm = row ? buffEffectMulOf(row, g) : g;
    const pct = (v) => Math.round((Number(v) || 0) * 100);
    // 这一栏还没有账本（老档 / 外部直接写了 run 级字段）时退回 run 级合计。
    const rowStacks = (fallbackId) => (row ? Math.max(1, Math.floor(Number(row.stacks) || 1)) : Math.max(1, stacksOf(run, fallbackId)));
    const rowVal = (key, fallback) => {
      const v = row ? growOf(row, key) : 0;
      return v > 0 ? v : Math.max(0, Number(fallback) || 0);
    };
    if (id === 'C06') {
      const cap = D().BUFF_BY_ID.C06.mods.killPowerCap * rowStacks('C06') * gm;
      return '已累计 攻击 +' + pct(rowVal('killPower', run.killPower)) + '%（上限 +' + pct(cap) + '%）';
    }
    // C07 吞噬成长：累计值在 run.winMaxHp、上限字段是 mods.winMaxHpCap。
    // · C07 从不写那个 kill 前缀字段（它是给「击杀成长」用的历史字段），累计恒为 0
    // · 上限字段名不存在 → 上限也恒为 0
    if (id === 'C07') {
      const cap = D().BUFF_BY_ID.C07.mods.winMaxHpCap * rowStacks('C07') * gm;
      return '已累计 生命上限 +' + pct(rowVal('winMaxHp', run.winMaxHp)) + '%（上限 +' + pct(cap) + '%）';
    }
    if (id === 'C11') return '已累计 生命上限 +' + Math.round(rowVal('winHpFlat', run.winHpFlat));
    if (id === 'C34' || id === 'C35') {
      const def34 = D().BUFF_BY_ID[id];

      const stacks34 = id === 'C35'
        ? (row ? Math.max(1, Math.floor(Number(row.stacks) || 1)) : (stacksOf(run, id) || 1))
        : (stacksOf(run, id) || 1);
      const per = (def34.mods.powerPerEmptySlot != null ? def34.mods.powerPerEmptySlot : def34.mods.powerPerPermBuff) * gm;
      let n = id === 'C34'
        ? Math.max(0, permSlots(run) - permUsed(run))
        : (function () {
            // 否则面板会出现「3.4000000000000004 个永久增益」。
            const w = def34.mods.powerPerPermBuffEnchantedWeight != null
              ? Math.max(0, Number(def34.mods.powerPerPermBuffEnchantedWeight)) : 1;
            return permanentBuffCountFor(run, row, w);
          })();

      const total = Math.round(per * n * stacks34 * 1000) / 1000;
      const unit = id === 'C34' ? '空槽' : '永久增益';

      const countText = id === 'C34' ? String(n) : n.toFixed(1);
      const pctText = (v) => { const s = (v * 100).toFixed(1); return s.replace(/\.0$/, ''); };
      return '当前 ' + countText + ' 个' + unit + ' × ' + Math.round(per * 100) + '%' +
        (stacks34 > 1 ? ' × ' + stacks34 + ' 层' : '') + ' = 攻击 +' + pctText(total) + '%' +
        '（永久位 ' + permUsed(run) + '/' + permSlots(run) + '）';
    }
    if (id === 'C12') {
      return '第 10 层起已累计 力 +' + Math.round(rowVal('winStatPower', run.winStatPower)) +
        ' / 敏 +' + Math.round(rowVal('winStatAgility', run.winStatAgility)) +
        ' / 速 +' + Math.round(rowVal('winStatSpeed', run.winStatSpeed));
    }
    if (id === 'C20') {
      // C20 使用最终倍率，不能并入基础面板。
      const m20 = D().BUFF_BY_ID.C20.mods;
      return '生命 ≤' + Math.round((m20.lowHpAt || 0.5) * 100) + '% 时：最终伤害 ×' +
        (1 + (m20.lowHpFinalMul || 0) * em).toFixed(2) + '、最终敏捷 ×' + (1 + (m20.lowHpAgilityMul || 0) * em).toFixed(2) +
        '、最终速度 ×' + (1 + (m20.lowHpSpeedMul || 0) * em).toFixed(2) + '（终乘）';
    }
    if (id === 'N13' || id === 'C46' || id === 'C47') {
      const def = D().BUFF_BY_ID[id], mm = def.mods;
      const bits = ['空生命上限 +' + pct(mm.emptyMaxHpMul * em)];
      if (mm.lowHpRegenPct) bits.push('低血每回合回 ' + pct(mm.lowHpRegenPct * em) + '（最多到 ' + pct(mm.lowHpRegenAt) + '）');
      if (mm.lowHpTakenMul) bits.push('低血减伤 ' + pct(-mm.lowHpTakenMul * em));
      if (mm.lowHpLifestealPct) bits.push('低血吸血 ' + pct(mm.lowHpLifestealPct * em));
      return '每场开始：' + bits.join('、');
    }
    if (id === 'N14') return '生命 ≤' + pct(D().BUFF_BY_ID.N14.mods.lowHpAt) + '% 时减伤 ' + pct(-D().BUFF_BY_ID.N14.mods.lowHpTakenMul);
    if (id === 'C48') {

      const cap = (D().BUFF_BY_ID.C48.mods.winTakenMulCap || 0.25) * rowStacks('C48') * em;
      const v = row ? growOf(row, 'winTakenMul') : winTakenMulOf(run);
      return '已累计 受到伤害 −' + pct(v) + '（上限 −' + pct(cap) + '）';
    }
    if (id === 'N15') return '接下来免疫一切反伤（荆棘 / 镜鳞 / 绝对防御）';
    if (id === 'C25') return '这一本已累计 卖价 +' + Math.round(sellBonusOf(run, row)) + ' 试炼币（只加自己）';
    const def = D().BUFF_BY_ID[id];
    if (def && def.mods && def.mods.fragileStat) {
      const key = def.mods.fragileStat;
      const names = { power: '力量', agility: '敏捷', speed: '速度' };
      const fb = fragileBonus(run, key);
      const now = Math.round(fb.value * 100);
      if (fb.burned) return (names[key] || key) + ' +' + now + '%（已损毁：全额并本局永久保留）';

      const alive = Math.max(0, Number(def.mods.fragilePct) || 0);
      const burnedNext = Math.max(0, Number(def.mods.fragileBurnedPct != null
        ? def.mods.fragileBurnedPct : alive) || 0);
      const after = Math.round((fb.base - alive + fb.burned + burnedNext) * 100);
      return (names[key] || key) + ' +' + now + '%（烙印存在；损毁后升为 ' +
        after + '% 并本局永久保留）';
    }
    if (id === 'C36') {
      const sg = Object.assign({ power: 0, agility: 0, speed: 0, hp: 0 }, run.spendGain || {});

      const rows36 = (run.permanent || []).filter((b) => b && b.id === 'C36');
      const procs = rows36.length
        ? rows36.reduce((n, b) => n + Math.max(0, Math.floor(Number(b.procs) || 0)), 0)
        : Math.max(0, Math.floor(Number(run.shopSpendProcs) || 0));
      const copies = Math.max(1, rows36.length || stacksOf(run, 'C36'));
      let best = null;
      for (const row of rows36) {
        const p = Math.max(0, Math.floor(Number(row.procs) || 0));
        // 进度条要显示附魔后的真实门槛，否则玩家会看到 5/5 却还没触发。
        const st = shopSpendStepFor(D().BUFF_BY_ID.C36, p, row);
        const have = Math.max(0, Number(row.spend) || 0);
        const left = Math.max(0, st - have);
        if (!best || left < best.left) best = { left: left, step: st, have: have };
      }
      const step = best ? best.step : shopSpendStepFor(D().BUFF_BY_ID.C36, procs);
      const have = best ? best.have : Math.floor(Number(run.shopSpend) || 0);
      return '已累计 力 +' + sg.power + ' / 敏 +' + sg.agility + ' / 速 +' + sg.speed + ' / 生命 +' + sg.hp +
        '（已提升 ' + procs + ' 次' + (copies > 1 ? ' · ×' + copies + ' 份' : '') +
        ' · 距下次 ' + have + '/' + step + ' 试炼币）';
    }
    return null;
  }

  function isTowerBattleBuff(id) {
    const def = D().BUFF_BY_ID[id];
    return !!(def && D().hasTag(def, 'nextBattle'));
  }

  function ownedBuffs(mode) {
    // 已关闭的限次增益也需展示，所以不能只遍历生效中的增益。
    const run = mode === 'tower' ? tower().run : endless().run;
    if (!run) return [];
    const scopeName = { limited: '限次', permanent: '永久', instant: '即时' };
    const out = [];
    const add = (entry) => {
      const buff = entry && D().BUFF_BY_ID[entry.id];
      // 剧情类增益即使隐藏也要在面板中显示。
      if (!buff || (D().hasTag(buff, 'hidden') && !D().hasTag(buff, 'story'))) return;
      out.push({ id: buff.id, name: buff.name, desc: D().descOf(buff, mode), rarity: buff.rarity, kind: buff.kind,        scopeName: scopeName[buff.kind], stacks: entry.stacks || 1,
        progress: progressOf(run, buff.id, entry),
        uses: buff.kind === 'limited' ? entry.uses : undefined,
        nextBattle: D().hasTag(buff, 'nextBattle'),
        on: buff.kind === 'limited' ? entry.on !== false : true,
        // 获得顺序（越早拿到的越小）与「是否被虚空铭文附魔过（不占位）」——
        // 商店的出售 / 交换列表按这两个字段排（见 sortForSell）。
        at: Math.max(0, Math.floor(Number(entry.at) || 0)),

        slotFree: rowFreeOf(entry), uid: entry.uid,

        enchMul: rowEnchMulOf(entry), enchants: rowEnchantsOf(entry).slice(),
        forced: entry.forced === true,
        unlimited: D().isBladeId(buff.id) && !(Number(entry.uses) > 0),
        sellable: !!run.shop && buff.kind !== 'instant' && !D().hasTag(buff, 'hidden')
          && !D().hasTag(buff, 'story') && !D().isBladeId(buff.id),
        sellPrice: sellPriceOf(run, buff, entry.stacks || 1, entry) });
    };
    (run.permanent || []).forEach(add);
    (run.limited || []).forEach(add);
    return out;
  }

  // `at` 相同（老档没补上号）时保持原顺序 —— 排序稳定。
  function sortForSell(list) {
    return (list || []).map((b, i) => ({ b: b, i: i })).sort((x, y) => {
      const fx = x.b && x.b.slotFree ? 1 : 0;
      const fy = y.b && y.b.slotFree ? 1 : 0;
      if (fx !== fy) return fx - fy;
      const ax = Math.max(0, Math.floor(Number(x.b && x.b.at) || 0));
      const ay = Math.max(0, Math.floor(Number(y.b && y.b.at) || 0));
      if (ax !== ay) return ay - ax;
      return x.i - y.i;
    }).map((x) => x.b);
  }

  // 「卖出」按钮更糟 —— 所以源头就不要列出来）。
  function sellListOf(mode) {
    return sortForSell(ownedBuffs(mode === 'tower' ? 'tower' : 'endless').filter((b) => {
      if (b.kind === 'instant') return false;
      const def = D().BUFF_BY_ID[b.id];
      return !(def && D().hasTag(def, 'story'));
    }));
  }
