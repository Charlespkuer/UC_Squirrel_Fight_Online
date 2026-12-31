  /* 经典弹窗底栏挂原版矢量按钮（4399 确定 / 4419 取消）：按自身 bbox 收 viewBox，第 1 帧米色、
   * 第 2 帧绿色悬停；挂载失败才退回普通 uc-button，不让弹窗变成没键可点。 */
  function mountVectorButton(footer, symbol, label, onFire, cls, opts) {
    if (!footer) return;
    const o = opts || {};
    const baseFrame = Math.max(1, Number(o.frame) || 1);
    const fixedFrame = !!o.fixedFrame;
    const bundle = o.bundle || 'tags-social-dialog.json';
    const host = document.createElement(o.decorative ? 'span' : 'div');
    host.className = 'sf-vector-button';
    host.style.visibility = 'hidden';
    if (o.decorative) host.hidden = true;
    footer.appendChild(host);
    let mountedView = null;
    const fallback = () => {
      if (host.parentNode) host.remove();
      if (o.decorative || !footer.isConnected) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'uc-button ' + (cls || '');
      b.textContent = label;
      b.onclick = (e) => { if (e) e.preventDefault(); onFire(); };
      footer.appendChild(b);
    };
    const mount = () => {
      if (!host.isConnected) return;
      if (!window.SfRender || !SfRender.mountSymbol) { fallback(); return; }
      SfRender.mountSymbol(host, symbol, { frame: baseFrame, label: label }).then((view) => {
        if (!host.isConnected || !view || !view.g) {
          if (view) { try { view.destroy(); } catch (e) {} }
          fallback();
          return;
        }
        let box = null;
        try { box = view.g.getBBox(); } catch (e) { box = null; }
        if (!box || !(box.width > 0) || !(box.height > 0)) {
          try { view.destroy(); } catch (e) {}
          fallback();
          return;
        }
        view.g.setAttribute('viewBox', box.x + ' ' + box.y + ' ' + box.width + ' ' + box.height);
        view.g.setAttribute('preserveAspectRatio', 'xMidYMid meet');
        view.g.style.width = '100%'; view.g.style.height = '100%';
        mountedView = view;
        host.style.width = '200px';
        host.style.height = Math.max(58, Math.round(200 * box.height / box.width * 100) / 100) + 'px';
        const target = o.decorative ? footer : view.g;
        const hover = (on) => {
          if (fixedFrame) return;
          try { view.gotoAndStop(on ? 2 : baseFrame); } catch (e) {}
        };
        target.addEventListener('pointerenter', (event) => {
          if (!target.disabled && event.pointerType !== 'touch') hover(true);
        });
        target.addEventListener('pointerleave', () => hover(false));
        if (o.decorative) {
          view.g.setAttribute('aria-hidden', 'true');
          view.g.removeAttribute('role');
          view.g.removeAttribute('tabindex');
          if (window.SfUiMain && SfUiMain.toolkit) SfUiMain.toolkit.freezeDescendants(view);
          footer.setAttribute('aria-label', label);
          footer.classList.add('sf-modal-vector-action');
          if (window.SfUiFeedback) SfUiFeedback.bind(footer, { shell: host });
          host.hidden = false;
          host.style.visibility = '';
          return;
        }
        view.g.style.pointerEvents = 'auto'; view.g.style.cursor = 'pointer'; view.g.style.outline = 'none';
        view.g.setAttribute('role', 'button');
        view.g.setAttribute('tabindex', '0');
        view.g.setAttribute('aria-label', label);
        host.style.visibility = '';
        const pressed = (on) => host.classList.toggle('pressed', !!on);
        view.g.addEventListener('pointerleave', () => pressed(false));
        view.g.addEventListener('pointerdown', (e) => {
          if (e.button != null && e.button !== 0) return;
          pressed(true);
          try { view.g.setPointerCapture(e.pointerId); } catch (err) {}
        });
        view.g.addEventListener('pointerup', () => pressed(false));
        view.g.addEventListener('pointercancel', () => pressed(false));
        const fire = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } pressed(false); onFire(); };
        view.g.addEventListener('click', fire);
        view.g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fire(e); });
      }).catch(fallback);
    };
    if (window.SfRender && SfRender.loadExtra) SfRender.loadExtra(bundle).catch(() => {}).then(mount);
    else mount();
    return () => {
      if (mountedView) {
        mountedView.destroy();
        mountedView = null;
      }
      host.remove();
    };
  }
