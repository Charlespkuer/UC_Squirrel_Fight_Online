(function (root) {
  'use strict';
  const rank = id => Math.floor(id / 4) + (id === 53 ? 1 : 0);
  const ranks = ['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王'];
  const shapes = [
    ['飞机带对',3,2,2], ['飞机带单',3,2,1], ['飞机',3,2,0],
    ['连对',2,3,0], ['顺子',1,5,0],
    ['四带两对',4,1,2], ['四带二',4,1,1],
    ['三带一对',3,1,2], ['三带一',3,1,1], ['三张',3,1,0],
    ['对子',2,1,0], ['单张',1,1,0], ['炸弹',4,1,0],
  ];

  // 判牌和提示共用枚举器。每个主牌序列只取代价最低的一组翅膀，验牌时必须刚好用完所选牌。
  function moves(hand, last, exact = false) {
    const groups = Array.from({length:15}, () => []);
    for (const id of hand) groups[rank(id)].push(id);
    const result = [];
    function add(type, high, cards) {
      if (exact && cards.length !== hand.length) return;
      const power = type === '王炸' ? 2 : type === '炸弹' ? 1 : 0;
      if (last && power <= last.power &&
          (last.type !== type || cards.length !== last.cards.length || high <= last.high)) return;
      const split = cards.reduce((cost,id) => {
        const n = groups[rank(id)].length;
        return cost + (n === 4 && type !== '炸弹' ? 18 : 0) + (n > 1 && cards.length === 1 ? 10 : 0);
      }, 0);
      result.push({type,high,cards,power, cost:power*100 + split + high - cards.length*5});
    }
    if (groups[13].length && groups[14].length) add('王炸',14,[52,53]);
    for (const [type,n,min,wing] of shapes) {
      if (last && type !== last.type && type !== '炸弹') continue;
      const limit = min > 1 ? 12 : groups.length;
      for (let start=0; start<limit; start++) {
        const main = [];
        for (let end=start; end<(min === 1 ? start+1 : limit); end++) {
          if (groups[end].length < n) break;
          main.push(...groups[end].slice(0,n));
          const len = end-start+1;
          if (len < min) continue;
          const need = wing * (n === 4 ? 2 : len);
          const size = main.length + need;
          if (size > hand.length || (exact && size !== hand.length)) continue;
          const extras = [];
          if (need) {
            const rest = groups.filter((g,i) => (i < start || i > end) && g.length >= wing)
              .sort((a,b) => a.length-b.length || a[0]-b[0]);
            for (const g of rest) {
              extras.push(...g.slice(0,wing === 2 ? 2 : Math.min(2,need-extras.length)));
              if (extras.length === need) break;
            }
            if (extras.length !== need) continue;
          }
          add(type,end,main.concat(extras));
        }
      }
    }
    return result.sort((a,b) => Number(b.cards.length === hand.length)-Number(a.cards.length === hand.length) || a.cost-b.cost);
  }
  const stake = 20;
  function score(bid, bombs, spring=false, hold=stake) {
    const multiplier = 2 ** (bombs + Number(!!spring));
    const unit = Math.min(hold / 2, bid * multiplier);
    return { multiplier, unit, capped: bid * multiplier > unit };
  }
  const api = {rank,ranks,moves,stake,score};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LandlordRules = api;
})(globalThis);
