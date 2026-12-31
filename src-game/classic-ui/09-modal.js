  function modal(title, content, buttons, opts) {
    opts = opts || {};
    const wrap = document.createElement('div'); wrap.className = 'classic-modal-overlay';
// locked=true 默认没有关闭叉（必须选完才能继续）；opts.showClose 可单独显示右上角 X。
    // 显式角色优先（可预测）：primary/muted 标记 > cls 里的 gold/muted > 标签语义。
    // 只按「角色」排序、同级保持原顺序，所以顺序完全由 cls 决定，好维护。
    const btnRank = (b, i) => {

      if (b.muted === true) return -2;
      const cls = String(b.cls || '').toLowerCase();
      if (cls.indexOf('muted') >= 0) return -2;
      const label = String(b.label || '');

      if (/返回|取消|关闭|放弃/.test(label)) return -2;
      // 延后/结束类居中偏左：注意它们里含有「继续」（如「稍后继续」），
      // 必须先于主操作规则判断，否则会被误当主操作排到最右。
      if (/稍后|暂不|待会|结束/.test(label)) return -1;
      if (/开始|继续|确定|确认|闯关|挑战|再战|知道了/.test(label)) return 2;
      if (b.primary === true) return 2;
      return 0;
    };
    // 排序会打乱顺序，所以仍然按原索引生成 data-action，保证 bind(map) 的映射不变。
    const orderedIdx = buttons.map((b, i) => ({ b, i }))
      .sort((x, y) => btnRank(x.b, x.i) - btnRank(y.b, y.i) || x.i - y.i)
      .map((x) => x.i);
    const confirmIndex = opts.confirmPrimary === false ? -1
      : orderedIdx.reduce((picked, i) => btnRank(buttons[i], i) >= 0 ? i : picked, -1);
    const closable = opts.showClose === true || !opts.locked;
    wrap.innerHTML = '<section class="classic-modal ' + (opts.small ? 'small-modal' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '"><h2 class="modal-title cartoon">' + esc(title) + '</h2>' + (closable ? '<button class="modal-close" aria-label="关闭">×</button>' : '') + '<div class="modal-body">' + content + '</div><div class="modal-buttons">' + orderedIdx.map((i) => btn(buttons[i].label, String(i), buttons[i].cls || '')).join('') + '</div></section>';
    $('#ui').appendChild(wrap);
    const previousFocus = document.activeElement;
    const disposeButtons = [];
    const close = () => {
      disposeButtons.forEach((dispose) => dispose());
      wrap.remove();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus({preventScroll:true});
      // 弹窗开着时 promptLevelUpChoices() 会直接返回；关掉后补一次，
      // 否则升级三选一/属性点会被这层弹窗永久挡住。
      setTimeout(() => {
        if ($$('.classic-modal-overlay').length) return;
        const pending = typeof State !== 'undefined' &&
          (typeof State.pendingWS === 'function' && State.pendingWS() > 0);
        if (pending) promptLevelUpChoices();
      }, 0);
    };
    const closeBtn = $('.modal-close',wrap);
    if (closeBtn) closeBtn.onclick = close;
    const map = {};
    const vectorSymbols = { '返回': '3644', '返回菜单': '3362', '取消': '4419', '确定': '4399', '确认': '4399', '知道了': '4399' };
    const symbols = buttons.map((b, i) => b.svgSymbol === false ? null
      : (b.svgSymbol || vectorSymbols[b.label] || (i === confirmIndex ? '4399' : null)));
    const duplicateConfirm = confirmIndex >= 0 && !buttons[confirmIndex].svgSymbol && !vectorSymbols[buttons[confirmIndex].label]
      && buttons.some((b, i) => i !== confirmIndex && vectorSymbols[b.label] === '4399');
    const vectorModal = !duplicateConfirm && buttons.every((b, i) => (typeof b.svg === 'string' && b.svg) || symbols[i]);
    buttons.forEach((b, i) => {
      map[i] = () => { if (b.close !== false) close(); if (b.run) b.run(); };
      const button = $('.modal-buttons button[data-action="' + i + '"]', wrap);
      if (!button || !vectorModal) return;
      // `svg` 是自带悬停帧的整颗矢量键（目前是奖励邮件的「领取」）；原版元件走下面的 `svgSymbol`。
      if (typeof b.svg === 'string' && b.svg) {
        button.classList.add('sf-svg-button');
        button.innerHTML = b.svg;
        button.setAttribute('aria-label', String(b.label || ''));
        return;
      }
      disposeButtons.push(mountVectorButton(button, symbols[i], b.label, null, b.cls, {
        decorative: true,
        bundle: symbols[i] === '3644' || symbols[i] === '3362' ? 'tags-daoju.json' : 'tags-social-dialog.json',
      }));
    });
    bind(wrap,map);
    const focusButton = $('.modal-buttons button', wrap);
    if (opts.autofocus !== false && focusButton) focusButton.focus({preventScroll:true});
    if (!opts.locked) promptLevelUpChoices();
    return {close,element:wrap};
  }
  function notice(msg, buttons) { return modal('提示', '<p>' + esc(msg) + '</p>', buttons || [{label:'确定'}], {small:true}); }
  function toast(msg) { legacy.toast(msg); }
