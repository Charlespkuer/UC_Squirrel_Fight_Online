  // 素材矩阵之外的父坐标平移（`opts.nudge`）；切帧重建节点后不会保留。
  function nudgeNode(node, dx, dy) {
    const g = node && (node.g || node);
    if (!g) return;
    g.__nudge = 'translate(' + (Number(dx) || 0) + ',' + (Number(dy) || 0) + ')';
    applyNodeXform(g);
  }
  function nudge(node, dx, dy) { nudgeNode(node, dx, dy); return true; }
