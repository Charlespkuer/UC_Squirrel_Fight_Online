  // 按 `g.__textBox` 重新生成 `<text>` 子节点（`setText` 换文案时也走这里）。
  // ⚠ 生成出来的 `<text>` 一律塞进一层没有 transform 的内层 `<g>` 里，并把
  // 「字段框宽度的水平裁剪」挂在那层上 —— Flash 的 EditText 本来就会把超出字段框的字裁掉，
  // 原版素材里的占位串：作者在文本字段里写死的假数据，真值由界面运行时写进去。
  function isPlaceholderRun(tx) {
    const s = String(tx == null ? '' : tx).trim();
    if (s.length < 5) return false;

    if (s === '900000' || s === '999999/999999' || s === '9999/9999') return true;
    if (/^(\d)\1{3,}$/.test(s)) return true;
    const parts = s.split(/[\/\s%×x-]+/).filter(Boolean);
    return parts.length > 0 && parts.every((p) => /^(\d)\1{3,}$/.test(p));
  }
  function drawLines(g) {
    const b = g.__textBox;
    if (!b) return;
    const signature = JSON.stringify([b.lines, b.perRun, b.x, b.anchor, b.base, b.step,
      b.tag && b.tag.tf, b.meta && b.meta.fh, b.box]);
    if (b.renderSignature === signature && b.renderHost && b.renderHost.parentNode === g) return;
    while (g.firstChild) g.removeChild(g.firstChild);
    const host = el('g');
    b.lines.forEach((L, i) => {

      if (isPlaceholderRun(L.tx)) return;
      const t = el('text');
      t.textContent = L.tx == null ? '' : String(L.tx);
      if (L.b) t.setAttribute('font-weight', 'bold');
      t.setAttribute('font-size', L.h || (b.meta && b.meta.fh) || 12);
      t.setAttribute('font-family', fontFamily(L.fd));
      t.setAttribute('fill', L.c || '#000000');
      t.setAttribute('fill-rule', 'nonzero');
      t.setAttribute('style', 'white-space:pre');
      // 文本标签自带的 `tf` 变换必须应用（官方 processText 里 `h.setAttribute("transform", a.tf)`）。
      if (b.tag && b.tag.tf) t.setAttribute('transform', b.tag.tf);
      if (b.perRun) {

        if (L.x !== undefined) t.setAttribute('x', L.x);
        if (L.y !== undefined) t.setAttribute('y', L.y);
      } else {
        if (b.anchor === 'middle' || b.anchor === 'end') t.setAttribute('text-anchor', b.anchor);
        t.setAttribute('x', b.x);

        const lift = digitLift(L.tx, L.fd) * (Number(L.h) || Number((b.meta && b.meta.fh) || 12));
        t.setAttribute('y', Math.round((b.base + i * b.step - lift) * 100) / 100);
      }
      host.appendChild(t);
    });

    if (b.box && g.__defs) {
      if (!g.__clipId) {
        g.__clipId = 'sftxt' + (++cpSeq);
        const cp = el('clipPath', { id: g.__clipId, clipPathUnits: 'userSpaceOnUse' });
        cp.appendChild(el('rect', {
          x: b.box.xmin - 0.5, y: -600,
          width: Math.max(1, b.box.xmax - b.box.xmin + 1), height: 1200,
        }));
        g.__defs.appendChild(cp);
      }
      host.setAttribute('clip-path', 'url(#' + g.__clipId + ')');
    }
    g.appendChild(host);
    b.renderSignature = signature;
    b.renderHost = host;
  }

  function textNode(tag, rootDefs) {
    const g = el('g', { type: 'text' });
    const meta = bundle && bundle.textFields ? bundle.textFields[String(tag.id)] : null;
    const lines = textLines(tag);
    const rs = tag.rs || [];
    const perRun = lines.length > 0 && !!lines[0].run;
    // Flash 的 EditText 语义：html5 导出的 rs.x/rs.y 是字段框左下角而非字形位置，
    // 真正的水平对齐方式与字段框在 textfields.json（SWF 提取）里。
    let box = null, x = 0, anchor = 'start', base = 0, step = 0;
    if (meta && meta.bd) {
      const xmin = meta.bd[0], xmax = meta.bd[1], ymin = meta.bd[2], ymax = meta.bd[3];
      const firstH = lines[0].h || meta.fh || 12;

      const ind = (meta.ind && meta.ind < (xmax - xmin) / 2) ? meta.ind : 0;
      box = { xmin, xmax, ymin, ymax };
      anchor = meta.al === 2 ? 'middle' : meta.al === 1 ? 'end' : 'start';
      x = meta.al === 2 ? (xmin + xmax) / 2
        : meta.al === 1 ? (xmax - (meta.rm || 0))
          : (xmin + (meta.lm || 0) + ind);
      base = ymin + 2 + (meta.lead || 0) + 0.88 * firstH;

      step = 1.15 * firstH + (meta.lead || 0);
    } else if (rs[0]) {
      // 没有字段元数据（textfields.json 缺失）：退回导出里的 rs 坐标（官方那条路）
      x = rs[0].x !== undefined ? rs[0].x : 0;
      base = rs[0].y !== undefined ? rs[0].y : 0;
    }
    g.__textBox = { tag, meta, lines, perRun, box, x, anchor, base, step };
    g.__defs = rootDefs || null;
    drawLines(g);
    return g;
  }
