  // 没有 SWF 库导出的联机自建道具：用背包同一张 SVG 补进战利品格（走这条路的
  // `loot-icons.json` 条目只有 `svg`）。尺寸取格子的实际 bbox，避免不同战果页的格子缩放不一。
  MovieClip.prototype.attachImage = function (href, opts) {
    const src = String(href || '');
    if (!src) return null;
    const host = this.getContentHost();
    if (!host) return null;
    let b = null;
    try { b = this.g.getBBox(); } catch (_) { b = null; }
    if (!b || !(b.width > 0) || !(b.height > 0)) return null;
    const pad = Math.max(0, Math.min(0.3, Number(opts && opts.pad) || 0)) * Math.min(b.width, b.height);
    const img = el('image', {
      x: b.x + pad, y: b.y + pad,
      width: Math.max(1, b.width - pad * 2), height: Math.max(1, b.height - pad * 2),
      preserveAspectRatio: 'xMidYMid meet', class: 'sf-loot-svg',
    });
    img.setAttribute('href', src);
    img.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', src);
    host.appendChild(img);
    if (!this.__images) this.__images = [];
    this.__images.push(img);
    return img;
  };
