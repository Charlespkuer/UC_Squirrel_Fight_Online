  MovieClip.prototype.applyXform = function () { applyNodeXform(this.g); };
  MovieClip.prototype.setDepthExtra = function (depth, extra) {
    const v = this.nodes.get(depth);
    if (!v) return false;
    v.node.__extra = extra || '';
    applyNodeXform(v.node);
    return true;
  };
  /** 原版穿装备 = 挂点.attachMovie(容器).gotoAndStop(frame)；挂点是空壳（如 5120 第 1 帧 0 放置），
   *  所以直接换时间轴再 gotoAndStop，帧差分/节点复用照旧生效。 */
  MovieClip.prototype.setSymbol = function (symbolId, frame, scale, anchorBBox, tail) {
    const tag = this.tagFor(symbolId);
    if (!tag || tag.tp !== 39) return false;
    if (String(this.tag.id) !== String(symbolId)) {
      this.detachAll();
      /* 旧子树先注销，否则它们会留在播放注册表里空转 */
      for (const v of this.nodes.values()) if (v.clip) unregisterDeep(v.clip);
      this.nodes.clear();
      this.names.clear();
      const content = this.getContentHost();
      for (const c of [...content.childNodes]) if (c !== this.__clipHost) content.removeChild(c);
      this.tag = tag;
      this.g.setAttribute('sid', String(tag.id));
      this.frames = buildFrames(tag.Sf);
      this.__shownFrame = -1;
    }
    this.gotoAndStop(frame || 1);
    const s = (scale && scale !== 1) ? scale : 1;
    /* `tail`（画稿自身偏移）必须在 anchorToBBox **里面**拼，不能在调用方 append —— 见那边的注释 */
    if (anchorBBox) this.anchorToBBox(s, anchorBBox === true ? 'topleft' : anchorBBox, tail);
    else this.setExtraTransform(('scale(' + s + ')' + (tail ? ' ' + tail : '')).trim());
    // 换了时间轴 = 元件号变了，白名单要按新元件号重判一次。
    this.__keepAnim = false;
    applyStatic(this, null);
    return true;
  };
  /** 原版 chooseEquipLoader 把容器直接 attachMovie 到 myself 上（不是挂点空壳），坐标用自身画稿。
   *  手动挂的子节点不进 nodes 表，换帧清扫不会动它。 */
  MovieClip.prototype.attachChild = function (symbolId, frame, name) {
    const tag = this.tagFor(symbolId);
    if (!tag || tag.tp !== 39) return null;
    const clip = new MovieClip(tag, this.rootDefs, this.opts);
    clip.parent = this;
    clip.__policy = this.__policy;
    clip.__keepAnim = this.__keepAnim;
    clip.gotoAndStop(frame || 1);
    applyStatic(clip, name);
    clip.g.setAttribute('type', 'attached');
    if (name) clip.g.setAttribute('attach-name', name);
    this.getContentHost().appendChild(clip.g);
    if (!this.__attached) this.__attached = [];
    this.__attached.push(clip);
    return clip;
  };
  /** 接管这一颗自己播：__playLock 期间静态策略不再冻它；holdAnim(false) 交回。 */
  MovieClip.prototype.holdAnim = function (on) { this.__playLock = on !== false; return this; };
  MovieClip.prototype.destroy = function () {
    const parent = this.parent;
    if (!parent || !Array.isArray(parent.__attached)) return;
    const at = parent.__attached.indexOf(this);
    if (at < 0) return;
    parent.__attached.splice(at, 1);
    unregisterDeep(this);
    if (this.g.parentNode) this.g.parentNode.removeChild(this.g);
    this.parent = null;
  };

  MovieClip.prototype.detachAll = function () {
    for (const c of this.__attached || []) {
      unregisterDeep(c);
      if (c.g.parentNode) c.g.parentNode.removeChild(c.g);
    }
    this.__attached = [];
    for (const img of this.__images || []) if (img.parentNode) img.parentNode.removeChild(img);
    this.__images = [];
  };
  // 自绘头像也使用原版图形元件，跟随 detachAll 清理。
  MovieClip.prototype.attachFramedImage = function (symbolId, href, box) {
    const tag = this.tagFor(symbolId);
    if (!tag || tag.tp !== 2 || !href) return null;
    const frame = shapeNode(this.rootDefs, tag);
    const img = el('image', box);
    img.setAttribute('href', href);
    img.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', href);
    frame.appendChild(img);
    this.getContentHost().appendChild(frame);
    if (!this.__images) this.__images = [];
    this.__images.push(frame);
    return frame;
  };
