  // 联机版在 53/59/65 级静默发 1 本属性书。
  const ATTRIBUTE_BOOK_LEVELS = window.__SSDZ_ONLINE__ ? [53, 59, 65] : [];
  // WS_LEVELS 按解锁等级升序排列。
  function wsLimit(level) {
    let low = 0, high = WS_LEVELS.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (WS_LEVELS[mid] <= level) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  function canLearn(kind, id) {
    // 师父驾到由师徒关系授予，普通武技池排除这一项。
    return kind !== 'skill' || Number(id) !== 13;
  }

  const ARENA_EXP = Object.freeze([150, 100, 50, 30]);
  const ARENA_HATCH = Object.freeze([40, 35, 30, 25]);
  const ARENA_FRAGMENT_SHARDS = Object.freeze([8, 6, 4, 3]);
  const ARENA_ENTRY_COST = 30;
