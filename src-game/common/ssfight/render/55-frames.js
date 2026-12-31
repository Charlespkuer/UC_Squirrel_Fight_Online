  /* 帧构建：维护 深度→放置 表，tp:1 快照，remove 删深度；放置没给 ma 时沿用上次矩阵。
   * rp 只在该放置真正出现的帧段有效；跨帧携带必须剥掉，否则子实例每帧重建、播放头归 0。
   * 帧推进时同深度同 id 的显式 rp 是真重置（重播局部动作），必须保留。 */
  function buildFrames(Sf) {
    const frames = [];
    let cur = new Map();          // 当前存活：depth → 合并后的放置
    let seg = new Set();          // 本帧段里真正出现放置标签的深度
    const snap = () => {
      const f = new Map();
      for (const [d, p] of cur) {
        const c = Object.assign({}, p);
        if (seg.has(d)) c.placedHere = true;
        else { delete c.rp; delete c.placedHere; }
        f.set(d, c);
      }
      // 帧内容建树后不再变：缓存排序深度/蒙版/具名放置，避免 showFrame 每拍重算（战斗 100+ 实例）。
      const depths = [...f.keys()].sort((a, b) => a - b);
      const masks = [];
      for (const d of depths) {
        const q = f.get(d);
        if (q && q.cD !== undefined) masks.push({ d: d, cD: q.cD, p: q });
      }
      f.__depths = depths;
      f.__masks = masks;
      f.__maskDepths = new Set(masks.map((m) => m.d));
      f.__hasNames = depths.some((d) => { const q = f.get(d); return !!(q && q.na); });
      frames.push(f);
      seg = new Set();
    };
    for (const p of Sf || []) {
      if (p.tp === 1) { snap(); continue; }
      if (p.remove) { cur.delete(p.d); seg.delete(p.d); continue; }
      if (p.id === undefined) continue;
      const prev = cur.get(p.d);
      const merged = Object.assign({}, prev || {}, p);
      // 导出用 opacity 表示显式 ColorTransform；RGB 恒等时省略 cx，显式重置时不能留下上一帧灰化。
      if (p.opacity !== undefined && p.cx === undefined) delete merged.cx;
      if (p.ma === undefined && prev && prev.ma !== undefined) merged.ma = prev.ma;
      if (p.rp === undefined) delete merged.rp;
      delete merged.placedHere;
      cur.set(p.d, merged);
      seg.add(p.d);
    }
    if (!frames.length) snap();
    return frames;
  }

  /* 播放注册表按视图分开（opts.live）：叠加子页时共用注册表会 clear 掉底层动画，关子页 destroy 后也回不来。
   * 每个视图一份，节拍器遍历所有活视图。 */
  const views = new Set();       // 活着的视图（每个视图一棵实例树，key 是它自己的 <svg>）
  let ticker = 0, tickCount = 0;
  /* 失焦暂停：macOS 切 App 时 window 会 blur 而 document.hidden 仍 false；只认真的收到过 blur，
   * 不拿 hasFocus() 当初始值（部分 WebView 一开始就 false，动画会永远不动）。 */
  let pageBlurred = false;
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('blur', () => { pageBlurred = true; });
    window.addEventListener('focus', () => { pageBlurred = false; });
  }
  let clipSeq = 0;               // 实例自增号（`debug()` 跨采样认实例用）
  let cpSeq = 0;                 // clipPath 的全局唯一 id 计数（蒙版用）

  function regOf(clip) { return clip && clip.opts && clip.opts.live; }
  function unregisterDeep(clip) {
    const reg = regOf(clip);
    if (reg) reg.delete(clip);
    for (const v of clip.nodes.values()) if (v.clip) unregisterDeep(v.clip);
    for (const c of clip.__attached || []) unregisterDeep(c);
  }
  /** display:none / visibility:hidden 都算看不见；取不到样式按可见处理，绝不冻住整页。 */
  function rootVisible(root) {
    try {
      if (!root) return false;
      if (root.style && root.style.display === 'none') return false;
      if (typeof getComputedStyle === 'function') {
        const cs = getComputedStyle(root);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
      }
    } catch (e) { /* 取不到样式就当可见，绝不因此冻住整页 */ }
    return true;
  }
