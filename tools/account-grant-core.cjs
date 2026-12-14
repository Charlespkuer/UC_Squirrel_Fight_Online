'use strict';
const path = require('node:path');
const fs = require('node:fs');
const cfg = JSON.parse(Buffer.from(process.env.SSDZ_ITEM_REQUEST, 'base64').toString('utf8'));
const { GAME_ROOT, DATA_DIR } = process.env;
if (!GAME_ROOT || !DATA_DIR || !fs.existsSync(path.join(DATA_DIR, 'ssdz.db'))) throw Error('Missing target database');
const script = cfg.mode === 'pass' ? 'seed-special-fill.cjs' : 'gift-black-set.cjs';
const file = path.join(GAME_ROOT, 'server/admin-grants', script);
const args = cfg.player_id != null ? ['--players', String(cfg.player_id)] : ['--accounts', String(cfg.account_id)];
if (cfg.mode === 'pass') {
  if (cfg.remove) args.push('--remove');
  for (const k of ['start', 'end', 'days']) if (cfg[k] != null) args.push('--' + k, String(cfg[k]));
} else if (cfg.mode === 'black-set') {
  require(path.join(GAME_ROOT, 'server/game/tribute-pass')).windowFor(cfg.date, 1);
  args.push('--date', cfg.date);
} else throw Error('Unknown grant');
if (cfg.apply === true) args.push('--apply');
process.argv = [process.execPath, file, ...args];
require(file);
