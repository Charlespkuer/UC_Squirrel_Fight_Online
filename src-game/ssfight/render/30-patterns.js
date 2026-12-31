  function gradientNode(kind, spec, id) {
    const g = el(kind === 3 ? 'radialGradient' : 'linearGradient', { id });
    spec = bakeGradientTransform(kind, spec);
    for (const k in spec) {
      if (k === 'sp' || k === 'tp' || k === 'image') continue;
      if (typeof spec[k] === 'object') continue;
      g.setAttribute(k, spec[k]);
    }
    for (const s of spec.sp || []) {
      const st = el('stop');
      for (const k in s) if (typeof s[k] !== 'object') st.setAttribute(k, s[k]);
      g.appendChild(st);
    }
    return g;
  }

  function patternNode(spec, id) {
    const p = el('pattern', { id });
    for (const k in spec) {
      if (k === 'image' || k === 'tp') continue;
      if (typeof spec[k] === 'object') continue;
      p.setAttribute(k, spec[k]);
    }
    const img = el('image');
    for (const k in spec.image || {}) {
      const v = spec.image[k];
      if (k === 'xlink:href' || k === 'href') {
        const file = BITMAP_ALIAS[v] || v;
        img.setAttributeNS(XLINK, 'href', withVersion(BASE + (BITMAP_WEBP[file] || file)));
      }
      else img.setAttribute(k, v);
    }
    p.appendChild(img);
    return p;
  }
