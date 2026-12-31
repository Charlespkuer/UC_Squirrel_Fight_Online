  const legacy = window.UI;
  const W = 1170, H = 690;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const vipBadge = () => { try { return State.vipActive() ? '<span class="vip-badge" title="超级松鼠">\u2605</span>' : ''; } catch (e) { return ''; } };
  const dailyAttention = () => {
    try {
      if (!State.dailyStatus().claimed) return true;
      if (State.questClaimable() > 0) return true;
      const t = (window.ClassicExtras && ClassicExtras.tributeStatus) ? ClassicExtras.tributeStatus() : null;
      return !!(t && t.claimable);
    } catch (e) { return false; }
  };
  const $ = (s, root) => (root || document).querySelector(s);
  const $$ = (s, root) => [...(root || document).querySelectorAll(s)];

  let screen = 'home', timer = 0, activePortrait = null, lastRefresh = 0;
  // TRAP: 换页/弹层增减后 160ms 内吞掉 click（仅触屏）。两下轻点间隔 80ms 时，第二下会按
  // 新页面同一坐标重新命中；只吞 click，不动 pointerdown/up，SVG 的悬停/按下反馈照常。
  const touchUi = (() => {
    try {
      return !!(document.addEventListener && document.getElementById && window.matchMedia &&
        matchMedia('(pointer: coarse)').matches);
    } catch (e) { return false; }
  })();
  const nowMs = () => (window.performance && performance.now ? performance.now() : Date.now());
  let navLockUntil = 0;
  const navLock = (ms) => { navLockUntil = Math.max(navLockUntil, nowMs() + (ms || 160)); };
  const navLockInteresting = (n) => !!(n && n.nodeType === 1 && n.classList && (
    n.classList.contains('classic-page') || n.classList.contains('classic-home') ||
    n.classList.contains('classic-modal-overlay') || n.classList.contains('ssfight-view') ||
    n.classList.contains('sf-rank-prep') || n.classList.contains('panel')));
  if (touchUi) {
    document.addEventListener('click', (e) => {
      if (nowMs() >= navLockUntil) return;
      // 只吞真实轻点(trusted)与 touchend 兜底补发(__sfSynth)；程序化 .click() 不在此列。
      if (!e.isTrusted && !e.__sfSynth) return;
      /* 告诉 touch-fallback 这次 click 已被换页锁吞掉（否则它 420ms 后还会补发一次旧坐标 click）。
       * ⚠ 两个时钟不能混：touch-fallback 的 began / lastTrustedClick 都是 Date.now()，
       * 本文件的 nowMs() 是 performance.now() —— 这里必须用 Date.now()，否则兜底会误判、重复补发。 */
      if (e.isTrusted) window.__sfTrustedClickAt = Date.now();
      e.stopImmediatePropagation();
      e.preventDefault();
    }, true);
    const watchNavLock = () => {
      const ui = document.getElementById('ui');
      if (!ui || !window.MutationObserver) return;
      new MutationObserver((records) => {
        for (const r of records) {
          for (const n of r.addedNodes) if (navLockInteresting(n)) { navLock(); return; }
          for (const n of r.removedNodes) if (navLockInteresting(n)) { navLock(); return; }
        }
      }).observe(ui, { childList: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchNavLock, { once: true });
    else watchNavLock();
  }
