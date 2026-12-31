  const PET_FEED_BASE_EXP = 50;
  const PET_FEED_STAR_EXP = { 1: 100, 2: 200, 3: 500, 4: 1000, 5: 2000 };
  function petFeedOffer(pet) {
    ensurePetTables();
    if (!pet) return 0;
    const level = Math.max(1, integer(pet.level, 1, 1));
    const grade = Math.max(1, Math.min(5, integer(pet.grade, 1, 1)));
    return 25 * level * (level + 1) + (PET_FEED_STAR_EXP[grade] || 0);
  }
  const petFeedTotal = (mats) => (Array.isArray(mats) && mats.length
    ? mats.reduce((n, p) => n + petFeedOffer(p), 0) + PET_FEED_BASE_EXP : 0);
  const PET_FEED_MATERIAL_GOLD = 10;
  const petFeedCost = (exp, materialCount) => Math.floor(Math.max(0, Number(exp) || 0) / 80)
    + Math.max(0, integer(materialCount, 0)) * PET_FEED_MATERIAL_GOLD;

  // 直接发一只已经掷定的幻兽（征战「随机幻兽」奖品）：种类/等级来自服务端
  // 奖池的 `prize.pet`，这里只做字典校验与容量检查，不重新随机。
  function grantPet(spec) {
    ensurePetTables();
    if (!S || !Array.isArray(S.pets)) return { ok: false, msg: '幻兽数据还没准备好' };
    const def = PET_BY_ID.get(Number(spec && spec.id));
    if (!def) return { ok: false, msg: '没有这只幻兽' };
    const full = petCapacityError();
    if (full) return { ok: false, msg: full };
    const pet = makePet(def, Number(spec && spec.level) || 1);
    S.pets.push(pet);
    save();
    return { ok: true, pet: petInfo(pet) };
  }

  function feedPet(targetKey, materialKeys) {
    const target = petByKey(targetKey);
    if (!target) return { ok: false, msg: '找不到要喂养的幻兽' };
    // 联机动作将缺省材料转成空列表。手选材料一旦失效，不能改用别的幻兽。
    const keys = Array.isArray(materialKeys) ? materialKeys.map(String)
      : materialKeys == null ? [] : [String(materialKeys)];
    let mats;
    if (keys.length) {
      if (keys.length > 3 || keys.includes(target.key) || new Set(keys).size !== keys.length) {
        return { ok: false, msg: '请选择 1 到 3 只不同的材料幻兽' };
      }
      mats = keys.map(petByKey);
      if (mats.some((p) => !p)) return { ok: false, msg: '选择的材料幻兽不存在' };
      if (mats.some((p) => (S.petsTeam || []).includes(p.key))) return { ok: false, msg: '出战队伍里的幻兽不能作为材料' };
    } else {
      mats = (S.pets || []).filter((p) => p.key !== target.key && !(S.petsTeam || []).includes(p.key))
        .sort((a, b) => a.level - b.level || a.grade - b.grade).slice(0, 3);
    }
    if (!mats.length) return { ok: false, msg: '没有可消耗的幻兽（出战队伍里的不能喂）' };
    if (target.level >= target.maxLevel) return { ok: false, msg: '这只幻兽已经满级了' };
    const gain = petFeedTotal(mats);
    const gold = petFeedCost(gain, mats.length);
    if (integer(S.goldPoint, 0) < gold) return { ok: false, msg: '金松果不足（需要 ' + gold + ' 个）' };
    S.goldPoint = integer(S.goldPoint, 0) - gold;
    const removed = new Set(mats.map((p) => p.key));
    S.pets = (S.pets || []).filter((p) => !removed.has(p.key));
    target.exp = Math.max(0, integer(target.exp, 0) + gain);
    let levels = 0;
    while (target.level < target.maxLevel) {
      target.nextExp = petNextExp(target.level);
      if (target.exp < target.nextExp) break;
      target.exp -= target.nextExp;
      target.level += 1;
      levels += 1;
    }
    if (target.level >= target.maxLevel) target.exp = 0;
    target.nextExp = petNextExp(target.level);
    S.petsTeam = (S.petsTeam || []).filter((k) => (S.pets || []).some((p) => p.key === k));
    save();
    return { ok: true, target: petInfo(target), gained: gain, levels, gold, materials: mats.map((p) => p.name) };
  }
