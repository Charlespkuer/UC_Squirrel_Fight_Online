  const ICON_DIRS = { gear: 'gear', weapon: 'weapon', skill: 'skill', prop: 'prop' };

  const BUFF_PROPS = [[3, '力量+20%'], [4, '敏捷+20%'], [5, '速度+20%'], [7, '挑战经验+40%'], [41, '力量+40%'], [42, '敏捷+40%'], [43, '速度+40%'], [44, '挑战经验+60%']];
  let buffSignature = '';
  // 只服务 canvas 主界面 / DOM 回退头像；经典模式首屏由 SfUiMain 接管，不要在模块加载时
  // 先拉这三张图。用到哪张再建哪张。
  const PORTRAIT_SRC = {
    classic: 'images/ui/characters/squirrel-classic.png',
  };
  const portraits = Object.create(null);
  function portraitImage(key) {
    if (!portraits[key]) {
      const img = new Image();
      img.src = PORTRAIT_SRC[key];
      portraits[key] = img;
    }
    return portraits[key];
  }

  function bind(root, actions) {
    $$('[data-action]', root).forEach(b => {
      // ⚠ 没登记的动作不要碰：同一棵 DOM 可能被二次 bind —— 弹窗是先由 modal()
      const f = actions[b.dataset.action];
      if (!f) return;
      b.onclick = () => {

        if (b.classList && (b.classList.contains('uc-tab') || b.classList.contains('sf-feedback'))) popTap(b, () => f(b));
        else f(b);
      };
    });
  }

  // 注意与主界面那颗不是同一套画稿 —— 主界面（非 ssflight 的经典首页）用的是资源图集
  const GOLD_ICON = 'images/ui/icons/gold-acorn.svg';
  function goldIcon(cls) { return '<img alt="" class="' + (cls || '') + '" src="' + GOLD_ICON + '">'; }

  function giftIcon(id) { return Number(id) === 8 ? goldIcon() : icon('prop', id); }

  function goldPrice(n, title) {
    const num = Math.max(0, Number(n) || 0);
    return '<span class="gold-price"' + (title ? ' title="' + esc(title) + '"' : '') +
      ' role="img" aria-label="' + esc((title ? title + '：' : '') + num + ' 金松果') + '">' +
      goldIcon('gold-price-art') + '<b>' + num + '</b></span>';
  }
// 尺寸下边缘都干净（纯 CSS 百分背景在 Chrome 上切不出正确的字）。

  const numeral = (n) => String(n == null ? '' : n).replace(/[^0-9%×/.,:+-]/g, '');

  // 数字直接用 CSS 文本（原版位图数字条已退役）；保留入口给缩放 / 切页后的统一重排。
  function renderNumbers() {}

  function num(value) {
    const text = numeral(value);
    return '<span class="num plain" data-text="' + esc(text) + '" style="--n:' + text.length + '" role="img" aria-label="' + esc(text) + '"><u>' + esc(text) + '</u></span>';
  }

  function setNum(host, value) {
    if (!host) return;
    const text = numeral(value);
    if (host.dataset.text === text) return;
    host.dataset.text = text;
    host.style.setProperty('--n', text.length);
    const u = $('u', host);
    if (u) u.textContent = text;
  }

  // 原版道具库元件导出的无框矢量（`images/ui/icons/prop/prop-<id>.svg`）；
  // 77/78/80/89 原版没有导出元件，按联机自建美术画成同一套矢量。
  const PROP_SVG_IDS = new Set([
    1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23,
    24, 25, 26, 28, 29, 30, 31, 32, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46,
    47, 48, 49, 50, 51, 67, 68, 69, 70, 71, 72, 73, 74, 76, 77, 78, 79, 80, 81, 82, 84, 85, 86, 87, 88, 89, 90,
    101, 102, 103, 104, 105, 106, 107,
    115, 116, 117, 118, 119, 120, 121, 122, 123,
  ]);
  // 修改静态 SVG 后把 id 加到这里，换 URL 让 1 年 immutable 的旧图失效。
  const PROP_SVG_REV = new Set([
    1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13, 16, 17, 18, 19, 28, 29, 30, 31, 32, 38, 41, 42, 43, 44, 50,
    67, 68, 69, 70, 71, 72, 73, 74, 76, 77, 78, 79, 80, 81, 82, 84, 85, 88, 90,
    101, 102, 103, 104, 105, 106, 107, 115, 116, 117, 118, 119, 120, 121,
  ]);
  // 没有对应矢量时的透明占位：不要回退到 PNG，也不要用空 src（会重新请求当前页）。
  const ICON_BLANK = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E';
  // 道具图标路径：有原版无框矢量就走 SVG，没有就占位（联机版不再有 PNG 道具图）。
  function propIconSrc(id) {
    const n = Number(id);
    if (!PROP_SVG_IDS.has(n)) return ICON_BLANK;
    return 'images/ui/icons/prop/prop-' + n + '.svg' + (n === 82 || n === 84 || n === 85 ? '?v=13' : (PROP_SVG_REV.has(n) ? '?v=12' : ''));
  }
  /* 把 <img src="*.svg"> 换成内联 <svg>，只给「需要按画面实际占位重设 viewBox」的地方用
   *（抽奖格子的道具图标：原版矢量各家留白差很多，同尺寸格子会一大一小）。
   * 渐变 id 必须加实例前缀，否则多个图标共用同名 id 会串色。 */
  const SVG_TEXT_CACHE = new Map();
  let svgInlineSeq = 0;
  function svgText(url) {
    const key = String(url);
    if (SVG_TEXT_CACHE.has(key)) return SVG_TEXT_CACHE.get(key);
    const pending = fetch(key, { cache: 'force-cache' })
      .then((r) => { if (!r || !r.ok) throw new Error('icon ' + key); return r.text(); })
      .catch((e) => { SVG_TEXT_CACHE.delete(key); throw e; });
    SVG_TEXT_CACHE.set(key, pending);
    return pending;
  }
  function namespaceSvgIds(svg, prefix) {
    const ids = [...svg.querySelectorAll('[id]')].map((n) => n.getAttribute('id')).filter(Boolean);
    for (const id of ids) {
      const safe = prefix + id.replace(/[^\w.-]/g, '_');
      for (const node of svg.querySelectorAll('[id]')) {
        if (node.getAttribute('id') === id) node.setAttribute('id', safe);
      }
      for (const node of svg.querySelectorAll('*')) {
        for (const attr of [...node.attributes]) {
          if (attr.value.indexOf('#' + id) < 0) continue;
          node.setAttribute(attr.name, attr.value.split('#' + id).join('#' + safe));
        }
      }
    }
  }
  /** 返回 Promise<svg>；失败/不需要内联时给 null。 */
  function inlineSvgIcon(img) {
    if (!img || img.tagName !== 'IMG' || img.dataset.svgInline) return Promise.resolve(null);
    const raw = img.getAttribute('src');
    if (!raw || /^(data|blob):/i.test(raw) || !/\.svg(?:$|[?#])/i.test(raw)) return Promise.resolve(null);
    const box = img.getBoundingClientRect();
    if (!(box.width > 1 && box.height > 1)) return Promise.resolve(null);
    img.dataset.svgInline = '1';
    const cs = getComputedStyle(img);
    const prev = img.style.visibility;
    img.style.visibility = 'hidden';
    return svgText(raw).then((text) => {
      if (!img.isConnected) return null;
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const svg = doc.documentElement;
      if (!svg || svg.nodeName.toLowerCase() !== 'svg') throw new Error('bad svg ' + raw);
      namespaceSvgIds(svg, 'sfi' + (++svgInlineSeq) + '_');
      svg.setAttribute('class', (img.className || '') + ' sf-inline-icon');
      svg.setAttribute('role', 'img');
      if (img.alt) svg.setAttribute('aria-label', img.alt);
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', '100%');
      svg.style.cssText = 'width:' + cs.width + ';height:' + cs.height + ';position:' + cs.position +
        ';left:' + cs.left + ';top:' + cs.top + ';margin:' + cs.margin + ';display:' + cs.display +
        ';opacity:' + cs.opacity + ';visibility:' + prev + ';pointer-events:' + cs.pointerEvents +
        ';transform:' + cs.transform + ';filter:' + cs.filter + ';vertical-align:' + cs.verticalAlign + ';';
      img.replaceWith(svg);
      return svg;
    }).catch(() => { if (img.isConnected) img.style.visibility = prev; return null; });
  }
  // 288 件装备都有原版容器帧导出的矢量（`images/ui/icons/gear/gear-<id>-classic.svg`）；
  // 装备显示不再保留 PNG 分支，缺图时由 `<img>` 的 onerror 收口，不能又冒出第二套格式。
  const GEAR_ICON_MAX = 288;
  function gearIconSrc(id) {
    const n = Number(id) || 0;
    if (n < 1 || n > GEAR_ICON_MAX) return ICON_BLANK;
    return 'images/ui/icons/gear/gear-' + n + '-classic.svg?v=5';
  }
  function atlasIcon(kind, id, locked) {
    // 图标按类型分了目录（`images/ui/icons/<类型>/<类型>-<id>[-locked].svg`），kind 是运行时
    // 变量，所以查 ICON_DIRS 表 —— 不能再拼死路径（漏改这里会让背包/融合的图标全裂）。
    const dir = ICON_DIRS[kind] || 'misc';
    if (kind === 'gear') return gearIconSrc(id);
    if (kind === 'prop') return propIconSrc(id);
    if (kind !== 'weapon' && kind !== 'skill') return ICON_BLANK;
    return 'images/ui/icons/' + dir + '/' + kind + '-' + id + (locked ? '-locked' : '') + '.svg?v=4';
  }

  const levelLabel = (level, withPrefix) => {
    const t = (window.GData && GData.trueLevel) ? GData.trueLevel(level) : 0;
    if (t > 0) return '真' + t;
    return withPrefix === false ? String(level) : 'LV' + level;
  };
  const isTrueGear = (item) => !!item && (window.GData && GData.trueLevel ? GData.trueLevel(item.level) > 0 : Number(item.level) > 10);

  function icon(kind, id, locked) {
    // 选中 / 真形态由目录格的 CSS 类表达；图标只用原版矢量，不再回退卡面截图。
    return '<img alt="" src="' + atlasIcon(kind, id, locked) + '">';
  }
