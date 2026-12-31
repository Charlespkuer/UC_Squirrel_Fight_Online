  function MovieClip(tag, rootDefs, opts) {
    this.tag = tag;
    this.uid = ++clipSeq;            // 实例唯一号（`debug()` 用；跨采样认同一颗实例）
    this.rootDefs = rootDefs;
    this.opts = opts || {};
    this.frames = buildFrames(tag.Sf);
    this.frame = 0;
    this.__shownFrame = -1;
    this.playing = true;
    this.names = new Map();
    this.nodes = new Map();
    // 换帧会重建文本节点；先登记真值，节点出生时就写进去，避免先画一帧作者占位串。
    this.__pendingText = new Map();
    this.g = el('g', { type: 'sprite' });
    this.g.setAttribute('sid', String(tag.id));
    this.__cps = new Map();

    this.__policy = null;
    this.__keepAnim = false;
    this.__playLock = false;
    const reg = this.opts && this.opts.live;
    if (reg) reg.add(this);
  }

  MovieClip.prototype.setStaticPolicy = function (spec) {
    this.__policy = spec ? makePolicy(spec) : null;
    this.__keepAnim = false;
    applyStatic(this, null);
    walkStatic(this);
    return this;
  };

  MovieClip.prototype.setContentHost = function (host) {
    this.__contentHost = host;
    return this;
  };
  // 给具名文本字段登记真值：当前帧已经有这个节点就先写，后续换帧重建时在出生处写。
  // 只对文本字段生效；数字精灵/其它元件遇到同名忽略。
  MovieClip.prototype.setPendingText = function (name, value) {
    const key = String(name || '');
    if (!key) return false;
    this.__pendingText.set(key, value == null ? '' : String(value));
    const node = this.byName(key);
    if (node && node.__textBox) setText(node, value);
    return true;
  };
