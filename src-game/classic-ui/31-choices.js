  // 天使果实 / 恶魔果实：一次只显示 1 个随机武技（天使=学会，恶魔=遗忘）。
  // 确定在右）。点取消照样消耗果实，只是不改变武技，并把这个武技记进存档，

  function fruitChoiceDialog(r) {
    const isGain = r.mode === 'gain';
    const c = r.options && r.options[0];
    if (!c) return;
    const card = '<div class="ws-choice is-static">' +
      '<span class="item-icon">' + icon(c.kind, c.id) + '</span>' +
      '<b class="ws-choice-name">' + esc(c.name) + '</b>' +
      '<span class="ws-choice-kind">' + (c.kind === 'weapon' ? '武器' : '技能') + (c.type ? ' · ' + esc(c.type) : '') + '</span>' +
      '<span class="ws-choice-desc">' + esc(c.remark || '—') + '</span></div>';
    const tip = (isGain ? '天使果实：这次随机到「' : '恶魔果实：这次随机到「') + esc(c.name) +
      '」（' + (c.kind === 'weapon' ? '武器' : '技能') + '）。' +
      (isGain ? '确定后学会；' : '确定后遗忘（不可撤销）；') +
      '取消不改变武技，但同样<b>消耗</b>这个果实。';
    const body = '<div class="ws-choice-box"><p class="free-point-tip">' + tip + '</p>' +
      '<div class="ws-choice-row few">' + card + '</div></div>';
    const m = modal(isGain ? '天使果实' : '恶魔果实', body, [], { small: true, locked: true });
    m.element.classList.add('ws-choice-dialog');
    const footer = $('.modal-buttons', m.element);
    let busy = false;
    const run = (make) => {
      if (busy) return;
      busy = true;
      make().then((res) => {
        toast(res.msg);
        if (res.ok) { m.close(); openBag(false, bagPage); }
        else busy = false;
      }).catch((e) => { busy = false; toast((e && e.message) || '操作失败'); });
    };
    mountVectorButton(footer, '4419', '取消', () => run(() => StateCall('cancelFruitChoice', r.fruit)));
    mountVectorButton(footer, '4399', '确定', () => run(() => StateCall('applyFruitChoice', r.fruit, c.kind, c.id)), 'gold');
  }

  function blackCardDialog(r) {
    const opts = (r && r.options) || [];
    const body = '<div class="ws-choice-box"><p class="free-point-tip">打开黑色卡片：选择凤凰或圣熊，获得对应碎片 1~2 个，并额外获得 100/200/400 金松果。</p>' +
      '<div class="ws-choice-row' + (opts.length < 3 ? ' few' : '') + '">' +
      opts.map((o) => '<button type="button" class="ws-choice" data-black-set="' + o.setId + '">' +
        '<span class="item-icon">' + icon('prop', o.shardId) + '</span>' +
        '<b class="ws-choice-name">' + esc(o.name) + '</b>' +
        '<span class="ws-choice-kind">黑装碎片</span>' +
        '<span class="ws-choice-desc">已有 ' + (State.state().props[o.shardId] || 0) + ' 个</span></button>').join('') +
      '</div></div>';
    const m = modal('黑色卡片', body, [{ label: '稍后', cls: 'muted' }], { small: true });
    m.element.classList.add('ws-choice-dialog');
    $$('[data-black-set]', m.element).forEach((b) => b.addEventListener('click', async () => {
      const res = await StateCall('useProp', 80, b.dataset.blackSet);
      toast(res.msg);
      if (res.ok) { m.close(); openBag(false, bagPage); }
    }));
  }

  function blackGearBoxDialog(r) {
    const opts = (r && r.options) || [];
    const body = '<div class="ws-choice-box"><p class="free-point-tip">打开黑装自选箱：任选 1 件黑色凤凰/圣熊装备（使用等级 60）。</p>' +
      '<div class="ws-choice-row' + (opts.length < 3 ? ' few' : '') + '">' +
      opts.map((o) => '<button type="button" class="ws-choice" data-black-gear="' + o.id + '">' +
        '<span class="item-icon">' + icon('gear', o.id) + '</span>' +
        '<b class="ws-choice-name">' + esc(o.name) + '</b>' +
        '<span class="ws-choice-kind">' + (o.setId === 71 ? '凤凰' : '圣熊') + '</span>' +
        '<span class="ws-choice-desc">' + ['头部', '手部', '身体', '脚部'][o.type] + '</span></button>').join('') +
      '</div></div>';
    const m = modal('黑装自选箱', body, [{ label: '稍后', cls: 'muted' }], { small: true });
    m.element.classList.add('ws-choice-dialog');
    $$('[data-black-gear]', m.element).forEach((b) => b.addEventListener('click', async () => {
      const res = await StateCall('useProp', 89, b.dataset.blackGear);
      toast(res.msg);
      if (res.ok) { m.close(); openBag(false, bagPage); }
    }));
  }
  // 属性书分配：原版「属性书弹出」3730（`SfPropUse.openAllocate`）。
  // 旧的自绘输入框已删；数字/箭头/确定/返回都在素材里，这里只接 State 动作。
  function allocateAttributes() {
    if (!window.SfPropUse || !SfPropUse.openAllocate) { toast('经典素材未加载，无法分配属性'); return; }
    const page = document.querySelector('.classic-page[data-screen="bag"]');
    let stale = false;
    const S = State.state();
    SfPropUse.openAllocate({
      stats: { power: S.power, agility: S.agility, speed: S.speed },
      onConfirm: async (allocation) => {
        const r = await StateCall('useProp', 37, allocation);
        toast(r.msg);
        return !!r.ok;
      },
      onClose: () => {
        if (!stale && page && page.isConnected) openBag(false, bagPage);
      },
      onStale: () => { stale = true; },
    }).then((h) => {
      if (h) return;
      if (!stale && page && page.isConnected) toast('属性书界面没有加载出来，请重新打开背包再试。');
    }).catch((e) => {
      if (window.__errs) window.__errs.push('attr book: ' + (e && e.message));
      toast('属性书界面打开失败');
    });
  }
