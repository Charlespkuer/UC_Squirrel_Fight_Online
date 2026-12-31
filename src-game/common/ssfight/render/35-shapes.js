  function shapeNode(rootDefs, tag) {
    const g = el('g', { type: 'shape' });
    for (const seg of tag.pt || []) {
      // Flash segments without a fill style are not painted; SVG defaults to black.
      const path = el('path', { d: seg.da, fill: 'none' });
      if (seg.fi !== undefined) {
        const f = (tag.Fs || [])[seg.fi];
        if (f) {
          if (f.tp === 1) {
            path.setAttribute('fill', f.c || '#000000');
            if (f['fill-opacity'] !== undefined) path.setAttribute('fill-opacity', f['fill-opacity']);
          } else {
            const collapsed = collapsedGradient(f);
            if (collapsed) {
              path.setAttribute('fill', collapsed.color);
              if (collapsed.opacity !== 1) path.setAttribute('fill-opacity', collapsed.opacity);
            } else {
              const id = 'f' + tag.id + ':' + seg.fi;
              const solid = solidOfGradient(f);
              if (solid) {
                const fb = el('path', { d: seg.da, fill: solid });
                if (f['fill-opacity'] !== undefined) fb.setAttribute('fill-opacity', f['fill-opacity']);
                g.appendChild(fb);
              }
              if (!hasDef(rootDefs, id)) {
                addDef(rootDefs, id, f.tp === 3
                  ? gradientNode(3, f, id)
                  : f.tp === 2 ? gradientNode(2, f, id) : patternNode(f, id));
              }
              path.setAttribute('fill', 'url(#' + id + ')');
            }
          }
        }
      }
      if (seg.ln !== undefined) {
        const l = (tag.Ls || [])[seg.ln];
        if (l) {
          for (const k in l) if (typeof l[k] !== 'object') path.setAttribute(k, l[k]);
          if (l.fi) {
            const solid = collapsedGradient(l.fi);
            const id = 'l' + tag.id + ':' + seg.ln;
            if (solid) {
              path.setAttribute('stroke', solid.color);
              if (solid.opacity !== 1) path.setAttribute('stroke-opacity', solid.opacity);
            } else {
              if (!hasDef(rootDefs, id)) {
                addDef(rootDefs, id, l.fi.tp === 3 ? gradientNode(3, l.fi, id) : gradientNode(2, l.fi, id));
              }
              path.setAttribute('stroke', 'url(#' + id + ')');
            }
          }
          // 只有这段本来没有填充时才写 fill:none；无条件写会抹掉"既有填充又有描边"段落的填充。
          if (seg.fi === undefined || !(tag.Fs || [])[seg.fi]) path.setAttribute('fill', 'none');
        }
      }
      g.appendChild(path);
    }
    return g;
  }

  /* SVG <text> 不把 \r/\n 当断行（white-space:pre 也不断）：按 rs 坐标逐字定位，或按 CR/LF 拆行。
   * 行距 = 1.15 × 字号 + lead；不要把行平均摊进字段框高度，否则行距翻倍、末行压到按钮。
   * HTML 文本字段（tt=='html'，rs 带 fs、无 x/y）一个 rs 一行。 */
  const FONT_MAP = { 2030: 'SimHei', 3146: 'Microsoft YaHei' };
  function fontFamily(fd) {
    const s = String(fd == null ? '' : fd);
    const base = /^\d+$/.test(s) ? (FONT_MAP[s] || ('ft' + s)) : (s || 'sans-serif');
    return `'${base}', 'Microsoft YaHei', 'PingFang SC', sans-serif`;
  }
  function textLines(tag) {
    const rs = tag.rs || [];
    if (!rs.length) return [{ tx: '', h: null }];
    const xs = new Set(rs.map((r) => Number(r.x || 0)));
    const perRun = rs.length > 1 && xs.size > 1;          // 每个 rs 自带坐标 = 逐字定位
    if (perRun) {
      return rs.map((r) => ({ tx: r.tx, h: r.h || r.fs, c: r.c, b: r.b, fd: r.fd, x: r.x, y: r.y, run: true }));
    }
    const out = [];
    for (const r of rs) {
      for (const tx of String(r.tx == null ? '' : r.tx).split(/\r\n|\r|\n/)) {
        out.push({ tx, h: r.h || r.fs, c: r.c, b: r.b, fd: r.fd });
      }
    }
    return out.length ? out : [{ tx: '', h: null }];
  }
  // setText(..., { wrap:true }) 时按字段框宽度折行（SVG <text> 不会自动折行）：
  // 优先 canvas 实测宽度，量不到时按全角 1em / ASCII 0.56em 估算。
  const NO_LINE_START = /[，。！？；：、）》】”’…·]/;
  let measureCanvas = null;
  let measureCanvasTried = false;
  function measureContext() {
    if (measureCanvasTried) return measureCanvas;
    measureCanvasTried = true;
    try {
      if (typeof document === 'undefined' || !document.createElement) return null;
      const c = document.createElement('canvas');
      measureCanvas = c && c.getContext ? c.getContext('2d') : null;
    } catch (e) { measureCanvas = null; }
    return measureCanvas;
  }
  function charWidth(ch, em) {
    if (ch === ' ') return em * 0.34;
    return /[\x20-\x7e]/.test(ch) ? em * 0.56 : em;
  }
  function measureTextWidth(text, em, fd) {
    const ctx = measureContext();
    if (ctx) {
      try {
        ctx.font = em + 'px ' + fontFamily(fd);
        const w = ctx.measureText(String(text)).width;
        if (w > 0) return w;
      } catch (e) { /* 退回估算 */ }
    }
    let w = 0;
    for (const ch of String(text)) w += charWidth(ch, em);
    return w;
  }
  /* 安卓 WebView 的数字墨高比 Windows 字体矮（≈0.725em vs 0.775em），按基线画会显得挂低。
   * 只对纯数字短串按当前字体实测墨高抬升 ≤0.05em；中文/混排墨高跨平台一致，不碰。 */
  const DIGIT_REF_ASCENT = 0.775;
  const digitAscentCache = new Map();
  function digitAscent(fd) {
    const key = String(fd == null ? '' : fd);
    if (digitAscentCache.has(key)) return digitAscentCache.get(key);
    let ratio = DIGIT_REF_ASCENT;
    const ctx = measureContext();
    if (ctx) {
      try {
        ctx.font = '100px ' + fontFamily(fd);
        const m = ctx.measureText('0123456789');
        const asc = Number(m && m.actualBoundingBoxAscent);
        if (asc > 0) ratio = Math.min(0.9, Math.max(0.6, asc / 100));
      } catch (e) { /* 量不到就按参考字体处理，差量为 0 */ }
    }
    digitAscentCache.set(key, ratio);
    return ratio;
  }
  function digitLift(text, fd) {
    if (!/^\d{1,4}$/.test(String(text == null ? '' : text).trim())) return 0;
    return Math.max(0, Math.min(0.05, DIGIT_REF_ASCENT - digitAscent(fd)));
  }
  /** 折行单元：ASCII 数字/单词成组，中文标点粘在前一单元后（不让行首出现标点）。 */
  function wrapTokens(text) {
    const tokens = [];
    let ascii = '';
    const flush = () => { if (ascii) { tokens.push(ascii); ascii = ''; } };
    for (const ch of String(text)) {
      if (/[A-Za-z0-9.%+\-]/.test(ch)) { ascii += ch; continue; }
      flush();
      if (NO_LINE_START.test(ch) && tokens.length) tokens[tokens.length - 1] += ch;
      else tokens.push(ch);
    }
    flush();
    return tokens;
  }
  function wrapParagraph(text, maxWidth, em, fd) {
    const tokens = wrapTokens(text);
    const lines = [];
    let line = '';
    for (const token of tokens) {
      if (!line) { line = token; continue; }
      if (measureTextWidth(line + token, em, fd) <= maxWidth) { line += token; continue; }
      lines.push(line);
      line = token;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }
  function wrapText(node, str) {
    const b = node && node.__textBox;
    const meta = b && b.meta;
    const text = String(str == null ? '' : str);
    if (!b || b.perRun || !meta || !meta.bd) return text;
    const width = Math.max(24, (meta.bd[1] - meta.bd[0]) - (meta.lm || 0) - (meta.rm || 0) - 1);
    const em = (b.lines[0] && b.lines[0].h) || meta.fh || 12;
    return text.split(/\r\n|\r|\n/)
      .flatMap((p) => (p ? wrapParagraph(p, width, em, meta.fd) : ['']))
      .join('\n');
  }
