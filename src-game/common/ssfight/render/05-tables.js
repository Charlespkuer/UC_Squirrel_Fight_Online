  async function fetchJsonRetry(file) {
    try { return await fetchJson(file); }
    catch (e) { return fetchJson(file, true); }
  }
  async function load() {
    if (bundle) return bundle;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      const [tl, tags, textFields] = await Promise.all([
        fetchJsonRetry('timeline.json'),
        fetchJsonRetry('tags.json'),
        // EditText boxes/alignment come from SWF metadata, not exported glyph baselines.
        fetchJsonRetry('textfields.json').catch(() => ({})),
      ]);
      const hash = new Map();
      for (const t of tags) hash.set(String(t.id), t);
      bundle = { timeline: tl, tags, hash, textFields, extraLists: new Map() };
      return bundle;
    })();
    try { return await loadPromise; }
    finally { loadPromise = null; }
  }
  function loaded() { return !!bundle; }

  function rebuildHash(clearBBox) {
    const hash = new Map();
    for (const t of bundle.tags) hash.set(String(t.id), t);
    for (const [file, list] of bundle.extraLists) {
      const exactGear = file === 'tags-gear.json' || file === 'tags-gear-color.json';
      for (const t of list) {
        const k = String(t.id);
        /* 两套装备包都从原 SWF 恢复 MATRIX 精度，共享标签在生成时校验一致。
         * 覆盖页面里同 id 的旧舍入稿；其余包不能因切页顺序把精度降回去。 */
        if (exactGear || !hash.has(k)) hash.set(k, t);
      }
    }
    bundle.hash = hash;
    /* 已量过的父容器可能依赖刚校准的子元件，下一次挂载须重新量真实边界。 */
    if (clearBBox) bboxCache.clear();
  }

  /* 小体积静态表（装备帧号 / 挂点 / 图标映射）：多个页面共用，一次会话只取一次。
   * 与 `loadExtra` 分开：tags 包会按页面释放，这些表不参与释放。 */
  const tablePromises = new Map();
  function loadTable(file) {
    const key = String(file);
    const hit = tablePromises.get(key);
    if (hit) return hit;
    const pending = fetchJsonRetry(key).catch((e) => {
      tablePromises.delete(key);
      throw e;
    });
    tablePromises.set(key, pending);
    return pending;
  }
