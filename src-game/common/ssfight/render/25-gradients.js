  // 官方的 processShape 会把渐变/图案/纯色分别注册到 <defs> 再让 path 去 url(#…) 引用；
  // 这里同样做，只是按 id 缓存，避免重复生成。

  // 不透明渐变的平均色：作为同一条路径的纯色兜底。渐变解析不到时（旧内核 / 被摘掉的
  // `<defs>`）画出来的是垫在下面的纯色（例：武器卡从米色变纯黄），兜底能保住主色。
  function solidOfGradient(f) {
    const stops = (f && f.sp) || [];
    if (!stops.length) return null;
    if (f['fill-opacity'] !== undefined && Number(f['fill-opacity']) < 0.999) return null;
    let r = 0, g = 0, b = 0, n = 0;
    for (const s of stops) {
      if (s['stop-opacity'] !== undefined && Number(s['stop-opacity']) < 0.999) return null;
      const c = parseSolidColor(s['stop-color']);
      if (!c) return null;
      r += c[0]; g += c[1]; b += c[2]; n++;
    }
    if (!n) return null;
    return 'rgb(' + Math.round(r / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')';
  }

  // A zero-scale Flash gradient collapses to its final pad color; SVG engines disagree on singular matrices.
  function collapsedGradient(f) {
    if (!f || (f.tp !== 2 && f.tp !== 3) || (f.spreadMethod && f.spreadMethod !== 'pad')) return null;
    const m = /^matrix\(([^)]*)\)$/.exec(String(f.gradientTransform || '').trim());
    if (!m) return null;
    const a = m[1].split(/[\s,]+/).map(Number);
    if (a.length !== 6 || !a.every(Number.isFinite) || a.slice(0, 4).some(v => v !== 0)) return null;
    const stops = f.sp || [];
    const last = stops[stops.length - 1];
    if (!last || !parseSolidColor(last['stop-color'])) return null;
    const opacity = (f['fill-opacity'] === undefined ? 1 : Number(f['fill-opacity'])) *
      (last['stop-opacity'] === undefined ? 1 : Number(last['stop-opacity']));
    return Number.isFinite(opacity) ? { color: last['stop-color'], opacity } : null;
  }
