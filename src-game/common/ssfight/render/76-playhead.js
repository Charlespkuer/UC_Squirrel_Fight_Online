  MovieClip.prototype.tagFor = function (id) {
    if (!bundle) return null;
    return bundle.hash.get(String(id)) || null;
  };
  MovieClip.prototype.byName = function (name) { return this.names.get(name) || null; };
  MovieClip.prototype.byNameDeep = function (name) {
    let hit = this.names.get(name);
    if (hit) return hit;
    for (const v of this.names.values()) {
      if (v instanceof MovieClip) { hit = v.byNameDeep(name); if (hit) return hit; }
    }
    return null;
  };
  MovieClip.prototype.gotoAndStop = function (n) {
    const i = Math.max(0, Math.min(this.frames.length - 1, (n | 0) - 1));
    this.frame = i; this.playing = false; this.showFrame(); return this;
  };
  MovieClip.prototype.gotoAndPlay = function (n) {
    const i = Math.max(0, Math.min(this.frames.length - 1, (n | 0) - 1));
    this.frame = i; this.playing = true; this.showFrame(); return this;
  };
  MovieClip.prototype.play = function () { this.playing = true; return this; };
  MovieClip.prototype.stop = function () { this.playing = false; return this; };
  /** 钉在某一帧（1-based），节拍不再推进它；装备持有者用。 */
  MovieClip.prototype.pinFrame = function (n) {
    const idx = Math.max(0, Math.min(this.frames.length - 1, (n || 1) - 1));
    this.__pinFrame = idx;
    if (this.frame !== idx) { this.frame = idx; try { this.showFrame(); } catch (e) {} }
    return this;
  };
  MovieClip.prototype.frameCount = function () { return this.frames.length; };
  /* 原版矩阵 ma 由父级换帧时写入，直接写 transform 会被下一帧冲掉。分开存：
   * __baseMa = 原版矩阵，__extra = 复刻附加段，合成 matrix(base) <extra>。 */
  MovieClip.prototype.setExtraTransform = function (t) {
    this.g.__extra = t || '';
    this.applyXform();
    return this;
  };
  function updateAttribute(node, name, value) {
    const next = value == null || value === '' ? null : String(value);
    if (node.getAttribute(name) === next) return;
    if (next === null) node.removeAttribute(name);
    else node.setAttribute(name, next);
  }
  function applyNodeXform(node) {
    const t = ((node.__baseMa ? 'matrix(' + node.__baseMa + ')' : '') + ' ' + (node.__extra || '') + ' ' + (node.__nudge || '')).trim();
    updateAttribute(node, 'transform', t);
  }
