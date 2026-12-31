  function blackCardOptions() {
    if (!blackGearEnabled()) return [];
    return [
      { setId: 71, name: '凤凰', shardId: 77 },
      { setId: 72, name: '圣熊', shardId: 78 },
    ];
  }

  function applyBlackCard(setId) {
    if (!blackGearEnabled()) return { ok: false, msg: '现代界面没有黑装内容' };
    const set = Number(setId);
    if (![71, 72].includes(set)) return { ok: false, msg: '请选择凤凰或圣熊' };
    const shardId = set === 71 ? 77 : 78;
    const shards = Math.random() < 0.7 ? 1 : 2;
    const roll = Math.random();

    const gold = roll < 0.5 ? 100 : roll < 0.85 ? 200 : 400;
    S.props[shardId] = (S.props[shardId] || 0) + shards;
    addGold(gold);
    const def = propMap.getValue(shardId);
    return {
      ok: true, setId: set, shardId, shards, gold,
      msg: '打开黑色卡片：' + (def ? def.name : '黑装碎片') + ' ×' + shards + '，金松果 +' + gold,
    };
  }

  function blackGearBoxOptions() {
    if (!blackGearEnabled()) return [];
    const out = [];
    for (const setId of [71, 72]) {
      for (const id of gearIdsForSet(setId)) {
        const row = gearMap.getValue(id);
        if (row) out.push({ id, name: row.name, type: Number(row.type), setId });
      }
    }
    return out.sort((a, b) => (a.setId - b.setId) || (a.type - b.type));
  }

  function applyBlackGearBox(gearId) {
    const result = grantBlackGearBox(gearId);
    if (result.ok) save();
    return result;
  }
  function grantBlackGearBox(gearId) {
    if (!blackGearEnabled()) return { ok: false, msg: '现代界面没有黑装内容' };
    if (S.gears.length >= gearCapacity()) return { ok: false, msg: '装备已满（' + S.gears.length + '/' + gearCapacity() + '），先卖掉或融合几件' };
    const id = Number(gearId);
    const hit = blackGearBoxOptions().find((o) => o.id === id);
    if (!hit) return { ok: false, msg: '请选择一件凤凰或圣熊装备' };
    const g = insertGear(id, randomExtForQuality(5));
    if (!g) return { ok: false, msg: '黑装数据缺失' };
    return { ok: true, gear: g, msg: '获得' + g.name };
  }

  const ENDLESS_BLACK_CARD_CAP = 10;

  function blackCardWeekKey() {
    if (liveServerClock()) return serverWeekKey(nowMs());
    const d = new Date(Date.now());
    const day = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - day);
    return dateKey(d);
  }
  function syncBlackCardsWeek() {
    const week = blackCardWeekKey();
    if (!object(S.blackCardsWeek)) S.blackCardsWeek = { week, count: 0 };
    if (S.blackCardsWeek.week !== week) S.blackCardsWeek = { week, count: 0 };
    S.blackCardsWeek.count = Math.max(0, Math.min(ENDLESS_BLACK_CARD_CAP, integer(S.blackCardsWeek.count, 0)));
    return S.blackCardsWeek;
  }
  function endlessBlackCardLeft() {
    syncBlackCardsWeek();
    return Math.max(0, ENDLESS_BLACK_CARD_CAP - S.blackCardsWeek.count);
  }

  function grantEndlessBlackCard(n) {
    if (!blackGearEnabled()) return { gain: 0, left: 0, cap: ENDLESS_BLACK_CARD_CAP, week: blackCardWeekKey() };
    syncBlackCardsWeek();
    const left = endlessBlackCardLeft();
    const gain = Math.min(left, Math.max(0, Math.floor(Number(n) || 0)));
    if (gain > 0) {
      S.blackCardsWeek.count += gain;
      S.props[80] = (S.props[80] || 0) + gain;
      save();
    }
    return { gain, left: left - gain, cap: ENDLESS_BLACK_CARD_CAP, week: S.blackCardsWeek.week };
  }

  function useProp(id, param) {
    id = parseInt(id);
    if (!blackGearEnabled() && isBlackPropId(id)) return { ok: false, msg: '现代界面没有黑装内容' };
    const p = propMap.getValue(id);
    if (!p) return { ok: false, msg: '没有该道具' };
    // 宝箱先走自己的入口：金宝箱可能「箱子已消耗、结果待领取」（S.chestPending），
    // 这时背包里数量是 0，不能按普通道具直接判成「没有该道具」。
    if (id === 79 || id === 90) return openChestProp(id);
    if ((S.props[id] || 0) <= 0) return { ok: false, msg: '没有该道具' };
    // 永久属性类道具：离线版先看 651 硬上限；联机版无总上限，只做非负清洗。
    if (id >= 16 && id <= 19 && Math.floor(statCapRoom()) < 1) {
      return { ok: false, msg: '永久属性点已达硬上限 ' + STAT_HARD_CAP + ' 点' };
    }
    if (id === 37 && Math.floor(statCapRoom()) < 8) {
      return { ok: false, msg: '属性书需要 8 点空间，当前只剩 ' + Math.floor(statCapRoom()) + ' 点（硬上限 ' + STAT_HARD_CAP + '）' };
    }
    let msg = '使用成功';
    let conversion = null;
    let levelUps = null;
    switch (id) {
      case 1: case 2: {
        tickEnergy();
        if (S.energy >= ENERGY_HARD_CAP) return { ok: false, msg: '体力已达上限 ' + ENERGY_HARD_CAP + ' 点' };
        const per = id === 1 ? 10 : 30;
        const restored = Math.min(per, ENERGY_HARD_CAP - S.energy);
        S.energy += restored;
        if (S.energy >= S.maxEnergy) S.lastEnergyTs = nowMs();
        msg = '恢复体力' + restored + '点（' + S.energy + '/' + S.maxEnergy + '）';
        break;
      }
      case 3: case 4: case 5: case 7: case 41: case 42: case 43: case 44: case 76:
        S.propsStates[id] = 20; msg = p.name + '生效，持续20次战斗'; break;
      case 10: case 11: case 12: {
        const from = id === 10 ? 'power' : id === 11 ? 'agility' : 'speed';
        const total = S.power + S.agility + S.speed;
        if (S[from] < total * 0.25) return { ok: false, msg: '该属性占比过低，不能使用' };
        const to = param === 'power' || param === 'agility' || param === 'speed' ? param : (['power', 'agility', 'speed'].filter((x) => x !== from))[Math.floor(Math.random() * 2)];
        if (to === from) return { ok: false, msg: '请选择另一种属性' };
        S[from]--;
        S[to]++;
        conversion = { from, to, fromName: STAT_NAMES[from], toName: STAT_NAMES[to] };
        msg = '属性转换成功：' + conversion.fromName + ' → ' + conversion.toName;
        break;
      }
      case 13: {
        // 转生果现在只切换「等级是否继续提升」：冻结期间经验照常累积，
        // 再次使用时先让玩家确认预计等级，再逐级补发升级奖励。
        if (!S.levelFrozen) {
          S.levelFrozen = 1;
          msg = '等级提升已暂停：经验继续累积，再次使用转生果可恢复并领取升级奖励';
          break;
        }
        if (param !== 'confirm' && param !== true) {
          const preview = levelUpPreview();
          return { ok: false, needsUnfreezeConfirm: true, preview, msg: '确认恢复等级提升' };
        }
        S.levelFrozen = 0;
        levelUps = applyLevelUps();
        msg = levelUps.length
          ? '等级提升已恢复：升到 ' + S.level + ' 级'
          : '等级提升已恢复';
        break;
      }
      case 14: { // 生命转化丸：扣 5 点基础生命，随机 +1 力/敏/速（原版由服务端结算并回 index）
        if (S.maxHp < S.level * 9) return { ok: false, msg: '基础生命低于等级×9，不能使用' };
        const target = ['power', 'agility', 'speed'][Math.floor(Math.random() * 3)];
        S.maxHp -= 5; S[target] += 1;
        msg = '减少5点生命，增加1点' + ({ power: '力量', agility: '敏捷', speed: '速度' })[target];
        break;
      }
      case 16: S.power++; msg = '力量永久+1'; break;
      case 17: S.agility++; msg = '敏捷永久+1'; break;
      case 18: S.speed++; msg = '速度永久+1'; break;
      case 19: S.maxHp += 5; msg = '生命永久+5'; break;
      case 37: {
        const attrs = ['power', 'agility', 'speed'];
        if (!object(param) || attrs.some(attr => !Number.isSafeInteger(param[attr]) || param[attr] < 0) || attrs.reduce((sum, attr) => sum + param[attr], 0) !== 8) {
          return { ok: false, needsAllocation: true, msg: '请将8点属性分配到力量、敏捷和速度' };
        }
        for (const attr of attrs) S[attr] += param[attr];
        msg = `力量+${param.power} 敏捷+${param.agility} 速度+${param.speed}`;
        break;
      }
      case 38: { const g = 20 + Math.floor(Math.random() * 80); addGold(g); msg = `打开红包，获得${g}金松果！`; break; }
      case 47:
      case 48: {
        // 已经抽出的结果必须原样复用：弹窗有取消键，但大退 / 重开背包不能重抽。
        const pending = S.fruitChoices && S.fruitChoices[id];
        if (pending && Array.isArray(pending.options) && pending.options.length) {
          return { ok: false, needsFruitChoice: true, fruit: id, mode: pending.mode, options: pending.options, msg: '请确认这次随机结果' };
        }
        const fruit = fruitOptions(id);
        if (!fruit) {
          return { ok: false, msg: id === 47 ? '获得失败：可能已达上限或没有可学的武技' : '没有可以遗忘的武器或技能' };
        }
        if (!object(S.fruitChoices)) S.fruitChoices = {};
        S.fruitChoices[id] = { mode: fruit.mode, options: fruit.options, at: Date.now() };
        save();
        return { ok: false, needsFruitChoice: true, fruit: id, mode: fruit.mode, options: fruit.options, msg: '请确认这次随机结果' };
      }
      case 28: case 29: case 30: case 31: case 32: case 49: {
        const gift = giftMap.getValue(id);
        if (!gift) return { ok: false, msg: '礼包数据缺失' };
        if (S.level < parseInt(gift.level)) return { ok: false, msg: `需要${gift.level}级才能打开` };
        const boosted = GData.giftPackPrize ? GData.giftPackPrize(id) : null;
        const prizes = boosted || gift.prize.split('|').map((item) => {
          const [pid, num] = item.split(':').map(Number);
          return { id: pid, count: num };
        });
        const got = [];
        for (const { id: pid, count: num } of prizes) {
          if (pid === 8) { addGold(num); got.push(`金松果x${num}`); }
          else { S.props[pid] = (S.props[pid] || 0) + num; const pp = propMap.getValue(pid); got.push((pp ? pp.name : pid) + 'x' + num); }
        }
        msg = '获得：' + got.join('、');
        break;
      }
      case 80: {
        const raw = String(param == null ? '' : param);
        let set = 0;
        if (raw === 'random') set = Math.random() < 0.5 ? 71 : 72;
        else if (raw === '71' || raw === '72') set = Number(raw);
        if (!set) return { ok: false, needsBlackChoice: true, options: blackCardOptions(), msg: '请选择凤凰或圣熊' };
        const card = applyBlackCard(set);
        if (!card.ok) return card;
        msg = card.msg;
        break;
      }
      case 89: {
        const raw = String(param == null ? '' : param);
        if (!/^\d+$/.test(raw)) {
          return { ok: false, needsBlackGearChoice: true, options: blackGearBoxOptions(), msg: '请选择一件黑装' };
        }
        const box = grantBlackGearBox(Number(raw));
        if (!box.ok) return box;
        msg = box.msg;
        break;
      }
      default:
        return { ok: false, msg: '该道具不能直接使用' };
    }
    S.props[id]--;
    if (S.props[id] <= 0) delete S.props[id];
    bumpDaily('use', 1, true);
    save();
    const out = { ok: true, msg };
    if (conversion) out.conversion = conversion;
    if (levelUps) out.ups = levelUps;
    return out;
  }
