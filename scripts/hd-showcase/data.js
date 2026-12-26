/* HD 版并入工作台 —— 内容目录（数据驱动，后续并入的新内容往这里追加 section / item）
 *
 * item 字段：
 *   id      唯一 id（也用作 URL hash）
 *   title   显示名
 *   scene   演示场景 key（在 showcase.js 的 SCENES 里实现）
 *   merged  'new' = 本次新增；'upgrade' = 既有文件升级；'pending' = 尚未并入
 *   ...     其余字段由各 section 自己解释
 */
window.HD_SHOWCASE = {
  updated: '2026-12-26',
  source: 'reference/HD-version/松鼠大战HD版方案（songshudazhanhd.apk → assets/game.zip）',
  sections: [
    {
      id: 'audio',
      title: '音乐与音效',
      icon: '♪',
      status: 'merged',
      summary: 'HD 版 audio/ 共 21 个文件已全部并入 audio/：19 个新增音效/结算乐，2 首 BGM 升级码率（128k → 192k/256k）。点任意一项即可切到它的演示场景并播放。',
      groups: ['主界面 / 战斗 BGM', '结算音乐', '战斗动作', '技能音效'],
      items: [
        {
          id: 'main_bg', title: '主界面 BGM', file: 'main_bg.mp3', group: '主界面 / 战斗 BGM',
          scene: 'home', loop: true, merged: 'upgrade', duration: '30.0s', size: '720 KB',
          mergedNote: '替换：128kbps → 192kbps（同一曲目，时长 30.0s 不变）',
          trigger: 'vmGameBase.playAudio("main_bg") → audio/main_bg.mp3 循环', desc: '主界面 / 村庄 / 背包等非战斗页面循环播放。',
        },
        {
          id: 'fight_bg', title: '战斗 BGM', file: 'fight_bg.mp3', group: '主界面 / 战斗 BGM',
          scene: 'fight', loop: true, merged: 'upgrade', duration: '31.5s', size: '1.01 MB',
          mergedNote: '替换：128kbps → 256kbps（同一曲目，时长 31.5s 不变）',
          trigger: 'vmGameBase.playAudio("fight_bg")；进入战斗 playBgm("fight")', desc: '战斗场景循环播放；原版主 BGM 在战斗里被压低而不停播。',
        },
        {
          id: 'win', title: '胜利结算', file: 'win.mp3', group: '结算音乐',
          scene: 'win', loop: false, merged: 'new', duration: '2.46s', size: '81 KB',
          trigger: 'Win.callBack 第 4 帧：fightInfo.getWinner()==0 时 playAudioEffect("win.mp3")', desc: '战斗胜利结算画面出现时播放一次。',
        },
        {
          id: 'lose', title: '失败结算', file: 'lose.mp3', group: '结算音乐',
          scene: 'lose', loop: false, merged: 'new', duration: '2.40s', size: '79 KB',
          trigger: 'Win.callBack 第 4 帧：winner!=0 时 playAudioEffect("lose.mp3")', desc: '战斗失败结算画面出现时播放一次。',
        },
        {
          id: 'normalAttack', title: '普通攻击', file: 'normalAttack.wav', group: '战斗动作',
          scene: 'normal', loop: false, merged: 'new', duration: '2.17s', size: '374 KB',
          trigger: 'NormalAttack.prototype.callBack 第 1 帧（playAudioEffect）', desc: '松鼠普通出手的挥击音效。',
        },
        {
          id: 'weaponAttack', title: '武器攻击', file: 'weaponAttack.wav', group: '战斗动作',
          scene: 'weapon', loop: false, merged: 'new', duration: '1.42s', size: '245 KB',
          trigger: 'WeaponAttack 第 1 帧；近战武器（weaponsMap.type=="近战"）', desc: '近战武器挥砍音效。',
        },
        {
          id: 'throwWeapon', title: '投掷武器', file: 'throwWeapon.wav', group: '战斗动作',
          scene: 'throw', loop: false, merged: 'new', duration: '1.75s', size: '302 KB',
          trigger: 'ThrowWeaponAttack.prototype.callBack 第 1 帧', desc: '投掷类武器出手音效。',
        },
        {
          id: 'fthj', title: '普通出手（Think）', file: 'fthj.wav', group: '战斗动作',
          scene: 'think', loop: false, merged: 'new', duration: '2.06s', size: '355 KB',
          trigger: 'Think 类（attackType==0）第 1 帧；特效 effect_skill_11', desc: '不持武器的普通出手（“飞踢/挥击”动作）音效。',
        },
        {
          id: 'hit', title: '受击', file: 'hit.wav', group: '战斗动作',
          scene: 'hit', loop: false, merged: 'new', duration: '0.16s', size: '7 KB',
          trigger: 'playAudioEffect2("hit.wav")，全包 40 处（各 Pet_x_hit / 受击类第 2 帧）', desc: '极短促的击中反馈；playAudioEffect2 允许与其它音效叠播。',
        },
        {
          id: 'runAround', title: '跑动 / 闪避', file: 'runAround.wav', group: '战斗动作',
          scene: 'dodge', loop: false, merged: 'new', duration: '0.25s', size: '11 KB',
          trigger: 'RunAround.prototype.callBack 第 2 帧（playAudioEffect2）', desc: '闪避 / 绕后跑动音效。',
        },
        {
          id: 'Die', title: '倒地 / 死亡', file: 'Die.wav', group: '战斗动作',
          scene: 'die', loop: false, merged: 'new', duration: '1.58s', size: '274 KB',
          trigger: 'playAudioEffect2("Die.wav")，全包 16 处（Die 类等）', desc: '一方血量归零倒地的音效。',
        },
        {
          id: 'fakeDie', title: '装死（技能 6）', file: 'fakeDie.wav', group: '技能音效',
          scene: 'fakeDie', loop: false, merged: 'new', duration: '3.17s', size: '546 KB',
          trigger: 'Skill_6.prototype.callBack 第 1 帧（playAudioEffect2）', desc: '武技 6「装死」：危机时刻保命。',
        },
        {
          id: 'guijia', title: '龟甲术（技能 7）', file: 'guijia.wav', group: '技能音效',
          scene: 'guijia', loop: false, merged: 'new', duration: '2.58s', size: '446 KB',
          trigger: 'Skill_7.prototype.callBack 第 1 帧（playAudioEffect2）', desc: '武技 7「龟甲术」：1 级抵消 20% 伤害，每级 +5%。',
        },
        {
          id: 'yeqiuPunch', title: '暴击 / 奋力一击（技能 9）', file: 'yeqiuPunch.wav', group: '技能音效',
          scene: 'crit', loop: false, merged: 'new', duration: '1.83s', size: '317 KB',
          trigger: 'Skill_9.prototype.callBack 第 1 帧', desc: '武技 9「暴击」：奋力一击，造成 2 倍伤害。',
        },
        {
          id: 'masterCome', title: '师父驾到（技能 13）', file: 'masterCome.wav', group: '技能音效',
          scene: 'master', loop: false, merged: 'new', duration: '3.67s', size: '633 KB',
          trigger: 'Skill_13.prototype.callBack 第 1 帧', desc: '武技 13「师父驾到」：师父出现加血（师父等级×4），下次攻击必中。',
        },
        {
          id: 'spiritOut', title: '小宇宙爆发（技能 14）', file: 'spiritOut.wav', group: '技能音效',
          scene: 'spiritOut', loop: false, merged: 'new', duration: '2.75s', size: '475 KB',
          trigger: 'Skill_14.prototype.callBack 第 1 帧', desc: '武技 14「小宇宙爆发」：属性值 +1%（最少 +1），马上攻击。',
        },
        {
          id: 'tongling', title: '通灵召唤（技能 15）', file: 'tongling.wav', group: '技能音效',
          scene: 'tongling', loop: false, merged: 'new', duration: '5.08s', size: '877 KB',
          trigger: 'Skill_15.prototype.callBack 第 1 帧', desc: '武技 15「通灵召唤」：造成对手当前生命 35%+7 的伤害。',
        },
        {
          id: 'absDefense', title: '绝对防御（技能 16）', file: 'absDefense.wav', group: '技能音效',
          scene: 'absDefense', loop: false, merged: 'new', duration: '2.00s', size: '345 KB',
          trigger: 'Skill_16.prototype.callBack 第 1 帧（playAudioEffect2）', desc: '武技 16「绝对防御」：抵消 100% 伤害并反弹 40%。',
        },
        {
          id: 'eatNut', title: '来点松果（技能 17）', file: 'eatNut.wav', group: '技能音效',
          scene: 'eatNut', loop: false, merged: 'new', duration: '4.25s', size: '733 KB',
          trigger: 'Skill_17.prototype.callBack 第 1 帧', desc: '武技 17「来点松果」：补血 20 点，吃完马上行动。',
        },
        {
          id: 'magnetic', title: '吸铁大法（技能 18）', file: 'magnetic.wav', group: '技能音效',
          scene: 'magnetic', loop: false, merged: 'new', duration: '2.25s', size: '389 KB',
          trigger: 'Skill_18.prototype.callBack 第 1 帧', desc: '武技 18「吸铁大法」：5–20 点伤害，10% 使对手不使用武器。',
        },
        {
          id: 'luckyStrike', title: '幸运一击（技能 23）', file: 'luckyStrike.wav', group: '技能音效',
          scene: 'lucky', loop: false, merged: 'new', duration: '3.17s', size: '546 KB',
          trigger: 'Skill_23.prototype.callBack 第 1 帧', desc: '武技 23「幸运一击」：必中，随机 1–6 倍伤害。',
        },
      ],
    },
    {
      id: 'pets', title: '幻兽 33–39', icon: '✦', status: 'pending',
      summary: '7 只新幻兽（冰融火山 / 独角蜥龙 / 毒龙蛇 / 悠拉 / 花仙子 / 毒炎怪 / 巨石怪）＋ 新技能 12「绝命毒师」。帧表 / 头像 / 原图集已就绪，待转 SVG 并接入幻兽渲染管线。',
      planned: ['7 只幻兽立绘（原始图集分片 → SVG）', '165×165 头像', '战斗特效帧表（attack_effect / attack_registered）', '技能 12 绝命毒师结算'],
    },
    {
      id: 'family', title: '家族系统', icon: '⚑', status: 'pending',
      summary: '25 个原版模块（Guild* 13 / Escort* 9 / FamilyFare* 3）、36 条接口、648 个 UI 裁片。界面素材转 SVG 后接入，服务端规则另行实现。',
      planned: ['家族大厅 / 列表 / 成员 / 任务 / 福利商店 / BOSS', '家族战 · 镖行天下', '群英会', '家族大殿 5 档升级帧'],
    },
    {
      id: 'village', title: '村庄 · 家族大殿', icon: '⌂', status: 'pending',
      summary: '村庄全建筑标注图确认「家族」大殿位置；家族大殿 8 分片 + 5 档升级帧待转 SVG 后并入村庄页。',
      planned: ['家族大殿建筑（SVG 描摹）', '村庄家族入口', '五档等级外观（1–2 / 3–4 / … / 9–10）'],
    },
    {
      id: 'assets', title: '特效 / 装备 / 时装 / NPC', icon: '✧', status: 'pending',
      summary: 'HD 版附带：effect 54 张、equip 约 710 张换装部件、fashion 20 张、npc 9 张。按类别决定 SVG 描摹或保留位图。',
      planned: ['战斗特效 skill_*（位图优先）', '角色换装部件', '时装素材', 'NPC 战斗素材'],
    },
  ],
};
