  MovieClip.prototype.showFrame = function () {
    // 里不会重建显示列表；这里同样什么都不用做 —— 文本、装备、额外变换各有自己的入口，
    if (this.__shownFrame === this.frame) return this;
    const frame = this.frames[this.frame] || new Map();

    if (frame.__hasNames || this.names.size) this.names.clear();
    const depths = frame.__depths || (frame.__depths = [...frame.keys()].sort((a, b) => a - b));

    let keepOrder = depths.length === this.nodes.size;
    const ordered = [];
    if (keepOrder) {
      for (const d of depths) {
        const p = frame.get(d), old = this.nodes.get(d);
        if (!old || old.id !== String(p.id) || (p.rp && p.placedHere)) { keepOrder = false; break; }
        ordered.push(old.wrap || old.node);
      }
    }
    if (keepOrder) {
      const host = this.getContentHost(), nodes = new Set(ordered);
      const attached = new Set((this.__attached || []).map(c => c.g));
      let at = 0, pastAttachment = false;
      for (const node of host.childNodes) {
        if (attached.has(node)) pastAttachment = true;
        if (nodes.has(node) && (pastAttachment || node !== ordered[at++])) { keepOrder = false; break; }
      }
      if (at !== ordered.length) keepOrder = false;
    }

    const masks = frame.__masks || (frame.__masks = (() => {
      const out = [];
      for (const d of depths) {
        const q = frame.get(d);
        if (q && q.cD !== undefined) out.push({ d: d, cD: q.cD, p: q });
      }
      return out;
    })());
    const maskDepths = frame.__maskDepths || (frame.__maskDepths = new Set(masks.map((m) => m.d)));
    const isMaskDepth = (d) => maskDepths.has(d);
    const maskOf = (d) => { for (const m of masks) if (d > m.d && d <= m.cD) return m; return null; };
    const next = new Map();
    for (const d of depths) {
      const p = frame.get(d);
      const prev = this.nodes.get(d);
      // 实例复用（动画的关键）：同深度、同元件 → 保留原实例，只更新变换，
      // 唯一的例外：帧推进后，该深度有一条"这一帧段里真正出现"的 rp 放置 ——
      const replace = !!(p.rp && p.placedHere);
      if (prev && prev.id === String(p.id) && !replace) {
        prev.node.__baseMa = p.ma || null;
        applyNodeXform(prev.node);
        updateAttribute(prev.node, 'opacity', p.opacity);
        applyCx(prev.node, cxOf(p), this.rootDefs, this.tag.id, d);
        // 蒙版可以在后续帧出现、撤销或改变覆盖深度，不能只更新已有 wrapper。
        updateAttribute(prev.node, 'clip-depth', p.cD);
        const oldTarget = prev.wrap || prev.node;
        const mReuse = maskOf(d);
        const cpId = mReuse && this.clipFor(mReuse);
        if (cpId) {
          if (!prev.wrap) {
            prev.wrap = el('g');
            if (prev.node.parentNode) prev.node.parentNode.insertBefore(prev.wrap, prev.node);
            prev.wrap.appendChild(prev.node);
          }
          updateAttribute(prev.wrap, 'clip-from', mReuse.d);
          updateAttribute(prev.wrap, 'clip-path', 'url(#' + cpId + ')');
        } else if (prev.wrap) {
          const wrap = prev.wrap;
          if (wrap.parentNode) wrap.parentNode.insertBefore(prev.node, wrap);
          else wrap.removeChild(prev.node);
          if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
          prev.wrap = null;
        }
        const target = prev.wrap || prev.node;
        const isMask = isMaskDepth(d);
        if (prev.isMask && oldTarget !== target) updateAttribute(oldTarget, 'visibility', null);
        if (isMask) updateAttribute(target, 'visibility', 'hidden');
        else if (prev.isMask) updateAttribute(target, 'visibility', null);
        prev.isMask = isMask;
        if (p.na) this.names.set(p.na, prev.clip || prev.node);
        if (!keepOrder) this.placeFrameNode(prev.wrap || prev.node);
        next.set(d, prev);
        continue;
      }

      if (prev) {
        if (prev.clip) unregisterDeep(prev.clip);
        // ⚠ 必须按自己的实际父节点摘，不能只认 `this.g`：`popWrap()` 会把可见内容
        const oldHost = prev.wrap || prev.node;
        if (oldHost.parentNode) oldHost.parentNode.removeChild(oldHost);
      }
      const child = this.tagFor(p.id);
      if (!child) continue;
      let node, clip;
      if (child.tp === 39) {
        clip = new MovieClip(child, this.rootDefs, this.opts);
        clip.parent = this;

        clip.__policy = this.__policy;
        clip.__keepAnim = this.__keepAnim;
        clip.showFrame();
        applyStatic(clip, p.na);
        node = clip.g;
        node.__clip = clip;
      } else if (child.tp === 11) {
        node = textNode(child, this.rootDefs);
        if (p.na && this.__pendingText.has(p.na)) setText(node, this.__pendingText.get(p.na));
      } else {
        node = shapeNode(this.rootDefs, child);
      }
      node.setAttribute('depth', d);
      node.__baseMa = p.ma || null;
      applyNodeXform(node);
      if (p.opacity !== undefined) node.setAttribute('opacity', p.opacity);
      applyCx(node, cxOf(p), this.rootDefs, this.tag.id, d);
      if (p.cD !== undefined) node.setAttribute('clip-depth', p.cD);
      if (p.na) this.names.set(p.na, clip || node);

      let wrap = null;
      const m = maskOf(d);
      if (m) {
        const cpId = this.clipFor(m);
        if (cpId) {
          wrap = el('g');
          wrap.setAttribute('clip-from', String(m.d));
          wrap.setAttribute('clip-path', 'url(#' + cpId + ')');
          wrap.appendChild(node);
        }
      }
      const target = wrap || node;
      if (isMaskDepth(d)) target.setAttribute('visibility', 'hidden');
      this.placeFrameNode(target);
      // 新实例回调必须在节点进文档后执行。
      if (clip && this.opts && typeof this.opts.onClip === 'function') {
        try { this.opts.onClip(clip); } catch (e) {}
      }
      next.set(d, { id: String(p.id), node, clip, wrap, isMask: isMaskDepth(d), na: p.na || null });
    }
    // 新帧里不存在的深度：移除（并注销子树）
    // ⚠ 与上面"替换"那一支同理：按自己的实际父节点摘。`popWrap()` 的 `<g class="uc-pop">`
    for (const [d, old] of this.nodes) {
      if (next.has(d)) continue;
      if (old.clip) unregisterDeep(old.clip);
      const host = old.wrap || old.node;
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    this.nodes = next;
    this.__shownFrame = this.frame;
    // 页面可选的帧后处理；素材自身的深度和蒙版由上面的显示列表维护。
    // 回调异常不能中断整棵动画树。
    if (typeof this.__frameFix === 'function') {
      try { this.__frameFix(this); } catch (e) {}
    }
    const selfCfg = this.g && this.g.__bakeCx ? this.g.__bakeCfg : null;
    if (selfCfg) rebakeCfg(selfCfg);
    if (this.__bakeParents && this.__bakeParents.length) {
      // 自己的 cfg 也可能登记在 __bakeParents 里，别再烘第二遍。
      for (const cfg of this.__bakeParents.slice()) if (cfg !== selfCfg) rebakeCfg(cfg);
    }
    return this;
  };
