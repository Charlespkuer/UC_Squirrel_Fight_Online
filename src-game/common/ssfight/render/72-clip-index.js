  MovieClip.prototype.getContentHost = function () {
    const host = this.__contentHost;
    return host && host.parentNode === this.g ? host : this.g;
  };
  MovieClip.prototype.placeFrameNode = function (node) {
    const host = this.getContentHost();
    // Runtime attachments occupy higher depths than the timeline card/background.
    const attached = (this.__attached || []).find((c) => c.g.parentNode === host);
    host.insertBefore(node, attached ? attached.g : null);
  };
  // 蒙版 clipPath 挂在本实例 <g> 内，id 唯一、作用域只在本实例。
  MovieClip.prototype.clipHost = function () {
    if (!this.__clipHost) {
      this.__clipHost = el('defs');
      this.__clipHost.setAttribute('type', 'clip');
      this.g.insertBefore(this.__clipHost, this.g.firstChild);
    }
    return this.__clipHost;
  };
  /** 取/建该蒙版深度的 clipPath，返回它的 id。几何只在「元件 id 或矩阵变了」时重建。 */
  MovieClip.prototype.clipFor = function (m) {
    let cp = this.__cps.get(m.d);
    if (!cp) {
      cp = { id: 'sfc' + (++cpSeq), el: el('clipPath'), sig: null };
      cp.el.setAttribute('id', cp.id);
      cp.el.setAttribute('clipPathUnits', 'userSpaceOnUse');
      this.clipHost().appendChild(cp.el);
      this.__cps.set(m.d, cp);
    }
    const sig = String(m.p.id) + '|' + (m.p.ma || '');
    if (cp.sig !== sig) {
      cp.sig = sig;
      while (cp.el.firstChild) cp.el.removeChild(cp.el.firstChild);
      const child = this.tagFor(m.p.id);
      /* 只有形状能当蒙版；路径必须直接放进 <clipPath>，包一层 <g>（shapeNode 产物）会被整组忽略，
       * 被裁的兄弟整块消失（体力/经验条填充）。tp39 精灵当蒙版时退回不裁。 */
      if (child && child.tp === 2) {
        for (const seg of child.pt || []) {
          const path = el('path', { d: seg.da });
          if (m.p.ma) path.setAttribute('transform', 'matrix(' + m.p.ma + ')');
          cp.el.appendChild(path);
        }
      } else {
        cp.sig = null;
        return null;
      }
    }
    return cp.id;
  };
