  function tower() {
    const s = S();
    if (!s.tower || typeof s.tower !== 'object') s.tower = { maxLayer: 0, run: null };
    s.tower.maxLayer = Math.max(0, Math.floor(Number(s.tower.maxLayer) || 0));
    if (s.tower.run) s.tower.run = normalizeRunCached(s.tower.run, 'tower');
    return s.tower;
  }

  function endless() {
    const s = S();
    if (!s.endless || typeof s.endless !== 'object') s.endless = {
      best: 0, weekBest: 0, weekKey: '', bestLayer: 0,
      heroBest: 0, heroWeekBest: 0, heroBestLayer: 0, shieldDate: '', run: null,
    };
    const e = s.endless;
    e.best = Math.max(0, Math.floor(Number(e.best) || 0));
    e.weekBest = Math.max(0, Math.floor(Number(e.weekBest) || 0));
    e.bestLayer = Math.max(0, Math.floor(Number(e.bestLayer) || 0));
    if (typeof e.weekKey !== 'string') e.weekKey = '';
    if (typeof e.shieldDate !== 'string') e.shieldDate = '';
    // 剧情：{ 剧情 id: true } = 这段只播一次的剧情已经播过了。
    // 界面靠它决定「进店前那段商人剧情」还要不要走。
    if (!e.storySeen || typeof e.storySeen !== 'object' || Array.isArray(e.storySeen)) e.storySeen = {};
    const mon = mondayKey();
    if (e.weekKey !== mon) { e.weekKey = mon; e.weekBest = 0; e.heroWeekBest = 0; }
    for (const key of ['heroBest', 'heroWeekBest', 'heroBestLayer']) e[key] = Math.max(0, Math.floor(Number(e[key]) || 0));
    if (e.run) e.run = normalizeRunCached(e.run, 'endless');
    return e;
  }

  function mondayKey() { return State.rankWeekKey(); }

  // 同名增益可以并排占多个背包栏位，于是「同名」≠「同一条」：
  // · 成长进度记在行上（`row.grow`），run 上的旧字段只是「各栏求和」的镜像；
  // 所有「针对某一条」的操作（附魔 / 卖出 / 交换 / 移除 / 替换 / 取消）都必须传 uid。
  const GROW_FIELDS = ['killPower', 'winMaxHp', 'winHpFlat', 'winStatPower', 'winStatAgility', 'winStatSpeed', 'winTakenMul', 'sellBonus'];
  const GROW_SPEND_FIELDS = ['power', 'agility', 'speed', 'hp'];

  // 逐栏成长对象：只保留已知字段与正数（坏档兜底）。
  function cleanGrowObj(g) {
    if (!g || typeof g !== 'object') return null;
    const out = {};
    for (const k of GROW_FIELDS) { const v = Math.max(0, Number(g[k]) || 0); if (v > 0) out[k] = v; }
    if (g.spend && typeof g.spend === 'object') {
      const sp = {};
      for (const k of GROW_SPEND_FIELDS) { const v = Math.max(0, Number(g.spend[k]) || 0); if (v > 0) sp[k] = v; }
      if (GROW_SPEND_FIELDS.some((k) => sp[k] > 0)) out.spend = sp;
    }
    return Object.keys(out).length ? out : null;
  }

  function growAdd(row, key, val) {
    const v = Number(val) || 0;
    if (!row || !(v > 0) || GROW_FIELDS.indexOf(key) < 0) return;
    row.grow = row.grow || {};
    row.grow[key] = Math.max(0, Number(row.grow[key]) || 0) + v;
  }

  function growOf(row, key) { return Math.max(0, Number(row && row.grow && row.grow[key]) || 0); }

  // 这样：① 旧调用方直接读写 run 字段仍然有效；② 卖出 / 交换某一栏时能精确扣掉它那一份。
  function addGrow(run, row, key, val) {
    const v = Number(val) || 0;
    if (!(v > 0) || GROW_FIELDS.indexOf(key) < 0) return;
    growAdd(row, key, v);
    if (run) run[key] = Math.max(0, Number(run[key]) || 0) + v;
  }

  function subGrow(run, row, key) {
    const v = growOf(row, key);
    if (!(v > 0) || !run) return v;
    run[key] = Math.max(0, (Number(run[key]) || 0) - v);
    return v;
  }

  // C25「战利品账本」这一栏自己的累计加价。
  // 那个数是其它栏位的合计。否则同店卖掉一本、再买一本时，新账本会继承
  // 只有真正还没迁移到逐栏账本的旧档（`run.growByRow` 未置位）才退回 run 级合计。
  function sellBonusOf(run, row) {
    if (row) {
      const own = growOf(row, 'sellBonus');
      if (own > 0) return own;
      if (run && run.growByRow) return 0;
    }
    return Math.max(0, Number(run && run.sellBonus) || 0);
  }
