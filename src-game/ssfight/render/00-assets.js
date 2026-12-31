  const BASE = 'images/ssfight/ui/';
  // 主页/加载屏 3182 与村庄 7041 直连 WebP，素材表里也指向同一份，避免再拉 JPG。
  const BITMAP_WEBP = {
    'bitmap/3182_0.hd.jpg': 'bitmap/3182_0.hd.webp',
    'bitmap/7041_0.hd.jpg': 'bitmap/7041_0.hd.webp',
  };
  const BITMAP_ALIAS = {
    'bitmap/7691_0.hd.jpg': 'bitmap/3159_0.hd.jpg',
    'bitmap/3860_0.hd.jpg': 'bitmap/3182_0.hd.jpg',
  };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const XLINK = 'http://www.w3.org/1999/xlink';

  let bundle = null;
  let loadPromise = null;
  const extraPromises = new Map();
  const releaseTimers = new Map();


  // 网页端把版本带在 URL 上：服务端注入逐文件 hash 后，未改动的素材跨版本继续命中
  // 一年缓存；原生包没有这些变量，保持原路径。
  function webVersion() {
    try { return String(window.__SSDZ_WEB_VERSION__ || ''); } catch (e) { return ''; }
  }
  function fileVersion(rel) {
    try {
      const map = window.__SSDZ_ASSET_VERSIONS__;
      return map && rel && Object.prototype.hasOwnProperty.call(map, rel) ? String(map[rel] || '') : '';
    } catch (e) { return ''; }
  }
  function withVersion(url) {
    const u = String(url == null ? '' : url);
    if (!u || /^(data:|blob:|https?:|\/\/)/i.test(u)) return u;
    const v = (u.indexOf(BASE) === 0 ? fileVersion(u.slice(BASE.length)) : '') || webVersion();
    if (!v) return u;
    return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'v=' + encodeURIComponent(v);
  }


  // 取一份素材 JSON。网页端 URL 带构建号，走默认缓存（immutable 一年）；
  // 无构建号时服务端给 no-cache，`default` 会按 ETag 重新验证。
  // 失败再用 `no-store` 重取一次：WebView 里可能留着上一版 / 被截断的缓存响应。
  async function fetchJson(file, noCache) {
    const r = await fetch(withVersion(BASE + file), noCache ? { cache: 'no-store' } : { cache: 'default' });
    if (!r || !r.ok) throw new Error('素材包缺失：' + file);
    return r.json();
  }
