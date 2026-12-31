  // 结算顺序锁定（见文档 6.5）：基础 → 叠层累积 → C15 全局乘区。

  function findRowRef(run, ref) {
    if (!run) return null;
    const lists = [run.permanent || [], run.limited || []];
    const n = Math.floor(Number(ref) || 0);
    if (n > 0) {
      for (const L of lists) {
        const row = (L || []).find((b) => b && Number(b.uid) === n);
        if (row) return { row: row, list: L };
      }
    }
    for (const L of lists) {
      for (let i = (L || []).length - 1; i >= 0; i--) {
        if (L[i] && L[i].id === ref) return { row: L[i], list: L };
      }
    }
    return null;
  }

  function ownedEntry(run, id) {
    const hit = findRowRef(run, id);
    return hit ? hit.row : null;
  }

  function stacksOf(run, id) {
    if (!run) return 0;
    let n = 0;
    for (const list of [run.permanent || [], run.limited || []]) {
      for (const b of list) {
        if (b && b.id === id) n += Math.max(1, Math.floor(Number(b.stacks) || 1));
      }
    }
    return n;
  }

  function reviveInfoOf(run) {
    if (!run) return null;
    const perLayer = Math.max(0, Math.floor(Number(stacksOf(run, 'C14')) || 0));
    if (!perLayer) return null;
    const used = (Number(run.reviveLayer) || 0) === Number(run.layer)
      ? Math.max(0, Math.floor(Number(run.reviveUsed) || 0)) : 0;
    return { perLayer: perLayer, used: used, left: Math.max(0, perLayer - used) };
  }

  // 永久增益是否「可无限同名拾取」——叠满后另开一个背包栏位继续叠加。
  // 必须保持「一局只拿一次」，否则会绕过刚做的削弱；
  function permanentRestackable(buff) {
    if (!buff || buff.kind !== 'permanent') return false;
    if (D().hasTag(buff, 'oncePerRun')) return false;
    // noRestack 类增益拿满后移出可获得池。
    if (D().hasTag(buff, 'noRestack')) return false;

    if (D().hasTag(buff, 'unique')) return false;
    return occupiesPermSlot(buff);
  }

  function globalMul(run) {
    const st = stacksOf(run, 'C15');
    if (!st) return 1;
    const per = Number(D().BUFF_BY_ID.C15.mods.globalMul) || 1;
    const add = Math.round((per - 1) * 10000) / 10000;
    return Math.round((1 + add * st) * 10000) / 10000;
  }

  // 某一条 buff 的最终效果倍率：增幅水晶（全局）+ 水晶铭文（本条）加算。
  // 注意：`g` 已含 C15 的同名加算；铭文倍率只作用于这一栏。
  function buffEffectMulOf(row, g) {
    const base = Number(g) > 0 ? Number(g) : 1;
    const ench = rowEnchMulOf(row);
    if (!(ench > 1)) return base;
    return Math.round((base + ench - 1) * 10000) / 10000;
  }

  // 生效中的 buff：永久全部生效；限次只在「开关打开且还有次数」时生效。
  // 例外：渴血之剑的最终 / 失活形态用 `uses = -1` 表示永续，必须和普通限次区分开
  function eachBuff(run, fn) {
    for (const b of run.permanent || []) fn(D().BUFF_BY_ID[b.id], b.stacks, b);
    for (const b of run.limited || []) {
      if (b.on === false) continue;
      const unlimitedBlade = Number(b.uses) === -1 && D().isBladeId(b.id);
      if (!(b.uses > 0) && !unlimitedBlade) continue;
      fn(D().BUFF_BY_ID[b.id], b.stacks, b);
    }
  }

  // 一次生效类增益「到底给了什么」——调试台要把效果写清楚，不能只显示个名字。
  function instantDetail(buff) {
    const m = (buff && buff.mods) || {};
    const parts = [];
    if (m.instantCoins) parts.push('试炼币 +' + m.instantCoins);
    if (m.enemyMaxHpDown) parts.push('本局敌人生命上限 −' + Math.round(m.enemyMaxHpDown * 100) + '%');
    if (m.shopDiscount) parts.push('下一家商店 ' + shopDiscountLabel(m.shopDiscount));
    if (m.postBattleShop) parts.push('下一场战斗后开一次商店');
    if (m.postBattleMintShop) parts.push('下一场战斗后开一次铸币商店（顶掉普通商店）');
    if (m.instantRetry) parts.push('铸币 +' + m.instantRetry);
    if (m.shopHalf) parts.push('下次进店 ' + m.shopHalf + ' 件随机商品对折');
    if (m.rerollTiltMul) parts.push('商店刷新稀有线提速 ×' + m.rerollTiltMul);
    return parts.join('、') || (buff && buff.desc) || '立即生效';
  }
  const BUFF_LOG_MAX = 100;

  function logBuff(run, id, event, extra) {
    if (!run || !id) return;

    if (run.mode === 'endless' && ['get', 'stack', 'instant'].includes(event) && D().BUFF_BY_ID[id]) {
      const stats = ensureRunStats(run);
      stats.buffs[id] = Math.max(0, Number(stats.buffs[id]) || 0) + 1;
    }
    const list = Array.isArray(run.buffLog) ? run.buffLog : (run.buffLog = []);
    list.push(Object.assign({ id: String(id), event: String(event), layer: Math.max(1, Number(run.layer) || 1) }, extra || {}));
    if (list.length > BUFF_LOG_MAX) list.splice(0, list.length - BUFF_LOG_MAX);
  }

  // E01「立即进货」当前实际生效的折扣比例（0 = 没有生效的）。
  // run.shopDiscount 缓存，玩家把 E01 关掉之后缓存还在 —— 于是关掉了照样每场结束进商店。
  function activeShopCredit(run) {
    let pct = 0;
    for (const e of run.limited || []) {
      if (e.on === false || !(e.uses > 0)) continue;
      const def = D().BUFF_BY_ID[e.id];
      const m = def && def.mods;
      if (m && m.postBattleShop) pct = Math.max(pct, Number(m.postBattleShopDiscount) || D().SHOP_DISCOUNT_E01);
    }
    return pct;
  }

  function activePostBattleMintShop(run) {
    for (const e of run.limited || []) {
      if (e.on === false || !(e.uses > 0)) continue;
      const m = (D().BUFF_BY_ID[e.id] || {}).mods;
      if (m && m.postBattleMintShop) return true;
    }
    return false;
  }

  function consumeLimited(run, out) {
    for (const b of run.limited || []) {

      if (D().isBladeId(b.id)) continue;
      if (b.on === false || !(b.uses > 0)) continue;
      b.uses--;
      if (b.uses <= 0) logBuff(run, b.id, 'expire', { stacks: b.stacks || 1 });
    }
    run.limited = (run.limited || []).filter((b) => D().isBladeId(b.id) || b.uses > 0);
    bladeAfterBattle(run, out);
  }

  function isPostBattleShopRow(row) {
    const m = (D().BUFF_BY_ID[row && row.id] || {}).mods;
    return !!(m && (m.postBattleShop || m.postBattleMintShop));
  }

  function snapshotShopCredits(run) {
    return (run.limited || [])
      .filter((b) => b && b.on !== false && Number(b.uses) > 0 && isPostBattleShopRow(b))
      .map((b) => cloneRun(b));
  }

  function restoreShopCredits(run, rows) {
    if (!rows || !rows.length) return 0;
    run.limited = Array.isArray(run.limited) ? run.limited : [];
    for (const snap of rows) {
      let at = -1;
      if (snap.uid != null) at = run.limited.findIndex((b) => b && b.uid != null && Number(b.uid) === Number(snap.uid));
      if (at < 0) at = run.limited.findIndex((b) => b && b.id === snap.id);
      if (at >= 0) run.limited[at] = snap;
      else run.limited.push(snap);

      const log = Array.isArray(run.buffLog) ? run.buffLog : null;
      if (log) for (let i = log.length - 1; i >= 0; i--) {
        if (log[i] && log[i].id === snap.id && log[i].event === 'expire') { log.splice(i, 1); break; }
      }
    }
    return rows.length;
  }

  // 某个 mod 在本局的合计值（不参与 adjustMe 的「场外」结算用，例如每胜利上限
  // 注意：「开战回血」类（补给 N08 / 战斗续航 C16·C17）不在这里，它们走 aggregate
  // 的 startHealPct，必须在 adjustMe 里按本场真实上限结算。
  function runModTotal(run, key) {
    const g = globalMul(run);
    let sum = 0;
    eachBuff(run, (buff, stacks, row) => { const m = buff.mods; if (m && m[key]) sum += m[key] * stacks * buffEffectMulOf(row, g); });
    return sum;
  }

  function combineTakenMul(base, extra) {
    const a = Number(base) || 0, b = Number(extra) || 0;
    if (!a) return b;
    if (!b) return a;
    return Math.max(-0.99, (1 + a) * (1 + b) - 1);
  }

  function permanentBuffCountFor(run, selfRow, freeWeight) {
    const selfId = selfRow && selfRow.id ? String(selfRow.id) : '';
    const w = Math.max(0, Number(freeWeight) || 0);
    let count = 0;
    for (const row of (run.permanent || [])) {
      if (selfId && row && row !== selfRow && String(row.id) === selfId) continue;
      count += rowFreeOf(row) ? w : 1;
    }
    return Math.round(count * 10) / 10;
  }

  // 闪避率的最终上限（与 Sim 的 `RULES.dodgeCap` 同源；面板与聚合都用这一份）。
  function dodgeCapPct() {
    const v = Number(window.Sim && window.Sim.rules && window.Sim.rules.dodgeCap);
    return Number.isFinite(v) && v > 0 ? Math.min(100, v) : 55;
  }

  function eventRegenPct(run) {
    let sum = 0;
    for (const e of (run && Array.isArray(run.eventRegen) ? run.eventRegen : [])) {
      if (e && Number(e.left) > 0) sum += Math.max(0, Number(e.pct) || 0);
    }
    return sum;
  }

  function grantEventRegen(run, id, pct, battles) {
    if (!run) return 0;
    const value = Math.max(0, Number(pct) || 0);
    if (!(value > 0)) return 0;
    run.eventRegen = (Array.isArray(run.eventRegen) ? run.eventRegen : [])
      .filter((e) => e && Number(e.left) > 0)
      .concat([{ id: String(id || 'event'), pct: value, left: Math.max(1, Math.floor(Number(battles) || 10)) }]);
    return value;
  }

  function consumeEventRegen(run) {
    if (!run || !Array.isArray(run.eventRegen) || !run.eventRegen.length) return;
    for (const e of run.eventRegen) e.left = Math.max(0, Math.floor(Number(e.left) || 0) - 1);
    run.eventRegen = run.eventRegen.filter((e) => e && e.left > 0);
  }
