// 临时验证：stmtCache LRU 上限 + DYNAMIC_SQL 拦截（验证后删除）
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdz-stmt-verify-'));
process.env.SSDZ_DB_PATH = path.join(tmp, 'verify.db');

const db = require('../server/db.js');
db.open();

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
}

// 1) 静态 SQL：同一语句重复 prepare，应命中缓存（返回同一对象）
const s1 = db.prepare('SELECT COUNT(*) FROM meta');
const s2 = db.prepare('SELECT COUNT(*) FROM meta');
check('静态 SQL 命中缓存（同一对象）', s1 === s2);

// 2) 静态 SQL 灌入超过上限的不同语句，缓存大小应被 LRU 压在上限内
//    上限从源码读：STMT_CACHE_MAX 未导出，用行为推断——灌 2000 条不同静态 SQL 后
//    再 prepare 最早那条，若被驱逐则不是同一对象（说明发生过驱逐）
const N = 2000;
const first = db.prepare('SELECT ' + 1 + ' FROM meta'); // 占位，确保缓存非空
const stmts = [];
for (let i = 0; i < N; i++) {
  // 每条都是不同的静态 SQL（字面量不同，正则不匹配动态模式）
  stmts.push(db.prepare('SELECT ' + i + ' AS v FROM meta'));
}
const againFirst = db.prepare('SELECT ' + 1 + ' FROM meta');
// 若 LRU 生效，最早那条已被驱逐，againFirst 是新对象
check('LRU 驱逐：灌入 ' + N + ' 条后最早语句被换出', againFirst !== first);

// 3) 动态 SQL（IN (${marks}) 形态）不进缓存：同一条动态 SQL 两次 prepare 应是不同对象
const dyn = 'SELECT COUNT(*) FROM meta WHERE 1 IN (${marks})';
const d1 = db.prepare(dyn);
const d2 = db.prepare(dyn);
check('动态 SQL 不进缓存（每次新建）', d1 !== d2);

// 4) 动态 SQL 形态的 IN (?,?) 也不进缓存
const dyn2 = 'SELECT COUNT(*) FROM meta WHERE id IN (?,?)';
const e1 = db.prepare(dyn2);
const e2 = db.prepare(dyn2);
check('IN (?,?) 形态不进缓存', e1 !== e2);

// 5) 缓存有界：灌入大量动态 SQL 后，再 prepare 一条静态 SQL 仍能正常返回（缓存未被动态 SQL 撑爆）
for (let i = 0; i < 500; i++) {
  db.prepare('SELECT COUNT(*) FROM meta WHERE 1 IN (${marks' + i + '})');
}
const afterDyn = db.prepare('SELECT COUNT(*) FROM meta');
check('动态 SQL 洪峰后静态缓存仍可用', afterDyn && typeof afterDyn.get === 'function');

// 6) 功能正确性：prepare 出的语句能真正执行
const row = db.get('SELECT COUNT(*) AS c FROM meta');
check('prepare 语句可执行且返回行', row && typeof row.c === 'number');

db.close();
fs.rmSync(tmp, { recursive: true, force: true });

console.log('\nstmtCache 验证：' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);