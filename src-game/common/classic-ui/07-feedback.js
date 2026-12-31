  function popTap(el, run, now) {
    const f = window.SfUiFeedback;
    if (!f) { if (run) run(); return; }
    const page = el && el.closest && el.closest('.classic-page');
    const bag = page && /^(bag|shop|exchange)$/.test(page.dataset.screen);
    f.tap(el, run, { delay: bag || now ? 0 : 160, exit: !bag && !now, press: !bag });
  }

  function wirePopTaps(root, opts) {
    opts = opts || {};
    const nodes = [];
    if (opts.tabs) nodes.push(...$$('.classic-tabs .uc-tab', root));
    if (opts.cells) nodes.push(...$$('.catalog-cell:not(.empty-slot)', root));
    if (opts.footer) nodes.push(...$$('.page-footer .uc-button', root));
    if (opts.arrows) nodes.push(...$$('.page-arrow .uc-button', root));
    const f = window.SfUiFeedback;
    if (!f) return;
    for (const n of nodes) {
      f.bind(n, { selected: () => n.classList.contains('selected') || n.classList.contains('active') });
    }
  }
  // 系统分组才走此入口，避免与背包的 wirePopTaps 重复绑定。
  function wireSystemFeedback(root) {
    const f = window.SfUiFeedback;
    if (!f || !root || !root.querySelectorAll) return root;
    root.classList.add('sf-system-ui');
    for (const n of $$('.uc-tab, .uc-button, .music-toggle, .help-item, .vip-plan', root)) {
      f.bind(n, {
        selected: () => n.classList.contains('active') || n.classList.contains('on') ||
          !!(n.closest && n.closest('.music-setting.on')),
      });
    }
    if (!root.__sfPickWired) {
      root.__sfPickWired = true;
      root.addEventListener('click', (ev) => {
        // 滑条自己负责拖动/点轨道，不参与“点一下回弹”，否则拖一半会闪一下。
        if (ev.target && ev.target.closest && ev.target.closest('input')) return;
        const t = ev.target && ev.target.closest
          ? ev.target.closest('.uc-tab, .uc-button, .music-toggle, .help-item, .vip-plan') : null;
        if (!t || !root.contains(t) || t.disabled) return;
        f.pick(t);
      }, true);
    }
    return root;
  }
