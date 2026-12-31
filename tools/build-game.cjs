#!/usr/bin/env node
// node tools/build-game.cjs [--check] [--both] [--peer <另一个仓库>]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = 'src-game';
const LOCK = SOURCE + '/common.lock.json';
const LIST = SOURCE + '/shared.json';
const exists = (root, name) => fs.existsSync(path.join(root, name));
const read = (root, name) => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const hash = text => createHash('sha256').update(text).digest('hex');
const isOnline = root => exists(root, 'scripts/index-online.html');

function list(root, dir) {
  if (!exists(root, dir)) return [];
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => {
    const name = dir + '/' + e.name;
    if (e.isSymbolicLink()) throw Error('源码目录不能使用软链接 ' + name);
    return e.isDirectory() ? list(root, name) : [name];
  }).sort();
}

function commonFiles(root) {
  const shared = JSON.parse(read(root, LIST));
  for (const file of shared) {
    if (!/^(?:js|tools)\/(?:[\w-]+\/)*[\w-]+\.c?js$/.test(file)) throw Error('公共路径无效 ' + file);
  }
  return [LIST, ...list(root, SOURCE + '/common'), ...shared].sort();
}

function snapshot(root) {
  return new Map(commonFiles(root).map(file => [file, read(root, file)]));
}

function lock(files) {
  return JSON.stringify(Object.fromEntries([...files].map(([f, s]) => [f, hash(s)])), null, 2) + '\n';
}

// 联机仓库保留可独立编译的快照。先核对上次同步的散列，防止覆盖联机侧的手改。
function planImport(root, files) {
  const last = JSON.parse(read(root, LOCK));
  const writes = new Map();
  for (const name of new Set([...commonFiles(root), ...Object.keys(last)])) {
    if (!files.has(name)) throw Error('公共清单已移除 ' + name + '，请先确认并清理联机侧旧路径');
  }
  for (const [name, source] of files) {
    if (exists(root, name)) {
      const current = read(root, name);
      if (current === source) continue;
      if (last[name] !== hash(current)) throw Error('联机侧有独立改动，先合并到单机公共源 ' + name);
    }
    writes.set(name, source);
  }
  writes.set(LOCK, lock(files));
  return writes;
}

function assemble(root, writes) {
  const from = file => writes.has(file) ? writes.get(file) : read(root, file);
  const { bundles } = JSON.parse(read(root, SOURCE + '/build.json'));
  const shared = new Set([...list(root, SOURCE + '/common'), ...writes.keys()].filter(f => f.startsWith(SOURCE + '/common/')));
  for (const name of bundles) {
    if (!/^(?:ssfight\/)?[a-z][\w-]*$/.test(name)) throw Error('入口名无效 ' + name);
    const dir = SOURCE + '/' + name;
    const parts = new Map();
    function add(file) {
      const key = path.posix.basename(file);
      if (!/^\d\d-[a-z0-9-]+\.js$/.test(key) || parts.has(key.slice(0, 2))) throw Error('源码文件名或序号冲突 ' + file);
      parts.set(key.slice(0, 2), file);
    }
    list(root, dir).forEach(add);
    for (const file of shared) {
      if (path.posix.dirname(file) !== SOURCE + '/common/' + name) continue;
      add(file);
      shared.delete(file);
    }
    const ordered = [...parts.keys()].sort().map(k => parts.get(k));
    if (!ordered.length) throw Error('缺少源码 ' + name);
    const body = ordered.map(file => {
      const code = from(file).trimEnd();
      new Script(code, { filename: file });
      return code;
    }).join('\n\n');
    const output = 'js/' + name + '.js';
    const code = '// 由 ' + dir + '/ 生成，改源文件后运行 node tools/build-game.cjs\n' +
      "(function () {\n  'use strict';\n\n" + body + '\n})();\n';
    new Script(code, { filename: output });
    writes.set(output, code);
  }
  if (shared.size) throw Error('公共源码未装配 ' + [...shared].join(', '));
  return writes;
}

function build({ root = ROOT, check = false, both = false, peer } = {}) {
  const online = isOnline(root);
  const other = peer ? path.resolve(peer) : path.resolve(root, '..', online ? 'Squirrel_Fight' : 'Squirrel_Fight_Online');
  const projects = both ? (online ? [other, root] : [root, other]) : [root];
  if (both && (!exists(projects[0], 'scripts/index.html') || !isOnline(projects[1]) || projects[0] === projects[1])) {
    throw Error('请用 --peer 指定另一个游戏仓库');
  }
  const plans = [];
  for (const dir of projects) {
    let writes = new Map();
    if (isOnline(dir)) {
      if (both) writes = planImport(dir, snapshot(projects[0]));
      else if (read(dir, LOCK) !== lock(snapshot(dir))) throw Error('联机公共副本有变动，请合并到单机源后运行 --both');
    } else {
      snapshot(dir);
    }
    for (const [file, text] of assemble(dir, writes)) {
      if (!exists(dir, file) || read(dir, file) !== text) plans.push([dir, file, text]);
    }
  }
  if (check && plans.length) throw Error('生成结果过期，运行 node tools/build-game.cjs' + (both ? ' --both' : '') +
    '\n' + plans.map(([dir, file]) => path.join(dir, file)).join('\n'));
  for (const [dir, file, text] of plans) {
    const dest = path.join(dir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text);
  }
  return plans.length;
}

module.exports = { build };
if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  const i = process.argv.indexOf('--peer', 2);
  const peer = i > 0 ? process.argv[i+1] : undefined;
  if ((i > 0 && (!peer || peer.startsWith('--'))) || [...args].some(a => !['--check', '--both', '--peer', peer].includes(a))) {
    throw Error('用法 node tools/build-game.cjs [--check] [--both] [--peer <另一个仓库>]');
  }
  const n = build({ check: args.has('--check'), both: args.has('--both') || !!peer, peer });
  console.log(n ? '游戏源码装配完成，更新 ' + n + ' 个文件' : '游戏公共代码与生成结果一致');
}
