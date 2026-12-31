  // 药丸分两类：属性丸（力/敏/速，含超级版）与经验丸。
  // `tickPropStates` 仍是普通挑战（一场两类全扣）与经验结算（只扣 exp）的公共入口。
  const STAT_PILL_IDS = [3, 4, 5, 41, 42, 43];
  const EXP_PILL = { 7: 0.4, 44: 0.6 };

  function tickPropStates(opts) {
    const kind = opts && opts.kind;
    const keys = kind === 'stat' ? STAT_PILL_IDS
      : kind === 'exp' ? Object.keys(EXP_PILL)
        : Object.keys(S.propsStates);
    for (const k of keys) {
      if (kind === 'practice' && Number(k) === 76) continue;
      if (Number(S.propsStates[k]) > 0) S.propsStates[k]--;
    }
  }

  function expBoostPct() {
    let pct = 0;
    for (const id of Object.keys(EXP_PILL)) if (S.propsStates[id] > 0) pct += EXP_PILL[id] * 100;
    return pct;
  }

  function challengeExpBoostPct() {
    return Number(S.propsStates[76]) > 0 ? 200 : expBoostPct();
  }

  function gainExpWithBoost(amount) {
    const boosted = Math.round(Number(amount || 0) * (1 + expBoostPct() / 100));
    return { exp: boosted, ups: gainExp(boosted) };
  }

  function composeSeed(seedId) {
    seedId = Number(seedId);
    const fruit = (seedId === 45) ? 47 : (seedId === 46) ? 48 : 0;
    if (!fruit) return { ok: false, msg: '这个种子不能合成' };
    if ((S.props[seedId] || 0) < 10) return { ok: false, msg: '需要 10 个' + (propMap.getValue(seedId) || {}).name };
    if (S.goldPoint < 50) return { ok: false, msg: '合成需要 50 金松果' };
    S.props[seedId] -= 10;
    S.goldPoint -= 50;
    S.props[fruit] = Math.min(PROP_HARD_CAP, (S.props[fruit] || 0) + 1);
    save();
    const item = propMap.getValue(fruit);
    return { ok: true, msg: '合成成功：' + (item ? item.name : '果实'), propId: fruit, name: item ? item.name : '果实' };
  }

  function composeConvertPill() {
    // 属性碎片只换 10/11/12 的力量/敏捷/速度转化丸；永久属性只能从金杯商店
    // goods 7-10 按开服累计额度兑换，不能靠天梯碎片绕过限购。
    const need = GData.CONVERT_SHARD_COST;
    const shard = GData.CONVERT_SHARD_ID;
    if ((S.props[shard] || 0) < need) return { ok: false, msg: '需要 ' + need + ' 个' + GData.CONVERT_SHARD_NAME };
    if (S.goldPoint < 50) return { ok: false, msg: '合成需要 50 金松果' };
    S.props[shard] -= need;
    // 单机存档保留 0 计数；联机镜像按「没有该道具」处理，避免背包出现 0 个的条目。
    if (ONLINE_RULES && S.props[shard] <= 0) delete S.props[shard];
    S.goldPoint -= 50;
    const pills = GData.CONVERT_PILLS;
    const got = pills[Math.floor(Math.random() * pills.length)];
    S.props[got] = Math.min(PROP_HARD_CAP, (S.props[got] || 0) + 1);
    save();
    const item = propMap.getValue(got);
    return { ok: true, msg: '合成成功：' + (item ? item.name : '转化丸'), prop: got, name: item ? item.name : '转化丸' };
  }
