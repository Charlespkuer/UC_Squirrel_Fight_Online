  const NEW_PLAYER = {
    name: '', level: 1, exp: 0, power: 5, agility: 5, speed: 4, maxHp: 40,
    energy: 90, maxEnergy: 90, goldPoint: 100, goldCup: 0, cupDebt: 0, arenaCupToday: 0, arenaCupDate: '', integral: null,
    weapons: [],
    skills: [],
    gears: [], wears: {},
    // 5 级换装教程的一次性白装：必须落存档。旧档没有这个字段时按等级/已有装备迁移，
    starterGearGiven: false,
    props: { 1: 3, 2: 2 },
    wsPicks: [],
    fruitChoices: {},
    fruitSeen: { 47: [], 48: [] },
    propsStates: {},
    stages: {},
    dailyWins: 0, allWins: 0, dailyFails: 0, allFails: 0,
    master: null, prentices: [],

    friendMessages: {},
    lastEnergyTs: 0, reborn: 0, levelFrozen: 0, joinRankCount: 0, rankCupClaimWeek: '', lotteryDate: '', lotteryFree: 1,

    rankPurchases: {}, rankPurchaseTotals: {}, rankPurchaseWeek: '',
    rankMonthPurchases: {}, rankPurchaseMonth: '', rankBerserkMigrated: false, rankBagWeeklyMigrated: false,

    chestPending: null,
    // 71~90 级升级金宝箱的账号累计已发数量：上限 20（每级 1 个）。
    // 旧转生档回到 1 级再升上来不会重复发，否则「20 箱 ×12 点」可以被转生无限刷。
    levelChests: 0,

    blackCardsWeek: { week: '', count: 0 },
    // 联机版无尽塔的累计奖励账（每 10 层 1 张、结算铸币 >10 再 +1、额度每周 +10 张）：
    // 单机版不使用这个字段；服务端 `claimEndlessTower` 是唯一写入口。
    towerWeek: { week: '', tickets: 0, runs: [] },

    blackTowerLayer: 0, blackBox100: false,
    woodRecord: 0, woodCount: 0, woodDamage: 0,
    dailyClaimDate: '', battles: [], shopPurchaseDate: '', shopPurchases: {},

    buildings: {
      altar: { level: 1, upgrading: false, doneAt: 0, buffId: 0, buffDate: '', add: null, addType: -1 },
      miracle: { level: 1, upgrading: false, doneAt: 0, buffId: 0, buffDate: '', add: { power: 0, agility: 0, speed: 0, hp: 0 }, addType: -1 },
      beast: { level: 1, upgrading: false, doneAt: 0, buffId: 0, buffDate: '', add: null, addType: -1 },
    },

    hatchPoint: 1000,
    petsCapacity: 6,
    pets: [],
    petsTeam: [],

    challengeDaily: null,
    tower: { maxLayer: 0, run: null },
    endless: { best: 0, weekBest: 0, weekKey: '', bestLayer: 0, shieldDate: '', run: null },
  };

  const ARENA_TITLES = ['经验场', '碎片场'];

  // 每日幸运抽奖的奖池（原版 `lottery.do` 的等价物）。
  // 服务端只认这一张表：客户端只负责播放动画和展示，不再本地掷奖。
  const NORMAL_PILLS = Object.freeze([3, 4, 5, 7]);
  const SUPER_PILLS = Object.freeze([41, 42, 43, 44]);
  const LOTTERY_SUPER_PILL_CHANCE = 0.05;
  // 单次金松果抽奖价；服务端启动时用 `server/config.js` 的 lotteryPrice 覆盖。
  const LOTTERY_PRICE = 25;
  const LOTTERY_PRIZES = Object.freeze([
    Object.freeze({ id: 22, count: 10, label: '武器卷轴 ×10' }),
    Object.freeze({ id: 21, count: 10, label: '技能卷轴 ×10' }),
    Object.freeze({ id: 26, count: 3, label: '蓝色碎片 ×3' }),
    Object.freeze({ id: 15, exp: 50, label: '经验 +50' }),
    Object.freeze({ id: 15, exp: 100, label: '经验 +100' }),
    Object.freeze({ id: 8, gold: 40, label: '金松果 +40' }),
    Object.freeze({ id: 23, count: 2, label: '挑战书 ×2' }),
    Object.freeze({ id: 2, count: 2, label: '大体力药剂 ×2' }),
    Object.freeze({ id: 7, pills: 1, superChance: LOTTERY_SUPER_PILL_CHANCE, label: '随机药丸 ×1' }),
    Object.freeze({ id: 36, count: 2, label: '英雄帖 ×2' }),
  ]);
  const LOTTERY_ROTATION = Object.freeze([
    Object.freeze({ id: 36, count: 2, label: '英雄帖 ×2' }),
    Object.freeze({ id: 39, count: 2, label: '勇气徽章 ×2' }),
    Object.freeze({ id: 82, count: 2, label: '召唤证 ×2' }),
  ]);
  function lotteryPrizesForDate(date) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    if (!match) throw new Error('抽奖日期无效');
    const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (new Date(day).toISOString().slice(0, 10) !== date) throw new Error('抽奖日期无效');
    // 三日池从 2026-12-15 的勇气徽章起轮换；此前日期保留当日已公布奖池。
    let offset = Math.floor((day - Date.UTC(2026, 11, 10)) / 86400000);
    if (date === '2026-12-14') offset = 0;
    else if (day >= Date.UTC(2026, 11, 15)) offset = Math.floor((day - Date.UTC(2026, 11, 15)) / 86400000) + 1;
    const index = ((offset % LOTTERY_ROTATION.length) + LOTTERY_ROTATION.length) % LOTTERY_ROTATION.length;
    const table = LOTTERY_PRIZES.slice();
    table[9] = LOTTERY_ROTATION[index];
    return table;
  }
