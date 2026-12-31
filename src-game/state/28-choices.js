  function gainRandomWS() {
    const pick = wsPool();
    if (!pick.length) return null;
    return grantWS(pick[Math.floor(Math.random() * pick.length)]);
  }
  // 还能学、且没拥有的武器/技能池（'w3'/'s7' 这种编码）。
  function wsPool() {
    if (!S) return [];
    const ownedW = S.weapons.map((w) => parseInt(w.split(':')[0]));
    const ownedS = S.skills.map((s) => parseInt(s.split(':')[0]));
    if (ownedWSCount() >= wsLimit()) return [];
    const pool = [];
    weaponsMap.each((k, v) => { if (!ownedW.includes(parseInt(v.id)) && GData.canLearn('weapon', v.id)) pool.push('w' + v.id); });
    skillsMap.each((k, v) => { if (!ownedS.includes(parseInt(v.id)) && GData.canLearn('skill', v.id)) pool.push('s' + v.id); });
    return pool;
  }
  function wsInfo(code) {
    const kind = String(code)[0] === 'w' ? 'weapon' : 'skill';
    const id = Number(String(code).slice(1));
    const def = (kind === 'weapon' ? weaponsMap : skillsMap).getValue(id);
    return def ? { kind, id, name: def.name, remark: def.remark || '', type: def.type || '' } : null;
  }
  function grantWS(code) {
    const info = wsInfo(code);
    if (!info) return null;
    S[info.kind === 'weapon' ? 'weapons' : 'skills'].push(info.id + ':1');
    return info;
  }

  function wsChoices(n) {
    const pool = wsPool();
    const want = Math.min(Math.max(1, integer(n, 3, 1)), pool.length);
    const picked = [];
    while (picked.length < want && pool.length) {
      picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return picked.map(wsInfo).filter(Boolean);
  }

  function fruitCode(kind, id) { return (kind === 'weapon' ? 'w' : 's') + Number(id); }
  // 这个果实「出现过 / 被取消过」的武技编码（'w3' / 's7'）。
  function fruitSeen(id) {
    if (!object(S.fruitSeen)) S.fruitSeen = {};
    if (!Array.isArray(S.fruitSeen[id])) S.fruitSeen[id] = [];
    return S.fruitSeen[id];
  }
  // 果实的可抽池子（编码）：天使=还能学的，恶魔=已拥有的武器/技能。
  // 「师父驾到」是拜师剧情技能，两个果实都永远不投放；否则恶魔果实能把它遗忘。
  function fruitPool(id) {
    const withoutMasterSkill = (code) => code !== 's' + MASTER_SKILL_ID;
    if (id === 47) return wsPool().filter(withoutMasterSkill);
    return [
      ...S.weapons.map((w) => 'w' + parseInt(w, 10)),
      ...S.skills.map((s) => 's' + parseInt(s, 10)),
    ].filter(withoutMasterSkill);
  }

  function fruitRoll(id, pool) {
    let seen = fruitSeen(id).filter((code) => pool.indexOf(code) >= 0);
    let rest = pool.filter((code) => seen.indexOf(code) < 0);
    if (!rest.length) { seen = []; rest = pool.slice(); }
    S.fruitSeen[id] = seen;
    const code = rest[Math.floor(Math.random() * rest.length)];
    return code ? wsInfo(code) : null;
  }

  function fruitOptions(id) {
    id = Number(id);
    if (id === 47) {
      const pool = fruitPool(47);
      if (!pool.length) return null;
      const info = fruitRoll(47, pool);
      return info ? { mode: 'gain', options: [info] } : null;
    }
    if (id === 48) {
      if (S.weapons.length + S.skills.length <= 1) return null;
      const info = fruitRoll(48, fruitPool(48));
      return info ? { mode: 'lose', options: [info] } : null;
    }
    return null;
  }

  function applyFruitChoice(id, kind, targetId) {
    id = Number(id); targetId = Number(targetId);
    kind = kind === 'weapon' ? 'weapon' : 'skill';
    if (kind === 'skill' && targetId === MASTER_SKILL_ID) {
      return { ok: false, msg: '「师父驾到」不能通过果实获得或遗忘' };
    }
    if (!(S.props[id] > 0)) return { ok: false, msg: '没有这个果实' };
    const pending = (S.fruitChoices && S.fruitChoices[id]) || (S.__onlineFruitChoices && S.__onlineFruitChoices[id]);
    if (pending && Array.isArray(pending.options)
      && !pending.options.some((c) => c && c.kind === kind && Number(c.id) === targetId)) {
      return { ok: false, msg: '请选择这次抽出的候选' };
    }
    const label = kind === 'weapon' ? '武器' : '技能';
    if (id === 47) {
      const info = grantWS((kind === 'weapon' ? 'w' : 's') + targetId);
      if (!info) return { ok: false, msg: '这个' + label + '暂时学不了' };
      S.props[id]--; if (S.props[id] <= 0) delete S.props[id];
      if (S.fruitChoices) delete S.fruitChoices[id];
      bumpDaily('use', 1, true);
      save();
      return { ok: true, msg: '获得了 ' + info.name + '！' };
    }
    if (id === 48) {
      const arr = kind === 'weapon' ? S.weapons : S.skills;
      const idx = arr.findIndex((x) => parseInt(x.split(':')[0]) === targetId);
      if (idx < 0) return { ok: false, msg: '没有这个' + label };
// 忘掉之后至少要留一件，否则玩家会变成赤手空拳
      if (S.weapons.length + S.skills.length <= 1) return { ok: false, msg: '至少要留下一个武器或技能' };
      const info = wsInfo((kind === 'weapon' ? 'w' : 's') + targetId);
      arr.splice(idx, 1);
      if (typeof debugForgetWS === 'function') debugForgetWS(kind, targetId);
      S.props[id]--; if (S.props[id] <= 0) delete S.props[id];
      if (S.fruitChoices) delete S.fruitChoices[id];
      bumpDaily('use', 1, true);
      save();
      return { ok: true, msg: '遗忘了 ' + ((info && info.name) || label) };
    }
    return { ok: false, msg: '这个道具不能这样用' };
  }

  function cancelFruitChoice(id) {
    id = Number(id);
    if (!(S.props[id] > 0)) return { ok: false, msg: '没有这个果实' };
    const pending = (S.fruitChoices && S.fruitChoices[id]) || (S.__onlineFruitChoices && S.__onlineFruitChoices[id]);
    const c = object(pending) && Array.isArray(pending.options) ? pending.options[0] : null;
    if (!object(c) || (c.kind !== 'weapon' && c.kind !== 'skill')) {
      return { ok: false, msg: '这次随机结果已经结算过了' };
    }
    const seen = fruitSeen(id);
    const code = fruitCode(c.kind, c.id);
    if (seen.indexOf(code) < 0) seen.push(code);
    S.props[id]--; if (S.props[id] <= 0) delete S.props[id];
    if (object(S.fruitChoices) && S.fruitChoices[id]) delete S.fruitChoices[id];
    if (object(S.__onlineFruitChoices) && S.__onlineFruitChoices[id]) {
      // 换一份对象再删：runOnSave 用旧档嵌套对象算 diff，原地删会让服务端漏发这次改动。
      S.__onlineFruitChoices = Object.assign({}, S.__onlineFruitChoices);
      delete S.__onlineFruitChoices[id];
    }
    bumpDaily('use', 1, true);
    save();
    return { ok: true, msg: '已取消：这次不' + (c.kind === 'weapon' ? '获得 ' : '遗忘 ') + (c.name || '这个武技') + '（果实已消耗）' };
  }
  // 还没选的「三选一」：升级发下来就必须选掉。
  function pendingWS() { return S && Array.isArray(S.wsPicks) ? S.wsPicks.length : 0; }

  function pendingFruitChoices() {
    if (!S) return [];
    const map = {};
    if (object(S.fruitChoices)) Object.assign(map, S.fruitChoices);
    if (object(S.__onlineFruitChoices)) Object.assign(map, S.__onlineFruitChoices);
    const out = [];
    for (const id of [47, 48]) {
      const p = map[id];
      if (!object(p) || !Array.isArray(p.options) || !p.options.length) continue;
      out.push({ fruit: id, mode: p.mode === 'lose' ? 'lose' : 'gain', options: p.options });
    }
    return out;
  }

  function supportPromptPending() { return !!(S && S.supportPrompt) && !(S && S.supportPromptShown); }
  // 取一次提示权（原子）：真待提示时立刻记「已提示」并返回 true，否则 false。
  function supportPromptTake() {
    if (!supportPromptPending()) return false;
    S.supportPromptShown = true;
    save();
    return true;
  }

  function supportPromptReset() {
    if (!S) return false;
    S.supportPrompt = true;
    S.supportPromptShown = false;
    save();
    return true;
  }
  const SUPPORT_LEVEL = SUPPORT_PROMPT_LEVEL;

  function currentWSChoices() { return pendingWS() ? (S.wsPicks[0] || []) : []; }

  function chooseWS(kind, id) {
    if (!S || !pendingWS()) return { ok: false, msg: '没有待选的武器/技能' };
    const list = S.wsPicks[0] || [];
    const hit = list.find((c) => c && c.kind === kind && Number(c.id) === Number(id));
    if (!hit) return { ok: false, msg: '这一组里没有这个选项' };
    const info = grantWS((kind === 'weapon' ? 'w' : 's') + Number(id));
    if (!info) return { ok: false, msg: '这个武器/技能暂时学不了' };
    S.wsPicks.shift();
    save();
    return { ok: true, kind: info.kind, id: info.id, name: info.name, remaining: pendingWS() };
  }

  function chooseWSRandom() {
    const got = [];
    if (!S || !pendingWS()) return { ok: true, got, remaining: 0 };
    let guard = 0;
    while (pendingWS() && guard++ < 200) {
      const list = S.wsPicks[0] || [];
      const pool = list.filter((c) => c && c.kind && !ownsWS(c.kind, c.id));
      if (!pool.length) { S.wsPicks.shift(); continue; }
      const pick = pool[Math.floor(Math.random() * pool.length)];
      const r = chooseWS(pick.kind, pick.id);
      if (!r.ok) { S.wsPicks.shift(); continue; }
      got.push(r.name);
    }
    save();
    return { ok: true, got, remaining: pendingWS() };
  }
  function ownsWS(kind, id) {
    if (!S) return false;
    const key = Number(id) + ':';
    const list = kind === 'weapon' ? S.weapons : S.skills;
    return list.some((x) => String(x).indexOf(key) === 0);
  }
