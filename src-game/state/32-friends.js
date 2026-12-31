  // 好友只是本地保存的一份对手快照（名字 + 等级 + 三维），可以切磋，不连接真实玩家。
  // 原版 ssfight 没有好友数量上限：`MainMovie.as` 的 `getFriends`（:2609-2705）把
  // 服务端 `<friends>` 整份读进 `friendsArray`，`showMyFriends`（:13204）按 4 行/页翻页，
  // 抓包 `friends.do?order=2` 里能拿到 142 位好友（`unpacked/05-服务器协议/抓包原文/new/023…`）。
  const FRIEND_LIMIT = 50;
  const friendLimit = () => FRIEND_LIMIT;
  function friendList() { if (!Array.isArray(S.friends)) S.friends = []; return S.friends; }
  function friendOf(name) { return S.friends.find((f) => f.name === name) || null; }

  function addFriend(foe) {
    const name = foe && foe.name ? String(foe.name).trim().slice(0, 20) : '';
    if (!name) return { ok: false, msg: '好友信息无效' };
    if (friendOf(name)) return { ok: false, msg: '【' + name + '】已经是好友了' };

    // 师徒与好友是两套关系：成为师徒时服务端会把双方加进好友（`force` 是给这条自动关系
    // 用的，可越过 50 人上限），手动删好友也不会反过来拆师徒。
    if (!foe.force && S.friends.length >= FRIEND_LIMIT) return { ok: false, msg: '好友已满（' + FRIEND_LIMIT + ' 位），先删掉几位吧' };
    const accountId = Math.max(0, integer(foe.accountId != null ? foe.accountId : foe.remoteId, 0));
    S.friends.push({
      name,
      accountId, remoteId: accountId,
      snapshotId: String(foe.snapshotId || ''),
      level: Math.max(1, Math.min(MAX_PLAYER_LEVEL, integer(foe.level, 1, 1))),
      power: integer(foe.power, 1, 1), agility: integer(foe.agility, 1, 1), speed: integer(foe.speed, 1, 1),
      hp: integer(foe.hp != null ? foe.hp : foe.maxHp, 1, 1),
      note: typeof foe.note === 'string' ? foe.note.slice(0, 12) : '',
      // 好友的穿戴、武器与技能也一起存下来：经典模式的挑战页要把好友自己的装备贴到右侧立绘上、
      // 并显示它的战斗力（原版这两项都来自服务端下发的 `wearsList` / `totalharm`）。
      // ⚠ `genAI` 抽出来的装备只有 `{id, ext, used}`、没有 `type` —— 这里顺手把部位补上
      gears: normalizeFoeGears(foe.gears),
      weapons: (foe.weapons || []).slice(0, 8),
      skills: (foe.skills || []).slice(0, 16),
      since: localDate(),
    });
    save();
    return { ok: true, msg: '已把【' + name + '】加为好友', friend: friendOf(name), count: S.friends.length };
  }
  // 老档里的好友没有 `gears` / `weapons` / `skills`（这三个字段是后来才陆续落存档的）：
  // 第一次读到时就按它的等级补一份（走 `genAI` 同一条随机路，与"推荐好友"一致），并写回存档。
  function ensureFriendLoadout(f) {
    if (!f) return f;
    const needGears = !Array.isArray(f.gears);
    const needWeapons = !Array.isArray(f.weapons);
    const needSkills = !Array.isArray(f.skills);
    if (!needGears && !needWeapons && !needSkills) return f;
    try {
      const roll = genAI(Math.max(1, Math.min(MAX_PLAYER_LEVEL, integer(f.level, 1, 1))), '', { levelJitter: 0 });
      if (needGears) f.gears = normalizeFoeGears(roll.gears);
      if (needWeapons) f.weapons = (roll.weapons || []).slice(0, 8);
      if (needSkills) f.skills = (roll.skills || []).slice(0, 16);
      // ⚠ 只补装备 / 武器 / 技能，绝不要碰三维：`f` 可能是师父 / 徒弟那一行
    } catch (e) {
      if (needGears) f.gears = [];
      if (needWeapons) f.weapons = [];
      if (needSkills) f.skills = [];
    }
    try { save(); } catch (e) {}
    return f;
  }
  function removeFriend(name) {
    const at = S.friends.findIndex((f) => f.name === name);
    if (at < 0) return { ok: false, msg: '没有这位好友' };
    const [gone] = S.friends.splice(at, 1);
    if (object(S.friendMessages)) delete S.friendMessages[gone.name];
    save();
    return { ok: true, msg: '已把【' + gone.name + '】移出好友', count: S.friends.length };
  }
  // 好友留言（本地离线版）
  // 离线版没有服务端，这里落进存档：`friendMessages[好友名] = [{text, at}]`。
  const FRIEND_MESSAGE_MAX = 50;
  function friendMessages(name) {
    const who = String(name || '').trim();
    const all = object(S.friendMessages) ? S.friendMessages : {};
    const list = Array.isArray(all[who]) ? all[who] : [];
    return list.slice(-20).map((m) => ({ text: String(m.text || ''), at: Number(m.at) || 0 }));
  }
  function leaveFriendMessage(name, text) {
    const who = String(name || '').trim().slice(0, 20);
    const body = String(text == null ? '' : text).trim().slice(0, 80);
    if (!who) return { ok: false, msg: '好友信息无效' };
    if (!friendOf(who)) return { ok: false, msg: '只有好友才能留言' };
    if (!body) return { ok: false, msg: '留言不能为空' };
    if (!object(S.friendMessages)) S.friendMessages = {};
    const list = Array.isArray(S.friendMessages[who]) ? S.friendMessages[who] : [];
    list.push({ text: body, at: Date.now() });
    S.friendMessages[who] = list.slice(-FRIEND_MESSAGE_MAX);
    save();
    return { ok: true, msg: '留言已保存', list: friendMessages(who) };
  }
  // 把好友快照还原成可以战斗的对手对象（切磋用）。
  // ⚠ 武器 / 技能必须一起带进战斗：`Sim` 的出手模型是「武器 / 技能 / 普攻」三方权重竞争，
  // 老档缺字段时先走 `ensureFriendLoadout()` 就地补全（与挑战页右侧展示共用同一份快照）。
  function friendFoe(friend) {
    if (!friend) return null;
    const full = ensureFriendLoadout(friend) || friend;
    return {
      name: full.name, level: full.level, power: full.power, agility: full.agility, speed: full.speed,
      hp: full.hp, maxHp: full.hp, baseStats: { power: full.power, agility: full.agility, speed: full.speed, hp: full.hp },
      weapons: (full.weapons || []).slice(), skills: (full.skills || []).slice(),
      gears: (full.gears || []).slice(),
      isAI: true, effects: {}, friend: true,
    };
  }
