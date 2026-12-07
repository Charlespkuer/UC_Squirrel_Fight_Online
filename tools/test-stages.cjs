/* Run: node tools/test-stages.cjs. Uses the shipped State and actual mission UI callbacks. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
/** 项目根：从脚本所在目录往上找含 index.html 的那一层（tools/ 放哪都能用）。 */
function findRoot(start) {
  const fsx = require('node:fs'), px = require('node:path');
  let d = start;
  for (let i = 0; i < 8; i++) {
    if (fsx.existsSync(px.join(d, 'index.html'))) return d;
    const up = px.dirname(d);
    if (up === d) break;
    d = up;
  }
  return px.resolve(start, '..');
}

const root = findRoot(__dirname);

function setup() {
  const storage = new Map(), pages = [], modals = [], battles = [];
  function elementRoot(html) {
    const nodes = new Map();
    for (const match of html.matchAll(/data-action="([^"]+)"/g)) nodes.set('[data-action="' + match[1] + '"]', { dataset: { action: match[1] }, textContent: '', onclick: null });
    return { html, querySelector: selector => nodes.get(selector) || null };
  }
  const c = { console, location: { search: '?qa=1' }, localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) } };
  c.window = c;
  vm.createContext(c);
  for (const file of ['js/gamedict.js', 'js/gamedata.js', 'js/state.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), c, { filename: file });
  vm.runInContext('Math.random = () => 0.9', c); // Keep rewards independent of offline fragment RNG.
  c.State.newGame('关卡测试');
  Object.assign(c.State.state(), { level: 10, exp: 0, energy: 0, props: { 23: 10 } });
  c.esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  c.btn = (label, action, cls) => '<button class="' + (cls || '') + '" data-action="' + action + '">' + label + '</button>';
  c.$ = (selector, node) => node.querySelector(selector);
  c.page = (group, active, html) => { const page = elementRoot(html + c.btn('返回菜单', 'home')); pages.push(page); return page; };
  c.modal = (title, html, buttons) => { const modal = { title, html, buttons }; modals.push(modal); return modal; };
  c.notice = (msg, buttons) => c.modal('提示', c.esc(msg), buttons || [{ label: '确定' }]);
  c.home = () => { c.homeCount = (c.homeCount || 0) + 1; };
  /* `backToStages()`（本批新增：经典模式下打完一场回原版关卡页）按界面模式分支，
   * 而这个套件只截了 classic-ui 里的一段来跑，`currentUiMode` 不在片段里 —— 补一个桩。
   * 这里给 'modern'：与这个套件的既有断言一致（打完仍在复刻的关卡页，而不是回主界面）。 */
  c.currentUiMode = () => 'modern';
  c.openProp = id => { c.openedProp = id; };
  c.Main = { startBattle: (foe, opts) => { battles.push({ foe, opts }); return Promise.resolve(); } };
  const ui = fs.readFileSync(path.join(root, 'js/classic-ui.js'), 'utf8');
  const start = ui.indexOf('  const NPC_FILE='), end = ui.indexOf('  function openBag(', start);
  assert.ok(start >= 0 && end > start, 'Mission UI block is present');
  vm.runInContext(ui.slice(start, end), c, { filename: 'classic-ui.js mission callbacks' });
  return {
    c, storage, pages, modals, battles,
    s: () => c.State.state(),
    click(action) { const node = pages.at(-1).querySelector('[data-action="' + action + '"]'); assert.ok(node && node.onclick, action); node.onclick(); },
    modalClick(label) { const button = modals.at(-1).buttons.find(button => button.label === label); assert.ok(button && button.run, 'Modal action: ' + label); button.run(); },
    settle(index, win = true) { battles[index].opts.onEnd(win ? 0 : 1); },
    begin(id = 1) { const started = c.State.beginStageBattle(id); assert.equal(started.ok, true, started.msg); return started; },
    win(id = 1) { const started = this.begin(id); return c.State.finishStageBattle(id, started.token, true); },
    saved() { return JSON.parse(storage.get(c.State.saveKey)); },
  };
}
const tests = [];
const test = (name, run) => tests.push([name, run]);

test('36关=6门×6星；19-36是超级大关，每关只有1个敌人', () => {
  const g = setup(), { GData, State } = g.c;
  assert.equal(GData.STAGE_TYPES.length, 6);
  for (let id = 1; id <= 36; id++) {
    assert.equal(GData.stageTypeOf(id).gate, Math.floor((id - 1) / 6) + 1);
    assert.equal(GData.stageEnemyCount(id), id <= 18 ? 3 : 1);
  }
  const npc = State.npcOf(19, 1);
  assert.ok(npc && npc.name.startsWith('超级'), '超级关的 NPC 名字');
  assert.equal(State.npcOf(19, 2), null, '超级关没有第二个敌人');
  assert.equal(GData.stageNpcExp(19, 1), 100);
  assert.equal(GData.stageNpcExp(36, 1), 270);
  assert.equal(GData.isSuperStage(18), false);
  assert.equal(GData.isSuperStage(19), true);
});

test('出战确认页的消耗奖励与说明文本在各自面板内自然留白', () => {
  const source = fs.readFileSync(path.join(root, 'js/ssfight/ui-challenge.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('async function openGateConfirm(');
  const end = source.indexOf('let openTrace', start);
  assert.ok(start >= 0 && end > start, '应找到出战确认页实现');
  const block = source.slice(start, end);
  assert.match(block, /\[\[info1, 12\], \[info2, 6\]\]/, '两块文本分别下移 12 / 6 个舞台单位');
  assert.match(block, /clip && \(clip\.g \|\| clip\)/, '兼容直接带 __textBox 的 SVG 文本节点');
  assert.match(block, /g\.__extra = 'translate\(0,' \+ dy \+ '\)'/, '文本字段使用渲染层偏移，换帧不丢失');
  assert.match(block, /m\.f \+= dy; applyMatrix\(g, m\)/, '当前帧立即应用纵向位移');
});

test('54位关卡NPC全部匹配所属高手和星级，修正原表4星仙鹤误写stageId', () => {
  const g = setup();
  for (let id = 1; id <= 18; id++) for (let npcIndex = 1; npcIndex <= 3; npcIndex++) {
    const npc = g.c.State.npcOf(id, npcIndex);
    assert.ok(npc, 'NPC ' + id + '/' + npcIndex);
    assert.equal(npc.name.startsWith(g.c.GData.stageStar(id) + '星' + g.c.GData.stageTypeOf(id).name), true, npc.name);
    assert.equal(Number(npc.stageId), id);
  }
  assert.equal(g.c.State.npcOf(4, 1).id, '109'); assert.equal(g.c.State.npcOf(10, 1).id, '127');
});

test('关卡带徒弟：徒弟先上阵，战败后师父免费接手同一名对手', () => {
  const g = setup(), State = g.c.State, s = g.s();
  const row = { name: '小徒', level: 10, power: 18, agility: 16, speed: 15, hp: 220, weapons: ['1:1'], skills: ['1:1'], gears: [] };
  const added = State.addPrentice(row);
  assert.equal(added.ok, true, added.msg);
  const books = s.props[23];
  const first = State.beginStageBattle(1);
  assert.equal(first.ok, true, first.msg);
  assert.equal(first.role, 'prentice', '有徒弟时第一场由徒弟上阵');
  assert.equal(first.prentice, '小徒');
  assert.equal(s.props[23], books - 1, '第一场照常消耗挑战书');
  const fighter = State.stagePrenticeFighter();
  assert.ok(fighter && fighter.name === '小徒' && fighter.isPrentice === true, '徒弟快照能作为玩家侧战斗面板');
  assert.equal(fighter.power, 18); assert.equal(fighter.hp, 220);
  assert.ok(Array.isArray(fighter.gears) && fighter.weapons.length === 1 && fighter.skills.length >= 1);
  // 徒弟战败：不扣复活、不扣第二本书，只标记师父接手。
  assert.equal(State.stagePrenticeLost(1, first.token), true);
  assert.equal(State.stageRun(1).foeCarryHp, undefined, '没有战斗结果时不能把对手当成 0 血');
  const booksAfterLoss = s.props[23];
  const second = State.beginStageBattle(1);
  assert.equal(second.ok, true, second.msg);
  assert.equal(second.role, 'master', '徒弟败后由师父接手');
  assert.equal(second.npcIndex, first.npcIndex, '师父仍打同一名对手');
  assert.equal(s.props[23], booksAfterLoss, '师父接手不消耗挑战书');
  const rw = State.finishStageBattle(1, second.token, true);
  assert.equal(rw.ok, true); assert.equal(rw.win, true);
  assert.equal(s.props[23], booksAfterLoss, '打赢后也不会补扣挑战书');
});
test('徒弟赢下第一场后，下一场仍由徒弟先上阵', () => {
  const g = setup(), State = g.c.State;
  State.addPrentice({ name: '小徒', level: 10, power: 18, agility: 16, speed: 15, hp: 220, weapons: ['1:1'], skills: ['1:1'], gears: [] });
  const first = State.beginStageBattle(1);
  assert.equal(first.role, 'prentice');
  const win = State.finishStageBattle(1, first.token, true);
  assert.equal(win.ok, true); assert.equal(win.complete, false);
  const next = State.beginStageBattle(1);
  assert.equal(next.role, 'prentice', '徒弟赢了就继续由徒弟打下一名对手');
  assert.equal(next.npcIndex, 2);
});
test('没有徒弟时关卡仍由师父上阵', () => {
  const g = setup(), State = g.c.State;
  const first = State.beginStageBattle(1);
  assert.equal(first.role, 'master');
  assert.equal(State.stagePrenticeFighter(), null);
});

test('关卡徒弟出战：优先派等级最高的徒弟，同级按先来后到', () => {
  const g = setup(), State = g.c.State;
  const mk = (name, level) => ({ name, level, power: 10 + level, agility: 10, speed: 10, hp: 100 + level, weapons: ['1:1'], skills: ['1:1'], gears: [] });
  State.addPrentice(mk('先收的', 12));
  State.addPrentice(mk('后收的', 30));
  State.addPrentice(mk('中间的', 20));
  assert.equal(State.stagePrentice().name, '后收的', '等级最高的徒弟先上阵');
  const first = State.beginStageBattle(1);
  assert.equal(first.role, 'prentice');
  assert.equal(first.prentice, '后收的', '出战名单与提示都用同一个人');
  assert.equal(State.stagePrenticeFighter().name, '后收的', '战斗面板也换成这位徒弟');
  /* 同等级：保持原来的先来后到（不因为排序抖动换人） */
  const g2 = setup(), S2 = g2.c.State;
  S2.addPrentice(mk('甲', 18));
  S2.addPrentice(mk('乙', 18));
  assert.equal(S2.stagePrentice().name, '甲');
});

test('常驻三侠在徒弟先上阵机制后再增强 6%', () => {
  const { c } = setup();
  const { GData } = c;
  assert.ok(GData.STAGE_HP_MUL >= 1.15 && GData.STAGE_HP_MUL <= 1.20,
    '基础血量系数应落在 +15%~+20%：' + GData.STAGE_HP_MUL);
  assert.equal(GData.STAGE_REGULAR_MUL, 1.06, '常驻三侠额外增强 6%');
  const expect = GData.STAGE_HP_MUL * GData.STAGE_REGULAR_MUL;
  const seen = [];
  for (let id = 1; id <= 18; id++) {
    const base = GData.stagePlayerHp(GData.stageTargetLevel(id));
    for (let role = 0; role < 3; role++) {
      const raw = base * GData.STAGE_ROLE_HP[role];
      const lift = GData.stageNpcHp(id, role + 1) / raw;
      const want = expect * GData.STAGE_CAL[id - 1];
      assert.ok(lift >= want - 0.01 && lift <= want + 0.01,
        id + ' 关第 ' + (role + 1) + ' 个敌人倍率 ' + lift.toFixed(3) + '，应为 ' + want.toFixed(3));
      seen.push(lift);
    }
  }
  assert.equal(seen.length, 54, '18 关 × 3 个敌人 = 54 个 NPC 全部覆盖');
  // 超级大关不吃这条 12%：19 关仍是原来的 SUPER_HP_MUL 口径（单 Boss 用第 3 个血量档）。
  const bossRole = GData.stageEnemyCount(19) === 1 ? 2 : 0;
  const bossBase = GData.stagePlayerHp(GData.stageTargetLevel(19)) * GData.STAGE_ROLE_HP[bossRole];
  const boss = GData.stageNpcHp(19, 1) / bossBase;
  const eliteCal = GData.STAGE_CAL[18];
  assert.ok(Math.abs(boss - GData.STAGE_HP_MUL * (GData.SUPER_HP_MUL[GData.stageTypeOf(19).anim] || 1.6) * eliteCal) < 0.01,
    '精锐大关按 SUPER_HP_MUL × 精锐标定：' + boss.toFixed(3));
});

test('常驻挑战关卡的碎片期望比基准略低，挑战塔仍按基准', () => {
  const { c } = setup();
  const { GData } = c;
  const mean = (GData.STAGE_FRAGMENT.min + GData.STAGE_FRAGMENT.max) / 2;
  assert.ok(GData.STAGE_FRAGMENT_MUL > 0.8 && GData.STAGE_FRAGMENT_MUL < 1,
    '只是「略微调低」，系数应在 0.8~1 之间：' + GData.STAGE_FRAGMENT_MUL);
  for (const star of [1, 3, 6]) {
    const base = GData.stageFragmentChance(star) * mean;
    const now = GData.stageChallengeFragmentChance(star) * mean;
    assert.ok(now < base, '★' + star + ' 期望应当下降：' + now.toFixed(2) + ' < ' + base.toFixed(2));
    assert.ok(now >= base * 0.8, '★' + star + ' 只是略降，不该砍掉两成以上：' + now.toFixed(2));
  }
  // 挑战塔沿用基准掉率（塔文档写明「等同于挑战模式单场」）
  assert.equal(GData.stageFragmentChance(6), GData.STAGE_FRAGMENT.base + 6 * GData.STAGE_FRAGMENT.perStar);
});

test('每日成长只记在被通关的那一关，别的关卡与次日都不受影响', () => {
  const g = setup(), { State, GData } = g.c;
  const base1 = GData.stageFoe(State.npcOf(1, 1), 1, 'tl', 0);
  const base7 = GData.stageFoe(State.npcOf(7, 1), 7, 'xh', 0);
  for (let i = 0; i < 3; i++) g.win(1);
  assert.equal(State.challengeDailyCount(1), 1, '一整轮通关才记 1 次');
  assert.equal(State.challengeDailyCount(7), 0, '同一天没打的关卡不涨');
  const grown = GData.stageFoe(State.npcOf(1, 1), 1, 'tl', State.challengeDailyCount(1));
  assert.equal(grown.power, Math.round(base1.power * 1.10), '只有这一关的敌人 +10%');
  const other = GData.stageFoe(State.npcOf(7, 1), 7, 'xh', State.challengeDailyCount(7));
  assert.equal(other.power, base7.power); assert.equal(other.hp, base7.hp);
  State.save(); State.load();
  assert.equal(State.challengeDailyCount(1), 1, '读档后按关卡分开的次数仍在');
  g.s().challengeDaily = { date: '2000-01-01', counts: { 1: 3 } };
  g.s().dailyStatsDate = '2000-01-01';
  State.refreshDaily();
  assert.equal(State.challengeDailyCount(1), 0, '换天清零');
});

test('5级门槛、36关逐星解锁、跨高手边界全部生效', () => {
  const g = setup(); g.s().level = 4;
  assert.equal(g.c.State.stageAccess(1).ok, false); assert.equal(g.c.State.beginStageBattle(1).ok, false);
  g.s().level = 5;
  assert.equal(g.c.State.stageAccess(1).ok, true);
  for (let id = 2; id <= 36; id++) assert.equal(g.c.State.stageAccess(id).ok, false);
  for (const id of [0, 1.5, 37, NaN]) assert.equal(g.c.State.beginStageBattle(id).ok, false);
  for (let id = 1; id <= 36; id++) {
    assert.equal(g.c.State.stageAccess(id).ok, true, 'Stage ' + id + ': ' + g.c.State.stageAccess(id).msg);
    g.s().props[23] = 1;
    const battles = g.c.GData.stageEnemyCount(id);
    let reward = null;
    for (let i = 0; i < battles; i++) reward = g.win(id);
    assert.equal(reward.complete, true);
    const exp = id <= 18 ? (18 + ((id - 1) % 6)) * g.c.GData.STAGE_REWARD_MULT
      : (100 + (id - 19) * 10) * g.c.GData.STAGE_REWARD_MULT;
    assert.equal(reward.exp, exp, 'exp of stage ' + id);
    assert.equal(reward.gold, (id <= 18 ? 25 : 35) * g.c.GData.STAGE_GOLD_MULT);
    assert.equal(g.c.State.highestStageId(), id + 1);
    if (id < 35) assert.equal(g.c.State.stageAccess(id + 2).ok, false);
  }
});

test('三战只付1书，零体力也可开战，整轮总奖励只发一次', () => {
  const g = setup(), s = g.s(); s.props[23] = 1;
  let started = g.begin(); assert.equal(s.props[23], 0); assert.equal(s.energy, 0);
  assert.equal(g.c.State.beginStageBattle(1).ok, false);
  let rw = g.c.State.finishStageBattle(1, started.token, true);
  assert.equal(rw.complete, false); assert.equal(rw.exp, 3 * g.c.GData.STAGE_REWARD_MULT); assert.equal(s.goldPoint, 100);
  assert.equal(g.c.State.finishStageBattle(1, started.token, true).ok, false);
  started = g.begin(); assert.equal(started.npcIndex, 2); g.c.State.finishStageBattle(1, started.token, true);
  assert.equal(s.exp, 7 * g.c.GData.STAGE_REWARD_MULT); assert.equal(s.goldPoint, 100);
  started = g.begin(); assert.equal(started.npcIndex, 3); rw = g.c.State.finishStageBattle(1, started.token, true);
  assert.equal(rw.complete, true); assert.equal(s.exp, 25 * g.c.GData.STAGE_REWARD_MULT); assert.equal(s.goldPoint, 100 + 25 * g.c.GData.STAGE_GOLD_MULT);
  assert.equal(g.c.State.stageRun(1), null); assert.equal(g.c.State.stageProgress(1).passed, true);
  const saved = JSON.stringify(g.saved());
  assert.equal(g.c.State.finishStageBattle(1, started.token, true).ok, false); assert.equal(JSON.stringify(g.saved()), saved);
});

test('续关、刷新和中断重试不会再扣书，旧回调不能推进新战斗', () => {
  const g = setup(); g.s().props[23] = 1;
  g.win(); g.c.State.save(); g.c.State.load();
  assert.equal(g.c.State.stageRun(1).npcIndex, 2); assert.equal(g.s().props[23] || 0, 0);
  const interrupted = g.begin(); assert.equal(g.c.State.interruptStageBattle(1, interrupted.token), true);
  const resumed = g.begin(); assert.notEqual(resumed.token, interrupted.token);
  assert.equal(g.c.State.finishStageBattle(1, interrupted.token, true).ok, false);
  g.c.State.load(); assert.equal(g.c.State.stageRun(1).attempt, undefined);
  const afterReload = g.begin(); assert.equal(afterReload.npcIndex, 2);
  assert.equal(g.c.State.finishStageBattle(1, resumed.token, true).ok, false);
  g.c.State.finishStageBattle(1, afterReload.token, true); g.win();
  assert.equal(g.s().exp, 25 * g.c.GData.STAGE_REWARD_MULT); assert.equal(g.s().goldPoint, 100 + 25 * g.c.GData.STAGE_GOLD_MULT); assert.equal(g.s().energy, 0);
});

test('每次复活另付1书，最多2次，资源不足和重载不会绕过限制', () => {
  const g = setup(); g.s().props[23] = 1;
  const first = g.begin(); g.c.State.finishStageBattle(1, first.token, false);
  assert.equal(g.c.State.beginStageBattle(1).needsBook, true);
  assert.equal(g.c.State.stageRun(1).revives, 0);
  g.s().props[23] = 3;
  for (let revival = 1; revival <= 2; revival++) {
    const started = g.begin(); assert.equal(g.c.State.stageRun(1).revives, revival);
    assert.equal(started.npcIndex, 1); assert.equal(g.s().props[23], 3 - revival);
    g.c.State.finishStageBattle(1, started.token, false);
    g.c.State.save(); g.c.State.load();
  }
  assert.equal(g.c.State.beginStageBattle(1).ok, false); assert.equal(g.s().props[23], 1);
  assert.equal(g.s().exp, 0); assert.equal(g.s().goldPoint, 100);
  assert.equal(g.c.State.abandonStageRun(1), true);
  const fresh = g.begin(); assert.equal(fresh.npcIndex, 1); assert.equal(g.c.State.stageRun(1).revives, 0); assert.equal(g.s().props[23], 0);
});

test('复活后刷新重试不会再收费或增加复活数，后续NPC延续计数', () => {
  const g = setup(), first = g.begin(); g.c.State.finishStageBattle(1, first.token, false);
  const second = g.begin(); assert.equal(g.s().props[23], 8); assert.equal(g.c.State.stageRun(1).revives, 1);
  g.c.State.load(); const resumed = g.begin(); assert.equal(g.s().props[23], 8);
  assert.equal(g.c.State.stageRun(1).revives, 1); assert.notEqual(resumed.token, second.token);
  g.c.State.finishStageBattle(1, resumed.token, true); const npc2 = g.begin();
  g.c.State.finishStageBattle(1, npc2.token, false); assert.equal(g.c.State.stageRun(1).npcIndex, 2);
  g.begin(); assert.equal(g.s().props[23], 7); assert.equal(g.c.State.stageRun(1).revives, 2);
});

test('结束、重打和失败不倒退既有通关记录，重打从NPC1开始', () => {
  const g = setup(); g.win(); g.win(); g.win();
  let started = g.begin(); assert.equal(started.npcIndex, 1); assert.equal(g.c.State.stageProgress(1).passed, true);
  assert.equal(g.c.State.abandonStageRun(1), false); // Cannot cancel an in-flight callback.
  g.c.State.finishStageBattle(1, started.token, false);
  g.c.State.abandonStageRun(1); g.c.State.load();
  assert.equal(g.c.State.stageProgress(1).passed, true); assert.equal(g.c.State.highestStageId(), 2);
  started = g.begin(); assert.equal(started.npcIndex, 1);
  g.c.State.finishStageBattle(1, started.token, true); g.win(); g.win();
  // 这一段里前前后后一共通关两次，所以金松果是两轮的 25
  assert.equal(g.s().exp, 50 * g.c.GData.STAGE_REWARD_MULT); assert.equal(g.s().goldPoint, 100 + 2 * 25 * g.c.GData.STAGE_GOLD_MULT);
});

test('结束未完局后重载不会从历史NPC记录重新生成免费续局', () => {
  const g = setup(); g.win(); assert.equal(g.c.State.stageProgress(1).npcIndex, 2);
  g.c.State.abandonStageRun(1); g.c.State.load();
  assert.equal(g.c.State.stageRun(1), null);
  const books = g.s().props[23], fresh = g.begin();
  assert.equal(fresh.npcIndex, 1); assert.equal(g.s().props[23], books - 1);
});

test('旧版未完NPC、原版keep/revive和异常越级旧进度都能兼容迁移', () => {
  const g = setup();
  g.storage.set(g.c.State.saveKey, JSON.stringify({ level: 10, goldPoint: 888, props: {}, stages: { 7: { npcIndex: 2, passed: false }, 12: { npcIndex: 3, passed: true }, 13: { npcIndex: 2, passed: false, keep: true, revive: true, revives: 1 } } }));
  g.c.State.load(); assert.equal(g.s().goldPoint, 888); assert.equal(g.c.State.highestStageId(), 13);
  assert.equal(g.c.State.stageRun(7).npcIndex, 2); assert.equal(g.begin(7).npcIndex, 2);
  assert.equal(g.c.State.stageRun(12), null); assert.equal(g.c.State.stageProgress(12).passed, true);
  assert.equal(g.c.State.stageRun(13).needsRevive, true); assert.equal(g.c.State.beginStageBattle(13).needsBook, true);
  assert.equal(g.c.State.stageAccess(14).ok, false);
  const old = setup();
  old.storage.set(old.c.State.saveKey, JSON.stringify({ level: 10, stages: { 7: { npcIndex: 2 } }, props: {} })); old.c.State.load();
  assert.equal(old.c.State.highestStageId(), 1); assert.equal(old.c.State.stageAccess(7).ok, true); assert.equal(old.c.State.stageAccess(8).ok, false);
  old.c.openStages(); old.click('type1'); old.click('star1'); assert.match(old.modals.at(-1).html, /不消耗挑战书/);
});

test('UI锁定高手和灰星不会进入战斗或扣书', () => {
  const g = setup(); g.s().level = 4;
  g.c.openStages(); g.click('type0'); assert.match(g.modals.at(-1).html, /5级/);
  g.s().level = 5; g.c.openStages(); g.click('type1'); assert.match(g.modals.at(-1).html, /前面关卡/);
  g.click('type0'); g.click('star6'); assert.match(g.modals.at(-1).html, /前面关卡/);
  assert.equal(g.battles.length, 0); assert.equal(g.s().props[23], 10);
  assert.match(g.pages.at(-1).html, /class="small muted" data-action="star6"/);
});

test('UI三战与稍后继续完整连通，只付1书且重复战后回调被忽略', () => {
  const g = setup(); g.s().props[23] = 1;
  g.c.openStages(); g.click('type0'); g.click('star1');
  const expRow = [1, 2, 3].map((i) => g.c.GData.stageNpcExp(1, i)).join('/');
  assert.match(g.modals.at(-1).html, new RegExp('每场经验 ' + expRow));
  g.modalClick('开始战斗'); assert.equal(g.battles.length, 1); assert.equal(g.battles[0].opts.cost, undefined); assert.equal(g.battles[0].opts.useProps, false);
  g.settle(0); const count = g.modals.length; g.settle(0); assert.equal(g.modals.length, count);
  g.modalClick('稍后继续'); g.click('star1'); assert.match(g.modals.at(-1).html, /不消耗挑战书/);
  // 第 1 项：战果弹窗的「继续挑战」现在一步直达下一场（不再先弹确认弹窗）
  g.modalClick('继续战斗'); g.settle(1); g.modalClick('继续挑战'); g.settle(2);
  assert.equal(g.modals.at(-1).buttons.some((b) => b.label === '继续战斗'), false, '连战不再需要二次确认');
  assert.equal(g.battles[1].opts.hpRatio, 0.25); assert.equal(g.battles[2].opts.hpRatio, 0.25);
  assert.match(g.modals.at(-1).html, new RegExp('经验 \\+' + (18 * g.c.GData.STAGE_REWARD_MULT) + '　通关金松果 \\+' + (25 * g.c.GData.STAGE_GOLD_MULT)));
  assert.equal(g.s().goldPoint, 100 + 25 * g.c.GData.STAGE_GOLD_MULT); assert.equal(g.s().props[23], 0);
  g.modalClick('继续闯关'); assert.match(g.pages.at(-1).html, /class="small" data-action="star2"/);
  g.click('star1'); assert.match(g.modals.at(-1).html, /（1\/3）/); assert.doesNotMatch(g.modals.at(-1).html, /data-action="npc/);
});

test('UI徒弟先上阵：战败弹窗「师父上阵」免费接手同一名对手', () => {
  const g = setup(), State = g.c.State, s = g.s();
  s.level = 10; s.props[23] = 2;
  State.addPrentice({ name: '小徒', level: 10, power: 18, agility: 16, speed: 15, hp: 220, weapons: ['1:1'], skills: ['1:1'], gears: [] });
  g.c.stageConfirm(1);
  g.modalClick('开始战斗');
  const first = g.battles[0];
  assert.ok(first.opts.fighter && first.opts.fighter.name === '小徒', '第一场把徒弟面板交给 Main.startBattle');
  assert.equal(first.opts.fighter.isPrentice, true);
  const books = s.props[23];
  first.opts.onEnd(1);
  const popup = g.modals.at(-1);
  assert.equal(popup.title, '徒弟战败');
  assert.match(popup.html, /徒弟无能，打不过它！该师父您亲自上阵了！/);
  assert.equal(State.stageRun(1).masterOnly, true, '徒弟败后标记师父接手');
  g.modalClick('师父上阵');
  assert.equal(g.battles.length, 2);
  assert.equal(g.battles[1].opts.fighter, undefined, '师父上阵走玩家自己的面板');
  assert.equal(s.props[23], books, '师父接手不扣挑战书');
  g.settle(1, true);
  assert.ok(State.stageProgress(1).npcIndex >= 2, '师父打赢后正常推进');
});

test('UI徒弟战败后师父接手：同一名对手保留徒弟打掉的血量，结算后清除', () => {
  const g = setup(), State = g.c.State, s = g.s();
  s.level = 10; s.props[23] = 2;
  State.addPrentice({ name: '小徒', level: 10, power: 18, agility: 16, speed: 15, hp: 220, weapons: ['1:1'], skills: ['1:1'], gears: [] });
  g.c.stageConfirm(1); g.modalClick('开始战斗');
  const disciple = g.battles[0];
  const fullFoeHp = Math.max(1, Math.round(Number(disciple.foe.hp) || 1));
  // [玩家, 对手]：徒弟败给同一名对手，对手剩 37.5% 血。
  disciple.opts.onEnd(1, { winner: 1, maxHp: [220, fullFoeHp], hpAfter: [0, Math.round(fullFoeHp * 0.375)], rounds: [
    { attacker: 1, action: 'common', dmg: 220, hpAfter: [0, Math.round(fullFoeHp * 0.375)] },
  ] });
  const ratio = Math.round(fullFoeHp * 0.375) / fullFoeHp;
  assert.equal(State.stageRun(1).foeCarryHp, ratio, '记下对手剩余血量比例');
  assert.equal(State.stageRun(1).carryHp, undefined, '师父不继承徒弟自己的血量');
  State.save(); State.load();
  assert.equal(State.stageRun(1).foeCarryHp, ratio, '稍后继续 / 重载后仍保留对手残血');
  g.modalClick('师父上阵');
  const master = g.battles[1];
  assert.equal(master.opts.fighter, undefined, '师父用自己的面板');
  assert.equal(master.opts.hpRatio, undefined, '师父满血上阵');
  assert.equal(master.foe.maxHp, fullFoeHp, '对手血量上限不变');
  assert.equal(master.foe.hp, Math.max(1, Math.round(fullFoeHp * ratio)), '对手按徒弟打完后剩下的血入场');
  master.opts.onEnd(0, { winner: 0, maxHp: [400, fullFoeHp], hpAfter: [400, 0], rounds: [
    { attacker: 0, action: 'common', dmg: fullFoeHp, hpAfter: [400, 0] },
  ] });
  assert.equal(State.stageRun(1).foeCarryHp, undefined, '这一场结算后不再保留残血');
});

test('UI失败复活、结束确认、购买挑战书与错误重试都有出口', () => {
  const g = setup(); g.s().props[23] = 1;
  g.c.stageConfirm(1); g.modalClick('开始战斗'); g.settle(0, false);
  g.modalClick('复活再战'); assert.match(g.modals.at(-1).html, /复活需1个挑战书/);
  g.modalClick('复活再战'); g.modalClick('购买'); assert.equal(g.c.openedProp, 23);
  g.s().props[23] = 2;
  for (let i = 1; i <= 2; i++) { g.c.stageConfirm(1); g.modalClick('复活再战'); g.settle(i, false); }
  assert.equal(g.modals.at(-1).buttons.some(button => button.label === '复活再战'), false);
  g.modalClick('结束本轮'); assert.match(g.modals.at(-1).html, /记录会保留/); g.modalClick('结束本轮'); assert.equal(g.c.State.stageRun(1), null);
  g.s().props[23] = 1; g.c.stageConfirm(1); g.modalClick('开始战斗'); g.battles[3].opts.onError();
  assert.equal(g.c.State.stageRun(1).attempt, undefined); assert.equal(g.s().props[23], 0);
  g.c.stageConfirm(1); g.modalClick('继续战斗'); assert.equal(g.battles.length, 5);
});

test('战果按最后一帧剩余血量继承，缺少 hpAfter 也不抛错（跳过同样安全）', () => {
  const g = setup(); g.s().props[23] = 5;
  g.c.openStages(); g.click('type0'); g.click('star1');
  g.modalClick('开始战斗');
  assert.equal(g.battles.length, 1);
  // Battle 结束时会把最后一帧的 hpAfter 提到 result 上（Sim.simulate 本身只在逐帧里给），
  // 关卡连战据此继承剩余血量比例：300/400 = 0.75。
  g.battles.at(-1).opts.onEnd(0, { winner: 0, maxHp: [400, 100], hpAfter: [300, 0], rounds: [
    { attacker: 0, action: 'common', dmg: 20, hpAfter: [380, 100] },
    { attacker: 0, action: 'common', dmg: 100, hpAfter: [300, 0] },
  ] });
  assert.equal(g.c.State.stageRun(1).carryHp, 0.75);
  // 旧/异常形状：result 上只有逐帧 hpAfter（修复前这里会抛 TypeError 并被丢回主界面）。
  g.modalClick('继续挑战');
  assert.doesNotThrow(() => g.battles.at(-1).opts.onEnd(0, { winner: 0, maxHp: [400, 100], rounds: [
    { attacker: 0, action: 'common', dmg: 100, hpAfter: [120, 0] },
  ] }));
  assert.equal(g.c.State.stageRun(1).carryHp, 0);
  assert.equal(g.c.homeCount, undefined);
});

test('异步战斗启动失败可继续已付费本轮，清理token并回到关卡页', async () => {
  const g = setup(); g.s().props[23] = 1;
  const pagesBefore = g.pages.length;
  g.c.Main.startBattle = () => Promise.reject(new Error('Resource unavailable'));
  g.c.stageFight(1); await new Promise(resolve => setImmediate(resolve));
  assert.equal(g.s().props[23], 0); assert.equal(g.c.State.stageRun(1).attempt, undefined);
  // 中断后应留在关卡页（战果弹窗的背景），而不是被丢回主界面
  assert.equal(g.c.homeCount, undefined);
  assert.ok(g.pages.length > pagesBefore, '回到关卡页');
  assert.match(g.modals.at(-1).html, /本轮进度已保留/);
  assert.equal(g.begin().npcIndex, 1); assert.equal(g.s().props[23], 0);
});

(async () => {
  test('连续挑战继承剩余血量（回复25%），失败复活回满，重载保留', () => {
  const g = setup(); g.s().props[23] = 5;
  let started = g.begin();
  g.c.State.finishStageBattle(1, started.token, true, 0.4);
  assert.equal(g.c.State.stageRun(1).carryHp, 0.4);
  g.c.State.save(); g.c.State.load();
  assert.equal(g.c.State.stageRun(1).carryHp, 0.4);
  started = g.begin();
  g.c.State.finishStageBattle(1, started.token, false);
  assert.equal(g.c.State.stageRun(1).carryHp, undefined);
});

let failed = 0;
  for (const [name, run] of tests) {
    try { await run(); console.log('PASS', name); }
    catch (error) { failed++; console.error('FAIL', name, error.stack); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
