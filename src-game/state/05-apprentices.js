// 收徒上限随师父等级变化：10 级前 1 个，10-19 级 2 个，20 级以上 3 个
  function apprenticeCap(level) {
    const lv = Number.isFinite(Number(level)) ? Number(level) : (S ? S.level : 1);
    return lv >= 20 ? 3 : lv >= 10 ? 2 : 1;
  }

  const MASTER_SKILL_ID = 13;
  const MASTER_SKILL_NAME = '师父驾到';
  // 学习技能：已有则升级，返回本次结果（供界面提示）。
  // 拜师赠送的「师父驾到」不受武器/技能总数上限限制（剧情赠予）。
  function learnSkill(id, level) {
    id = Number(id);
    const base = skillsMap.getValue(id);
    if (!base) return { ok: false, msg: '没有这个技能' };
    const lv = Math.max(1, Math.min(15, Number(level) || 1));
    const entry = S.skills.find((s) => Number(String(s).split(':')[0]) === id);
    if (entry) {
      const cur = Number(String(entry).split(':')[1]) || 1;
      if (cur >= lv) return { ok: false, msg: '已经掌握【' + base.name + '】', name: base.name, level: cur, upgraded: false };
      S.skills[S.skills.indexOf(entry)] = id + ':' + lv;
      save();
      return { ok: true, msg: '【' + base.name + '】升到 ' + lv + ' 级', name: base.name, level: lv, upgraded: true };
    }
    S.skills.push(id + ':' + lv);
    save();
    return { ok: true, msg: '学会【' + base.name + '】', name: base.name, level: lv, upgraded: false };
  }
  // 拜师：记录师父（含等级、属性快照）并自动学会师父驾到。
  function setMaster(master) {
    if (!master || !master.name) return { ok: false, msg: '师父信息无效' };
    S.master = {
      name: String(master.name).slice(0, 20),
      level: integer(master.level, 1, 1),
      power: Number.isFinite(Number(master.power)) ? Number(master.power) : null,
      agility: Number.isFinite(Number(master.agility)) ? Number(master.agility) : null,
      speed: Number.isFinite(Number(master.speed)) ? Number(master.speed) : null,
      hp: Number.isFinite(Number(master.hp)) ? Number(master.hp) : null,
      weapons: Array.isArray(master.weapons) ? master.weapons.slice() : [],
      skills: Array.isArray(master.skills) ? master.skills.slice() : [],
      // 师父身上穿的也一起记下来：经典模式挑战页右侧要把师父自己的装备贴到立绘上、
      // 「查看」要显示他穿了什么（原版这两项都来自服务端下发的 `wearsList`）。
      // ⚠ 少了这一段，「查看师父」与右侧立绘就永远是空的（`State.gearPart` 也补不回来）。
      gears: normalizeFoeGears(master.gears),

      accountId: Math.max(0, integer(master.accountId != null ? master.accountId : master.remoteId, 0)),
      tag: String(master.tag || '').slice(0, 12),
      bot: !!master.bot,
    };
    const learned = learnSkill(MASTER_SKILL_ID, 1);
    save();
    return { ok: true, master: S.master, learned };
  }

  // 师徒关系与「师父驾到」绑定：清师父必须同时移除技能；重新拜师会再学会。
  function clearMaster() {
    S.master = null;
    const at = S.skills.findIndex((s) => Number(String(s).split(':')[0]) === MASTER_SKILL_ID);
    if (at >= 0) S.skills.splice(at, 1);
    save();
    return true;
  }

  function addPrentice(foe) {
    if (!foe || !foe.name) return { ok: false, msg: '徒弟信息无效' };
    if (S.prentices.length >= apprenticeCap(S.level)) return { ok: false, msg: '收徒名额已满' };
    const realId = Math.max(0, integer(foe.accountId != null ? foe.accountId : foe.realId, 0));
    if (realId && S.prentices.some((p) => Number(p.accountId || p.realId) === realId)) return { ok: false, msg: '已经收过这个徒弟了' };
    if (S.prentices.some((p) => p.name === foe.name)) return { ok: false, msg: '已经收过这个徒弟了' };
    const row = {
      name: String(foe.name).slice(0, 20),
      level: integer(foe.level, 1, 1),
      exp: integer(foe.exp, 0),
      power: integer(foe.power, 0, 0), agility: integer(foe.agility, 0, 0),
      speed: integer(foe.speed, 0, 0), hp: integer(foe.hp, 0, 0),
      weapons: Array.isArray(foe.weapons) ? foe.weapons.slice() : [],
      skills: Array.isArray(foe.skills) ? foe.skills.slice() : [],
      // 徒弟身上穿的也记下来（「查看徒弟」要显示装备；原版由服务端下发 `wearsList`）。
      gears: normalizeFoeGears(foe.gears),
      // realId/accountId 标记真人徒弟；日供只认真人徒弟（见服务端 apprentice.js）。
      accountId: realId, realId, bot: !!foe.bot, tag: String(foe.tag || '').slice(0, 12),
      since: validLocalDate(foe.since) ? foe.since : localDate(),
      joinedAt: Date.now(), tributeClaimedDate: '',
    };
    if (!row.skills.some(skill => Number(String(skill).split(':')[0]) === MASTER_SKILL_ID)) row.skills.push(MASTER_SKILL_ID + ':1');
    S.prentices.push(row);
    save();
    return { ok: true, apprentice: row };
  }
  function removePrentice(name) {
    const i = S.prentices.findIndex((p) => p.name === name);
    if (i < 0) return false;
    S.prentices.splice(i, 1);
    save();
    return true;
  }
