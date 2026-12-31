  const testMode = typeof location !== 'undefined' && /(?:^|[?&])(?:test=[12]|qa=1)(?:&|$)/.test(location.search || '');
  // `window.__SSDZ_ONLINE__` 由 scripts/index-online.html 在加载本文件之前置位。
  // ② 存档不落本地（save/load 变空操作，权威在服务端）；
  // ③ 不能切界面（switchMode 直接拒绝）。
  const ONLINE = typeof window !== 'undefined' && !!window.__SSDZ_ONLINE__;
  // 服务端运行时也走 `ONLINE`，但每日任务必须由服务端生成并落库；客户端只读服务端
  // 下发的 `quests`，不能自己 `questState()` 重摇（否则两端题面不一致、领奖必失败）。
  const SERVER = typeof window !== 'undefined' && !!window.__SSDZ_SERVER__;
  const ONLINE_RULES = ONLINE || (typeof window !== 'undefined' && !!window.__SSDZ_ONLINE_COMBAT__);
  const SAVE_KEY = testMode ? 'ssdz_test_save_v1' : 'ssdz_save_v1';
  // 双界面独立存档：经典/现代各一份进度，同一条文件/localStorage 记录里放两个槽位。
  const UI_MODE_KEY = 'ssdz_ui_mode';
  const SAVE_SLOTS = ['modern', 'classic'];
  const BATTLE_HISTORY_LIMIT = 50;
  const DEFAULT_SAVE_SLOT = 'classic';
  const ENERGY_INTERVAL = 5 * 60 * 1000;
  const ENERGY_HARD_CAP = 999;
  // 单个道具的数量上限：任何来源（掉落、礼包、任务、商店、调试）都不会超过它。
  const PROP_HARD_CAP = 9999;
  // 这三个编号在原版里是货币/经验值（挂进背包也用不掉），存档里出现就直接忽略。
  const CURRENCY_PROP_IDS = [8, 15, 40];

  const BLACK_PROP_IDS = Object.freeze([77, 78, 80, 89]);
  // 联机版金宝箱固定 10 点属性 + 非属性其它奖励；离线版仍按单箱 6/8/10/12 点。
  // 71~90 每级 1 个，联机账号累计 20 个（见 applyLevelUps / beginChest）。
  const MAX_PLAYER_LEVEL = 90;

  const RANDOM_FOE_SCALE = 1.08;
  const FREE_POINT_RANDOM = 2;
  // 联机金宝箱的固定收益：10 点基础属性（自动随机分配）+ 1 件非属性其它奖励。
  const CHEST_FIXED_POINTS = 10;
  // 原版宝石附加属性总档：1~7 级 = 3/5/8/12/17/23/30（= (n²+n+4)/2）。
  // 镶嵌时随机分到各条词条，单条最多 12 档（`getAttachment(id, star, count-1)` 的 12 档表）。
  const GEM_AFFIX_TOTALS = Object.freeze([3, 5, 8, 12, 17, 23, 30]);
  const GEM_AFFIX_CAP = 12;
  // 到这一级时给玩家一次「自愿支持作者」的提示（一次性，落存档；不换取任何游戏内好处）。
  const SUPPORT_PROMPT_LEVEL = 30;

  const STAT_KEYS = ['power', 'agility', 'speed', 'hp'];
  const STAT_NAMES = { power: '力量', agility: '敏捷', speed: '速度', hp: '生命' };
  const STAT_FIELDS = { power: 'power', agility: 'agility', speed: 'speed', hp: 'maxHp' };
  const STAT_GAIN = { power: 1, agility: 1, speed: 1, hp: 5 };
  // 离线版永久属性点硬上限 651（378 成长 + 20×12 金宝箱 + 29 神迹 + 4 天梯永久丸）；
  // 联机版不设总上限（见 statCapRoom）。
  const STAT_HARD_CAP = 651;

  const HP_PER_STAT = 5;

  const SHARE_KEYS = ['power', 'agility', 'speed'];
  const STAT_SHARE_MIN = 0.25;

  const RESOLUTIONS = [
    { key: 'auto', label: '自动（跟随窗口）', height: 0 },
    { key: '690', label: '1170 × 690', height: 690 },
    { key: '720', label: '1280 × 720', height: 720 },
    { key: '810', label: '1440 × 810', height: 810 },
    { key: '900', label: '1600 × 900', height: 900 },
    { key: '1080', label: '1920 × 1080', height: 1080 },
  ];
  const RESOLUTION_KEYS = RESOLUTIONS.map((r) => r.key);

  const UIMODES = ONLINE
    ? [{ key: 'classic', label: '经典' }]
    : [
      { key: 'modern', label: '现代' },
      { key: 'classic', label: '经典' },
    ];
  const UIMODE_KEYS = UIMODES.map((m) => m.key);
  // 联机客户端的体力/倒计时只认服务端时间锚 + 单调时钟；
  // 服务端（SERVER）和单机仍用本机时钟。改手机时间不能多恢复体力。
  function nowMs() {
    if (ONLINE && !SERVER && typeof window !== 'undefined' &&
        typeof window.__ssdzServerNow === 'function') {
      const v = Number(window.__ssdzServerNow());
      if (Number.isFinite(v) && v > 0) return v;
    }
    return Date.now();
  }
  function energyCapForLevel(level) {
    const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.round(Number(level) || 1)));
    let cap = GData.NEW_PLAYER.maxEnergy;
    for (let i = 2; i <= lv; i++) cap += i <= 3 ? 3 : i <= 20 ? 2 : 1;
    return cap;
  }
  // 联机版升级静默奖励：2~10 级每次 1 瓶、11~20 级 2 瓶，按十级递增（90 级 9 瓶）。
  function levelStaminaPotion(level) {
    const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.round(Number(level) || 1)));
    return lv < 2 ? 0 : Math.ceil(lv / 10);
  }
  let S = null;
  let otherSlot = null; // 另一个界面的完整存档（切换时交换）
  let saveMode = readUiModePref();

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
  const integer = (value, fallback, min) => Number.isFinite(Number(value)) && value !== null
    ? Math.max(min == null ? 0 : min, Math.floor(Number(value))) : fallback;

  // 道具表的 useType 与购买限额无关。
  const SHOP_DAILY_LIMITS = { 39: 5, 87: 1 };
