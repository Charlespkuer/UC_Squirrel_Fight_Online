  function bladeSacrificeCandidates(runArg) {
    const run = runArg || endless().run;
    if (!run || !bladeRowOf(run)) return { ok: false, list: [], msg: '当前没有渴血之剑。' };
    const cfg = D().BLADE;
    const list = [];
    for (const row of (run.limited || [])) {
      if (!row || D().isBladeId(row.id)) continue;
      const def = D().BUFF_BY_ID[row.id];
      if (!def || def.kind !== 'limited') continue;
      if (Number(def.rarity) < cfg.sacrificeRarity) continue;
      if (D().hasTag(def, 'story') || D().hasTag(def, 'hidden')) continue;
      // 易碎烙印（C49/C53…）的「层数」与损毁明细是另一套账，不能当作普通限次件拆一层。
      if (def.mods && def.mods.fragileBreakPct) continue;
      if (!(Number(row.uses) > 0)) continue;
      list.push({
        ref: 'l:' + row.uid, uid: row.uid, id: def.id, name: def.name, rarity: def.rarity,
        kind: 'limited', stacks: Math.max(1, Math.floor(Number(row.stacks) || 1)),
        uses: Math.max(0, Math.floor(Number(row.uses) || 0)), inscription: null,
        meta: '限次 · 剩余 ' + Math.max(0, Math.floor(Number(row.uses) || 0)) + ' 场' +
          (Math.max(1, Math.floor(Number(row.stacks) || 1)) > 1 ? ' · ×' + Math.max(1, Math.floor(Number(row.stacks) || 1)) + ' 层' : ''),
      });
    }
    for (const row of (run.permanent || [])) {
      if (!row) continue;
      const def = D().BUFF_BY_ID[row.id];
      if (!def || D().hasTag(def, 'hidden') || D().hasTag(def, 'story')) continue;
      const crystal = rowEnchMulOf(row) > 1;
      const free = rowFreeOf(row);

      const inscription = crystal ? 'C60' : (free ? 'C37' : null);
      const stacks = Math.max(1, Math.floor(Number(row.stacks) || 1));
      list.push({
        ref: 'p:' + row.uid, uid: row.uid, id: def.id, name: def.name, rarity: def.rarity,
        kind: 'permanent', stacks: stacks, uses: null, inscription: inscription,
        meta: inscription
          ? (inscription === 'C60' ? '消耗水晶铭文 · 增益保留' : '消耗虚空铭文 · 增益保留')
          : ('永久' + (stacks > 1 ? ' · ×' + stacks + ' 层（消耗 1 层）' : '')),
      });
    }

    list.sort((a, b) => (a.kind === b.kind ? (b.rarity - a.rarity) : (a.kind === 'limited' ? -1 : 1)));
    /* 勇者武技：10 级以上、且不是身上最后一招时可以当祭品。它们只进 `skills`，
       不进 `list` —— 不能让「有一招 10 级武技」变成剑每次都要吃人的强制条件。 */
    const skills = [];
    if (isHeroRun(run)) {
      const ownedHero = heroOwned(run);
      if (ownedHero.length > 1) {
        for (const it of ownedHero) {
          if (Number(it.level) < 10) continue;
          skills.push({
            ref: it.ref, id: Number(it.id), kind: it.kind,
            name: (it.kind === 'weapon' ? State.weaponInst(it.id) : State.skillInst(it.id)).name,
            level: Number(it.level), stacks: 1, uses: null, inscription: null,
            meta: '武技 · ' + heroSkillLevelText(it.level),
          });
        }
      }
      skills.sort((a, b) => b.level - a.level || a.id - b.id);
    }
    return { ok: true, list: list, skills: skills, heroMode: isHeroRun(run), blade: bladeInfoOf(run) };
  }
