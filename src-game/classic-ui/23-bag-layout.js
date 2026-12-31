  /* 详情栏的说明是固定高度的滚动区（.bag-description）。安卓没有宋体/雅黑，回退字体更宽，
   * 同一段说明会多折一行、被滚动区切成半行（金杯商店的「超级大力丸」就是这样）。
   * 这里按实际容纳行数把字号从 39 往下收到 24，收到底仍放不下才保留滚动。 */
  function fitDetailDescription(root) {
    const box = root && root.querySelector ? root.querySelector('.bag-detail .bag-description') : null;
    if (!box) return;
    // 同一段文案 + 同一块高度只量一次；逐级 39→24 的写-读循环最多 16 次强制布局。
    const key = (box.textContent || '') + '|' + box.clientWidth + 'x' + box.clientHeight;
    if (box.__fitKey === key) {
      if (box.style.fontSize !== box.__fitSize + 'px') box.style.fontSize = box.__fitSize + 'px';
      return;
    }
    const fits = (size) => { box.style.fontSize = size + 'px'; return box.scrollHeight <= box.clientHeight + 1; };
    let best = 24;
    if (fits(39)) best = 39;
    else if (fits(24)) {
      let lo = 24, hi = 39;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (fits(mid)) { best = mid; lo = mid + 1; } else hi = mid - 1;
      }
    }
    box.style.fontSize = best + 'px';
    box.__fitKey = key;
    box.__fitSize = best;
  }
  // TRAP: Chrome<100 的安卓 WebView 会在小字号下放大文字但不改布局；定宽胶囊须按实际像素预缩。
  const OLD_ANDROID_WEBVIEW = (() => {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    const m = /Android/.test(ua) && /Chrome\/(\d+)/.exec(ua);
    return !!(m && Number(m[1]) < 100);
  })();
  function fitEntryPills(root) {
    if (!root || !root.querySelectorAll) return;
    const page = root && root.classList && root.classList.contains('classic-page')
      ? root : (root && root.querySelector ? root.querySelector('.classic-page') : null);
    const scale = page ? page.getBoundingClientRect().width / 1170 : 0;
    for (const pill of root.querySelectorAll('.entry-pill')) {
      pill.style.fontSize = '';
      let size = parseFloat(getComputedStyle(pill).fontSize) || 26;
      if (OLD_ANDROID_WEBVIEW && scale > 0 && size * scale < 14) size = Math.round(size / 1.3);
      pill.style.fontSize = size + 'px';
      while (size > 12 && (pill.scrollWidth > pill.clientWidth + 1 || pill.scrollHeight > pill.clientHeight + 1)) {
        size -= 1;
        pill.style.fontSize = size + 'px';
      }
    }
  }
