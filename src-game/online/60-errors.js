  // 未接入的 async 动作：把「按钮点了没反应」变成一句看得懂的话
  // 还没接完的地方会抛 `online: State.xxx 必须走 Online.call`；这里统一弹一条提示，
  let errorToastInstalled = false;
  function installErrorToast() {
    if (errorToastInstalled || typeof window.addEventListener !== 'function') return;
    errorToastInstalled = true;
    window.addEventListener('error', (e) => {
      const msg = String((e && e.message) || '');
      if (!/^online: /.test(msg)) return;
      const name = (msg.match(/State\.([A-Za-z_$][\w$]*)/) || [])[1] || '';
      toast('「' + (name || '这个功能') + '」还没接入服务器，这一版暂不可用。');
    });
  }
