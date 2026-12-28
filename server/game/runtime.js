'use strict';
// server/game/runtime.js — 把浏览器端游戏代码装进 Node 进程
// `window` / `localStorage` / `document.createElement` 这类很浅的接口，
// 真正的画面代码在 `Engine` / `ui*.js` 里，服务端不加载它们。

const path = require('node:path');
const fs = require('node:fs');

const GAME_ROOT = process.env.GAME_ROOT
  ? path.resolve(process.env.GAME_ROOT)
  : path.resolve(__dirname, '..', '..');

// 服务端要加载的脚本。顺序和 `scripts/index-online.html` 里这几支必须一致：
// → gamedata（派生规则）→ tower-rewards（无尽塔累计奖励公式，服务端 claimEndlessTower 用）
// 加载顺序对它没有硬依赖，但必须在 `state.js` 之前（state 的 normalizeSave 会用它清洗 towerWeek）。
const SCRIPTS = ['js/nickname.js', 'js/mulberry32.js', 'js/campaign-data.js', 'js/gamedict.js', 'js/engine.js', 'js/gamedata.js', 'js/tower-rewards.js', 'js/state.js', 'js/sim.js', 'js/battle-drops.js'];

let booted = false;
let bootInfo = null;

function makeClassList() {
  return {
    add() {}, remove() {}, toggle() {}, contains() { return false; },
    item() { return null; }, forEach() {}, get length() { return 0; },
  };
}

function makeElement(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    nodeType: 1,
    style: {},
    dataset: {},
    classList: makeClassList(),
    children: [],
    childNodes: [],
    parentNode: null,
    innerHTML: '',
    textContent: '',
    innerText: '',
    width: 0,
    height: 0,
    offsetWidth: 0,
    offsetHeight: 0,
    clientWidth: 0,
    clientHeight: 0,
    scrollTop: 0,
    scrollLeft: 0,
    className: '',
    id: '',
    value: '',
    checked: false,
    disabled: false,
    hidden: false,
    appendChild(c) { this.children.push(c); if (c) c.parentNode = this; return c; },
    insertBefore(c) { this.children.unshift(c); if (c) c.parentNode = this; return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
    replaceChild(c) { return c; },
    remove() {},
    setAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
    removeAttribute() {}, setAttributeNS() {}, getAttributeNS() { return null; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    append() {}, prepend() {}, before() {}, after() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementsByTagName() { return []; },
    closest() { return null; },
    cloneNode() { return makeElement(tag); },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
    },
    getContext() { return makeCanvasContext(); },
    toDataURL() { return 'data:,'; },
    focus() {}, blur() {}, click() {},
    load() {}, play() {}, pause() {},
    get firstChild() { return this.children[0] || null; },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    get nextSibling() { return null; },
    get previousSibling() { return null; },
    get offsetLeft() { return 0; },
    get offsetTop() { return 0; },
  };
  return el;
}

function makeCanvasContext() {
  const noop = () => {};
  return new Proxy({
    canvas: makeElement('canvas'),
    measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    putImageData: noop,
    createImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    save: noop, restore: noop,
  }, {
    get(target, key) {
      if (key in target) return target[key];
      return () => undefined;
    },
    set(target, key, value) { target[key] = value; return true; },
  });
}

function installGlobals() {
  const g = globalThis;
  g.window = g;

  g.__SSDZ_ONLINE__ = true;
  // 服务端标记：每日任务必须由服务端 `questState()` 生成并落库，客户端只读下发结果。
  g.__SSDZ_SERVER__ = true;
  g.__SSDZ_ONLINE_COMBAT__ = true;
  g.self = g;
  g.global = g;

  // 内存版 localStorage：服务端不把存档留在浏览器存储里，
  // 但 State 内部会用它记 uiMode 偏好和调试镜像，必须有个能读能写的地方。
  const mem = new Map();
  const storage = {
    getItem: (k) => (mem.has(String(k)) ? mem.get(String(k)) : null),
    setItem: (k, v) => { mem.set(String(k), String(v)); },
    removeItem: (k) => { mem.delete(String(k)); },
    clear: () => mem.clear(),
    key: (i) => Array.from(mem.keys())[i] ?? null,
    get length() { return mem.size; },
  };
  g.localStorage = storage;
  g.__ssdzServerStorage = mem;

  g.sessionStorage = storage;
  if (!g.navigator) {
    try { g.navigator = { userAgent: 'ssdz-online-server', language: 'zh-CN', platform: 'node' }; } catch (_) {}
  }
  g.location = {
    href: 'http://127.0.0.1/', protocol: 'http:', host: '127.0.0.1', hostname: '127.0.0.1',
    port: '', pathname: '/', search: '', hash: '', origin: 'http://127.0.0.1',
    reload() {}, replace() {}, assign() {}, toString() { return this.href; },
  };

  const body = makeElement('body');
  const documentElement = makeElement('html');
  const head = makeElement('head');
  const doc = {
    nodeType: 9,
    body, head, documentElement,
    cookie: '',
    readyState: 'complete',
    createElement: (tag) => makeElement(tag),
    createElementNS: (ns, tag) => makeElement(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text), parentNode: null, remove() {} }),
    getElementById: () => null,
    getElementsByTagName: () => [],
    getElementsByClassName: () => [],
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
  };
  g.document = doc;

  g.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 16);
  g.cancelAnimationFrame = (id) => clearTimeout(id);
  g.setTimeout = setTimeout;
  g.clearTimeout = clearTimeout;
  g.setInterval = setInterval;
  g.clearInterval = clearInterval;
  g.Image = function Image() { return makeElement('img'); };
  g.Audio = function Audio() { return makeElement('audio'); };
  g.HTMLCanvasElement = function HTMLCanvasElement() {};
  g.OffscreenCanvas = function OffscreenCanvas() { return makeElement('canvas'); };
  g.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  g.devicePixelRatio = 1;
  g.innerWidth = 1170;
  g.innerHeight = 690;
  g.alert = () => {};
  g.getComputedStyle = () => ({ getPropertyValue: () => '' });
  if (!g.performance) g.performance = { now: () => Date.now() };
  g.fetch = g.fetch || (() => Promise.reject(new Error('server has no outbound fetch')));
  // `state.js` 用 `location.search` 判断 `?test=1`；服务端必须是干净的。
  try { Object.defineProperty(g.location, 'search', { value: '', writable: true }); } catch (_) {}
}

function boot(opts) {
  if (booted) return bootInfo;
  installGlobals();
  // 服务端先支持新存档。客户端素材尚未部署时保持旧孵化、征战和 AI 池。
  globalThis.__SSDZ_LEGACY_PET_POOL__ = !fs.existsSync(path.join(GAME_ROOT, 'images/ssfight/hd-pets/39.svg'));
  const files = [];
  for (const rel of SCRIPTS) {
    const preview = path.join(__dirname, 'hd-preview', path.basename(rel));
    // 未发布客户端时仅服务端读取本次预览规则，正式素材到位后直接回到共享脚本。
    const abs = globalThis.__SSDZ_LEGACY_PET_POOL__ && fs.existsSync(preview)
      ? preview : path.join(GAME_ROOT, rel);
    if (!fs.existsSync(abs)) throw new Error('runtime: 缺少 ' + rel + '（GAME_ROOT=' + GAME_ROOT + '）');
    require(abs);
    files.push(rel);
  }
  if (!globalThis.State || !globalThis.Sim || !globalThis.GData || !globalThis.Engine) {
    throw new Error('runtime: 脚本已加载，但全局对象不全（State/Sim/GData/Engine）');
  }

  globalThis.localStorage.setItem('ssdz_ui_mode', 'classic');
  booted = true;
  bootInfo = {
    gameRoot: GAME_ROOT,
    files,
    levelCap: globalThis.State.MAX_PLAYER_LEVEL,
    simVersion: detectSimVersion(),
  };
  return bootInfo;
}

function detectSimVersion() {
  try {
    const p = path.join(GAME_ROOT, 'scripts', 'version.json');
    const v = JSON.parse(fs.readFileSync(p, 'utf8'));
    return String(v.version || v.build || 'unknown');
  } catch (_) {
    try {
      const st = fs.statSync(path.join(GAME_ROOT, 'js', 'sim.js'));
      return 'mtime.' + Math.round(st.mtimeMs);
    } catch (_) { return 'unknown'; }
  }
}

// 服务端的存档槽位：永远是经典单槽。
const SLOT_MODE = 'classic';

// 把库里的存档对象装进 `State`，同步执行 `fn`，再把结果写回来。
// 回调签名的约定（很容易搞混，写死在这里）：
// · `save` = 当前存档对象（`State.state()` 的返回值，直接改字段用）
function withState(raw, fn, opts) {
  const State = globalThis.State;
  const slot = normalizeSlotPayload(raw);
  // 先钉界面偏好，再进存档 —— 顺序反了会按上一个请求的界面分流。
  globalThis.localStorage.setItem('ssdz_ui_mode', SLOT_MODE);
  if (slot && Object.keys(slot).length) {
    // `deferSettle`：金宝箱的 begin/confirm 动作必须把 `chestPending`
    // 原样带进回调；否则读档时的自动结算会把「刚开出的结果」提前入账，
    const ok = State.restorePayload(slot, opts && opts.deferSettle ? { deferSettle: true } : undefined);
    if (!ok) throw badSave('存档结构不合法');
  } else {
    // 空档：建一个全新的 1 级角色（服务端只在「新号」那一刻这么做）。
    State.newGame('小松鼠', { uiMode: SLOT_MODE });
  }
  const value = fn({ api: State, save: State.state() });

  // `savePayload()` 直接给可序列化对象：省掉 exportPayload 的 stringify 再立刻 parse 回来
  // （每个写请求一次，存档越大越贵）。旧内核没有这个导出时退回字符串往返。
  const payload = exportSlotPayload(State);
  return { value, payload };
}

function exportSlotPayload(State) {
  let raw;
  try {
    raw = typeof State.savePayload === 'function' ? State.savePayload() : JSON.parse(State.exportPayload());
  } catch (_) {
    throw badSave('存档导出失败，本次改动未保存');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw badSave('存档导出结果无效，本次改动未保存');
  }
  const payload = normalizeSlotPayload(raw);
  if (!validSlotPayload(payload)) {
    throw badSave('存档导出结果无效，本次改动未保存');
  }
  return payload;
}

// 只读：装填存档 → 执行 fn → 返回 fn 的结果，不 export / 不 parse 回来。
// 只取面板字段（师徒、对手预览）的调用方用这个，别走 withState 的写回路径。
function withStateRead(raw, fn, opts) {
  const State = globalThis.State;
  const slot = normalizeSlotPayload(raw);
  globalThis.localStorage.setItem('ssdz_ui_mode', SLOT_MODE);
  if (slot && Object.keys(slot).length) {
    const ok = State.restorePayload(slot, opts && opts.deferSettle ? { deferSettle: true } : undefined);
    if (!ok) throw badSave('存档结构不合法');
  } else {
    State.newGame('小松鼠', { uiMode: SLOT_MODE });
  }
  return fn({ api: State, save: State.state() });
}

// 规范化一个槽位：删掉双槽字段，uiMode 固定 classic。
// ⚠ 用「跳过键」而不是 assign 后再 delete：delete 会把对象打成字典模式，
// 紧接着的 JSON.stringify 明显变慢（每次写存档都要走这条路）。
const DUAL_KEYS = new Set(['__dualMode', '__dualOther', '__dualSaves']);
function normalizeSlotPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const key of Object.keys(raw)) {
    if (DUAL_KEYS.has(key)) continue;
    out[key] = raw[key];
  }
  out.settings = Object.assign({}, out.settings || {}, { uiMode: SLOT_MODE });
  return out;
}

function validSlotPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  if (typeof payload.level !== 'number' || !Number.isFinite(payload.level)) return false;
  return Object.keys(payload).some((key) => key !== 'settings' && key !== '__dualMode');
}

function badSave(msg) {
  const e = new Error(msg || '存档不合法');
  e.code = 'SAVE_INVALID';
  return e;
}

module.exports = { boot, withState, withStateRead, normalizeSlotPayload, validSlotPayload, GAME_ROOT, SLOT_MODE, badSave };
