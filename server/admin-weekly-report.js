'use strict';
// server/admin-weekly-report.js — 只读预览天梯周报正文：不换周、不发帖、不写 meta
// 用法：DATA_DIR=/var/lib/ssdz node server/admin-weekly-report.js [--week 2026-12-07] [--json]

const db = require('./db');
const settlement = require('./game/settlement');

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : '';
}

const preview = settlement.weeklyReportPreview(argOf('--week'));
const posted = db.get('SELECT id, created_at FROM forum_posts WHERE request_key = ?',
  'ladder-report:' + preview.week);

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify({ ...preview, posted: posted || null }, null, 2) + '\n');
} else {
  console.log('周键 ' + preview.week + ' ~ ' + preview.end
    + '（积分：' + preview.sources.divisions + '，玩家：' + preview.sources.players + '）');
  console.log('发帖状态：' + (posted
    ? '已发布 #' + posted.id + '（' + new Date(Number(posted.created_at)).toISOString() + '）'
    : '尚未发布'));
  console.log('');
  console.log(preview.body);
}
