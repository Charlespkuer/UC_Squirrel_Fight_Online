'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.GAME_ROOT = require('node:path').resolve(__dirname, '..');
const db = require('../server/db');
const store = require('../server/game/store');

test('祭坛第四项跨读档生效，召唤证竞技场只在名次结算时掷一次双倍孵化点', () => {
  const random = Math.random;
  db.open({ file: ':memory:', dir: __dirname });
  try {
    require('../server/game/runtime').boot();
    const fight = require('../server/game/fight');
    const accountId = Number(db.run(
      "INSERT INTO accounts(name,tag,pass_hash,pass_salt,recovery_hash,created_at) VALUES('祭坛','0001','','','',?)",
      Date.now()).lastInsertRowid);
    store.createSave(accountId, '祭坛');
    const update = fn => db.tx(() => store.runOnSave(accountId, fn));
    const initial = update(({api, save}) => {
      save.level = 25;
      save.props[82] = 1;
      Math.random = () => 0.75;
      assert.equal(api.claimBuildingBuff('altar').buffId, 4);
      assert.equal(api.claimBuildingBuff('altar').already, true);
      Math.random = random;
      return save.hatchPoint || 0;
    });
    const joined = fight.arenaJoin({accountId, kind: 2, rev: initial.rev});
    fight.arenaFight({accountId, rev: joined.rev, idemKey: 'altar-semi'});
    assert.equal(store.peek(accountId).hatchPoint || 0, initial.value);
    const check = update(({api, save}) => {
      assert.equal(api.buildingDoubleRate('altar', 'arenaHatch'), 5);
      assert.equal(api.buildingDoubleRate('altar', 'stageGold'), 0);
      Math.random = () => 0.05;
      assert.equal(api.rollArenaHatch(40).hatch, 40);
      save.buildings.altar.level = 30;
      assert.equal(api.buildingDoubleRate('altar', 'arenaHatch'), 34);
      Math.random = () => 0.3399;
      for (const base of [40,35,30,25]) assert.equal(api.rollArenaHatch(base).hatch, base * 2);
      Math.random = random;
    });
    const request = {accountId, rev: check.rev, idemKey: 'altar-placement'};
    Math.random = () => 0.1;
    const result = fight.arenaFight(request);
    Math.random = random;
    const expected = [80,70,60,50][result.settlement.position];
    assert.equal(result.arena.rewards.hatch, expected);
    assert.match(result.settlement.buffNote, /孵化点/);
    fight.arenaFight(request);
    assert.equal(store.peek(accountId).hatchPoint, initial.value + expected);
    update(({api, save}) => {
      save.buildings.altar.buffDate = '2000-01-01';
      assert.equal(api.buildingDoubleRate('altar','arenaHatch'), 0);
    });
  } finally {
    Math.random = random;
    db.close();
  }
});
