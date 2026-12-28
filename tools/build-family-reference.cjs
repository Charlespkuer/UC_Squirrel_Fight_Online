// Rebuild the reference HD family screens from the original section code
// (reference/HD-version/.../02_家族系统/code/sections) with its slice sheets,
// then screenshot each 1170x690 stage into out/family-reference/.
// Run: node tools/build-family-reference.cjs [--no-shot]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const REF = path.join(ROOT, 'reference/HD-version/松鼠大战HD版方案/02_家族系统');
const OUT = path.join(ROOT, 'out', 'family-reference');
const W = 1170, H = 690, BG_SCALE = 1.35;

function loadManifest() {
  const text = fs.readFileSync(path.join(REF, 'data/ui_slices_manifest.csv'), 'utf8').replace(/^\uFEFF/, '');
  const [head, ...rows] = text.split(/\r?\n/).filter(Boolean);
  const cols = head.split(',');
  const map = new Map();
  for (const row of rows) {
    const c = row.split(',');
    const rec = {};
    cols.forEach((k, i) => { rec[k] = c[i]; });
    rec.x = +rec.x; rec.y = +rec.y; rec.width = +rec.width; rec.height = +rec.height;
    map.set(rec.sheet + '|' + rec.label, rec);
  }
  return map;
}
const manifest = loadManifest();

function pngSize(file) {
  const b = fs.readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
function jpgSize(file) {
  const b = fs.readFileSync(file);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    if (m === 0xd8 || m === 0xd9) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return [0, 0];
}
function sheetFile(sheet) {
  for (const ext of ['png', 'jpg']) {
    const f = path.join(REF, 'images/ui/source_sheets', sheet + '.' + ext);
    if (fs.existsSync(f)) return { file: f, ext, size: ext === 'png' ? pngSize(f) : jpgSize(f) };
  }
  return null;
}
const sheets = new Map();
function sheetInfo(name) {
  if (!sheets.has(name)) sheets.set(name, sheetFile(name));
  return sheets.get(name);
}

// ---------------------------------------------------------------------------
// Minimal Quark/Canvas display-list emulation: enough for createChildren().
function DisplayObject(opts) {
  this.x = 0; this.y = 0; this.width = 0; this.height = 0;
  this.scaleX = 1; this.scaleY = 1; this.alpha = 1; this.rotation = 0;
  this.regX = 0; this.regY = 0; this.visible = true; this.eventEnabled = true;
  this.children = []; this.parent = null; this.onPress = null;
  if (opts) Object.assign(this, opts);
}
DisplayObject.prototype.addChild = function (...kids) {
  for (const k of kids.flat()) {
    if (!k) continue;
    if (k.parent && k.parent.children) {
      const i = k.parent.children.indexOf(k);
      if (i >= 0) k.parent.children.splice(i, 1);
    }
    k.parent = this;
    this.children.push(k);
  }
  return this;
};
DisplayObject.prototype.addChild2 = DisplayObject.prototype.addChild;
DisplayObject.prototype.removeChild = function (k) {
  const i = this.children.indexOf(k);
  if (i >= 0) { this.children.splice(i, 1); k.parent = null; }
  return this;
};
DisplayObject.prototype.removeChildById = function (id) {
  this.children = this.children.filter(c => c.id !== id);
};
DisplayObject.prototype.contains = function (k) {
  if (k === this) return true;
  return this.children.some(c => c.contains && c.contains(k));
};
DisplayObject.prototype.setText = function () {};
DisplayObject.prototype.stop = function () {};
DisplayObject.prototype.gotoAndStop = function () {};
DisplayObject.prototype.gotoAndPlay = function () {};
DisplayObject.prototype.getText = function () { return this.text; };

function DisplayObjectContainer(opts) { DisplayObject.call(this, opts); }
DisplayObjectContainer.prototype = Object.create(DisplayObject.prototype);
DisplayObjectContainer.prototype.constructor = DisplayObjectContainer;

function TextCtor(text, opts) {
  DisplayObject.call(this, opts || {});
  this.text = String(text == null ? '' : text);
  this.fontSize = this.fontSize || 12;
  this.fontFamily = this.fontFamily || 'sans-serif';
  this.fontWeight = this.fontWeight || 'normal';
  this.color = this.color || '#000';
  this.textAlign = this.textAlign || 'start';
  this.lineSpacing = this.lineSpacing == null ? 12 : this.lineSpacing;
  this.lineWidth = this.lineLength || this.lineWidth || null;
  this.lineHeight = null;
  this._isText = true;
}
TextCtor.prototype = Object.create(DisplayObject.prototype);
TextCtor.prototype.constructor = TextCtor;
TextCtor.prototype.setText = function (v) { this.text = String(v == null ? '' : v); };

function BitmapCtor(opts) { DisplayObject.call(this, opts); this._isBitmap = true; }
BitmapCtor.prototype = Object.create(DisplayObject.prototype);
BitmapCtor.prototype.constructor = BitmapCtor;
BitmapCtor.prototype.setImage = function (v) {
  this.image = v;
  if (typeof v === 'string' && /^prop:/.test(v)) { this._src = 'prop'; this._propId = v.slice(5); }
};
BitmapCtor.prototype.setRectX = function (v) { this.rectX = v; };
BitmapCtor.prototype.setRectY = function (v) { this.rectY = v; };

function inherit(sub, sup) {
  // Quark.inherit exposes superClass as the super prototype (its .constructor is the class).
  sub.superClass = sup.prototype;
  sub.prototype = Object.create(sup.prototype);
  sub.prototype.constructor = sub;
}

function sliceRecord(src, label) {
  const key = src + '|' + label;
  return manifest.get(key) || null;
}

const BitmapFactory = {
  getImage(sheet) { const s = sheetInfo(sheet); return s ? { sheet, size: s.size, file: s.file } : null; },
  getImageData(sheet, label) {
    const s = sheetInfo(sheet);
    const rec = sliceRecord(sheet, label);
    if (!s) return { image: sheet };
    if (rec) return { image: sheet, rect: [rec.x, rec.y, rec.width, rec.height] };
    return { image: sheet };
  },
  getImageData2(cache, id) {
    return { image: 'prop:' + id, rect: [0, 0, 64, 64] };
  },
  createBitmap(b) {
    b = b || {};
    const o = new BitmapCtor();
    Object.assign(o, b);
    if (b.imageData && /^prop:/.test(b.imageData.image || '')) {
      o._src = 'prop'; o._propId = b.imageData.image.slice(5);
      o.width = 64; o.height = 64;
      return o;
    }
    o.image = b.image || b.imageData && b.imageData.image || b.src;
    o.rect = b.rect || b.imageData && b.imageData.rect || null;
    if (b.src) {
      const rec = b.label !== undefined && b.label !== null && b.label !== '' ? sliceRecord(b.src, String(b.label)) : null;
      if (rec) {
        o._src = 'slice'; o._label = String(b.label);
        o.width = rec.width; o.height = rec.height;
      } else {
        const s = sheetInfo(b.src);
        if (s) { o._src = 'sheet'; o._sheet = s; o.width = s.size[0]; o.height = s.size[1]; }
      }
    } else if (o.image && o.rect) {
      o._src = 'sheetRect'; o._sheet = sheetInfo(o.image);
      o.width = o.rect[2]; o.height = o.rect[3];
    } else if (b.imageData && b.imageData.rect) {
      o._src = 'sheetRect'; o._sheet = sheetInfo(b.imageData.image);
      o.rect = b.imageData.rect;
      o.width = b.imageData.rect[2]; o.height = b.imageData.rect[3];
    } else {
      o._src = 'none';
      o.width = b.width || 0; o.height = b.height || 0;
    }
    if (b.center === true) {
      o.regX = Math.floor(o.width / 2); o.regY = Math.floor(o.height / 2);
    }
    if (b.scaleX === undefined && b.scale !== undefined) o.scaleX = b.scale;
    if (b.scaleY === undefined && b.scale !== undefined) o.scaleY = b.scale;
    return o;
  },
  createButton(b) {
    const o = BitmapFactory.createBitmap(b);
    o.eventEnabled = true;
    return o;
  },
};

// Copy of the original TileLayout (ssdz-pkg2.js): skeleton rows first, then fill.
function TileLayout(itemFn, leftBtn, rightBtn, opts, host) {
  let col, row, colGap, rowGap, left, top, itemW, itemH, page, rows = [], total = 0, pages = 1;
  col = opts.col || 1; row = opts.row || 1; colGap = opts.colGap || 10; rowGap = opts._rowGap == null ? 10 : opts._rowGap;
  left = (opts.left || 0) * (opts.scale || 1); top = opts.top || 0;
  itemW = opts.itemWidth || 100; itemH = opts.itemHeight || 100; page = opts.currPage || 1;
  const build = () => {
    rows = [];
    for (let i = 0; i < row * col; i++) rows.push(itemFn(i));
    for (let r = 0; r < row; r++) for (let c = 0; c < col; c++) {
      const arr = rows[r * col + c];
      if (!arr) continue;
      for (const o of arr) { o.x += left + c * itemW + colGap; o.y += top + r * itemH + rowGap; }
    }
  };
  const go = n => {
    page = Math.max(1, Math.min(pages, n));
    if (leftBtn) leftBtn.visible = page > 1;
    if (rightBtn) rightBtn.visible = page < pages;
    const limit = page >= pages ? total : page * row * col;
    let i = 0;
    for (let idx = (page - 1) * row * col; idx < page * row * col; idx++, i++) itemFn(idx, rows[i], idx < limit);
  };
  this.setDataLength = len => {
    total = len; pages = Math.ceil(total / (row * col)) || 1; page = 1; build(); go(page);
    if (leftBtn) leftBtn.visible = page > 1;
    if (rightBtn) rightBtn.visible = page < pages;
  };
  this.refresh = len => { if (len != null) total = len; go(page); };
  this.getPageIndex = () => page;
  this.setPageIndex = n => go(n);
  this.getTotalPage = () => pages;
  this.getPageInfo = () => page + '/' + pages;
}

const escortReward = JSON.parse(fs.readFileSync(path.join(REF, 'data/escort_reward.json'), 'utf8'));
const awardInfo = JSON.parse(fs.readFileSync(path.join(REF, 'data/family_award_info.json'), 'utf8'));
const escortRewardMap = { getValue(level) { return escortReward.find(r => +r.level === +level) || escortReward[0]; } };
const awardInfoMap = { getValue(id) {
  const r = awardInfo.find(a => +a.id === +id) || awardInfo[0];
  return { ...r, id: +r.id, propId: +r.propId, num: +r.num, price: +r.price_contribution, level: +r.required_family_level };
} };

function makeSampleGame() {
  const base = {
    playerId: 1001, name: '阿青', level: 55, goldPoint: 5000, goldIngot: 0,
    totalWealPoint: 1285, energy: 100, maxEnergy: 100, smallEnergy: 0, bigEnergy: 0,
    life: 3000, attack: 300, defence: 120, speed: 100,
  };
  const members = [
    { id: 1001, playerName: '阿青', level: 55, position: 1, week_contribution: 320, status: '在线', familyFightCount: 0 },
    { id: 1002, playerName: '小栗', level: 52, position: 2, week_contribution: 280, status: '在线', familyFightCount: 0 },
    { id: 1003, playerName: '松饼', level: 48, position: 3, week_contribution: 210, status: '离线', familyFightCount: 1 },
    { id: 1004, playerName: '风铃', level: 46, position: 4, week_contribution: 180, status: '在线', familyFightCount: 0 },
    { id: 1005, playerName: '木槿', level: 41, position: 4, week_contribution: 150, status: '离线', familyFightCount: 2 },
  ];
  const familyList = [
    { familyName: '松风谷', familyId: 101, level: 10, current_member: 30, max_member: 38, create_player_name: '小栗', status: 0 },
    { familyName: '山海阁', familyId: 102, level: 9, current_member: 27, max_member: 36, create_player_name: '流星', status: 0 },
    { familyName: '橡果森林', familyId: 103, level: 8, current_member: 9, max_member: 34, create_player_name: '阿青', status: 1 },
    { familyName: '月光林地', familyId: 104, level: 7, current_member: 21, max_member: 32, create_player_name: '松饼', status: 0 },
  ];
  const familyRank = familyList.map((f, i) => ({
    ...f, mana: [9240, 8482, 7724, 6966][i], rank: i + 1,
  }));
  const familyAwardList = awardInfo.slice(0, 12).map(a => ({
    wealId: +a.id, propId: +a.propId, num: +a.num, name: a.name,
    price: +a.price_contribution, level: +a.required_family_level,
    price_contribution: +a.price_contribution, required_family_level: +a.required_family_level,
  }));
  const familyTask = [
    { id: 1, name: '家族签到', condition: 1, goal: 1, status: 1, reward: 10 },
    { id: 2, name: '家族切磋', condition: 2, goal: 2, status: 0, reward: 15 },
    { id: 3, name: '家族押镖', condition: 1, goal: 1, status: 0, reward: 20 },
  ];
  const now = Date.now();
  const chatLog = [
    { name: '阿青', content: '欢迎新朋友！', time: now - 60000 },
    { name: '小松', content: '大家好呀', time: now - 180000 },
    { name: '风铃', content: '今天的任务做完啦', time: now - 300000 },
    { name: '木槿', content: '一起去征战吗？', time: now - 420000 },
    { name: '小栗', content: '晚上八点押镖，大家记得来', time: now - 540000 },
  ];
  let logClock = now;
  const logRow = (name, content, t) => {
    const d = new Date(logClock - t);
    const pad = n => String(n).padStart(2, '0');
    return { name, content, time: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` };
  };
  const familyLog = [
    logRow('阿青', '创建了家族「橡果森林」', 86400000 * 30),
    logRow('小栗', '加入了家族', 86400000 * 20),
    logRow('风铃', '完成了家族任务', 86400000 * 3),
    logRow('松饼', '退出了家族', 86400000),
  ];
  const familyAppLog = [
    { id: 2001, name: '小松', level: 45, status: 0, content: '申请加入家族', time: logRow('', '', 3600000).time },
    { id: 2002, name: '石头', level: 42, status: 0, content: '申请加入家族', time: logRow('', '', 7200000).time },
    { id: 2003, name: '阿紫', level: 40, status: 1, content: '已同意', time: logRow('', '', 86400000).time },
  ];
  const familyApplied = [
    { familyId: 101, familyName: '松风谷', level: 10, current_member: 30, max_member: 38,
      create_player_name: '小栗', applyTime: 18000000, status: 0 },
    { familyId: 102, familyName: '山海阁', level: 9, current_member: 27, max_member: 36,
      create_player_name: '流星', applyTime: 14400000, status: 0 },
  ];
  const fightLog = [
    logRow('阿青', '切磋 小栗，获得胜利', 3600000),
    logRow('小栗', '切磋 风铃，获得胜利', 7200000),
    logRow('风铃', '切磋 木槿，获得胜利', 10800000),
  ];
  const escortLog = [
    logRow('阿青', '护镖成功，获得奖励', 3600000),
    logRow('小栗', '劫镖失败', 7200000),
    logRow('松饼', '护镖成功', 10800000),
  ];
  const escort = {
    id: 103, name: '橡果森林', level: 8, people: 3, pos: 1, isJoin: 1,
    time: 600000, time2: 1500000,
    combatIds: '9001,9002,9003', detainLog: '1,2', robDartlikeleftTime: 600000,
  };
  const game = {
    bgScale: BG_SCALE, scale: 1, state: 0, alert() {}, confirm() {}, showTips() {},
    promptExchange() {}, attachIME() {}, loadRes() {}, drawNPC2() {},
    nextBossTime: '06:00:00',
    myFamily: {
      familyName: '橡果森林', familyId: 103, create_player_name: '阿青', level: 8, exp: 762,
      nextLevelExp: 1000, current_member: 9, max_member: 34, mana: 7724, rank: 3,
      declaration: '欢迎加入橡果森林，一起守护松鼠村庄！', isNewFamilyMsg: false,
    },
    player: {
      isTest: false, isRandom: false, isMembers: false,
      getBase() { return base; }, getPropById() { return undefined; }, getFriends() { return []; },
      addProps() {}, addGears() {}, addGoldPoint() {},
      escortStatus: { isDetainOverDartlike: false, isRobOverDartlike: false },
      escort, escortRecord: {
        robDartlikeTotalCount: 5, detainDartlikeTotalCount: 8, koCount: 3,
        perfectRobDartlikeTotalCount: 2, perfectDetainDartlikeTotalCount: 4,
      },
      rob_escort_data: [
        { familyId: 101, familyName: '松风谷', level: 10, detainDartlikeNumber: 3, detainDartlikeleftTime: 1500000 },
        { familyId: 102, familyName: '山海阁', level: 9, detainDartlikeNumber: 2, detainDartlikeleftTime: 2100000 },
      ],
    },
    familyList, familyRank, familyMembers: members, familyAwardList, familyTask,
    familyLog, familyAppLog, familyApplied, familyFightLog: fightLog,
    familyAttLog: escortLog, familyDefLog: escortLog, curDefLog: escortLog,
    chatLog,
    familyBoss: { bossId: 184, remainTime: 5400000, maxHp: 1020, remainHp: 680 },
    FamilyArena: {
      enrollDay: 1, isArenaing: 1, candidates: 2, joinedFamilyArena: 1, currentRound: 1,
      myFamilyName: '橡果森林', otherFamilyName: '松风谷',
      candidateFamilys: [
        { familyId: 103, name: '橡果森林', preCombats: '10,20,30' },
        { familyId: 101, name: '松风谷', preCombats: '30,20,10' },
      ],
    },
    FamilyArenaLog: [
      { time: '2026-07-01 12:00', content: '橡果森林 轮空晋级', status: 1, append: '1,2' },
      { time: '2026-07-02 12:00', content: '松风谷 战胜 山海阁', status: 1, append: '3,4' },
    ],
    FFMPage: 1, FFHPage: 1, currentVideoArray: [],
    propsCache: null, goldCupShopCache: null,
    RobFightData: [],
  };
  return game;
}

const STATE = new Proxy({}, { get: (t, k) => String(k) });
const JsonLoader = new Proxy({}, { get: () => (cb) => { if (typeof cb === 'function') cb({ errorCode: 0 }); } });

const MODULES = fs.readdirSync(path.join(REF, 'code/sections')).filter(f => f.endsWith('.js')).map(f => f.replace(/\.js$/, '')).sort();

function loadModule(name) {
  const src = fs.readFileSync(path.join(REF, 'code/sections', name + '.js'), 'utf8');
  const game = makeSampleGame();
  const sandbox = {
    console, Math, Date, parseInt, parseFloat, isNaN, Array, Object, String, Number, JSON,
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
    Q: { DisplayObjectContainer, Text: TextCtor, Bitmap: BitmapCtor, inherit },
    Quark: { DisplayObjectContainer, Text: TextCtor, Bitmap: BitmapCtor, inherit },
    BitmapFactory, TileLayout, game, STATE, JsonLoader,
    stage: { width: W, height: H, addChild() {}, removeChild() {}, context: {} },
    escort_reward: escortRewardMap, family_award_info: awardInfoMap,
    AnimationData: { parseData: () => ({}) }, PetStr: {}, BitmapCache: function () { return { get: () => null }; },
    SomebodyInfo: function () {},
    Drawable: function () {},
    window: {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: name + '.js' });
  const Ctor = sandbox[name];
  if (typeof Ctor !== 'function') throw new Error('module did not export ' + name);
  const inst = new Ctor();
  return { inst, game };
}

// ---------------------------------------------------------------------------
// Render the captured display list to a 1170x690 HTML page.
function relUrl(file) {
  const rel = path.relative(path.join(ROOT, 'out/family-reference'), file).replace(/\\/g, '/');
  return encodeURI(rel);
}
function esc(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function collect(node, tx, ty, out, depth) {
  if (!node || node.visible === false) return;
  const x = tx + (node.x || 0), y = ty + (node.y || 0);
  if (node._isText) {
    out.push({ type: 'text', x, y, node });
  } else if (node._isBitmap) {
    out.push({ type: 'bitmap', x, y, node });
  }
  if (node.children && node.children.length) {
    for (const c of node.children) {
      // Child coordinates are relative to the container origin; containers in the
      // reference modules are overlay roots at 0,0 except a few sub containers.
      const ox = node._isBitmap || node._isText ? (node.regX ? -node.regX : 0) : 0;
      collect(c, x, y, out, depth + 1);
    }
  }
}

function wrapText(text, maxWidth, fontSize) {
  const out = [];
  for (const para of String(text).split(/\r\n|\r|\n/)) {
    if (!(maxWidth > 0)) { out.push(para); continue; }
    let line = '', width = 0;
    for (const ch of Array.from(para)) {
      const w = ch.charCodeAt(0) > 0xff ? fontSize : fontSize * 0.55;
      if (line && width + w > maxWidth) { out.push(line); line = ''; width = 0; }
      line += ch; width += w;
    }
    out.push(line);
  }
  return out;
}

function renderNode(item) {
  if (item.type === 'bitmap') {
    const n = item.node;
    const sx = n.scaleX == null ? 1 : n.scaleX, sy = n.scaleY == null ? 1 : n.scaleY;
    let bg = '';
    let w = n.width, h = n.height;
    if (n._src === 'slice') {
      const rec = sliceRecord(n.src, n._label);
      if (!rec) return '';
      const file = path.join(REF, 'images', rec.slice_file);
      bg = `<img src="${relUrl(file)}" style="display:block;width:${rec.width}px;height:${rec.height}px">`;
      w = rec.width; h = rec.height;
    } else if (n._src === 'sheet' || n._src === 'sheetRect') {
      const sh = n._sheet || sheetInfo(n._sheetName || n.image);
      if (!sh) return '';
      if (n._src === 'sheetRect') {
        const [rx, ry, rw, rh] = n.rect;
        w = rw; h = rh;
        bg = `<div style="width:${rw}px;height:${rh}px;background:url('${relUrl(sh.file)}') -${rx}px -${ry}px no-repeat"></div>`;
      } else {
        w = sh.size[0]; h = sh.size[1];
        bg = `<img src="${relUrl(sh.file)}" style="display:block;width:${w}px;height:${h}px">`;
      }
    } else if (n._src === 'prop') {
      const id = String(n._propId);
      const cand = [
        path.join(ROOT, 'images/ui/icons/prop/prop-' + id + '.svg'),
        path.join(ROOT, 'images/ui/icons/gear/gear-' + id + '-classic.svg'),
      ].find(f => fs.existsSync(f));
      w = 64; h = 64;
      bg = cand ? `<img src="${relUrl(cand)}" style="display:block;width:64px;height:64px">` : '';
      if (!cand) return '';
    } else {
      return '';
    }
    const flip = sx < 0 || sy < 0;
    const transform = `translate(${item.x - (n.regX || 0)}px,${item.y - (n.regY || 0)}px)` + (flip
      ? ` scale(${sx},${sy})`
      : (sx !== 1 || sy !== 1 ? ` scale(${sx},${sy})` : ''));
    const origin = flip ? 'left top' : 'left top';
    return `<div class="bmp" style="left:0;top:0;transform:${transform};transform-origin:${origin};opacity:${n.alpha == null ? 1 : n.alpha}">${bg}</div>`;
  }
  if (item.type === 'text') {
    const n = item.node;
    if (!n.text) return '';
    const size = parseFloat(n.fontSize) || 12;
    const lw = n.lineWidth ? parseFloat(n.lineWidth) : 0;
    const align = n.textAlign || 'start';
    const lines = wrapText(n.text, lw, size);
    const lh = size * 1.2 + (n.lineSpacing == null ? 12 : n.lineSpacing);
    let boxW = lw || Math.max(...lines.map(l => Array.from(l).reduce((s, ch) => s + (ch.charCodeAt(0) > 0xff ? size : size * 0.55), 0)), 10);
    const style = `left:${item.x}px;top:${item.y - 4}px;width:${boxW}px;font-size:${size}px;line-height:${lh}px;color:${n.color};font-weight:${n.fontWeight || 'normal'};text-align:${align === 'center' ? 'center' : align === 'right' || align === 'end' ? 'right' : 'left'};font-family:'Microsoft YaHei','PingFang SC',sans-serif;`;
    return `<div class="txt" style="${style}">${lines.map(l => esc(l)).join('<br>')}</div>`;
  }
  return '';
}

function buildHtml(name, inst) {
  const items = [];
  collect(inst, 0, 0, items, 0);
  const body = items.map(renderNode).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)}</title>
<style>
html,body{margin:0;padding:0;background:#000;width:${W}px;height:${H}px;overflow:hidden}
#stage{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#7fb6d9}
.bmp{position:absolute}
.txt{position:absolute;white-space:nowrap;overflow:visible}
</style></head><body><div id="stage">
${body}
</div></body></html>`;
}

function findBrowser() {
  const env = process.env.CHROME_PATH;
  const c = [];
  if (env) c.push(env);
  for (const b of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
    if (!b) continue;
    c.push(path.join(b, 'Google/Chrome/Application/chrome.exe'), path.join(b, 'Microsoft/Edge/Application/msedge.exe'));
  }
  return c.find(p => p && fs.existsSync(p)) || null;
}

// Original module -> current classic rebuild screen (out/browser-regression) and notes.
const SCREENS = {
  GuildMain: { feature: '家族大厅', current: ['preview-home'], note: '信息项基本齐全（名称/ID/族长/等级经验/人数/威望/宣言/日志/排行/退出/BOSS倒计时），但布局从 1170×690 的五页签宽屏改成了经典版 320×196 的左侧大殿+右公告+底部导航；原版顶部的「任务/族员/福利/战事」页签改为底部按钮和右上「家族战」。' },
  GuildList: { feature: '家族列表 / 创建 / 查找', current: ['preview-list', 'preview-new', 'preview-search', 'preview-create'], note: '原版 4 行列表（家族名/ID/等级/人数/族长 + 加入/已申请）+ 底部创建/查找家族ID/已申请/家族排名/刷新。重建保留申请/撤回与创建条件，增加公告摘要与威望；查找支持名称或编号（原版仅按 ID）。' },
  GuildRank: { feature: '家族排行', current: ['preview-rank'], note: '列与原版一致（排名/家族名/ID/等级/族长/威望），自己家族置底高亮、分页；重建加了前三名奖牌配色，翻页改为文字按钮。' },
  GuildApplied: { feature: '已申请的家族', current: ['preview-pending'], note: '原版显示家族名/ID/等级/人数/族长/剩余时效（最多 3 个、6 小时有效）；重建显示名称+等待审批+倒计时+撤回，少了人数与族长两列。' },
  GuildAppLog: { feature: '入族审核', current: ['preview-requests'], note: '原版是日志页的「入族审核」页签，带同意/拒绝；重建独立成「入族申请」页，功能对齐。' },
  GuildLog: { feature: '家族日志', current: ['preview-logs'], note: '原版顶部有「家族日志 / 战事日志 / 入族审核」三个页签，卡片带家族图标+内容+时间；重建的「动态」只有文本列表，图标与战事日志页签未保留。' },
  GuildFightLog: { feature: '战事日志', current: ['preview-fights'], note: '原版为图标卡片+时间+详情按钮；重建并入家族战/活动的「战报」列表，信息更简。' },
  GuildMembers: { feature: '家族成员', current: ['preview-members', 'preview-manage', 'preview-member'], note: '原版一屏 5 行（职位/等级/昵称/周贡献/状态），每行直接放切磋/加好友/任命/踢出小按钮；重建改为 4 行/页 + 管理/详情子页，功能都有但操作路径与列信息不同（无状态列）。' },
  GuildQuest: { feature: '家族任务', current: ['preview-quests'], note: '原版 3 张任务卡带图标、任务描述与奖励内容；重建为紧凑行（任务名/进度/贡献/领取状态），省略了描述文案。' },
  GuildAward: { feature: '家族福利', current: ['preview-goods', 'preview-gear'], note: '原版 3×2 卡片格，点开弹详情（购买条件：家族等级+贡献消耗；底部当前贡献值）；重建为 4 行/页列表+兑换确认框，信息一致、布局由卡片改列表。' },
  GuildBoss: { feature: 'BOSS 入侵', current: ['preview-boss'], note: '原版左立绘框（暗御狡兔/狼王/猿将）+ 右「侵入BOSS/倒计时/剩余血量条」+ 底部参加战斗/战事日志；重建右侧增加「我的伤害」，倒计时与血条一致；立绘来自征战素材。' },
  GuildChat: { feature: '家族聊天', current: ['preview-chat'], note: '原版 5 行/页+输入框（20 汉字）+发言；重建 4 行/页+输入框+发送/刷新/返回，内容与限制一致，样式统一为经典版。' },
  GuildWar: { feature: '家族战', current: ['preview-war'], note: '原版只有「镖行天下」入口+开放时间；重建扩展为三卡活动大厅（BOSS 入侵/镖行天下/群英会）+战报/刷新/返回，属于玩法整合而非原样还原。' },
  EscortMain: { feature: '镖行天下', current: ['preview-road'], note: '原版左侧镖车大图+右侧规则/完美奖励/发起押镖、发起劫镖、战报；重建以自绘徽章与矢量场景替代大图，信息（时间、奖励、规则入口）一致。' },
  EscortRules: { feature: '镖行天下规则', current: ['preview-rules'], note: '原代码 EscortRules.createChildren 为空，模块本身没有画面定义；重建提供了独立规则页（5 条文案）。' },
  EscortAttChoose: { feature: '选择劫镖目标', current: ['preview-targets'], note: '原版每行虚线镖路+家族信息+劫镖按钮，底部规则提示；重建行卡片显示家族/等级/护镖人数/送达时间+劫镖（族长可见）。' },
  EscortDef: { feature: '押镖', current: ['preview-guard', 'preview-dispatch', 'preview-convoy', 'preview-delivered'], note: '原版用 escort_bg 森林图+护镖信息+观看战斗/规则/详情弹层；重建自绘森林道路+押镖与劫镖状态、倒计时、成员与战报入口。' },
  EscortAtt: { feature: '劫镖', current: ['preview-raid', 'preview-robbed'], note: '原版森林背景+劫镖对象信息+倒计时+观看战斗/规则；重建同结构，并补了加入/成员/战报/快进等入口。' },
  EscortNews: { feature: '镖行战报入口', current: ['preview-news'], note: '原版独立入口外壳；重建并入活动「战报」页签（押镖/劫镖）。' },
  EscortNewsDef: { feature: '护镖战报', current: ['preview-defLog'], note: '原版卡片列表（内容/时间/详情）；重建 4 行/页列表+战斗详情，结构一致。' },
  EscortNewsAtt: { feature: '劫镖战报', current: ['preview-raidLog'], note: '同上，重建为劫镖战报页签。' },
  EscortDefLog: { feature: '护镖遭遇记录', current: ['preview-defLog', 'preview-duels'], note: '原版护镖详情内的遭遇列表弹层；重建为战报详情逐场列表。' },
  FamilyFareMain: { feature: '群英会赛况', current: ['preview-arena', 'preview-champion'], note: '原版顶部三页签（赛况/投票/战斗记录），赛况显示家族群英会、报名/轮次/对阵与录像；重建把三页签拆为底部按钮，保留状态/对阵/时间提示并补报名入口。' },
  FamilyFareVote: { feature: '群英会投票', current: ['preview-vote', 'preview-votes', 'preview-prize'], note: '原版是投票说明+开始投票/投票记录按钮与记录弹窗；重建列出候选家族、确认投票，并在投票记录里接入「领奖」，比原版展示更完整。' },
  FamilyFareHist: { feature: '战斗记录', current: ['preview-history', 'preview-details', 'preview-finalists'], note: '原版 2 条/页卡片（结果+时间+播放按钮）；重建 4 条/页+逐场详情，功能对齐。' },
};

function writeGallery() {
  const cells = MODULES.map(name => {
    const meta = SCREENS[name] || { feature: '', current: [], note: '' };
    const cur = (meta.current || []).map(n => {
      const f = path.join(ROOT, 'out/browser-regression', n + '.png');
      return fs.existsSync(f) ? `<figure class="cur"><img loading="lazy" src="${relUrl(f)}"><figcaption>当前重建 · ${esc(n)}</figcaption></figure>` : '';
    }).join('');
    return `<section class="row">
      <div class="label"><h2>${esc(name)}</h2><b>${esc(meta.feature)}</b><p>${esc(meta.note)}</p></div>
      <figure class="orig"><a href="${esc(name)}.png"><img loading="lazy" src="${esc(name)}.png"></a><figcaption>原代码重建（1170×690）</figcaption></figure>
      <div class="curr">${cur || '<p class="none">未找到对应重建截图</p>'}</div>
    </section>`;
  }).join('\n');
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>家族系统：原代码重建 vs 当前重建</title>
<style>
body{margin:0;padding:24px;background:#1b1f24;color:#eee;font:14px/1.6 "Microsoft YaHei",sans-serif}
h1{font-size:22px;margin:0 0 6px}p.lead{color:#aab;margin:0 0 24px}
.row{display:grid;grid-template-columns:300px minmax(0,1.4fr) minmax(0,1fr);gap:16px;padding:16px 0;border-top:1px solid #333;align-items:start}
.label h2{margin:0;font-size:16px;color:#ffd77b}.label b{color:#9fd;font-weight:600}.label p{color:#c8ccd4;font-size:13px;margin:6px 0 0}
figure{margin:0}figure img{width:100%;display:block;border:1px solid #444;border-radius:6px;background:#000}
figcaption{font-size:12px;color:#9aa;margin-top:4px}
.curr{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px}
.none{color:#888}
</style></head><body>
<h1>家族系统：从 HD 原代码重建的界面 vs 当前经典版重建</h1>
<p class="lead">左：按 reference/HD-version/松鼠大战HD版方案/02_家族系统/code/sections 原代码（1170×690 舞台、画布坐标与 imgMap 切片）重建，示例数据填充；右：当前 E:\Squirrel_Fight_Online 重建版截图（out/browser-regression）。不含原版的弹窗/动画层。</p>
${cells}
</body></html>`;
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
  const md = ['# 家族系统：原代码重建与当前重建对照', '',
    '原代码重建图由 `node tools/build-family-reference.cjs` 生成：在沙箱中执行各模块原版 `createChildren()`，按 1170×690 画布与 `ui_slices_manifest.csv` 切片坐标渲染，再用示例数据填充动态文本/列表。未涵盖弹窗、按钮悬停帧与逐帧动画（如 BOSS 立绘由 `game.drawNPC2` 绘制，截图里留空；`EscortRules` 原模块没有画面定义）。', '',
    '| 原版模块 | 功能 | 原代码重建 | 当前重建截图 | 还原情况 |', '| --- | --- | --- | --- | --- |'];
  for (const name of MODULES) {
    const m = SCREENS[name] || { feature: '', current: [], note: '' };
    md.push(`| ${name} | ${m.feature} | ${name}.png | ${(m.current || []).map(c => c + '.png').join('、') || '—'} | ${m.note} |`);
  }
  fs.writeFileSync(path.join(OUT, '对照报告.md'), md.join('\n') + '\n');
}

function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = findBrowser();
  const noShot = process.argv.includes('--no-shot');
  const results = [];
  for (const name of MODULES) {
    let html, info = { module: name };
    try {
      const { inst } = loadModule(name);
      const bad = [];
      (function walk(n) {
        if (n._isText && n.text && /undefined|NaN/.test(n.text)) bad.push(n.text);
        for (const c of n.children || []) walk(c);
      })(inst);
      if (bad.length) { info.badTexts = bad; console.log('WARN ' + name + ' bad text: ' + bad.slice(0, 3).join(' | ')); }
      html = buildHtml(name, inst);
      info.nodes = (html.match(/class="bmp"/g) || []).length;
      info.texts = (html.match(/class="txt"/g) || []).length;
    } catch (e) {
      info.error = e && e.stack || String(e);
      html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#222;color:#fff;font:16px sans-serif;padding:20px"><h2>${esc(name)}</h2><pre>${esc(String(info.error))}</pre></body>`;
    }
    const htmlFile = path.join(OUT, name + '.html');
    fs.writeFileSync(htmlFile, html);
    if (!noShot && browser) {
      const png = path.join(OUT, name + '.png');
      const r = spawnSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars',
        '--force-device-scale-factor=1', '--window-size=' + W + ',' + H,
        '--screenshot=' + png, 'file:///' + htmlFile.replace(/\\/g, '/')], { windowsHide: true, timeout: 60000 });
      info.shot = fs.existsSync(png) ? fs.statSync(png).size : 0;
      if (r.status !== 0) info.shotError = String(r.stderr || '').slice(0, 200);
    }
    results.push(info);
    console.log((info.error ? 'ERR ' : 'OK  ') + name, info.nodes != null ? 'bmp=' + info.nodes + ' txt=' + info.texts : '', info.shot != null ? 'png=' + info.shot : '');
    if (info.error) console.log('    ' + String(info.error).split('\n').slice(0, 4).join('\n    '));
  }
  fs.writeFileSync(path.join(OUT, 'build-log.json'), JSON.stringify(results, null, 2));
  writeGallery();
}
main();
