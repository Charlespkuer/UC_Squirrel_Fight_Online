  // 原版页签矢量：道具页 7180 的 tab/tab1/tab2（7150/7152/7156）、
  // 状态页 7218 的 tab/tab1/tab2（7210/7212/7215）。f1 金皮 = 未选中，f2 绿皮 = 选中；
  // viewBox 用原版画稿的公共尺寸，"状态/武器/技能"三颗才是同一档大小。
  const TAB_VECTOR = {
    bag: {
      bundle: 'tags-daoju.json',
      items: [
        { key: 'bag', id: '7150', viewBox: '-32.6 -1.2 63.2 20.9' },
        { key: 'shop', id: '7152', viewBox: '-58.7 -2.1 63.2 20.9' },
        { key: 'exchange', id: '7156', viewBox: '-32.6 -10.6 63.2 20.9' },
      ],
    },
    status: {
      bundle: 'tags-status.json',
      items: [
        { key: 'status', id: '7210', viewBox: '-6.9 0.2 69.5 20.3' },
        { key: 'weapons', id: '7212', viewBox: '12.35 3.1 69.5 20.3' },
        { key: 'skills', id: '7215', viewBox: '17.9 1.85 69.5 20.3' },
      ],
    },
  };
  const tabArtPromises = Object.create(null);
  async function buildTabVectors(group) {
    const spec = TAB_VECTOR[group];
    if (!spec || !window.SfRender || !SfRender.loadExtra || !SfRender.mountSymbol) return null;
    await SfRender.loadExtra(spec.bundle);
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:320px;height:196px;overflow:hidden;pointer-events:none';
    document.body.appendChild(host);
    try {
      const out = {};
      for (const item of spec.items) {
        out[item.key] = {};
        for (const frame of [1, 2]) {
          const cell = document.createElement('div');
          host.appendChild(cell);
          const view = await SfRender.mountSymbol(cell, item.id, { frame, viewBox: item.viewBox, label: '页签' });
          const svg = view.g.cloneNode(true);
          svg.removeAttribute('style');
          svg.setAttribute('class', 'vector-art-svg');
          svg.setAttribute('aria-hidden', 'true');
          out[item.key][frame] = svg;
          try { view.destroy(); } catch (e) {}
          cell.remove();
        }
      }
      return out;
    } finally { host.remove(); }
  }
  function preloadTabVectors(group) {
    if (!tabArtPromises[group]) {
      tabArtPromises[group] = buildTabVectors(group).catch((e) => {
        if (window.__errs) window.__errs.push(group + ' tab vector: ' + (e && e.message));
        return null;
      });
    }
    return tabArtPromises[group];
  }
  // 把缓存的矢量模板装进当前页的页签；页面被换掉时旧 SVG 跟着 DOM 一起回收。
  function installTabVectors(p) {
    const nav = p && p.querySelector('.classic-tabs[data-group="bag"], .classic-tabs[data-group="status"]');
    if (!nav || nav.__tabArt) return;
    const group = nav.dataset.group;
    const buttons = [...nav.querySelectorAll('.uc-tab')];
    if (!buttons.length) return;
    preloadTabVectors(group).then((art) => {
      if (!art || !nav.isConnected) return;
      nav.__tabArt = art;
      paintTabVectors(nav);
      for (const btn of buttons) {
        if (btn.__tabVectorWired) continue;
        btn.__tabVectorWired = true;
        btn.addEventListener('pointerenter', () => {
          const frames = art[btn.dataset.action];
          if (frames) paintArt(btn.querySelector('.tab-art'), frames, 2);
        });
        btn.addEventListener('pointerleave', () => {
          const frames = art[btn.dataset.action];
          if (frames) paintArt(btn.querySelector('.tab-art'), frames, btn.classList.contains('active') ? 2 : 1);
        });
      }
    });
  }
  function paintTabVectors(nav) {
    const art = nav && nav.__tabArt;
    if (!art) return;
    for (const btn of nav.querySelectorAll('.uc-tab')) {
      const frames = art[btn.dataset.action];
      const host = btn.querySelector('.tab-art');
      if (!frames || !host) continue;
      paintArt(host, frames, btn.classList.contains('active') ? 2 : 1);
      btn.classList.add('has-vector-tab');
    }
  }
  // 页签是就地切 class（不是整页重画）时，调用它把矢量图同步到当前选中态。
  function syncTabVectors(root) {
    const scope = root || document;
    if (!scope.querySelectorAll) return;
    for (const nav of scope.querySelectorAll('.classic-tabs')) paintTabVectors(nav);
  }
