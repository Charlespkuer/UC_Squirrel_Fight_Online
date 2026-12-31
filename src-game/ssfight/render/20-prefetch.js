  function prefetchExtra(file, signal) {
    if (bundle && bundle.extraLists && bundle.extraLists.has(String(file))) return Promise.resolve(true);
    return warmUrl(withVersion(BASE + file), signal);
  }
  // 列表串行预热：一条下载完再发下一条，避免和玩家刚点的请求抢满连接。
  // 玩家点了页面先 `cancelPrefetch()`：在途那条会 abort，把带宽让给真正要显示的素材。
  function prefetch(files) {
    cancelPrefetch();
    const gen = prefetchGen;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    prefetchCtrl = ctrl;
    const signal = ctrl ? ctrl.signal : undefined;
    const list = Array.isArray(files) ? files : [];
    return list.reduce((chain, file) => {
      const f = String(file || '');
      if (!f) return chain;
      return chain.then(() => {
        if (gen !== prefetchGen) return false;
        return prefetchExtra(f, signal);
      });
    }, Promise.resolve(true));
  }
  function cancelPrefetch() {
    prefetchGen++;
    if (prefetchCtrl) {
      try { prefetchCtrl.abort(); } catch (e) {}
      prefetchCtrl = null;
    }
  }

  const el = (name, attrs) => {
    const n = document.createElementNS(SVGNS, name);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) n.setAttribute(k, attrs[k]);
    return n;
  };
  // 每个 SVG 根一个 `<defs>`，排在最前：旧 WebView / WebKit 对「内容之后才追加的
  // 渐变」可能不参与首帧绘制（url(#…) 解析不到 → 露出底下的纯色）。
  function defsHost(root) {
    if (!root || String(root.tagName || '').toLowerCase() !== 'svg') return root;
    const old = root.__sfDefs;
    if (old && old.parentNode === root) return old;
    const defs = el('defs');
    root.insertBefore(defs, root.firstChild);
    root.__sfDefs = defs;
    return defs;
  }
  // 同一页的 `<defs>` 会挂几百个渐变 / 滤镜；逐个 querySelector 是 O(n²)。
  // 用挂在 defs 节点上的表记账；节点被摘掉（换帧/销毁）时要认账失效并补回。
  function defIds(rootDefs) {
    if (!rootDefs.__defIds) rootDefs.__defIds = new Map();
    return rootDefs.__defIds;
  }
  function hasDef(rootDefs, id) {
    const hit = defIds(rootDefs).get(id);
    if (!hit) return false;
    if (hit.parentNode !== rootDefs) {
      defIds(rootDefs).delete(id);
      return false;
    }
    return true;
  }
  function addDef(rootDefs, id, node) {
    defIds(rootDefs).set(id, node);
    rootDefs.appendChild(node);
  }


  // 官方的 processShape 会把渐变/图案/纯色分别注册到 <defs> 再让 path 去 url(#…) 引用；
  // 这里同样做，只是按 id 缓存，避免重复生成。

  // 轴对齐的 `gradientTransform`（只有缩放/平移）烘进坐标，不再让渲染器算矩阵：
  // 旧 WebKit 对 radialGradient + matrix 的焦点/半径处理不一致，会整块不画。
  // 非等比（椭圆）或带旋转/斜切时保留矩阵，避免把椭圆渐变烘成圆形。
  function bakeGradientTransform(kind, spec) {
    if (spec.gradientUnits !== 'userSpaceOnUse') return spec;
    const m = /^matrix\(([^)]*)\)$/.exec(String(spec.gradientTransform || '').trim());
    if (!m) return spec;
    const a = m[1].split(/[\s,]+/).map(Number);
    if (a.length < 6 || !a.every((v) => Number.isFinite(v))) return spec;
    const A = a[0], B = a[1], C = a[2], D = a[3], E = a[4], F = a[5];
    if (B || C || !A || !D) return spec;
    if (Math.abs(Math.abs(A) - Math.abs(D)) / Math.max(Math.abs(A), Math.abs(D)) > 0.1) return spec;
    // 缺省坐标不是 0（linear 默认 0%/100%、radial 默认 50%），不能按 0 烘。
    if (kind === 3 ? (spec.cx === undefined || spec.cy === undefined || spec.r === undefined)
      : (spec.x1 === undefined || spec.y1 === undefined || spec.x2 === undefined || spec.y2 === undefined)) return spec;
    const out = Object.assign({}, spec);
    delete out.gradientTransform;
    const tx = (v) => Math.round((A * Number(v || 0) + E) * 1000) / 1000;
    const ty = (v) => Math.round((D * Number(v || 0) + F) * 1000) / 1000;
    if (kind === 3) {
      out.cx = tx(spec.cx);
      out.cy = ty(spec.cy);
      out.fx = tx(spec.fx !== undefined ? spec.fx : spec.cx);
      out.fy = ty(spec.fy !== undefined ? spec.fy : spec.cy);
      out.r = Math.round(Number(spec.r || 0) * Math.sqrt(Math.abs(A * D)) * 1000) / 1000;
      if (![out.cx, out.cy, out.fx, out.fy, out.r].every(Number.isFinite)) return spec;
    } else {
      out.x1 = tx(spec.x1);
      out.y1 = ty(spec.y1);
      out.x2 = tx(spec.x2);
      out.y2 = ty(spec.y2);
      if (![out.x1, out.y1, out.x2, out.y2].every(Number.isFinite)) return spec;
    }
    return out;
  }
