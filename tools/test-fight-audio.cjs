'use strict';
// node tools/test-browser-regression.cjs --audio，沿用临时库、隔离账号与静音的 Chromium。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkAudio({ send, evaluate, waitFor }) {
  if (process.argv.includes('--touch')) {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 2, y: 2 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', {
        type, x: 2, y: 2, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1,
      });
    }
  }
  await evaluate(fs.readFileSync(path.join(__dirname, '../scripts/hd-showcase/data.js'), 'utf8') + ';true');
  const counts = await evaluate(`(async () => {
    Main.setMuted(false);
    Main.setVolume(.65);
    const loaded = await SfSfx.prepare();
    const start = AudioBufferSourceNode.prototype.start;
    window.cues = [];
    AudioBufferSourceNode.prototype.start = function (when, offset) {
      const buffer = this.buffer, x = buffer.getChannelData(0);
      let i = Math.round(offset * buffer.sampleRate);
      while (i < x.length && Math.abs(x[i]) < .032) i++;
      cues.push({ key: SfSfx.last().key, delay: Math.round((i / buffer.sampleRate - offset) * 1000) });
      return start.apply(this, arguments);
    };
    Main.setMuted(true);
    SfSfx.play('hit');
    Main.setMuted(false);
    const silent = cues.length;
    SfSfx.play('hit');
    const backend = SfSfx.last().backend;
    SfSfx.stopAll();
    cues.length = 0;
    return [loaded.length, loaded.every(Boolean), silent, backend, navigator.userActivation.hasBeenActive, document.hidden];
  })()`);
  assert.deepEqual(counts, [19, true, 0, 'buffer', true, false], '全部已解码，静音不应启动声源');

  const cards = await evaluate("SfSfx.prepare('landlord')");
  assert.deepEqual(cards, Array(5).fill(true), '独立预载五种斗地主音效');

  await evaluate(`window.replay = async function (mode) {
    window.done = false;
    const fighter = name => ({
      name, level: 30, hp: 600, maxHp: 600, power: 30, agility: 30, speed: 30,
      weapons: [{id:1, level:5}, {id:5, level:5}], skills: [], gears: [], effects: {}, pets: [],
    });
    const rounds = HD_SHOWCASE.sections[0].items
      .filter(i => i.demo && !['win','lose','Die','fight_bg','hit','luckyStrike'].includes(i.id))
      .map(i => ({...i.demo.rounds[0]}));
    rounds.unshift({attacker:0, action:'common', counterDmg:25, dmg:20, hpAfter:[575,580]});
    rounds.push({attacker:0, action:'skill', id:23, level:5, boomCount:4, dmg:600, hpAfter:[600,0]});
    const lose = mode === 'lose';
    const result = {winner: lose ? 1 : 0, rounds: lose ?
      [{attacker:1, action:'common', dmg:600, hpAfter:[0,600]}] : rounds};
    window.ctrl = await SfFight.run({me:fighter('A'), foe:fighter('B'), result,
      kind:'challenge', skipChest:true, collectDrops:false, allowSkip:true, speedMax:3,
      onEnd(){ window.done = true; }, onError(e){ window.done = String(e); }});
    const speed = document.querySelector('button[aria-label^="切换战斗速度"]');
    if (mode === 'win' && speed) { speed.click(); speed.click(); }
    return SfFight.active().speed;
  }; true`);
  for (const mode of ['win', 'lose']) {
    const speed = await evaluate('replay("' + mode + '")');
    console.log(mode, 'speed', speed);
    assert.equal(speed, mode === 'win' ? 3 : 1);
    await waitFor('window.done', 125000, mode);
    assert.equal(await evaluate('window.done'), true);
  }
  const shots = await evaluate('cues');
  const keys = shots.map(x => x.key);
  assert.deepEqual(keys.slice(0, 4), ['normalAttack','hit','runAround','hit']);
  assert.deepEqual(keys.slice(-4), ['normalAttack','hit','Die','lose']);
  assert.equal(keys.slice(keys.indexOf('luckyStrike'), keys.indexOf('win')).filter(k => k === 'hit').length, 4);
  assert.equal(new Set(keys).size, 19, keys.join(' '));
  assert.ok(shots.every(x => x.delay >= 0 && x.delay <= 45), JSON.stringify(shots));
  console.log(keys.length, 'cues, maximum onset', Math.max(...shots.map(x => x.delay)), 'ms');
  await evaluate('cues.length=0; replay("skip")');
  await waitFor('cues.length>0', 30000, 'first attack');
  await evaluate('cues.length=0; ctrl.skip(true); true');
  await waitFor('window.done', 25000, 'skip');
  assert.deepEqual(await evaluate('cues.map(x=>x.key)'), ['win']);
  const gated = await evaluate(`(async () => {
    SfSfx.stopAll(); cues.length = 0;
    Main.setSfxEnabled(false);
    const off = { setting: Main.isSfxEnabled(), stored: localStorage.getItem('ssdz_music_sfx'), loaded: (await SfSfx.prepare()).length };
    SfSfx.play('hit');
    await new Promise(r => setTimeout(r, 60));
    off.cues = cues.length; off.ok = SfSfx.last().ok; off.lastKey = SfSfx.last().key;
    Main.setSfxEnabled(true);
    const on = { setting: Main.isSfxEnabled(), stored: localStorage.getItem('ssdz_music_sfx') };
    SfSfx.play('normalAttack');
    await new Promise(r => setTimeout(r, 60));
    on.cues = cues.length; on.ok = SfSfx.last().ok;
    SfSfx.stopAll();
    return { off, on };
  })()`);
  assert.deepEqual(gated.off, { setting: false, stored: '0', loaded: 0, cues: 0, ok: null, lastKey: 'hit' });
  assert.deepEqual(gated.on, { setting: true, stored: '1', cues: 1, ok: true });
  assert.deepEqual(await evaluate('window.__errs || []'), []);
};
