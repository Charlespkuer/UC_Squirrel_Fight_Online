'use strict';
// 只使用内存数据库，不连接运行中的游戏。
const assert = require('node:assert/strict');
const path = require('node:path');
process.env.GAME_ROOT = path.resolve(__dirname, '..');
const db = require('../server/db');
db.open({ file: ':memory:', dir: __dirname });
assert.equal(db.get('PRAGMA database_list').file, '');
const runtime = require('../server/game/runtime');
const holiday = require('../server/game/holiday');
const social = require('../server/api/social');
const store = require('../server/game/store');
const actions = require('../server/game/actions');
runtime.boot();
try {
  const midnight = date => Date.parse(date + 'T00:00:00+08:00');
  const jan = midnight('2027-01-01'), spring = midnight('2027-02-06'), qixi = midnight('2027-08-08');
  assert.deepEqual(holiday.events(2027).map(e => e.at), [jan, spring, qixi]);
  assert.deepEqual(holiday.events(2028).map(e => e.at), [midnight('2028-01-01'), midnight('2028-08-26')]);
  const insert = (name, time) => Number(db.run(
    "INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at) VALUES(?,?,'','','',?)",
    name, name, time).lastInsertRowid);
  const id = insert('old', jan - 1);
  insert('later', jan + 1);
  store.createSave(id, '节日');
  assert.equal(holiday.catchUp(jan - 1), 0);
  assert.equal(holiday.catchUp(jan), 1);
  assert.equal(holiday.catchUp(spring - 1), 0);
  assert.equal(holiday.catchUp(spring), 2);
  assert.equal(holiday.catchUp(qixi - 1), 0);
  insert('late', qixi + 1);
  assert.equal(holiday.catchUp(qixi + 86400000), 2);
  assert.equal(holiday.catchUp(qixi + 86400000), 0);
  assert.equal(db.get('SELECT count(*) n FROM messages').n, 5);
  const rows = db.all('SELECT * FROM messages WHERE account_id=? ORDER BY created_at', id);
  const gifts = rows.map(r => JSON.parse(r.payload));
  assert.deepEqual(gifts.map(g => g.title), ['元旦快乐！','新年快乐！','七夕快乐']);
  assert.deepEqual(gifts.map(g => g.props), [{38:5},{38:5},{122:10}]);
  const claim = row => social.claimMail({ account: { id }, body: { id: row.id } });
  store.runOnSave(id, ({save}) => { save.props[38] = 9998; });
  assert.throws(() => claim(rows[0]), /上限/);
  store.runOnSave(id, ({save}) => { delete save.props[38]; });
  for (const row of rows) {
    assert.equal(claim(row).already, false);
    assert.equal(claim(row).already, true);
  }
  const before = store.peek(id);
  assert.equal(before.props[38], 10);
  assert.equal(before.props[122], 10);
  const use = pid => actions.execute({ accountId:id, name:'useProp', args:[pid], rev:store.getRow(id).revision }).result;
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const g = use(38).rewards[0].count;
    assert.ok(Number.isInteger(g) && g >= 80 && g <= 120);
    total += g;
  }
  assert.equal(store.peek(id).goldPoint - before.goldPoint, total);
  assert.equal(use(38).ok, false);
  for (let i = 0; i < 10; i++) {
    const prizes = use(122).rewards;
    assert.ok([1, 2].includes(prizes.length));
    assert.equal(new Set(prizes.map(r => r.kind + r.id)).size, prizes.length);
    for (const r of prizes) {
      const spec = [State.QUEST_GOLD, State.QUEST_EXP, ...State.QUEST_EXTRA_POOL].find(t => (t.kind || 'prop') === r.kind && t.id === r.id);
      assert.ok(spec && r.count >= spec.range[0] && r.count <= spec.range[1]);
    }
  }
  assert.equal(use(122).ok, false);
  assert.equal(holiday.catchUp(midnight('2028-01-01')), 3);
  console.log('PASS 节日日期、注册截止、补投去重、满包、领取与逐件使用');
} finally { db.close(); }
