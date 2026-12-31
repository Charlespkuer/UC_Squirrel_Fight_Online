  /** 把内容缩放 s 后平移到「缩放后包围盒的 mode 点 = 本实例原点」；mode: topleft/center/bottom。
   *  tail 必须从这里拼进 __extra：进文档前 getBBox 量不到，下一帧重算会整段重写 __extra。 */
  // 装备容器包围盒只跟元件号+帧号有关；缓存后战斗每回合重建挂点不必等下一帧，否则会闪一下。
  const bboxCache = new Map();
  MovieClip.prototype.anchorToBBox = function (s, mode, tail, retry) {
    const self = this, sc = (s && s !== 1) ? s : 1, md = mode || 'topleft';
    const after = tail ? ' ' + tail : '';
    /* 实例刚出生还没进文档，getBBox() 量不到，会等下一帧；期间按容器原始坐标画会闪一件装备，
     * 先藏起来。__anchorSeq 防止换符号后旧回调按旧包围盒摆新内容。 */
    const seq = (this.__anchorSeq = (this.__anchorSeq || 0) + 1);
    const cacheKey = this.tag ? String(this.tag.id) + '@' + this.frame : '';
    let b = cacheKey ? bboxCache.get(cacheKey) : null;
    const restore = () => {
      if (seq !== this.__anchorSeq || !this.__anchorHidden || !this.g || !this.g.style) return;
      this.__anchorHidden = false;
      this.g.style.visibility = this.__anchorPrevVisibility || '';
    };
    if (!b) {
      if (!this.__anchorHidden && this.g && this.g.style) {
        this.__anchorHidden = true;
        this.__anchorPrevVisibility = this.g.style.visibility;
        this.g.style.visibility = 'hidden';
      }
      this.g.__extra = '';
      this.applyXform();
      try { b = this.g.getBBox(); } catch (e) { b = null; }
      if (b && b.width && b.height && cacheKey) bboxCache.set(cacheKey, { x: b.x, y: b.y, width: b.width, height: b.height });
    }
    if (!b || (!b.width && !b.height)) {
      /* 子树在同一个同步任务里构建：showFrame() 建完才 placeFrameNode 入文档，出生时 getBBox() 恒 0。
       * 只靠 rAF 在隐藏标签页会被节流/暂停，装备停在未锚点位置；先排 microtask 同拍补锚点。 */
      if (!retry && this.g && this.g.isConnected === false && typeof Promise !== 'undefined') {
        Promise.resolve().then(() => {
          if (self.__anchorSeq !== seq) return;
          try { self.anchorToBBox(sc, md, tail, true); } catch (e) {}
        });
        return;
      }
      if (!retry && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          // 换符号/重锚过就放弃旧回调。
          if (self.__anchorSeq !== seq) return;
          try { self.anchorToBBox(sc, md, tail, true); } catch (e) {}
        });
      } else {
        // 重试也量不到：不要永久藏住。
        restore();
      }
      return;
    }
    const px = md === 'center' ? b.x + b.width / 2 : md === 'bottom' ? b.x + b.width / 2 : b.x;
    const py = md === 'center' ? b.y + b.height / 2 : md === 'bottom' ? b.y + b.height : b.y;
    this.g.__extra = 'translate(' + (-px * sc) + ',' + (-py * sc) + ') scale(' + sc + ')' + after;
    this.applyXform();
    restore();
  };

  /** 建根 <svg>：viewBox 用根舞台（timeline.Ft/Fw/Fh），缩放交给容器。
   *  原版舞台就是裁切框，所以超出舞台的内容照原样裁掉 —— 与 Flash 一致。 */
  function svgRoot(rootHost, viewBox, preserve) {
    const svg = el('svg', {
      viewBox: viewBox,
      // 默认 meet 不 slice：原版舞台边缘就是顶栏/底栏，裁掉会少内容。
      preserveAspectRatio: preserve || 'xMidYMid meet',
      width: '100%', height: '100%',
    });
    rootHost.appendChild(svg);
    return svg;
  }
  /** 屏幕坐标 ↔ SVG 用户坐标。不用 getScreenCTM()：WebKit 209220 的 CTM 不含祖先 CSS transform 的 scale，
   *  而 #ui 用 transform:scale 适配窗口。也不能假设 sx===sy：全面屏下两轴比例可差 30%。
   *  返回 toUser/toClient/content；量不到（隐藏/未布局）返回 null。 */
  function svgScreenMap(svg) {
    if (!svg || !svg.getBoundingClientRect || !svg.viewBox) return null;
    let box;
    try { box = svg.getBoundingClientRect(); } catch (e) { return null; }
    const vb = svg.viewBox.baseVal;
    if (!box || !(box.width > 0) || !(box.height > 0) || !vb || !(vb.width > 0) || !(vb.height > 0)) return null;
    /* 要的是 CSS 布局尺寸（不含 #ui transform）；优先 computed style：
     * 个别 WKWebView 的 clientWidth/Height 会退回 viewBox 或 0。 */
    let cw = 0, ch = 0;
    try {
      if (typeof getComputedStyle === 'function') {
        const cs = getComputedStyle(svg);
        cw = parseFloat(cs && cs.width) || 0;
        ch = parseFloat(cs && cs.height) || 0;
      }
    } catch (e) { /* 无样式环境（单测）走兜底 */ }
    if (!(cw > 0) || !(ch > 0)) { cw = Number(svg.clientWidth) || 0; ch = Number(svg.clientHeight) || 0; }
    if (!(cw > 0) || !(ch > 0)) { cw = box.width; ch = box.height; }
    if (!(cw > 0) || !(ch > 0)) return null;
    const kx = box.width / cw, ky = box.height / ch;
    const par = String(svg.getAttribute('preserveAspectRatio') || 'xMidYMid meet');
    const ax = /xMin/.test(par) ? 0 : /xMax/.test(par) ? 1 : 0.5;
    const ay = /YMin/.test(par) ? 0 : /YMax/.test(par) ? 1 : 0.5;
    let offX = 0, offY = 0, mx, my;
    if (/\bnone\b/.test(par)) {
      mx = cw / vb.width; my = ch / vb.height;
    } else {
      const s = /\bslice\b/.test(par)
        ? Math.max(cw / vb.width, ch / vb.height)
        : Math.min(cw / vb.width, ch / vb.height);
      const cwScaled = vb.width * s, chScaled = vb.height * s;
      offX = (cw - cwScaled) * ax;
      offY = (ch - chScaled) * ay;
      mx = my = s;
    }
    const scaleX = mx * kx, scaleY = my * ky;
    const x0 = box.left + offX * kx - vb.x * scaleX;
    const y0 = box.top + offY * ky - vb.y * scaleY;
    return {
      svg: svg, box: box, viewBox: { x: vb.x, y: vb.y, width: vb.width, height: vb.height },
      scaleX: scaleX, scaleY: scaleY, x0: x0, y0: y0,
      /* viewBox 内容在**设计单位**里的矩形（相对 svg 元素左上角）。 */
      content: { x: offX, y: offY, width: vb.width * mx, height: vb.height * my },
      toUser: (sx, sy) => ({ x: (sx - x0) / scaleX, y: (sy - y0) / scaleY }),
      toClient: (ux, uy) => ({ x: x0 + ux * scaleX, y: y0 + uy * scaleY }),
    };
  }
