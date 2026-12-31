  const PROP_SELL_OVERRIDES = Object.freeze({
    48: 100,
    21: 2,
    22: 2,
  });
  const MIN_SELL_PRICE = 2;

  const BIG_ENERGY_ID = 2;
  const BIG_ENERGY_PRICE = ONLINE_RULES ? 5 : 6;
  (function applyShopPriceTuning() {
    const item = propMap && propMap.getValue ? propMap.getValue(BIG_ENERGY_ID) : null;
    if (!item) return;
    item.price = String(BIG_ENERGY_PRICE);
    if (Array.isArray(item.source) && item.source.length > 3) item.source[3] = String(BIG_ENERGY_PRICE);
  })();
  function propSellPrice(id) {
    id = Number(id);
    if (BAG_CURRENCY_PROP[id]) return 0;              // 货币类（金杯）不能卖
    // 联机版转化丸只用于转属性：允许卖 120 金会把「10 片 + 50 金」变成无上限套利。
    if (ONLINE_RULES && (GData.CONVERT_PILLS || []).includes(id)) return 0;
    if (PROP_SELL_OVERRIDES[id] != null) return PROP_SELL_OVERRIDES[id];
    const item = propMap.getValue(id);
    const price = item ? Math.max(0, Math.floor(Number(item.price) || 0)) : 0;
    return price >= MIN_SELL_PRICE ? Math.max(1, Math.floor(price / 2)) : 0;
  }
  // 背包里的「货币类显示项」：金杯（40）在原版就是货币字段 `S.goldCup`，不进 `S.props`
  // 背包里照样列出它、数量直接读货币字段（只有一个真值来源，不会出现两处对不上），
  // 但不能卖也不能使用 —— 卖价 0，动作按钮只走「查看」。
  const BAG_CURRENCY_PROP = Object.freeze({ 40: 'goldCup' });
  function isBagCurrencyProp(id) { return !!BAG_CURRENCY_PROP[Number(id)]; }
  // 背包/详情里显示的持有量：货币类读货币字段，其余读 `S.props`。
  function bagCountOf(id) {
    id = Number(id);
    const field = BAG_CURRENCY_PROP[id];
    if (field) return Math.max(0, integer(S[field], 0));
    return Math.max(0, integer(S.props[id], 0));
  }

  function sellableProps() {
    const ids = [];
    propMap.each((id) => { if (propSellPrice(id)) ids.push(Number(id)); });
    return ids.sort((a, b) => a - b);
  }

  function sellProp(id, count) {
    id = Number(id);
    const price = propSellPrice(id);
    if (!price) return { ok: false, msg: '这个道具不能卖' };
    const held = S.props[id] || 0;
    if (held < 1) return { ok: false, msg: '背包里没有这个道具' };
    const n = Math.max(1, Math.min(held, Math.round(Number(count) || 1)));
    S.props[id] = held - n;
    if (S.props[id] <= 0) {
      delete S.props[id];

      if ((id === 47 || id === 48) && S.fruitChoices) delete S.fruitChoices[id];
    }
    const gold = price * n;
    addGold(gold);
    bumpDaily('sell', n, true);
    save();
    const item = propMap.getValue(id);
    return { ok: true, sold: n, gold, price, msg: '卖出 ' + (item ? item.name : '道具') + ' ×' + n + '，获得 ' + gold + ' 金松果' };
  }
