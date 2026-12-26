'use strict';
// server/api/state.js — 权威存档 / 动作 / 快照

const db = require('../db');
const store = require('../game/store');
const actions = require('../game/actions');
const idempotency = require('../game/idempotency');
const snapshot = require('../game/snapshot');
const visibility = require('../game/visibility');
const enforcement = require('../game/enforcement');
const settlement = require('../game/settlement');
const serverMail = require('../game/server-mail');
const apprentice = require('../game/apprentice');
const { fail, clientIp, rateLimit, pace } = require('../http');
const { config } = require('../config');
const { fighterFromSnapshot } = require('../game/fighter');
const devices = require('../device');

function mySnapshot(accountId) {
  const snap = snapshot.currentSnapshot(accountId, 'classic');
  return snap ? {
    id: snap.id, level: snap.level, revision: snap.revision,
    createdAt: snap.createdAt, fighter: snap.fighter,
  } : null;
}

module.exports = {
  // 登录后拉整份存档 + 当前快照 + 每日状态。
  getState(ctx) {
    const accountId = ctx.account.id;
    // 每日任务由服务端生成并落库：登录/拉整档时先过一遍 `questStatus()`，
    // 缺题或换天会 `questState()` 重摇并提交，客户端拿到的就是稳定题面。
    const init = store.runOnSave(accountId, ({ api }) => {
      try { api.questStatus(); } catch (_) {}
    });
    const payload = init.payload;
    /* 只把实时师徒面板写进这次响应，不落库：客户端打开关卡确认页时就能看到
     * 徒弟当前等级；真正写师父存档镜像是关卡/征战开打时由 applyPrenticeStatsInto 做。 */
    try { apprentice.applyPrenticeStatsInto(payload, apprentice.livePrenticeStats(accountId), accountId); } catch (_) {}
    visibility.filterFriendMirrors(payload, accountId);
    // 服务端奖励邮件（开服奖励等，见 server/game/server-mail.js）：等级到了就补投一封待领取邮件。
    // 投递幂等；模板写错或道具表异常都不能把登录带崩，只记一条警告。
    try { serverMail.deliver(accountId, payload.level); } catch (e) {
      console.warn('[server-mail] 投递失败：' + ((e && e.message) || e));
    }
    // 天梯积分以 ratings 为唯一真值（默认 0 分起步、换季会折算）。存档里的 integral
    settlement.syncIntegral(accountId, payload);
    // 隐身状态一次查齐（isHidden + hiddenUntil 是同一行）。
    const hidden = visibility.hiddenInfo(accountId);
    return {
      ok: true,
      rev: init.rev,
      save: payload,
      snapshot: mySnapshot(accountId),
      daily: settlement.rankDailyStatus(accountId),
      season: settlement.weekKey(),
      hidden: !!hidden,
      hiddenUntil: hidden ? hidden.until : 0,
      // systemd 启动闸门会 grep 本文件的 `enforcement.alerts`：它是 statusFor 的数组包装，
      // 取第一条与直接调 statusFor 等价，删掉调用服务会拒绝启动。
      enforcement: enforcement.alerts(accountId)[0] || null,
      // 新设备/新地点登录提醒：未读时随整档下发，客户端登录后弹一次。
      alerts: devices.unreadAlerts(accountId),
      serverTime: Date.now(),
      summary: store.summaryOf(payload),
    };
  },


  summary(ctx) {
    const row = store.getRow(ctx.account.id);
    if (!row) return { ok: true, save: null };
    const summary = store.summaryOfRow(row);
    settlement.syncIntegral(ctx.account.id, summary);
    const hidden = visibility.hiddenInfo(ctx.account.id);
    return {
      ok: true, rev: Number(row.revision), save: summary,
      daily: settlement.rankDailyStatus(ctx.account.id), season: settlement.weekKey(),
      hidden: !!hidden, hiddenUntil: hidden ? hidden.until : 0,
    };
  },


  act(ctx) {
    const accountId = ctx.account.id;
    rateLimit('action:' + accountId);
    const name = String(ctx.body.name || '');
    const def = actions.actionDef(name);
    // 同一动作编号的重试直接回放首次结算；不能用连点闸门挡住回放。
    const actionId = idempotency.fromRequest(ctx);
    const commitPace = def && def.mode === 'async'
      ? pace('action:' + accountId, config.actionIntervalMs, actionId) : () => {};
    const args = Array.isArray(ctx.body.args) ? ctx.body.args : [];
    const rev = ctx.body.rev;
    if (!Number.isSafeInteger(rev) || rev <= 0) throw fail('BAD_REQUEST', 'rev 必须是正整数，请重新同步存档');
    const out = actions.execute({ accountId, name, args, rev, ip: clientIp(ctx.req), actionId });
    if (!out.duplicate) commitPace();
    const response = {
      ok: true,
      name,
      result: out.result,
      rev: out.rev,
      patch: out.patch,
      summary: out.summary,
      daily: settlement.rankDailyStatus(accountId),
    };
    if (out.duplicate) response.duplicate = true;
    return response;
  },

  // 当前快照（含战斗体），调试与好友切磋预览用。
  snapshot(ctx) {
    const snap = mySnapshot(ctx.account.id);
    return { ok: true, snapshot: snap };
  },

  // 客户端主动上报一次「我现在这个面板」——用于同级换装后立刻刷新防守阵容。
  syncSnapshot(ctx) {
    // 空回调只运行存档整理；整理产生变化时才持久化并刷新快照，否则沿用现有快照。
    const out = store.runOnSave(ctx.account.id, () => null, { snapshotSource: 'client-sync' });
    return { ok: true, rev: out.rev, snapshot: mySnapshot(ctx.account.id) };
  },
};
