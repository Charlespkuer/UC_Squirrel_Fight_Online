  window.SfRender = {
    load, loaded, loadExtra, loadTable, releaseExtra, queueExtraRelease, mount, mountSymbol, buildFrames, stopTicker,
    stopAt, setPinned, loadLootIcons, esc,
    prefetch, cancelPrefetch,
    // 网页端构建号 / 给直接加载的图片加 `?v=`（原生包无构建号时原样返回）。
    webVersion, assetUrl: withVersion,
    // iOS / Android 16 回前台重解码 SVG 位图 + 强制图层重绘（main.js 的恢复钩子调用）。
    repaintRaster,
    // 换掉一个文本容器的内容（会真的按换行断行；`opts.wrap=true` 时按字段框宽自动折行）。返回是否认出来了。
    setText,

    fitTextWidth,

    // 在素材矩阵之后追加一个局部平移；用于原版左右卡片把同一个数字留在不同起始位的情况。
    nudge,

    // 按最终字号重算多行文本的首行基线与行距（缩字号后必须一起收，避免第二行压到下一个字段）。
    layoutText,

    estimateTextWidth,
    // 屏幕坐标 ↔ SVG 用户坐标（两轴分别换算；全面屏/`#ui` 非等比缩放也正确）。
    // 页面覆盖物（引导金环、三侠图集层）用它，避免 iOS 15 的 `getScreenCTM` 209220。
    svgScreenMap,
    BASE,
    // 素材库是否已就绪（页面里可以先探测再决定要不要走经典模式）
    tags: () => (bundle ? bundle.tags : null),
    timeline: () => (bundle ? bundle.timeline : null),

    liveCount: () => { let n = 0; for (const v of views) n += v.live.size; return n; },

    viewCount: () => views.size,

    setStaticPolicy: (view, spec) => (view && view.setStaticPolicy ? view.setStaticPolicy(spec) : null),

    debug: () => {
      const clips = [];
      for (const v of views) {
        for (const c of v.live) {
          clips.push({
            uid: c.uid, sid: String(c.tag.id), frame: c.frame, frames: c.frames.length,
            playing: c.playing, connected: c.g.isConnected,
          });
        }
      }
      return { tickCount, views: views.size, clips };
    },
  };
