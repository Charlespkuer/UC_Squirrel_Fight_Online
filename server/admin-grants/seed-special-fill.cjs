#!/usr/bin/env node
'use strict';
// --players 100530 --start 2026-12-13 --days 88 [--apply]，撤销用 --remove --apply。
process.env.DATA_DIR = process.env.DATA_DIR || '/var/lib/ssdz';
const db = require('../db');
const { localDate } = require('../config');
const { parseArgs } = require('node:util');
const { targets, accountOf } = require('./targets.cjs');
const { keyFor, windowFor, active } = require('../game/tribute-pass');
const str = { type: 'string' }, flag = { type: 'boolean' };
const { values: v } = parseArgs({ options: {
  players: str, accounts: str, start: str, days: str, end: str, remove: flag, apply: flag, 'dry-run': flag,
} });
if ((v.apply && v['dry-run']) || (v.days !== undefined && v.end !== undefined) ||
    (v.remove && [v.start, v.end, v.days].some(x => x !== undefined))) throw new Error('参数冲突');
const pass = v.remove ? null : windowFor(v.start ?? localDate(), Number(v.days ?? 88), v.end);
db.open({ readOnly: !v.apply });
const run = () => targets(process.argv.slice(2)).map(id => {
  const { name } = accountOf(id);
  const before = active(id);
  if (v.apply) db.metaSet(keyFor(id), JSON.stringify(pass));
  return { id, name, activeBefore: before, pass, applied: !!v.apply };
});
console.log(JSON.stringify(v.apply ? db.tx(run) : run()));
db.close();
