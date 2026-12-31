  // 对齐原版 `MainMovie.as`：
  // · `goHomeLand` 的服务端回包给每个建筑 `{buildingId, level, upgrading, upgraded,
  // 复刻没有服务端，所以这三套都落存档、用 `localDate()` 当天判定。
  // 建筑等级 1~30：`[等级, 碎片双倍%, 经验双倍%, 金松果双倍%, 升级金松果, 升级小时]`
  // —— 逐行照抄原版 `buildingUpInfo`（MainMovie.as:19145），不要在这里手改数值。
  const BUILDING_UP_INFO = [
    [1, 5, 5, 5, 50, 4], [2, 6, 6, 6, 60, 6], [3, 7, 7, 7, 70, 8], [4, 8, 8, 8, 80, 10],
    [5, 9, 9, 9, 90, 12], [6, 10, 10, 10, 100, 14], [7, 11, 11, 11, 110, 16], [8, 12, 12, 12, 120, 18],
    [9, 13, 13, 13, 130, 20], [10, 14, 14, 14, 140, 22], [11, 15, 15, 15, 150, 24], [12, 16, 16, 16, 160, 26],
    [13, 17, 17, 17, 170, 28], [14, 18, 18, 18, 180, 30], [15, 19, 19, 19, 190, 32], [16, 20, 20, 20, 200, 34],
    [17, 21, 21, 21, 210, 36], [18, 22, 22, 22, 220, 38], [19, 23, 23, 23, 230, 40], [20, 24, 24, 24, 240, 42],
    [21, 25, 25, 25, 250, 44], [22, 26, 26, 26, 260, 46], [23, 27, 27, 27, 270, 48], [24, 28, 28, 28, 280, 50],
    [25, 29, 29, 29, 290, 52], [26, 30, 30, 30, 300, 54], [27, 31, 31, 31, 310, 56], [28, 32, 32, 32, 320, 58],
    [29, 33, 33, 33, 330, 60], [30, 34, 34, 34, 340, 62],
  ];
  const BUILDING_MAX_LEVEL = 30;
  // 建筑 id → 存档键（原版 `buildingId`：1 祭坛 / 3 神迹 / 4 幻兽牧场）。
  const BUILDING_KEYS = ['altar', 'miracle', 'beast'];
  const BUILDING_IDS = { altar: 1, miracle: 3, beast: 4 };
  // 最低使用等级（原版服务端按等级放出 buildingInfo；客户端本身没有这张表，
  // 这里按原版攻略/建筑开放顺序落成常量）：
  const BUILDING_UNLOCK_LEVEL = { altar: 1, miracle: 30, beast: 25 };
  const WAR_UNLOCK_LEVEL = 35;

  function buildingUnlockLevel(key) {
    return Number(BUILDING_UNLOCK_LEVEL[key]) || 0;
  }
  function buildingUnlocked(key) {
    if (!BUILDING_KEYS.includes(key)) return false;
    const lv = integer(S && S.level, 1, 1);
    return lv >= buildingUnlockLevel(key);
  }

  function buildingTier(level) {
    return Math.max(1, Math.min(6, Math.ceil(Math.max(1, Number(level) || 1) / 5)));
  }

  function buildingUpInfo(level) {
    const lv = Math.max(1, Math.min(BUILDING_MAX_LEVEL, Math.round(Number(level) || 1)));
    const row = BUILDING_UP_INFO[lv - 1] || BUILDING_UP_INFO[0];
    return { level: lv, propRate: row[1], expRate: row[2], goldRate: row[3], hatchRate: row[1], gold: row[4], hour: row[5] };
  }
  // 神迹等级对应的累计属性点（原版每次升级给 1 个随机点，5 点生命 = 1 次；
  // 存档里按四项分开记，这里只做读取与展示）。
  function miracleRecord() {
    const b = S.buildings && S.buildings.miracle;
    const add = (b && b.add) || {};
    return {
      power: Math.max(0, integer(add.power, 0)), agility: Math.max(0, integer(add.agility, 0)),
      speed: Math.max(0, integer(add.speed, 0)), hp: Math.max(0, integer(add.hp, 0)) * 5,
    };
  }

  function settleBuildings() {
    const done = [];
    const now = Date.now();
    for (const key of BUILDING_KEYS) {
      const b = S.buildings && S.buildings[key];
      if (!b || !b.upgrading) continue;
      if (Number(b.doneAt) > now) continue;
      b.upgrading = false;
      b.doneAt = 0;
      b.level = Math.min(BUILDING_MAX_LEVEL, Math.max(1, integer(b.level, 1, 1)) + 1);
      if (key === 'miracle') {
        // 原版 `goHomeLand` 的 `attrAdd`：0 力量 / 1 敏捷 / 2 速度 / 3 生命（+5）。
        // 复刻在完成的那一刻随机一次并落存档，之后「神迹记录」读的就是它。
        const roll = Math.floor(Math.random() * 4);
        b.add = b.add || { power: 0, agility: 0, speed: 0, hp: 0 };
        if (roll === 0) b.add.power = integer(b.add.power, 0) + 1;
        else if (roll === 1) b.add.agility = integer(b.add.agility, 0) + 1;
        else if (roll === 2) b.add.speed = integer(b.add.speed, 0) + 1;
        else b.add.hp = integer(b.add.hp, 0) + 1;
        b.addType = roll;
      }
      if (key === 'beast') {
        S.hatchPoint = Math.max(0, integer(S.hatchPoint, 0) + 200);
        S.petsCapacity = Math.max(1, Math.min(PET_MAX_CAPACITY, integer(S.petsCapacity, 6, 1) + 1));
      }
      done.push({ key: key, id: BUILDING_IDS[key], level: b.level, addType: integer(b.addType, 0) });
    }

    for (const d of done) {
      if (d.key !== 'miracle') continue;
      const rec = S.buildings.miracle.add || {};

      if (d.addType === 0) S.power = integer(S.power, 1) + 1;
      else if (d.addType === 1) S.agility = integer(S.agility, 1) + 1;
      else if (d.addType === 2) S.speed = integer(S.speed, 1) + 1;
      else S.maxHp = integer(S.maxHp, 1) + 5;
      void rec;
    }
    if (done.length) save();
    return done;
  }

  function building(key) {
    if (!buildingUnlocked(key)) return null;
    const b = S.buildings && S.buildings[key];
    if (!b) return null;
    const lv = Math.max(1, Math.min(BUILDING_MAX_LEVEL, integer(b.level, 1, 1)));
    const remain = b.upgrading ? Math.max(0, Math.ceil((Number(b.doneAt) - Date.now()) / 60000)) : 0;
    return {
      key: key, id: BUILDING_IDS[key], level: lv, tier: buildingTier(lv),
      upgrading: b.upgrading === true, remainTime: remain,
      buffId: integer(b.buffId, 0), buffDate: typeof b.buffDate === 'string' ? b.buffDate : '',
      add: b.add || { power: 0, agility: 0, speed: 0, hp: 0 },
    };
  }

  function upgradeBuilding(key) {
    if (!buildingUnlocked(key)) return { ok: false, msg: '需要达到 ' + buildingUnlockLevel(key) + ' 级才能使用' + (BUILDING_LABEL[key] || '这个建筑') };
    const b = S.buildings && S.buildings[key];
    if (!b) return { ok: false, msg: '这里还没有建筑' };
    if (b.upgrading) return { ok: false, msg: '这个建筑正在升级中' };
    const lv = Math.max(1, Math.min(BUILDING_MAX_LEVEL, integer(b.level, 1, 1)));
    if (lv >= BUILDING_MAX_LEVEL) return { ok: false, msg: '建筑已达最高级！' };
    const info = buildingUpInfo(lv);
    if (integer(S.goldPoint, 0) < info.gold) return { ok: false, msg: '金松果不足（需要 ' + info.gold + ' 个）' };
    S.goldPoint = integer(S.goldPoint, 0) - info.gold;
    b.upgrading = true;
    b.doneAt = Date.now() + info.hour * 3600000;
    save();
    return { ok: true, gold: info.gold, hour: info.hour, level: lv + 1 };
  }
  // 顺序对应存档里的 buffId，已有状态的编号不能重排。
  const ALTAR_BUFFS = [
    { kind: 'arenaExp', rate: 'expRate', label: '经验竞技场经验' },
    { kind: 'arenaProp', rate: 'propRate', label: '碎片竞技场碎片' },
    { kind: 'stageGold', rate: 'goldRate', label: '关卡金松果' },
    { kind: 'arenaHatch', rate: 'hatchRate', label: '召唤证竞技场孵化点' },
  ];
  function altarBuffLabel(id) {
    const buff = ALTAR_BUFFS[id - 1];
    return buff ? buff.label : '';
  }

  function buildingBuffClaimed(key) {
    if (!buildingUnlocked(key)) return false;
    const b = S.buildings && S.buildings[key];
    return !!(b && b.buffDate === localDate() && integer(b.buffId, 0) > 0);
  }

  function claimBuildingBuff(key) {
    if (key !== 'altar') return { ok: false, msg: '请到祭坛领取特殊状态' };
    if (!buildingUnlocked(key)) return { ok: false, msg: '需要达到 ' + buildingUnlockLevel(key) + ' 级才能使用' + (BUILDING_LABEL[key] || '这个建筑') };
    const b = S.buildings && S.buildings[key];
    if (!b) return { ok: false, msg: '这里还没有建筑' };
    if (buildingBuffClaimed(key)) return { ok: false, already: true, msg: '今天已经领过了，明天再来' };
    const buffId = 1 + Math.floor(Math.random() * ALTAR_BUFFS.length);
    b.buffId = buffId;
    b.buffDate = localDate();
    save();
    return { ok: true, buffId, msg: '今日特殊状态：' + altarBuffLabel(buffId) + '有几率翻倍！' };
  }

  function activeBuildingBuff(kind) {
    if (!buildingBuffClaimed('altar')) return false;
    const buff = ALTAR_BUFFS[S.buildings.altar.buffId - 1];
    return !!buff && buff.kind === kind;
  }

  function buildingDoubleRate(key, kind) {
    if (key !== 'altar' || !activeBuildingBuff(kind)) return 0;
    const b = S.buildings.altar;
    return buildingUpInfo(b.level)[ALTAR_BUFFS[b.buffId - 1].rate];
  }

  function rollArenaHatch(base) {
    const rate = base > 0 ? buildingDoubleRate('altar', 'arenaHatch') : 0;
    const doubled = rate > 0 && Math.random() * 100 < rate;
    return { hatch: doubled ? base * 2 : base, note: doubled ? '祭坛触发，孵化点奖励翻倍！' : '' };
  }

  const BUILDING_LABEL = { altar: '祭坛', miracle: '神迹', beast: '幻兽牧场' };
