// 战斗音效。预解码后从有效起音前约 10–25 ms 开始，不改动原始音频。
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  const FILES = {
    normalAttack: 'normalAttack.wav',
    weaponAttack: 'weaponAttack.wav',
    throwWeapon: 'throwWeapon.wav',
    fthj: 'fthj.wav',
    hit: 'hit.wav',
    runAround: 'runAround.wav',
    Die: 'Die.wav',
    fakeDie: 'fakeDie.wav',
    guijia: 'guijia.wav',
    yeqiuPunch: 'yeqiuPunch.wav',
    masterCome: 'masterCome.wav',
    spiritOut: 'spiritOut.wav',
    tongling: 'tongling.wav',
    absDefense: 'absDefense.wav',
    eatNut: 'eatNut.wav',
    magnetic: 'magnetic.wav',
    luckyStrike: 'luckyStrike.wav',
    landlordDeal: 'landlord-deal.mp3', landlordCard: 'landlord-card.mp3', landlordBomb: 'landlord-bomb.mp3',
    landlordWin: 'landlord-win.mp3',
    landlordLoss: 'landlord-loss.mp3',
    win: 'win.mp3',
    lose: 'lose.mp3',
  };
  const BASE = 'audio/';

  // [起播毫秒, 相对增益]。短促的受击与龟甲峰值高，长技能给对白与尾音留余量。
  const mix = {
    normalAttack: [345, .31], weaponAttack: [110, .46], throwWeapon: [350, .35],
    fthj: [610, .47], hit: [0, .30], runAround: [5, .39], Die: [130, .43],
    fakeDie: [590, .52], guijia: [60, .32], yeqiuPunch: [10, .35],
    masterCome: [5, .48], spiritOut: [25, .43], tongling: [345, .41],
    absDefense: [15, .60], eatNut: [145, .49], magnetic: [10, .53],
    landlordDeal: [0, .42], landlordCard: [0, .25], landlordBomb: [0, .36],
    landlordWin: [0, .65], landlordLoss: [0, .65],
    luckyStrike: [70, .55], win: [75, .37], lose: [120, .38],
  };
  const buffers = new Map(), pending = new Map(), active = new Set();
  const history = [];
  let ctx, master, last = null;
  function effectsOn() {
    try {
      const m = window.Main;
      if (m && typeof m.isSfxEnabled === 'function') return m.isSfxEnabled() !== false;
      return window.localStorage.getItem('ssdz_music_sfx') !== '0';
    } catch (_) { return true; }
  }
  function volume() {
    try {
      const m = window.Main;
      if (!effectsOn()) return 0;
      if (m && m.isMuted ? m.isMuted() : window.localStorage.getItem('ssdz_music_muted') === '1') return 0;
      const v = m && m.volume ? Number(m.volume()) : 1;
      return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
    } catch (_) { return 1; }
  }
  function stop(v) {
    if (!active.delete(v)) return;
    if (v.audio) { v.audio.pause(); return; }
    // 切换动作时用很短的淡出，避免直接截断波形引入爆音。
    const now = ctx.currentTime;
    v.gain.gain.setTargetAtTime(0, now, .004);
    v.source.stop(now + .02);
  }
  function stopAll() { active.forEach(stop); }
  function syncVolume() {
    const vol = volume();
    if (master) master.gain.value = vol;
    if (!vol) stopAll();
    else active.forEach(v => { if (v.audio) v.audio.volume = vol * v.level; });
    return vol;
  }
  function unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      if (!ctx) {
        ctx = new Context({ latencyHint: 'interactive' });
        master = ctx.createGain();
        master.connect(ctx.destination);
        syncVolume();
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (_) { ctx = null; }
  }
  function load(key) {
    if (buffers.has(key)) return Promise.resolve(true);
    if (pending.has(key)) return pending.get(key);
    const task = fetch(BASE + FILES[key]).then(r => {
      if (!r.ok) throw Error(String(r.status));
      return r.arrayBuffer();
    }).then(bytes => new Promise((ok, fail) => ctx.decodeAudioData(bytes, ok, fail)))
      .then(buf => { buffers.set(key, buf); return true; }, () => false)
      .finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  }
  const battleKeys = [], landlordKeys = [];
  for (const key of Object.keys(FILES)) {
    (key.startsWith('landlord') ? landlordKeys : battleKeys).push(key);
  }
  function prepare(scene) {
    unlock();
    if (!ctx || !volume() || typeof fetch !== 'function') return Promise.resolve([]);
    return Promise.all((scene === 'landlord' ? landlordKeys : battleKeys).map(load));
  }
  if (window.addEventListener) {
    // 部分触屏浏览器到抬手才提供用户激活权限。
    for (const event of ['pointerdown', 'pointerup', 'keydown', 'touchstart', 'touchend', 'click']) {
      window.addEventListener(event, () => {
        if (!ctx || ctx.state !== 'running') unlock();
      }, { capture: true, passive: true });
    }
  }

  function play(key, options = {}) {
    if (!Object.prototype.hasOwnProperty.call(FILES, key)) return false;
    const entry = last = { key, file: BASE + FILES[key], at: Date.now(), ok: null, err: '' };
    history.push(entry);
    if (history.length > 60) history.shift();
    const vol = syncVolume();
    if (!vol || (typeof document !== 'undefined' && document.hidden)) return true;
    const [ms, gain] = mix[key];
    const level = gain * (options.soft ? .64 : 1);
    const result = key === 'win' || key === 'lose';
    const channel = result ? 'result' : options.attack ? 'attack' : key;
    if (result) stopAll();
    // 倍速下只收掉上一手的长尾，不变调，也不截断正在叠播的短打击。
    if (options.attack) active.forEach(v => { if (v.reaction) stop(v); });
    const playing = Array.from(active).filter(v => v.channel === channel);
    const limit = key === 'hit' ? 3 : 1;
    while (playing.length >= limit) stop(playing.shift());
    const v = { channel, level, reaction: ['guijia', 'absDefense', 'fakeDie'].includes(key) };
    const buffer = buffers.get(key);
    if (ctx && ctx.state === 'running' && buffer) {
      try {
        v.source = ctx.createBufferSource();
        v.source.buffer = buffer;
        v.gain = ctx.createGain();
        v.gain.gain.value = 0;
        v.gain.gain.linearRampToValueAtTime(level, ctx.currentTime + .002);
        v.source.connect(v.gain);
        v.gain.connect(master);
        v.source.onended = () => { active.delete(v); v.source.disconnect(); v.gain.disconnect(); };
        v.source.start(0, ms / 1000);
        active.add(v);
        entry.ok = true;
        entry.backend = 'buffer';
        return true;
      } catch (_) { /* WebView 解码或设备切换失败时走媒体元素。 */ }
    }
    // 首次进入尚未解码或 Web Audio 不可用时直接播，不排队补播过时的打击。
    if (typeof Audio === 'undefined') return true;
    if (ctx && !buffer && typeof fetch === 'function') load(key);
    const fail = e => { entry.ok = false; entry.err = String(e && e.name || e); active.delete(v); };
    try {
      entry.backend = 'media';
      const a = v.audio = new Audio(entry.file);
      a.volume = level * vol;
      a.onended = () => active.delete(v);
      a.onerror = fail;
      try { a.currentTime = ms / 1000; } catch (_) {
        a.onloadedmetadata = () => { if (active.has(v)) a.currentTime = ms / 1000; };
      }
      active.add(v);
      Promise.resolve(a.play()).then(() => { entry.ok = true; }, fail);
    } catch (e) { fail(e); }
    return true;
  }
  window.SfSfx = Object.freeze({
    play, prepare, stopAll, syncVolume, files: Object.freeze(FILES),
    unlocked: () => !!ctx && ctx.state === 'running', last: () => last, history: () => history.slice(),
  });
})();
