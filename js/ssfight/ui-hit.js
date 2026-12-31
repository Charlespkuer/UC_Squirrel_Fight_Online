// js/ssfight/ui-hit.js
(function () {
  'use strict';

  function placementOf(clip) {
    const m = String((clip && clip.g && clip.g.__baseMa) || '').split(',').map(Number);
    if (m.length === 6 && m.every((v) => isFinite(v))) return m;
    return [1, 0, 0, 1, 0, 0];
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  // 画稿中可能包含子按钮。嵌套或重复测量同一热区时只记录一次初始值。
  function withoutHits(clips, measure) {
    const saved = new Map();
    try {
      for (const clip of clips) {
        const host = clip.getContentHost ? clip.getContentHost() : clip.g;
        if (!host || !host.querySelectorAll) continue;
        for (const hit of host.querySelectorAll('rect[data-hit]')) {
          if (saved.has(hit)) continue;
          saved.set(hit, hit.style.display);
          hit.style.display = 'none';
        }
      }
      return measure();
    } finally {
      for (const [hit, display] of saved) hit.style.display = display;
    }
  }
  function measureArtwork(clip, alreadyHidden) {
    const host = clip.getContentHost ? clip.getContentHost() : clip.g;
    const read = () => host.getBBox();
    return alreadyHidden ? read() : withoutHits([clip], read);
  }

  // 用素材对象隔离不同包中的同号元件，卸载后允许浏览器释放缓存。文字宽度随实例变化。
  const artworkBoxCache = new WeakMap();
  function measureHitBox(clip, alreadyHidden) {
    if (!clip || !clip.g) return null;
    const tag = clip.tag, frame = clip.__shownFrame;
    if (clip.__hitBox && clip.__hitBoxTag === tag && clip.__hitBoxFrame === clip.__shownFrame) return clip.__hitBox;
    const frames = artworkBoxCache.get(tag);
    let box = frames && frames.get(frame);
    if (!box) {
      try {
        const b = measureArtwork(clip, alreadyHidden);
        if (!b || !b.width || !b.height) return null;
        box = { x: b.x, y: b.y, w: b.width, h: b.height };
        const host = clip.getContentHost ? clip.getContentHost() : clip.g;
        if (tag && tag.id && !(host.querySelector && host.querySelector('text'))) {
          if (!frames) artworkBoxCache.set(tag, new Map([[frame, box]]));
          else frames.set(frame, box);
        }
      } catch (e) { return null; }
    }
    clip.__hitBoxTag = tag;
    clip.__hitBoxFrame = frame;
    clip.__hitBox = box;
    return box;
  }

  const HIT_PAD = 0.1;
  const HIT_PAD_MIN = 2.5;
  const HOME_BAR = ['button1', 'button2', 'button3', 'button4', 'button5'];
  const HOME_BAR_PAD = 3;

  const frameUnionCache = new WeakMap();
  function measureFrameUnion(clip) {
    const tag = clip.tag;
    const cached = frameUnionCache.get(tag);
    if (cached) return cached;
    let box = null, shared = !!(tag && tag.id);
    const keep = clip.frame;
    const n = clip.frames ? clip.frames.length : 1;
    try {
      for (let i = 0; i < n; i++) {
        clip.frame = i;
        try {
          clip.showFrame();
          const b = measureArtwork(clip);
          if (b && b.width && b.height) box = unionBox(box, { x: b.x, y: b.y, w: b.width, h: b.height });
          if (shared && clip.g.querySelector('text')) shared = false;
        } catch (e) { shared = false; }
      }
    } finally {
      if (clip.frame !== keep) { clip.frame = keep; try { clip.showFrame(); } catch (e) {} }
    }
    if (shared && box) frameUnionCache.set(tag, box);
    return box;
  }

  function toParentBox(clip, box) {
    const m = placementOf(clip);
    if (Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6) return null;
    return { x: m[0] * box.x + m[4], y: m[3] * box.y + m[5], w: m[0] * box.w, h: m[3] * box.h };
  }

  function toLocalBox(clip, box) {
    const m = placementOf(clip);
    const a = m[0] || 1, d = m[3] || 1;
    return { x: (box.x - m[4]) / a, y: (box.y - m[5]) / d, w: box.w / a, h: box.h / d };
  }

  function setupHomeBar(main) {
    try {
      const clips = [], boxes = [];
      for (const n of HOME_BAR) {
        const c = main.byName(n);
        if (!c || !c.g) return;
        clips.push(c);
        boxes.push(measureFrameUnion(c));
      }
      const par = [];
      for (let i = 0; i < clips.length; i++) {
        if (!boxes[i]) return;
        const b = toParentBox(clips[i], boxes[i]);
        if (!b) return;
        par.push(b);
      }
      let y0 = Infinity, y1 = -Infinity;
      for (const b of par) { y0 = Math.min(y0, b.y); y1 = Math.max(y1, b.y + b.h); }
      for (let i = 0; i < clips.length; i++) {
        const left = i === 0 ? par[i].x - HOME_BAR_PAD : (par[i - 1].x + par[i - 1].w + par[i].x) / 2;
        const right = i === clips.length - 1 ? par[i].x + par[i].w + HOME_BAR_PAD
          : (par[i].x + par[i].w + par[i + 1].x) / 2;
        clips[i].__fixedHit = toLocalBox(clips[i], { x: left, y: y0, w: right - left, h: y1 - y0 });
      }
    } catch (e) {  }
  }

  // 先批量读取布局再写入透明热区，避免村庄每个按钮分别触发一次布局。
  let hitBatch = null;
  function beginHitBatch() { if (!hitBatch) hitBatch = []; }
  function endHitBatch() {
    const list = hitBatch;
    hitBatch = null;
    if (!list || !list.length) return;
    withoutHits(list.map(item => item.clip), () => {
      for (const item of list) item.base = measureHitBox(item.clip, true);
    });
    for (const item of list) commitHitArea(item.clip, item.animate, item.base, false);
  }
  function addHitArea(clip, animate) {
    if (!clip || !clip.g) return;
    const fixed = clip.__fixedHit;
    if (!fixed && hitBatch) { hitBatch.push({ clip, animate }); return; }
    commitHitArea(clip, animate, fixed || measureHitBox(clip), !!fixed);
  }
  function commitHitArea(clip, animate, base, fixed) {
    let box = base;
    if (!fixed && animate && clip.frames && clip.frames.length > 1) {
      if (!clip.__frameUnion || clip.__frameUnionTag !== clip.tag) {
        clip.__frameUnion = measureFrameUnion(clip);
        clip.__frameUnionTag = clip.tag;
      }
      box = unionBox(box, clip.__frameUnion);
    }
    if (!box || !box.w || !box.h) return;

    const padX = fixed ? 0 : Math.max(box.w * HIT_PAD, HIT_PAD_MIN);
    const padY = fixed ? 0 : Math.max(box.h * HIT_PAD, HIT_PAD_MIN);
    let r = clip.__hitArea;
    if (r && !r.parentNode) r = null;
    if (!r) {
      r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('fill', 'transparent');
      r.setAttribute('pointer-events', 'none');
      r.setAttribute('data-hit', '1');
      clip.__hitArea = r;
      clip.g.appendChild(r);
    }
    let changed = false;
    for (const [name, value] of [['x', box.x - padX], ['y', box.y - padY],
      ['width', box.w + padX * 2], ['height', box.h + padY * 2]]) {
      if (r.getAttribute(name) !== String(value)) { r.setAttribute(name, value); changed = true; }
    }
    if (changed) clip.__hitRevision = (clip.__hitRevision || 0) + 1;
    registerHit(clip);
  }

  const ROUTER_KEY = '__sfRouter';
  // 触摸设备判定（只用于放行“没有 pointerdown 的原生 click”这一条 iOS 兜底）。
  function touchCapable() {
    try {
      return ('ontouchstart' in window) ||
        ((window.navigator && window.navigator.maxTouchPoints) || 0) > 0 ||
        !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    } catch (e) { return false; }
  }

  function unionBox(a, b) {
    if (!a) return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
    if (!b) return a;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    const x2 = Math.max(a.x + a.w, b.x + b.w), y2 = Math.max(a.y + a.h, b.y + b.h);
    return { x: x, y: y, w: x2 - x, h: y2 - y };
  }
  const inBox = (b, x, y) => !!b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

  function routerOf(svg) {
    if (svg[ROUTER_KEY]) return svg[ROUTER_KEY];
    const list = [];
    const byNode = new WeakMap();
    const r = { svg, list, byNode, hovered: null, downOn: null, releasedOn: null };
    // iOS 15 的 getScreenCTM 会漏算祖先 CSS 缩放，统一按屏幕矩形比较。
    const screenBox = (clip, useHit) => {
      try {
        const hit = clip.__hitArea;
        if (useHit && hit && hit.getBoundingClientRect) {
          const r = hit.getBoundingClientRect();
          if (r && r.width > 0 && r.height > 0) return { x: r.left, y: r.top, w: r.width, h: r.height };
        }
        const r = clip.g.getBoundingClientRect();
        if (r && r.width > 0 && r.height > 0) return { x: r.left, y: r.top, w: r.width, h: r.height };
      } catch (e) {}
      return null;
    };
    // 指针直接落在某个已登记元件的画面像素上：用浏览器的命中测试找归属。
    // 比“按包围盒猜”更准，也不依赖 CTM；透明热区/空白处再由下面的盒子逻辑兜底。
    const domPick = (cx, cy) => {
      if (typeof document === 'undefined' || !document.elementFromPoint) return null;
      let el = null;
      try { el = document.elementFromPoint(cx, cy); } catch (e) { return null; }
      if (!el || !(el === svg || svg.contains(el))) return null;
      for (let n = el; n && n.nodeType === 1; n = n.parentNode) {
        const entry = byNode.get(n);
        if (entry && n.isConnected !== false) return entry;
        if (n === svg) break;
      }
      return null;
    };
    // 按当前布局刷新每个元件的"内容框 / 热区"（屏幕坐标）。
    // 命中框按「视图矩形 + 元件当前帧」缓存：pointermove 每帧重算会让每个登记件都
    // 先改 display 再 getBoundingClientRect（同步 flush 布局），鼠标一滑就是十几次强制布局。
    const refresh = () => {
      let viewKey = '';
      const pendingBoxes = [];
      try {
        const sr = svg.getBoundingClientRect();
        viewKey = sr.left + '|' + sr.top + '|' + sr.width + '|' + sr.height;
      } catch (e) { viewKey = ''; }
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (!e.clip.g || e.clip.g.isConnected === false) {
          r.remove(i);
        }
      }
      for (const e of list) {
        let hidden = false;
        for (let n = e.clip.g; n && n !== svg; n = n.parentNode) {
          if ((n.style && (n.style.display === 'none' || n.style.visibility === 'hidden')) ||
              (n.getAttribute && n.getAttribute('visibility') === 'hidden')) { hidden = true; break; }
        }
        if (hidden) { e.content = e.pad = null; e.__boxKey = ''; continue; }

        // `__shownFrame` 换了才可能改包围盒；缩放/窗口变化由 viewKey 兜住。
        let ancestorFrames = '';
        for (let parent = e.clip.parent; parent; parent = parent.parent) {
          ancestorFrames += '|' + (parent.__shownFrame == null ? '' : parent.__shownFrame);
        }
        const boxKey = viewKey + ancestorFrames + '|' + (e.clip.__shownFrame == null ? '' : e.clip.__shownFrame) +
          '|' + (e.clip.__hitBoxFrame == null ? '' : e.clip.__hitBoxFrame) +
          '|' + (e.clip.__hitRevision || 0) + '|' + (e.clip.__fixedHit ? 'f' : '');
        if (e.content && e.__boxKey === boxKey) continue;
        e.__boxKey = boxKey;
        if (e.clip.__fixedHit) {
          e.content = screenBox(e.clip, true);
          e.pad = null;
          continue;
        }
        pendingBoxes.push(e);
      }
      // 隐藏热区与读取布局分批执行，避免每个按钮交替写样式、读取布局。
      const hiddenHits = [];
      try {
        for (const e of pendingBoxes) {
          const hit = e.clip.__hitArea;
          if (hit && hit.style) { hiddenHits.push([hit, hit.style.display]); hit.style.display = 'none'; }
        }
        for (const e of pendingBoxes) {
          const box = screenBox(e.clip, false);
          e.content = box;
          if (box) {
            const px = Math.max(box.w * HIT_PAD, HIT_PAD_MIN * 2), py = Math.max(box.h * HIT_PAD, HIT_PAD_MIN * 2);
            e.pad = { x: box.x - px, y: box.y - py, w: box.w + px * 2, h: box.h + py * 2 };
          } else e.pad = null;
        }
      } finally {
        for (const [hit, display] of hiddenHits) hit.style.display = display;
      }
    };
    const pick = (cx, cy) => {

      if (r.enabled === false) return null;
      // 指针直接落在可见画稿上时走浏览器命中测试，不必先把所有元件的屏幕框重算一遍。
      const dom = domPick(cx, cy);
      if (dom) return dom;
      refresh();

      for (const e of list) {
        if (!e.clip.g || e.clip.g.isConnected === false) continue;
        if (!e.clip.__fixedHit) continue;
        if (inBox(e.content, cx, cy)) return e;
      }

      let best = null, bestArea = Infinity;
      for (const e of list) {
        if (!e.clip.g || e.clip.g.isConnected === false) continue;
        if (!inBox(e.content, cx, cy)) continue;
        const area = e.content.w * e.content.h;
        if (area < bestArea) { bestArea = area; best = e; }
      }
      if (best) return best;
      let bestDist = Infinity;
      for (const e of list) {
        if (!e.clip.g || e.clip.g.isConnected === false) continue;
        if (!inBox(e.pad, cx, cy)) continue;
        const dx = cx - (e.content.x + e.content.w / 2), dy = cy - (e.content.y + e.content.h / 2);
        const d = dx * dx + dy * dy;
        if (d < bestDist) { bestDist = d; best = e; }
      }
      return best;
    };
    const shellOf = (e) => (e && e.clip.g && e.clip.g.querySelector ? e.clip.g.querySelector(':scope > g.uc-pop') : null);
    const fire = (e, type, extra) => {
      if (!e || !e.clip.g || typeof MouseEvent !== 'function') return;
      const init = Object.assign({ bubbles: false, cancelable: true, view: window }, extra || {});
      try { e.clip.g.dispatchEvent(new MouseEvent(type, init)); } catch (err) {}
    };
    const enter = (e) => {
      const sh = shellOf(e);
      if (sh) sh.classList.add('sf-hover');
      fire(e, 'mouseenter', { clientX: r.lastX, clientY: r.lastY });
    };
    const leave = (e, toNode) => {
      const sh = shellOf(e);
      if (sh) { sh.classList.remove('sf-hover'); sh.classList.remove('pressed'); }
      fire(e, 'mouseleave', { clientX: r.lastX, clientY: r.lastY, relatedTarget: toNode || null });
    };
    r.move = (cx, cy) => {
      r.lastX = cx; r.lastY = cy;
      if (r.enabled === false) return;
      const win = pick(cx, cy);
      if (win === r.hovered) return;
      const prev = r.hovered;
      r.hovered = win;
      if (prev) leave(prev, win ? win.clip.g : null);
      if (win && r.hovered === win) enter(win);
    };
    function cancelPress() {
      const sh = shellOf(r.downOn);
      if (sh) sh.classList.remove('pressed');
      if (r.downOn || r.releasedOn) r.cancelled = true;
      r.downOn = r.releasedOn = null;
    }
    r.clear = () => {
      const prev = r.hovered;
      r.hovered = null;
      cancelPress();
      if (prev) leave(prev, null);
    };
    r.remove = (i) => {
      const e = list[i];
      if (r.downOn === e || r.releasedOn === e) cancelPress();
      if (r.hovered === e) {
        r.hovered = null;
        const sh = shellOf(e);
        if (sh) sh.classList.remove('sf-hover');
      }
      byNode.delete(e.clip.g);
      list.splice(i, 1);
    };
    r.reset = () => {
      r.clear();
      for (const e of list) byNode.delete(e.clip.g);
      list.length = 0;
    };
    r.hit = (cx, cy) => pick(cx, cy);

    r.setEnabled = (on) => {
      const want = on !== false;
      if (r.enabled === want) return false;
      r.enabled = want;
      if (!want) r.clear();          // 关掉时先把当前悬停态收干净，否则会留一行亮着
      return true;
    };
    r.isEnabled = () => r.enabled !== false;

    svg.style.pointerEvents = 'auto';
    svg.addEventListener('pointermove', (ev) => r.move(ev.clientX, ev.clientY));
    svg.addEventListener('pointerleave', () => {
      // 触屏在抬手与合成 click 之间会发 pointerleave，保留已确认的目标。
      if (r.releasedOn) {
        const prev = r.hovered;
        r.hovered = null;
        if (prev) leave(prev, null);
      } else { r.cancelled = true; r.clear(); }
    });
    svg.addEventListener('pointercancel', () => { r.cancelled = true; r.releasedOn = null; r.clear(); });
    svg.addEventListener('pointerdown', (ev) => {
      if (ev.button != null && ev.button !== 0) return;
      r.cancelled = false;
      r.releasedOn = null;
      r.move(ev.clientX, ev.clientY);
      r.downOn = r.hovered;
      const sh = shellOf(r.hovered);
      if (sh) sh.classList.add('pressed');
    });
    const release = (ev) => {
      r.move(ev.clientX, ev.clientY);
      const sh = shellOf(r.downOn);
      if (sh) sh.classList.remove('pressed');
      if (r.downOn && r.downOn !== r.hovered) cancelPress();
      else r.releasedOn = r.downOn;
    };
    svg.addEventListener('pointerup', release);
    svg.addEventListener('click', (ev) => {
      if (ev.__sfSynth || r.enabled === false) return;
      if (ev.detail > 0 && r.cancelled) { r.cancelled = false; return; }
      r.move(ev.clientX, ev.clientY);
      const e = r.hovered;
      const down = r.releasedOn || r.downOn;
      r.downOn = null;
      r.releasedOn = null;
      if (!e) return;
      // iOS 15 WKWebView 可能只派发 click，取消或拖出后仍须拦截。
      const touchClickWithoutDown = ev.detail > 0 && !down && touchCapable();
      if (ev.detail > 0 && !touchClickWithoutDown && down !== e) return;
      fire(e, 'click', { clientX: ev.clientX, clientY: ev.clientY, button: 0, detail: 1 });
    });
    svg[ROUTER_KEY] = r;
    return r;
  }

  function registerHit(clip) {
    const svg = (clip && clip.g && clip.g.ownerSVGElement) || null;
    if (!svg) return null;
    const r = routerOf(svg);
    if (clip.g.style.pointerEvents !== 'none') clip.g.style.pointerEvents = 'none';
    const hit = clip.__hitArea;
    if (hit && hit.getAttribute('pointer-events') !== 'none') hit.setAttribute('pointer-events', 'none');
    const existing = r.byNode.get(clip.g);
    if (existing) return r;
    // 祖先接管整块点击区域，防止装饰子元件拦截点击。
    const isAncestor = (a, b) => { for (let c = b; c; c = c.parent) if (c === a) return true; return false; };
    if (r.list.some((e) => e.clip && e.clip !== clip && isAncestor(e.clip, clip))) return r;
    for (let i = r.list.length - 1; i >= 0; i--) {
      const e = r.list[i];
      if (!e.clip || e.clip.g.isConnected === false || isAncestor(clip, e.clip)) {
        r.remove(i);
      }
    }
    const entry = { clip, content: null, pad: null };
    r.byNode.set(clip.g, entry);
    r.list.push(entry);

    return r;
  }

  function unregisterHit(clip) {
    const svg = (clip && clip.g && clip.g.ownerSVGElement) || null;
    const r = svg && svg[ROUTER_KEY];
    if (!r) return;
    const i = r.list.indexOf(r.byNode.get(clip.g));
    if (i >= 0) r.remove(i);
  }

  window.SfUiHit = Object.freeze({
    placementOf, setupHomeBar, beginHitBatch, endHitBatch, measureHitBox, addHitArea,
    routerOf, registerHit, unregisterHit,
    currentRouter: svg => svg && svg[ROUTER_KEY],
  });
})();
