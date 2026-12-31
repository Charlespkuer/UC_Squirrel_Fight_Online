  // 最小环境单独加载 State，幻兽表等 GData 可用后再初始化。
  const PETS = [];
  const PET_BY_ID = new Map();
  let PET_SKILLS = {};
  let PET_GRADE_COST = { 2: 50, 3: 100, 4: 200, 5: 500 };
  function ensurePetTables() {
    if (PETS.length) return;
    const gd = (typeof GData !== 'undefined' && GData) ? GData : null;
    if (!gd) return;
    for (const p of (Array.isArray(gd.PETS) ? gd.PETS : [])) { PETS.push(p); PET_BY_ID.set(p.id, p); }
    PET_SKILLS = gd.PET_SKILLS || {};
    PET_GRADE_COST = gd.PET_GRADE_COST || PET_GRADE_COST;
  }
  const PET_MAX_CAPACITY = 300;
  // 幻兽解锁等级：原版提示「25级后至村庄幻兽牧场使用」
  // （MainMovie.as:1362）。随机敌人在此之前不能带幻兽。
  const PET_UNLOCK_LEVEL = 25;
  const petNextExp = (level) => Math.max(100, Math.round(100 * Math.max(1, Number(level) || 1)));

  function petLeadership() {
    ensurePetTables();
    const b = S.buildings && S.buildings.beast;
    const lv = Math.max(1, Math.min(BUILDING_MAX_LEVEL, integer(b && b.level, 1, 1)));
    return (lv - 1) * 3 + 7;
  }
  function petInfo(p) {
    ensurePetTables();
    if (!p) return null;
    const skill = (typeof GData !== 'undefined' && GData.petSkillInfo ? GData.petSkillInfo(p.skillId, p.level) : null) ||
      PET_SKILLS[p.skillId] || { name: '未知技能', remark: '暂无说明' };

    const nextLevel = Math.min(Math.max(1, integer(p.maxLevel, 50, 1)), Math.max(1, integer(p.level, 1, 1) + 1));
    const nextSkill = (typeof GData !== 'undefined' && GData.petSkillInfo)
      ? GData.petSkillInfo(p.skillId, nextLevel) : null;
    return {
      key: p.key, id: p.id, name: p.name, grade: p.grade, maxLevel: p.maxLevel,
      leadership: p.leadership, skillId: p.skillId, skillName: skill.name, skillRemark: skill.remark,
      skillValue: skill.value == null ? 0 : skill.value, skillTrigger: skill.trigger == null ? 0 : skill.trigger,
      skillLevelupRemark: skill.levelupRemark || '',
      skillNextValue: nextSkill && nextSkill.value != null ? nextSkill.value : (skill.value == null ? 0 : skill.value),
      level: p.level, exp: p.exp, nextExp: p.nextExp, inTeam: (S.petsTeam || []).includes(p.key),
    };
  }
  function pets() { return (S.pets || []).map(petInfo); }
  function petByKey(key) { return (S.pets || []).find((p) => p.key === String(key)) || null; }
  function petTeam() { return (S.petsTeam || []).map(petByKey).filter(Boolean).map(petInfo); }
  function randomPetDef(grade) {
    ensurePetTables();
    const pool = PETS.filter((p) => (!grade || p.grade === grade) && !(window.__SSDZ_LEGACY_PET_POOL__ && p.id > 32));
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : PETS[0];
  }

  function newPetKey() {
    const base = 'pet' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    let key = base, suffix = 1;
    while (petByKey(key)) key = base + '_' + suffix++;
    return key;
  }
  function makePet(def, level) {
    const lv = Math.max(1, Math.min(Math.max(1, Number(def && def.maxLevel) || 1), integer(level, 1, 1)));
    return {
      key: newPetKey(),
      id: def.id, name: def.name, grade: def.grade, maxLevel: def.maxLevel,
      leadership: def.leadership, skillId: def.skillId,
      level: lv, exp: 0, nextExp: petNextExp(lv),
    };
  }

  function petCapacity() {
    return Math.min(PET_MAX_CAPACITY, integer(S == null ? undefined : S.petsCapacity, 6, 1));
  }

  function petCapacityError() {
    const count = (S && S.pets || []).length;
    const capacity = petCapacity();
    return count >= capacity
      ? '幻兽存储格已满（' + count + '/' + capacity + '），请先喂养、进化或升级牧场'
      : '';
  }

  function hatchPet() {
    ensurePetTables();
    if (!S || !Array.isArray(S.pets)) return { ok: false, msg: '幻兽数据还没准备好' };
    const full = petCapacityError();
    if (full) return { ok: false, msg: full };
    if (integer(S.hatchPoint, 0) < 200) return { ok: false, msg: '孵化点不足（每次孵化需要200点）' };

    const roll = Math.random();
    const grade = roll < 0.55 ? 1 : roll < 0.82 ? 2 : roll < 0.95 ? 3 : 4;
    const def = randomPetDef(grade);
    const pet = makePet(def, 1);
    S.hatchPoint = integer(S.hatchPoint, 0) - 200;
    S.pets.push(pet);
    save();
    return { ok: true, pet: petInfo(pet), hatchPoint: S.hatchPoint };
  }

  function teamLeadership(team) {
    return team.reduce((sum, pet) => sum + pet.leadership, 0);
  }

  function setPetTeam(keys) {
    const list = [...new Set((Array.isArray(keys) ? keys : []).map(String))].slice(0, 3);
    const petsList = list.map(petByKey).filter(Boolean);
    if (petsList.length !== list.length) return { ok: false, msg: '队伍里有幻兽不存在' };
    const need = teamLeadership(petsList);
    const cap = petLeadership();
    if (need > cap) return { ok: false, msg: '领导力不足（需要 ' + need + ' / 当前 ' + cap + '）' };
    S.petsTeam = list;
    save();
    return { ok: true, team: petTeam(), need, cap };
  }

  // 省略材料时兼容旧调用，手选材料无效时必须拒绝。
  function evolvePet(targetKey, materialKeys) {
    const target = petByKey(targetKey);
    if (!target) return { ok: false, msg: '找不到要进化的幻兽' };
    if (target.grade >= 4) return { ok: false, msg: '四星幻兽已经是最高星级' };
    const nextGrade = target.grade + 1;
    let mats;
    if (Array.isArray(materialKeys)) {
      const keys = [...new Set((materialKeys || []).map(String).filter((k) => k && k !== target.key))];
      if (keys.length !== 2) return { ok: false, msg: '进化需要选择 2 只同星级材料幻兽' };
      mats = keys.map(petByKey);
      if (mats.some((p) => !p)) return { ok: false, msg: '选择的材料幻兽不存在' };
      if (mats.some((p) => p.grade !== target.grade)) return { ok: false, msg: '材料幻兽需要与目标同星级' };
      if (mats.some((p) => (S.petsTeam || []).includes(p.key))) {
        return { ok: false, msg: '出战队伍里的幻兽不能作为材料' };
      }
    } else {
      mats = (S.pets || []).filter((p) => p.key !== target.key && p.grade === target.grade && !(S.petsTeam || []).includes(p.key)).slice(0, 2);
    }
    if (mats.length < 2) return { ok: false, msg: '进化需要 2 只同星级、且不在出战队伍里的幻兽' };
    const cost = PET_GRADE_COST[nextGrade] || 200;
    if (integer(S.goldPoint, 0) < cost) return { ok: false, msg: '金松果不足（需要 ' + cost + ' 个）' };
    const def = randomPetDef(nextGrade);
    const pet = makePet(def, 1);
    const remove = new Set([target.key, ...mats.map((p) => p.key)]);
    const team = S.petsTeam || [];
    const wasTeam = team.includes(target.key);
    const benched = wasTeam && teamLeadership(
      team.map((k) => k === target.key ? pet : petByKey(k)).filter(Boolean)
    ) > petLeadership();
    S.goldPoint = integer(S.goldPoint, 0) - cost;
    S.pets = (S.pets || []).filter((p) => !remove.has(p.key));
    S.pets.push(pet);
    if (wasTeam) {
      S.petsTeam = benched ? team.filter((k) => k !== target.key)
        : team.map((k) => k === target.key ? pet.key : k);
    }
    save();
    const msg = '进化成功：' + pet.name + '（' + pet.grade + '★）' + (benched ? '，领导力不足，已自动下阵' : '');
    return { ok: true, pet: petInfo(pet), cost, materials: mats.map((p) => p.name), benched, msg };
  }

  // 幻兽只提供特技，敌我双方的面板都不叠幻兽属性。

  function randomPetLoadout(level, count) {
    ensurePetTables();
    if (!PETS.length) return [];
    const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Number(level) || 1));
    // 低等级随机敌人不能带幻兽；原版 25 级后才开放幻兽牧场。
    if (lv < PET_UNLOCK_LEVEL) return [];
    let n = Math.max(1, Math.min(3, Math.round(1 + lv / 28 + Math.random() * 0.8)));
    if (Number.isFinite(Number(count))) n = Math.max(0, Math.min(3, Number(count)));
    const out = [];
    for (let i = 0; i < n; i++) {
      const roll = Math.random();
      const grade = roll < 0.55 ? 1 : roll < 0.82 ? 2 : roll < 0.95 ? 3 : 4;
      const def = randomPetDef(grade);
      const petLevel = Math.max(1, Math.min(def.maxLevel, Math.round(1 + lv / 8 + Math.random() * 3)));
      out.push({
        key: 'foePet' + i + '_' + Math.floor(Math.random() * 1e6).toString(36),
        id: def.id, name: def.name, grade: def.grade, maxLevel: def.maxLevel,
        leadership: def.leadership, skillId: def.skillId,
        level: petLevel, exp: 0, nextExp: petNextExp(petLevel),
      });
    }
    return out;
  }
