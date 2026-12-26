/* HD 版并入工作台 —— 内容目录（数据驱动；后续并入的新内容往这里追加 section / item）
 *
 * 每个已并入条目描述「在真实游戏里演示它的方式」：
 *   id        唯一 id（也是地址深链 #audio/<id>）
 *   title     显示名
 *   file      音频文件（在 audio/ 下）
 *   screen    真实游戏里的界面名称（演示舞台 = 真实游戏 iframe）
 *   mode      'home'   → 回到真实主界面（经典首页），由 main.js 播主 BGM
 *             'battle' → 在真实战斗页（SfFight）跑一段 `demo` 战斗录像
 *   demo      mode='battle' 时的演示战斗：{ winner, reward, rounds }
 *               rounds 字段与 js/ssfight/ui-fight.js 的 playRound 一致（attacker/action/id/level/dmg/hpAfter…）
 *   merged    'new' | 'upgrade'
 */
window.HD_SHOWCASE = {
  updated: '2026-12-26',
  source: 'reference/HD-version/松鼠大战HD版方案（HD APK → assets/game.zip）',
  sections: [
    {
      id: 'audio',
      title: '音乐与音效',
      icon: '♪',
      status: 'merged',
      summary: 'HD 版 audio/ 共 21 个文件已并入 audio/ 并接进真实游戏（js/sfx.js + js/ssfight/ui-fight.js）：19 个新增音效/结算乐，2 首 BGM 升级码率。点任意一项，右侧真实游戏会切到它实际出现的界面/战斗回合。',
      items: [
        /* ---- 主界面 / 战斗 BGM ---- */
        {
          id: 'main_bg', title: '主界面 BGM', file: 'main_bg.mp3', group: '主界面 / 战斗 BGM',
          mode: 'home', merged: 'upgrade', duration: '30.0s', size: '720 KB',
          screen: '真实主界面（经典首页 · SfUiMain）',
          mergedNote: '替换：128kbps → 192kbps（同一曲目，时长 30.0s 不变）',
          trigger: 'main.js playBgm("main") → audio/main_bg.mp3 循环（非战斗页面）',
          desc: '主界面 / 村庄 / 背包等非战斗页面循环播放；由真实游戏的 main.js 播放。',
        },
        {
          id: 'fight_bg', title: '战斗 BGM', file: 'fight_bg.mp3', group: '主界面 / 战斗 BGM',
          mode: 'battle', merged: 'upgrade', duration: '31.5s', size: '1.01 MB',
          screen: '真实战斗页（SfFight · Main.startBattle）',
          mergedNote: '替换：128kbps → 256kbps（同一曲目，时长 31.5s 不变）',
          trigger: 'main.js startBattle → mode="battle" → playBgm("fight")',
          desc: '进入真实战斗后循环播放；主 BGM 在战斗中压低静音而不是停播。',
          demo: { winner: 0, reward: { exp: 120, gold: 30 }, rounds: [
            { attacker: 0, action: 'common', dmg: 36, hpAfter: [600, 564] },
            { attacker: 0, action: 'skill', id: 15, level: 5, dmg: 150, hpAfter: [600, 414] },
          ] },
        },
        /* ---- 结算音乐 ---- */
        {
          id: 'win', title: '胜利结算', file: 'win.mp3', group: '结算音乐',
          mode: 'battle', merged: 'new', duration: '2.46s', size: '81 KB',
          screen: '真实战斗结算 · 胜利（SfFight 战果帧）',
          trigger: 'ui-fight.js showResultPanel：winner===0 → SfSfx.play("win")（原版 Win 第 4 帧）',
          desc: '战斗胜利结算画面出现时播放一次。',
          demo: { winner: 0, reward: { exp: 120, gold: 30 }, rounds: [
            { attacker: 0, action: 'skill', id: 23, level: 5, boomCount: 5, dmg: 600, hpAfter: [600, 0] },
          ] },
        },
        {
          id: 'lose', title: '失败结算', file: 'lose.mp3', group: '结算音乐',
          mode: 'battle', merged: 'new', duration: '2.40s', size: '79 KB',
          screen: '真实战斗结算 · 失败（SfFight 战果帧）',
          trigger: 'ui-fight.js showResultPanel：winner!==0 → SfSfx.play("lose")（原版 Win 第 4 帧）',
          desc: '战斗失败结算画面出现时播放一次。',
          demo: { winner: 1, reward: { exp: 0, gold: 0 }, rounds: [
            { attacker: 1, action: 'common', dmg: 600, hpAfter: [0, 600] },
          ] },
        },
        /* ---- 战斗动作 ---- */
        {
          id: 'normalAttack', title: '普通攻击', file: 'normalAttack.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '2.17s', size: '374 KB',
          screen: '真实战斗页 · 普通攻击回合',
          trigger: 'ui-fight.js playRound：r.action==="common" → SfSfx.play("normalAttack")（原版 CommonAttack 第 1 帧）',
          desc: '松鼠普通出手的挥击音效。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'common', dmg: 36, hpAfter: [600, 564] },
          ] },
        },
        {
          id: 'weaponAttack', title: '武器攻击', file: 'weaponAttack.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '1.42s', size: '245 KB',
          screen: '真实战斗页 · 近战武器回合（方天画戟）',
          trigger: 'ui-fight.js playRound：r.action==="weapon" 且非投掷 → SfSfx.play("weaponAttack")（原版 WeaponAttack 第 1 帧）',
          desc: '近战武器挥砍音效。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'weapon', id: 1, level: 5, wtype: '近战', dmg: 60, hpAfter: [600, 540] },
          ] },
        },
        {
          id: 'throwWeapon', title: '投掷武器', file: 'throwWeapon.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '1.75s', size: '302 KB',
          screen: '真实战斗页 · 投掷武器回合（死老鼠）',
          trigger: 'ui-fight.js playRound：r.action==="weapon" 且 id∈RANGED → SfSfx.play("throwWeapon")（原版 ThrowWeaponAttack 第 1 帧）',
          desc: '投掷类武器出手音效。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'weapon', id: 5, level: 5, wtype: '投掷', dmg: 44, hpAfter: [600, 556] },
          ] },
        },
        {
          id: 'fthj', title: '普通出手（Think）', file: 'fthj.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '2.06s', size: '355 KB',
          screen: '真实战斗页 · 蓄力/思考回合（rest · 方天画戟休息）',
          trigger: 'ui-fight.js playRound：r.action==="rest" 且 preparingWeapon → SfSfx.play("fthj")（原版 Think 第 1 帧）',
          desc: '不持武器的普通出手 / 攻击前休息的思考动作音效（effect_skill_11）。',
          demo: { winner: 0, reward: { exp: 40, gold: 5 }, rounds: [
            { attacker: 0, action: 'rest', preparingWeapon: 1, hpAfter: [600, 600] },
          ] },
        },
        {
          id: 'hit', title: '受击', file: 'hit.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '0.16s', size: '7 KB',
          screen: '真实战斗页 · 命中受击',
          trigger: 'ui-fight.js playRound.reactToHit → SfSfx.play("hit")（原版 Pet_x_hit 等受击类第 2 帧，可叠播）',
          desc: '极短促的击中反馈；随普通攻击一起播出。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'common', dmg: 128, hpAfter: [600, 472] },
          ] },
        },
        {
          id: 'runAround', title: '跑动 / 闪避', file: 'runAround.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '0.25s', size: '11 KB',
          screen: '真实战斗页 · 闪避回合（dodge）',
          trigger: 'ui-fight.js playRound.reactToHit：r.dodge → SfSfx.play("runAround")（原版 RunAround 第 2 帧）',
          desc: '闪避 / 绕后跑动音效。',
          demo: { winner: 0, reward: { exp: 30, gold: 5 }, rounds: [
            { attacker: 0, action: 'common', dodge: true, dmg: 0, hpAfter: [600, 600] },
          ] },
        },
        {
          id: 'Die', title: '倒地 / 死亡', file: 'Die.wav', group: '战斗动作',
          mode: 'battle', merged: 'new', duration: '1.58s', size: '274 KB',
          screen: '真实战斗页 · 血量归零倒地',
          trigger: 'ui-fight.js reactToHit / perform：defender.dead → SfSfx.play("Die")（原版 Die 第 2 帧，可叠播）',
          desc: '一方血量归零倒地的音效。',
          demo: { winner: 1, reward: { exp: 0, gold: 0 }, rounds: [
            { attacker: 1, action: 'common', dmg: 600, hpAfter: [0, 600] },
          ] },
        },
        /* ---- 技能音效 ---- */
        {
          id: 'fakeDie', title: '装死（技能 6）', file: 'fakeDie.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '3.17s', size: '546 KB',
          screen: '真实战斗页 · 武技 6「装死」防御',
          trigger: 'ui-fight.js playRound.reactToHit：r.fakeDie → SfSfx.play("fakeDie")（原版 Skill_6 第 1 帧，可叠播）',
          desc: '武技 6「装死」：致命一击时保命。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 1, action: 'common', dmg: 600, fakeDie: true, fakeDieSide: 0, hpAfter: [1, 600] },
          ] },
        },
        {
          id: 'guijia', title: '龟甲术（技能 7）', file: 'guijia.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '2.58s', size: '446 KB',
          screen: '真实战斗页 · 武技 7「龟甲术」减伤',
          trigger: 'ui-fight.js playRound.reactToHit：r.guiJia → SfSfx.play("guijia")（原版 Skill_7 第 1 帧）',
          desc: '武技 7「龟甲术」：1 级抵消 20% 伤害，每级 +5%。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 1, action: 'common', dmg: 40, guiJia: true, hpAfter: [570, 600] },
          ] },
        },
        {
          id: 'yeqiuPunch', title: '野球拳（技能 12）', file: 'yeqiuPunch.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '1.83s', size: '317 KB',
          screen: '真实战斗页 · 武技 12「野球拳」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=12 → SfSfx.play("yeqiuPunch")（原版 Skill_9 野球拳动画第 1 帧）',
          desc: '武技 12「野球拳」：造成（力量+速度）×120% 的伤害。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 12, level: 5, dmg: 80, hpAfter: [600, 520] },
          ] },
        },
        {
          id: 'masterCome', title: '师父驾到（技能 13）', file: 'masterCome.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '3.67s', size: '633 KB',
          screen: '真实战斗页 · 武技 13「师父驾到」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=13 → SfSfx.play("masterCome")（原版 Skill_13 第 1 帧）',
          desc: '武技 13「师父驾到」：师父出现加血（师父等级×4），下次攻击必中。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 13, level: 5, healSelf: 24, noDmg: true, hpAfter: [600, 600] },
          ] },
        },
        {
          id: 'spiritOut', title: '小宇宙爆发（技能 14）', file: 'spiritOut.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '2.75s', size: '475 KB',
          screen: '真实战斗页 · 武技 14「小宇宙爆发」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=14 → SfSfx.play("spiritOut")（原版 Skill_14 第 1 帧）',
          desc: '武技 14「小宇宙爆发」：属性值 +1%（最少 +1），马上攻击。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 14, level: 5, dmg: 40, hpAfter: [600, 560] },
          ] },
        },
        {
          id: 'tongling', title: '通灵召唤（技能 15）', file: 'tongling.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '5.08s', size: '877 KB',
          screen: '真实战斗页 · 武技 15「通灵召唤」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=15 → SfSfx.play("tongling")（原版 Skill_15 第 1 帧）',
          desc: '武技 15「通灵召唤」：造成对手当前生命 35%+7 的伤害。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 15, level: 5, dmg: 210, hpAfter: [600, 390] },
          ] },
        },
        {
          id: 'absDefense', title: '绝对防御（技能 16）', file: 'absDefense.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '2.00s', size: '345 KB',
          screen: '真实战斗页 · 武技 16「绝对防御」',
          trigger: 'ui-fight.js playRound.reactToHit：r.jueDui → SfSfx.play("absDefense")（原版 Skill_16 第 1 帧，可叠播）',
          desc: '武技 16「绝对防御」：抵消 100% 伤害并反弹 40%。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 1, action: 'common', dmg: 0, jueDui: true, hpAfter: [600, 600] },
          ] },
        },
        {
          id: 'eatNut', title: '来点松果（技能 17）', file: 'eatNut.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '4.25s', size: '733 KB',
          screen: '真实战斗页 · 武技 17「来点松果」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=17 → SfSfx.play("eatNut")（原版 Skill_17 第 1 帧）',
          desc: '武技 17「来点松果」：补血 20 点，吃完马上行动。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 17, level: 5, healSelf: 22, noDmg: true, hpAfter: [600, 600] },
          ] },
        },
        {
          id: 'magnetic', title: '吸铁大法（技能 18）', file: 'magnetic.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '2.25s', size: '389 KB',
          screen: '真实战斗页 · 武技 18「吸铁大法」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=18 → SfSfx.play("magnetic")（原版 Skill_18 第 1 帧）',
          desc: '武技 18「吸铁大法」：5–20 点伤害，10% 使对手不使用武器。',
          demo: { winner: 0, reward: { exp: 50, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 18, level: 5, dmg: 16, hpAfter: [600, 584] },
          ] },
        },
        {
          id: 'luckyStrike', title: '幸运一击（技能 23）', file: 'luckyStrike.wav', group: '技能音效',
          mode: 'battle', merged: 'new', duration: '3.17s', size: '546 KB',
          screen: '真实战斗页 · 武技 23「幸运一击」',
          trigger: 'ui-fight.js playRound：r.action==="skill" 且 id=23 → SfSfx.play("luckyStrike")（原版 Skill_23 第 1 帧）',
          desc: '武技 23「幸运一击」：必中，随机 1–6 倍伤害。',
          demo: { winner: 0, reward: { exp: 60, gold: 10 }, rounds: [
            { attacker: 0, action: 'skill', id: 23, level: 5, boomCount: 5, dmg: 300, hpAfter: [600, 300] },
          ] },
        },
      ],
    },
    {
      id: 'pets', title: '幻兽 33–39', icon: '✦', status: 'pending',
      summary: '7 只新幻兽（冰融火山 / 独角蜥龙 / 毒龙蛇 / 悠拉 / 花仙子 / 毒炎怪 / 巨石怪）＋ 新技能 12「绝命毒师」。并入后这里会直接打开真实「幻兽牧场」/ 战斗页演示。',
      planned: ['7 只幻兽立绘（原图集分片 → SVG）', '165×165 头像', '战斗特效帧表', '技能 12 绝命毒师结算'],
    },
    {
      id: 'family', title: '家族系统', icon: '⚑', status: 'pending',
      summary: '25 个原版模块（Guild* 13 / Escort* 9 / FamilyFare* 3）、36 条接口、648 个 UI 裁片。并入后这里会直接打开真实家族界面。',
      planned: ['家族大厅 / 列表 / 成员 / 任务 / 福利商店 / BOSS', '家族战 · 镖行天下', '群英会', '家族大殿 5 档升级帧'],
    },
    {
      id: 'village', title: '村庄 · 家族大殿', icon: '⌂', status: 'pending',
      summary: '家族大殿 8 分片 + 5 档升级帧待转 SVG 后并入真实村庄页。',
      planned: ['家族大殿建筑（SVG 描摹）', '村庄家族入口', '五档等级外观（1–2 / 3–4 / … / 9–10）'],
    },
    {
      id: 'assets', title: '特效 / 装备 / 时装 / NPC', icon: '✧', status: 'pending',
      summary: 'HD 版附带：effect 54 张、equip 约 710 张换装部件、fashion 20 张、npc 9 张。',
      planned: ['战斗特效 skill_*', '角色换装部件', '时装素材', 'NPC 战斗素材'],
    },
  ],
};
