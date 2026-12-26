'use strict';
// server/api/apprentice.js — 联机师徒路由
// GET  /api/apprentices            师徒 / 日供数据（兼容旧路径，活动页日供卡也读它）
// POST /api/apprentice/recruit     收真人徒弟（异步战斗）
// POST /api/apprentice/refresh     战斗前刷新徒弟存档里的师父等级

const db = require('../db');
const apprentice = require('../game/apprentice');
const fight = require('../game/fight');
const idempotency = require('../game/idempotency');
const { fail, rateLimit } = require('../http');

function needRev(ctx) {
  const rev = ctx.body && ctx.body.rev;
  if (!Number.isSafeInteger(rev) || rev <= 0) throw fail('BAD_REQUEST', '操作需要有效的存档版本，请先同步');
  return rev;
}

module.exports = {
  list(ctx) {
    const view = apprentice.list(ctx.account.id);
    const pass = view.tribute.pass;
    // 旧活动页只从 prentices 汇总日供，兼容行仅存在于响应中。
    if (pass && pass.claimable && ctx.query.tributePass !== '1') {
      view.prentices.unshift({
        accountId: ctx.account.id, name: pass.name, tag: '', level: 0, vipLevel: 0,
        since: '', snapshotId: '', stats: {}, cheer: null,
        tribute: { ...pass, date: view.tribute.date, newPrentice: false, special: true },
      });
    }
    return view;
  },

  candidates(ctx) {
    rateLimit('apprentice-candidates:' + ctx.account.id);
    return apprentice.candidates(ctx.account.id);
  },

  master(ctx) {
    rateLimit('apprentice-master:' + ctx.account.id);
    return apprentice.setBotMaster(ctx.account.id, Number(ctx.body && ctx.body.index) || 0, needRev(ctx));
  },

  // 战斗前由徒弟客户端调用：把存档里的师父等级对齐到师父当前等级。
  refresh(ctx) {
    rateLimit('apprentice-refresh:' + ctx.account.id);
    return apprentice.refreshMasterLevel(ctx.account.id);
  },

  recruit(ctx) {
    rateLimit('apprentice-recruit:' + ctx.account.id);
    const rev = needRev(ctx);
    const targetAccountId = Number(ctx.body && ctx.body.targetAccountId) || 0;
    const idemKey = String(ctx.headers['idempotency-key'] || (ctx.body && (ctx.body.idemKey || ctx.body.actionId)) || '').slice(0, 120);
    return fight.runRecruit({ accountId: ctx.account.id, targetAccountId, rev, idemKey });
  },

  kick(ctx) {
    rateLimit('apprentice-kick:' + ctx.account.id);
    const rev = needRev(ctx);
    const targetAccountId = Number(ctx.body && ctx.body.targetAccountId) || 0;
    if (!targetAccountId) throw fail('BAD_REQUEST', '缺少徒弟账号');
    return apprentice.kickPrentice(ctx.account.id, targetAccountId, rev);
  },

  leave(ctx) {
    rateLimit('apprentice-leave:' + ctx.account.id);
    const accountId = ctx.account.id;
    const actionId = idempotency.fromRequest(ctx);
    const replay = idempotency.replay(accountId, actionId, 'apprentice.leave', []);
    if (replay) return replay;
    const rev = needRev(ctx);
    return db.tx(() => {
      const out = apprentice.leaveMaster(accountId, rev);
      idempotency.remember(accountId, actionId, 'apprentice.leave', [], out);
      return out;
    });
  },

  tribute(ctx) {
    rateLimit('apprentice-tribute:' + ctx.account.id);
    const accountId = ctx.account.id;
    const actionId = idempotency.fromRequest(ctx);
    const replay = idempotency.replay(accountId, actionId, 'apprentice.tribute', []);
    if (replay) return replay;
    const rev = needRev(ctx);
    return db.tx(() => {
      const out = apprentice.claimTribute(accountId, rev);
      idempotency.remember(accountId, actionId, 'apprentice.tribute', [], out);
      return out;
    });
  },

  cheer(ctx) {
    rateLimit('apprentice-cheer:' + ctx.account.id);
    return apprentice.cheerMaster(ctx.account.id);
  },
};
