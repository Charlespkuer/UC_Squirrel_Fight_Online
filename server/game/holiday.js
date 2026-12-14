'use strict';
// 节日按北京时间零点截取账号，补发不改变名单。每份附件在玩家使用时由服务端独立抽取。
const { randomInt, createHash } = require('node:crypto');
const db = require('../db');
const DAY = 86400000, OFFSET = 8 * 3600000;
const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric',
});
const dates = new Map();
function qixi(year) {
  if (!dates.has(year)) {
    // 闰七月会带 bis 标记，只取正七月。用当地中午判日，返回当天零点。
    for (let day = Date.UTC(year, 6, 1) - OFFSET; day < Date.UTC(year, 9, 1) - OFFSET; day += DAY) {
      const parts = lunar.formatToParts(day + DAY / 2);
      if (parts.some(p => p.type === 'month' && p.value === '7') &&
          parts.some(p => p.type === 'day' && p.value === '7')) {
        dates.set(year, day);
        break;
      }
    }
    if (!dates.has(year)) throw Error('不能确定七夕日期 ' + year);
  }
  return dates.get(year);
}

function events(year) {
  if (year < 2027) return [];
  const packets = { 38: 5 };
  const text = '红包 ×5，每封打开后随机获得 80 至 120 金松果。';
  const list = [{ id: 'holiday-jan-' + year, at: Date.UTC(year, 0, 1) - OFFSET, title: '元旦快乐！', text, props: packets }];
  if (year === 2027) list.push({ id: 'holiday-spring-2027', at: Date.UTC(2027, 1, 6) - OFFSET, title: '新年快乐！', text, props: packets });
  list.push({ id: 'holiday-qixi-' + year, at: qixi(year), title: '七夕快乐', text: '巧克力 ×10，每块打开后随机获得一份每日任务奖励。', props: { 122: 10 } });
  return list;
}

function deliver(event) {
  const { id, title, text, props, at } = event;
  return db.tx(() => {
    if (db.get('SELECT 1 FROM admin_broadcasts WHERE id=?', id)) return 0;
    const payload = JSON.stringify({ broadcastId: id, title, props, claimable: true, holiday: true });
    const result = db.run(`INSERT INTO messages(id,account_id,kind,text,payload,created_at)
      SELECT 'broadcast:' || ? || ':' || id, id, 'announcement', ?, ?, ?
      FROM accounts WHERE created_at <= ?`, id, title + ' ' + text, payload, at, at);
    const encoded = JSON.stringify(event);
    const digest = createHash('sha256').update(encoded).digest('hex');
    db.run('INSERT INTO admin_broadcasts(id,digest,created_at,recipients,payload) VALUES(?,?,?,?,?)',
      id, digest, Date.now(), result.changes, encoded);
    return Number(result.changes);
  });
}

function catchUp(now = Date.now()) {
  let count = 0;
  const year = new Date(now + OFFSET).getUTCFullYear();
  for (let y = 2027; y <= year; y++) {
    for (const event of events(y)) if (event.at <= now) count += deliver(event);
  }
  return count;
}

let timer;
function startScheduler() {
  if (timer) return;
  function tick() {
    const now = Date.now();
    let delay = DAY - ((now + OFFSET) % DAY);
    try {
      const count = catchUp(now);
      if (count) console.log('[holiday] delivered', count);
    } catch (err) {
      console.error('[holiday]', err.message);
      delay = Math.min(delay, 60000);
    }
    timer = setTimeout(tick, Math.max(1, now + delay - Date.now()));
    timer.unref();
  }
  tick();
}
function stopScheduler() { clearTimeout(timer); timer = null; }

// 采用 State 的每日任务奖池、区间和权重。每份独立抽一或两项，份内不重复。
function chocolate(api, random = randomInt) {
  const bag = [api.QUEST_GOLD, api.QUEST_EXP, ...api.QUEST_EXTRA_POOL];
  const count = random(100) < 45 ? 1 : 2;
  const prizes = [];
  for (let i = 0; i < count; i++) {
    const weights = bag.map(item => Math.round(item.weight * 100));
    let ticket = random(weights.reduce((a, b) => a + b, 0));
    const index = weights.findIndex(weight => (ticket -= weight) < 0);
    const [item] = bag.splice(index, 1);
    const [lo, hi] = item.range;
    prizes.push({ kind: item.kind || 'prop', id: item.id, count: item.pill ? 1 : random(lo, hi + 1) });
  }
  return prizes;
}

function openGift(api, save, id) {
  if (!(save.props && save.props[id] > 0)) return { ok: false, msg: '没有该道具' };
  const rewards = id === 38 ? [{ kind: 'gold', count: randomInt(80, 121) }] : chocolate(api);
  const ups = [], parts = [];
  for (const r of rewards) {
    if (r.kind === 'gold') { api.addGold(r.count, { count: false }); parts.push('金松果 +' + r.count); }
    else if (r.kind === 'exp') { ups.push(...api.gainExp(r.count)); parts.push('经验 +' + r.count); }
    else {
      save.props[r.id] = (save.props[r.id] || 0) + r.count;
      parts.push(globalThis.propMap.getValue(r.id).name + ' +' + r.count);
    }
  }
  if (--save.props[id] === 0) delete save.props[id];
  api.bumpDaily('use', 1, true);
  return { ok: true, used: 1, msg: (id === 38 ? '打开红包，获得' : '打开巧克力，获得') + parts.join('、'), rewards, ups };
}
module.exports = { events, catchUp, startScheduler, stopScheduler, openGift, chocolate };
