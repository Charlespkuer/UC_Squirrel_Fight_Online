  /** 字号=1 时估算宽度：中文/全角 1em，ASCII 默认 0.56em（SimHei 实测约 0.5em，留余量）；
   *  spacing 为每字字距。只用于 fitTextWidth 兜底，真实宽度仍以浏览器字体为准。 */
  function estimateTextWidth(text, opts) {
    const o = opts || {};
    const ascii = Number.isFinite(Number(o.ascii)) ? Number(o.ascii) : 0.56;
    const spacing = Number.isFinite(Number(o.spacing)) ? Number(o.spacing) : 0;
    const em = Number.isFinite(Number(o.em)) ? Number(o.em) : 1;
    let units = 0, chars = 0;
    for (const ch of String(text == null ? '' : text)) {
      units += /^[\x20-\x7e]$/.test(ch) ? ascii : 1;
      chars++;
    }
    return units * em + chars * spacing;
  }
  /** 放不下时只缩字号（不裁字、不横向压扁）；战场 name1 只有 82.1 宽，7 个汉字就放不下。
   *  opts: ascii / spacing / min / width；返回最终字号（没缩就是原字号）。 */
  function fitTextWidth(node, opts) {
    if (!node || !node.__textBox) return 0;
    const b = node.__textBox;
    const meta = b.meta || {};
    const host = node.g || node;
    const list = host && host.querySelectorAll ? [...host.querySelectorAll('text')] : [];
    if (!list.length) return 0;
    const measured = Number(list[0].getAttribute('font-size')) || (b.lines[0] && b.lines[0].h) || meta.fh || 12;
    /* 同一节点可能每秒重刷（主界面昵称）：以第一次见到的字号为基准，避免越缩越小；
     * setText 重建文本时字号回到素材值。 */
    const KEY = '__sfFitBase';
    if (!(b[KEY] > 0)) b[KEY] = measured;
    const base = b[KEY];
    const W = Number(opts && opts.width) || (b.box ? (b.box.xmax - b.box.xmin - (meta.lm || 0) - (meta.rm || 0)) : 0);
    if (!(W > 0)) return base;
    const spacing = Number.isFinite(Number(opts && opts.spacing)) ? Number(opts.spacing) : 0;
    const min = Number.isFinite(Number(opts && opts.min)) ? Number(opts.min) : 6;
    let widest = 0, widestUnits = 0, widestChars = 0;
    for (const el of list) {
      const text = String(el.textContent == null ? '' : el.textContent);
      const units = estimateTextWidth(text, { ascii: opts && opts.ascii, em: 1 });
      const chars = [...text].length;
      const w = units * base + chars * spacing;
      if (w > widest) { widest = w; widestUnits = units; widestChars = chars; }
    }
    if (!(widest > W + 0.01) || !(widestUnits > 0)) return base;
    const avail = W - widestChars * spacing;
    const size = Math.max(min, Math.floor((avail / widestUnits) * 10) / 10);
    for (const el of list) el.setAttribute('font-size', String(size));
    return size;
  }
  /** 按指定字号重排多行文本：只改 <text> 字号不动行距，第二行会压到下一个字段。
   *  与 textNode 同一套公式：首行基线 = 框顶 + 2 + leading + 0.88×字号，行距 = 1.15×字号 + leading。 */
  function layoutText(node, opts) {
    if (!node || !node.__textBox) return 0;
    const b = node.__textBox;
    const meta = b.meta || {};
    const natural = (b.lines[0] && b.lines[0].h) || meta.fh || 12;
    const size = Math.max(4, Number(opts && opts.size) || natural);
    b.lines = b.lines.map((L) => Object.assign({}, L, { h: size }));
    if (meta.bd) {
      b.base = meta.bd[2] + 2 + (meta.lead || 0) + 0.88 * size;
      b.step = 1.15 * size + (meta.lead || 0);
    }
    b.renderSignature = null;
    drawLines(node);
    return size;
  }
