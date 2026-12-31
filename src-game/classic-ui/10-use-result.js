  // 转化丸要让人看清「哪个属性转到哪个」；普通道具仍走居中 toast。
  function announcePropResult(r) {
    const msg = (r && (r.msg || (r.gear ? '合成成功：' + r.gear.name : '操作完成'))) || '操作完成';
    if (r && r.ok && r.conversion && legacy && typeof legacy.danmaku === 'function') {
      legacy.danmaku(msg);
      return;
    }
    toast(msg);
  }

  // 转生果解冻前先给玩家看预计等级；服务端只在参数为 confirm 时才真正消耗第二个果实。
  function confirmUnfreezeUse(preview) {
    const p = preview || {};
    const target = Math.max(1, Math.floor(Number(p.level) || 1));
    const levels = Math.max(0, Math.floor(Number(p.levels) || 0));
    const exp = Math.max(0, Math.floor(Number(p.exp) || 0));
    const need = Math.max(1, Math.floor(Number(p.need) || 1));
    const tail = levels > 1 ? '（连升 ' + levels + ' 级，升级奖励会逐级结算）'
      : levels === 1 ? '（升级奖励会结算）' : '（当前经验还不足以升级）';
    return new Promise((resolve) => {
      let settled = false;
      const done = (value) => { if (!settled) { settled = true; resolve(value); } };
      const box = modal('转生果 · 恢复等级提升',
        '<p>当前经验 <b>' + exp + '</b> / 本级需要 <b>' + need + '</b></p>' +
        '<p>使用后恢复等级提升，预计升到 <b>' + target + ' 级</b>' + tail + '。</p>',
        [
          { label: '取消', cls: 'muted', run: () => done(false) },
          // 确认键用原版 4399「确定」绿胶囊，不自绘 DOM 按钮。
          { label: '确认使用', svgSymbol: '4399', cls: 'gold', run: () => done(true) },
        ], { small: true });
      // 道具详情（4886）是 z-index:40 的整屏层；不抬高这层确认框会被它盖住，第二次使用看起来没反应。
      if (box && box.element) box.element.classList.add('confirm-unfreeze-overlay');
      const close = box && box.element && box.element.querySelector('.modal-close');
      if (close) close.addEventListener('click', () => done(false), { once: true });
    });
  }

  // 升级奖励统一逐级展示；返回 true 表示结果里有 ups、调用方不要再切页。
  function showUseLevelUps(r, onDone) {
    const ups = r && r.ok && Array.isArray(r.ups) ? r.ups.filter(Boolean) : [];
    if (!ups.length) return false;
    showLevelUps(ups, onDone);
    return true;
  }
