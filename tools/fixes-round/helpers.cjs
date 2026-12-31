'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ROOT = path.resolve(__dirname, '../..');

function readSrc(...parts) { return fs.readFileSync(path.join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n'); }

// 仅共享编译后的脚本。每次 setup 都有独立的全局对象、存档、随机流和时间。
const scripts = [
  'js/gamedict.js', 'js/gamedata.js', 'js/tower-data.js', 'js/state.js',
  'js/sim.js', 'js/tower.js', 'js/tower-plot.js',
].map(filename => new vm.Script(readSrc(filename), { filename }));

function setup() {
  const store = new Map();
  class CD extends Date { static now() { return new Date(2026, 8, 26, 12).getTime(); } }
  const c = { Date: CD, location: { search: '?qa=1' }, console, localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
  c.window = c; c.self = c;
  vm.createContext(c);
  for (const script of scripts) script.runInContext(c);
  c.State.newGame('本轮回归');
  const S = c.State.state();
  S.level = 70;
  S.props[23] = 30;
  for (let i = 1; i <= 36; i++) S.stages[i] = { npcIndex: 3, passed: true };
  c.__seed = (n) => vm.runInContext(
    'Math.random=(function(){let s=' + n + ';return function(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};})();', c);
  // 随机用例依赖固定的场次与商店节奏，需要改流程的用例显式发牌或恢复自动开店。
  c.Tower._debugSetNoFlowBuffs(true);
  c.Tower._debugSetNoMintShop(true);
  c.__rand = (v) => vm.runInContext(
    '(function(){var v=' + Number(v) + ';Math.random=function(){return v;};return true;})()', c);
  c.Tower._debugSetLayer(9);
  assert.ok(c.Tower.startEndlessRun().ok, '应该能开一局无尽塔');
  c.Tower._debugSetEndlessLayer(20);
  return c;
}

const PLAYER = () => ({ name: '玩家', level: 70, power: 140, agility: 120, speed: 120, maxHp: 2000, hp: 2000,
  baseStats: { power: 140, agility: 120, speed: 120 }, weapons: [{ id: 1, level: 15 }], skills: [], wears: [], effects: {}, masterLevel: 0 });

function withEnv(c, envs, player) {
  let run = c.Tower._debugRun('endless');
  if (run.attempt) { c.Tower.reportBattle('endless', run.attempt, true, 1, null); run = c.Tower._debugRun('endless'); }
  run.env = envs; run.choices = null; run.phase = null;
  const nx = c.Tower.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应该能开出下一场：' + ((nx && nx.msg) || ''));
  const me = player || PLAYER();
  nx.adjustMe(me);
  const after = c.Tower._debugRun('endless');
  if (after.attempt) c.Tower.reportBattle('endless', after.attempt, true, 1, null);
  return { foe: nx.foe, me, nx };
}

function foeOf(c, id, kind, layer) {
  if (layer) c.Tower._debugSetEndlessLayer(layer);
  let run = c.Tower._debugRun('endless');
  if (run.attempt) { c.Tower.reportBattle('endless', run.attempt, true, 1, null); run = c.Tower._debugRun('endless'); }
  run.plan = [{ kind: kind || 'squirrel', id }, { kind: 'hero', anim: 'tl' }];
  run.idx = 0; run.env = []; run.choices = null; run.phase = null;
  const nx = c.Tower.nextBattle('endless');
  assert.ok(nx && nx.ok !== false, '应该能造出 ' + id + '：' + ((nx && nx.msg) || ''));
  return nx.foe;
}

const FLOW_BUFFS = ['E01', 'E15', 'E16', 'E17'];
function safeChoiceIndex(choices) {
  const list = Array.isArray(choices) ? choices : [];
  const i = list.findIndex((c) => c && FLOW_BUFFS.indexOf(c.id) < 0);
  return i < 0 ? 0 : i;
}

const cases = [];
function test(name, fn) {
  if (cases.some(([label]) => label === name)) throw new Error('重复用例 ' + name);
  cases.push([name, fn]);
}

module.exports = { assert, fs, path, vm, ROOT, readSrc, setup, PLAYER, withEnv, foeOf, safeChoiceIndex, cases, test };
