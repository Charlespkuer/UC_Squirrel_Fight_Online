  const D = () => window.TowerData;
  const isHeroRun = (run) => !!(run && run.ruleset === 'hero' && run.hero && window.TowerHero);
  const heroBaseHp = (run) => isHeroRun(run) ? TowerHero.fighter(run.hero).maxHp : State.totalStats({ useProps: false }).hp;

  function runWeapons(run) { return isHeroRun(run) ? run.hero.weapons.map(State.weaponInst).filter(Boolean) : (State.myWeapons ? State.myWeapons() : []); }

  function runSkills(run) { return isHeroRun(run) ? run.hero.skills.map(State.skillInst).filter(Boolean) : (State.mySkills ? State.mySkills() : []); }
  const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  let attemptSeq = 0;
  const HERO_NAME = { tl: '螳螂大侠', xh: '仙鹤大侠', xm: '熊猫大侠' };
  const HERO_SKILL = { tl: 19, xh: 20, xm: 22 };
  const HERO_REGION = { tl: 3, xh: 4, xm: 1 };
  const TICKET_PROP = 50, BOOK_PROP = 23;

  // 即时削弱「敌人生命上限 −N%」的唯一上限（E07 挫锐 / E08 卸甲）。
  const ENEMY_MAXHP_DOWN_CAP = 0.6;
  const HERO_EARLY_FOE_MUL = 0.90;
  const HERO_EARLY_FOE_LAST_LAYER = 5;

  // 铸币修炼收益：必定 +1~3 级，升 1/2/3 级权重 3/2/1（均匀表即等价概率）。
  const COIN_TRAIN_LEVEL_TABLE = Object.freeze([1, 1, 1, 2, 2, 3]);
  const ENDLESS_EARLY_FOE_MUL = 0.95;
  const ENDLESS_EARLY_FOE_LAST_LAYER = 5;

  function debug(flag) { return typeof debugOn === 'function' && debugOn(flag); }

  function freeCoinSpend() { return debug('noCoinCost'); }
