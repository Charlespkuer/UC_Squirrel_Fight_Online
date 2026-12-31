  // 建一棵挂在 `root`（一个 `<svg>`）上的时间轴：共用 mount / mountSymbol 的收尾。
  // `framesOverride` 给根时间轴用（它的帧快照在 `timeline.frames` 里已经切好了）。
  function buildView(root, tag, tl, o, frame, framesOverride) {
    if (!o.live) o.live = new Set();
    const view = new MovieClip(tag, defsHost(root), o);
    view.g = root;
    view.live = o.live;
    if (framesOverride) view.frames = framesOverride;
    view.frame = Math.max(0, Math.min(view.frames.length - 1, (frame || 1) - 1));

    view.playing = false;

    view.__policy = o.policy ? makePolicy(o.policy) : null;
    view.showFrame();
    startTicker(tl.Fr);
    views.add(view);
    view.timeline = tl;
    view.labels = tl.labels;
    view.gotoLabel = function (name) {
      const f = tl.labels[name];
      if (!f) return null;
      view.frame = f - 1;
      view.showFrame();
      return view;
    };
    view.root = root;
    view.destroy = function () {
      views.delete(view);
      if (o.live) o.live.clear();
      if (root.parentNode) root.parentNode.removeChild(root);
      // ⚠ 不再无条件 `stopTicker()`：别的视图（盖在下面的那一页）还在播。
      if (!views.size) stopTicker();
    };
    return view;
  }
  async function mount(container, opts) {
    const b = await load();
    // ⚠ 复制一份 opts：播放注册表（`live`）与静态页策略（`policy`）要写在这一次挂载自己的
    const o = Object.assign({}, opts || {});
    const tl = b.timeline;
    container.classList.add('ssfight-view');
    while (container.firstChild) container.removeChild(container.firstChild);

    const viewBox = tl.Ft.xi + ' ' + tl.Ft.yi + ' ' + (tl.Fw || 320) + ' ' + (tl.Fh || 196);
    const root = svgRoot(container, viewBox, o.preserveAspectRatio);
    if (tl.Bg && tl.Bg !== '#FFFFFF') {
      root.appendChild(el('rect', { x: tl.Ft.xi, y: tl.Ft.yi, width: tl.Fw, height: tl.Fh, fill: tl.Bg }));
    }

    // 根时间轴也是一条 SWF 标签流，同一个 MovieClip 概念；
    // 只是它的帧快照在导出里已经切好了（timeline.frames），直接用。
    const rootTag = { id: 'root', tp: 39, Sf: null };
    const frames = tl.frames.map((placements) => {
      const m = new Map();
      for (const p of placements) m.set(p.d, p);
      return m;
    });
    return buildView(root, rootTag, tl, o, o.frame === undefined ? 1 : o.frame, frames);
  }

  // 原版有一大批页面不是根时间轴的帧，而是运行时 `_root.attachMovie("家园弹出", …)` 挂上去的
  // · 根元件必须 `playing=false`：这类容器本身就是"11 页共用一条时间轴"，
  async function mountSymbol(container, id, opts) {
    const b = await load();
    const tag = b.hash.get(String(id));
    if (!tag) throw new Error('素材库里没有元件 ' + id + '（对应的 tags-*.json 没加载？）');
    if (tag.tp !== 39) throw new Error('元件 ' + id + ' 不是精灵（tp' + tag.tp + '），挂不了');
    const o = Object.assign({}, opts || {});
    const tl = b.timeline;
    // ⚠ 挂库元件的都是"二级/整页展开"的那一层（挑战页 7638 / 状态页 7218 /
    container.classList.remove('ssfight-home-page');
    while (container.firstChild) container.removeChild(container.firstChild);
    const viewBox = o.viewBox || (tl.Ft.xi + ' ' + tl.Ft.yi + ' ' + (tl.Fw || 320) + ' ' + (tl.Fh || 196));
    const root = svgRoot(container, viewBox, o.preserveAspectRatio);
    const view = buildView(root, tag, tl, o, o.frame === undefined ? 1 : o.frame);
    // `opts.blank`：建树的那一刻就把几个字段清空。
    // 原版素材里的文本字段带作者的占位串（状态页的 `expNum` 写的是
    // 或 00000000 持续 1 秒左右"）。这些字段的值百分百由界面提供，
    if (o.blank && o.blank.length) {
      for (const name of o.blank) {
        const hit = view.byName ? view.byName(name) : null;
        if (hit) { try { setText(hit, ''); } catch (e) {} }
      }
    }
    // `opts.nudge`：按元件名在父坐标里平移（原版文本字段整体偏上时用，不动素材矩阵和字段框）。
    if (o.nudge) {
      for (const name of Object.keys(o.nudge)) {
        const hit = view.byName ? view.byName(name) : null;
        const delta = o.nudge[name];
        if (hit && delta) nudgeNode(hit, delta[0], delta[1]);
      }
    }
    view.symbolId = String(id);
    view.label = o.label || '';
    return view;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  // loadTable 已合并并发请求，加载失败时下一次进场应允许重试。
  async function loadLootIcons() {
    try { return ((await loadTable('loot-icons.json')) || {}).byId || {}; }
    catch (e) { return {}; }
  }

  // 停帧的两种口径：`stopAt` 只拨帧；`setPinned` 还清掉 `__pinFrame` 并钉住播放头。
  function stopAt(clip, n) {
    if (!clip || !clip.gotoAndStop) return;
    try { clip.gotoAndStop(n); } catch (e) {}
  }
  function setPinned(clip, frame) {
    if (!clip || !clip.gotoAndStop) return;
    const want = Math.max(1, Math.round(Number(frame) || 1));
    clip.__pinFrame = null;
    if (clip.frame !== want - 1) { try { clip.gotoAndStop(want); } catch (e) {} }
    clip.playing = false;
  }
