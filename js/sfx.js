// js/sfx.js — HD 版音效（audio/ 下的 wav / mp3）：战斗动作、技能与胜负结算。
//
// 触发点照原版 HD 客户端（reference/HD-version 的 ssdz-pkg2.js）：
//   · playAudioEffect  → 单声道式：新的打断旧的（win/lose、各武技起手）
//   · playAudioEffect2 → 可叠播：受击 hit.wav、装死、龟甲术、绝对防御、跑动、倒地
// 这里统一用「每个音效最多 N 个实例」的小池子，够用又不丢短音。
// 接线在 js/ssfight/ui-fight.js；音量/静音跟随设置里的音乐音量（window.Main.volume）。
(function () {
  'use strict';
  if (typeof window === 'undefined') return;

  var FILES = {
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
    win: 'win.mp3',
    lose: 'lose.mp3',
  };
  var BASE = 'audio/';
  // 相对 BGM 的 BASE_VOLUME(0.35)：音效稍响一点，但同样受设置里的音量/静音约束。
  var GAIN = 0.5;
  var MAX_PER_KEY = 2;
  var pools = Object.create(null);
  var history = [];
  var last = null;
  var unlocked = false;

  function markUnlocked() { unlocked = true; }
  if (typeof window.addEventListener === 'function') {
    var unlockEvents = ['pointerdown', 'keydown', 'touchstart'];
    for (var i = 0; i < unlockEvents.length; i++) {
      window.addEventListener(unlockEvents[i], markUnlocked, true);
    }
  }

  function audioSettings() {
    var vol = 1, muted = false;
    try {
      if (window.Main && typeof window.Main.volume === 'function') {
        var v = Number(window.Main.volume());
        if (isFinite(v)) vol = v;
      }
    } catch (e) {}
    try { muted = window.localStorage && localStorage.getItem('ssdz_music_muted') === '1'; } catch (e) {}
    return { vol: Math.max(0, Math.min(1, vol)), muted: muted };
  }

  function play(key) {
    var file = FILES[key];
    if (!file) return false;
    last = { key: key, file: BASE + file, at: Date.now(), ok: null, err: '' };
    history.push(last);
    if (history.length > 60) history.shift();
    var entry = last;
    if (typeof Audio === 'undefined') return true;
    var st = audioSettings();
    if (st.muted || st.vol <= 0) return true;
    var vol = Math.min(1, Math.max(0.05, GAIN * (0.4 + 0.6 * st.vol)));
    var pool = pools[key];
    if (!pool) pool = pools[key] = [];
    var a = null;
    for (var i = 0; i < pool.length; i++) {
      if (pool[i].paused || pool[i].ended) { a = pool[i]; break; }
    }
    if (!a) {
      if (pool.length < MAX_PER_KEY) {
        a = new Audio();
        a.preload = 'auto';
        pool.push(a);
      } else {
        // 池子满了：从头重播最早的那个（短音效叠播上限 2 个）。
        a = pool.shift();
        pool.push(a);
      }
    }
    try {
      if (!a.src || a.src.indexOf(file) < 0) a.src = BASE + file;
      a.loop = false;
      a.muted = false;
      a.volume = vol;
      try { a.currentTime = 0; } catch (e) {}
      var p = a.play();
      if (p && typeof p.then === 'function') {
        p.then(function () { entry.ok = true; }, function (e) { entry.ok = false; entry.err = String(e && e.name || e); });
      }
    } catch (e) {}
    return true;
  }

  function stopAll() {
    for (var key in pools) {
      var pool = pools[key];
      for (var i = 0; i < pool.length; i++) {
        try { pool[i].pause(); pool[i].currentTime = 0; } catch (e) {}
      }
    }
  }

  window.SfSfx = Object.freeze({
    play: play,
    stopAll: stopAll,
    files: Object.freeze(FILES),
    unlocked: function () { return unlocked; },
    last: function () { return last; },
    history: function () { return history.slice(); },
  });
})();
