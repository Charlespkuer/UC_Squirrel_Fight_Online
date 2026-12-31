  function stopTicker() {
    if (ticker) { clearInterval(ticker); ticker = 0; }
  }
  /** iOS 切后台回来 WKWebView 可能丢掉 SVG 内嵌位图解码结果（背景整块消失）：
   *  摘挂 <image> href 并原地重挂 SVG 强制重绘。仅 main.js 的 iOS 恢复钩子调用，不改帧和业务状态。 */
  function repaintRaster() {
    for (const view of views) {
      const root = view.root;
      if (!root || !root.isConnected) continue;
      const images = root.querySelectorAll ? root.querySelectorAll('image') : [];
      for (const img of images) {
        const href = img.getAttributeNS(XLINK, 'href') || img.getAttribute('href');
        if (!href) continue;
        try {
          img.removeAttributeNS(XLINK, 'href');
          img.removeAttribute('href');
          const restore = () => {
            try { if (img.isConnected) img.setAttributeNS(XLINK, 'href', href); } catch (e) {}
          };
          if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore); else restore();
        } catch (e) {}
      }
      try {
        const prev = root.style.transform;
        root.style.transform = 'translateZ(0)';
        void root.getBoundingClientRect();
        root.style.transform = prev;
        // 原地摘挂 SVG 只让 WebKit 重建合成层；节点、事件与当前帧都保留。
        const parent = root.parentNode;
        if (parent) {
          const next = root.nextSibling;
          parent.removeChild(root);
          parent.insertBefore(root, next);
        }
      } catch (e) {}
    }
  }

  /* 静态页策略：规则按元件名/元件号匹配，随实例向下继承，并在每次实例出生时套一遍，
   * 所以换帧重建也有效（事后扫描会漏掉新实例和 attachChild 子树）。
   * 冻结用 playing=false 而非 pinFrame：pinFrame 会覆盖界面自己的 gotoAndStop。 */
  function makePolicy(spec) {
    const s = spec || {};
    const toSet = (v) => new Set((v ? (Array.isArray(v) || v instanceof Set ? [...v] : [v]) : []).map(String));
    return { keepName: toSet(s.keepNames), keepId: toSet(s.keepIds), blankName: toSet(s.blankNames) };
  }
  function policyKeeps(pol, name, id) {
    if (!pol) return false;
    return pol.keepId.has(String(id)) || !!(name && pol.keepName.has(String(name)));
  }
  /** 冻结不碰帧号，唯一例外：blankNames 的位图数字精灵第 1 帧是 0、末帧才是空白，
   *  没有数据时要停末帧。规则写进策略，换帧重建后新实例出生即自动复位。 */
  function applyStatic(clip, name) {
    if (!clip || !clip.gotoAndStop) return;
    const pol = clip.__policy;
    if (!pol || clip.__keepAnim || clip.__playLock) return;
    if (policyKeeps(pol, name, clip.tag && clip.tag.id)) { clip.__keepAnim = true; return; }
    clip.playing = false;
    if (name && pol.blankName.has(String(name)) && clip.frames.length > 1
      && clip.frame !== clip.frames.length - 1) {
      clip.frame = clip.frames.length - 1;
      try { clip.showFrame(); } catch (e) {}
    }
  }
  /** 必须沿树向下写 __policy 再 applyStatic：挂载时出生的实例 __policy 还是 null，
   *  只读不写这一遍等于什么都没冻。 */
  function walkStatic(clip) {
    const pol = clip.__policy, keep = clip.__keepAnim;
    for (const rec of clip.nodes.values()) {
      if (rec.clip) {
        rec.clip.__policy = pol;
        rec.clip.__keepAnim = rec.clip.__keepAnim || keep;
        applyStatic(rec.clip, rec.na);
        walkStatic(rec.clip);
      }
    }
    for (const c of clip.__attached || []) {
      c.__policy = pol;
      c.__keepAnim = c.__keepAnim || keep;
      applyStatic(c, c.g && c.g.getAttribute ? c.g.getAttribute('attach-name') : null);
      walkStatic(c);
    }
  }
