  let metaTask = null;
  function bootMeta() {
    if (metaTask) return metaTask;
    const task = (async () => {
      // ⚠ 一定要先探测，不能看 `Net.baseUrl()` 有没有值就跳过：
      // `net.js` 在加载时就会把安装包里的 `__SSDZ_ONLINE_API__`（通常是 https）填进 base，
      // 而云防火墙可能只放行 80 —— 那一跳会让 https 直接超时。
      if (!S.discovered) {
        await Net.discover();
        S.discovered = true;
      }
      const meta = await Net.meta();
      S.meta = meta;
      S.actions = meta.actions || {};
      S.season = meta.season || '';
      anchorServerTime(meta.serverTime);
      emit('meta', meta);
      return meta;
    })();
    metaTask = task.catch((e) => { metaTask = null; throw e; });
    return metaTask;
  }
