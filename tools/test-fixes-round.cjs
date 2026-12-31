#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { cases } = require('./fixes-round/helpers.cjs');

const dir = path.join(__dirname, 'fixes-round');
const groups = fs.readdirSync(dir)
  .filter(file => file.endsWith('.cjs') && file !== 'helpers.cjs')
  .map(file => path.basename(file, '.cjs')).sort();

async function main(args) {
  if (args.includes('--list')) {
    console.log(groups.join('\n'));
    return;
  }
  const selected = args.length ? [...new Set(args)] : groups;
  for (const name of selected) {
    if (!groups.includes(name)) throw new Error('未知组 ' + name + '，用 --list 查看可运行的组');
    const before = cases.length;
    require(path.join(dir, name + '.cjs'));
    if (cases.length === before) throw new Error(name + ' 没有注册用例');
  }
  if (!cases.length) throw new Error('没有发现回归用例');

  let failed = 0;
  for (const [name, fn] of cases) {
    try {
      await fn();
      console.log('PASS ' + name);
    } catch (e) {
      failed++;
      console.log('FAIL ' + name + ' | ' + (e && e.message));
      if (process.env.SSDZ_VERBOSE) console.log(e && e.stack);
    }
  }
  console.log(failed ? `\n${failed} 项失败` : `\n全部通过（${cases.length} 项）`);
  process.exitCode = failed ? 1 : 0;
}

main(process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
