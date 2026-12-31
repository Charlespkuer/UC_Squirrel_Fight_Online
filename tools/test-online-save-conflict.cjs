'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
process.env.GAME_ROOT = path.resolve(__dirname, '..');
const db = require('../server/db');
const store = require('../server/game/store');

test('读档后另一个写入者已提交，旧快照不能回退版本或覆盖新道具', () => {
  db.open({ file: ':memory:', dir: __dirname });
  try {
    assert.equal(db.get('PRAGMA database_list').file, '');
    require('../server/game/runtime').boot();
    const id = Number(db.run(
      "INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at) VALUES('测试','0001','','','',?)",
      Date.now()).lastInsertRowid);
    store.createSave(id, '测试');

    // 固定执行顺序：A 在事务外读，B 连续提交两次，A 拿着最初那一行进入写事务。
    const stale = store.getRow(id);
    for (let i = 0; i < 2; i++) {
      db.tx(() => store.runOnSave(id, ({ save }) => { save.props[13] = (save.props[13] || 0) + 7; }));
    }
    const latest = store.getRow(id);
    assert.equal(latest.revision, stale.revision + 2);
    assert.throws(() => db.tx(() => store.runOnSave(id, ({ api }) => api.setTutorialStep(8),
      { row: stale, expectRev: stale.revision })), { code: 'CONFLICT', extra: { rev: latest.revision } });
    const current = store.getRow(id);
    assert.equal(current.revision, latest.revision);
    assert.deepEqual(current.payload, latest.payload);
  } finally {
    db.close();
  }
});
