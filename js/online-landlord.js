(function () {
  'use strict';
  const {rank,ranks,moves,score,stake}=window.LandlordRules;
  const endpoint='/api/landlord';
  const playSound=name=>{if (window.SfSfx) window.SfSfx.play(name);};
  const handSize=table=>table && table.hand ? table.hand.length : undefined;
  const eventInfo=()=>Online.meta && Online.meta.landlordEvent;
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const sign=n=>n>0?'+'+n:n;
  const gold='<img class="dd-gold" alt="金松果" src="images/ui/icons/prop/prop-8.svg">';
  const button=(op,label,cls='')=>'<button class="'+cls+'" data-op="'+op+'">'+label+'</button>';
  function cards(ids,kind='') {
    return '<div class="dd-cards '+kind+'" style="--n:'+ids.length+'">'+ids.slice().sort((a,b)=>b-a).map(id=>{
      const r=rank(id),suit=r>=13?'★':'♠♥♣♦'[id%4];
      const red=r===14 || (r<13 && id%2);
      return '<button '+(kind==='hand'?'data-card="'+id+'"':'disabled')+' class="dd-card '+(red?'red':'')+(r>=13?' joker':r===7?' ten':'')+'">'+
        (r<13?'<b>'+ranks[r]+'</b><i>'+suit+'</i><span>'+suit+'</span>':
          '<b>J<br>O<br>K<br>E<br>R</b><svg viewBox="0 0 52 56" aria-hidden="true"><path fill="currentColor" d="M10 35Q7 10 4 15Q14 10 20 19Q19 10 26 4Q33 10 32 19Q38 10 48 15Q45 10 42 35Q26 29 10 35M10 38Q26 32 42 38V43Q26 38 10 43Z"/><g fill="#e8af42"><circle cx="5" cy="15" r="4"/><circle cx="26" cy="5" r="4"/><circle cx="47" cy="15" r="4"/></g><path d="M16 45Q26 55 36 45" stroke="currentColor" stroke-width="3" fill="none"/></svg>')+'</button>';
    }).join('')+'</div>';
  }
  function available() {
    const event=eventInfo();
    const now=Online.serverNow();
    return !!event && (event.preview || (now>=event.start && now<event.end));
  }
  function lobby() {
    return '<div class="dd-center"><div class="dd-lanterns" aria-hidden="true"><i>元</i><i>旦</i></div><div class="dd-fan"><img src="images/ui/characters/squirrel-classic.png" alt="">'+cards([44,41,36])+'</div>'+
      '<h1>松果斗地主</h1><div class="dd-row dd-modes">'+button('solo','<i aria-hidden="true">♠</i>单人开桌','dd-solo')+
      button('match','<i aria-hidden="true">♥</i>真人匹配','dd-match')+'</div></div>';
  }
  function reveal(r) {
    const order=[r.winner,...[0,1,2].filter(i=>i!==r.winner)];
    const rows=order.map((i,k)=>{
      const p=r.seats[i], hand=k?p.hand:r.last.cards;
      const label=k?'余牌 '+hand.length+' 张':'最后一手 · '+esc(r.last.type);
      return '<section class="dd-showhand"><div class="dd-who"><b>'+(i===r.landlord?'地主':'农民')+
        '</b><strong>'+esc(p.name)+(i===r.me?'（我）':'')+'</strong><span>'+label+'</span></div>'+
        cards(hand,'open-cards')+'</section>';
    });
    return '<div class="dd-reveal">'+rows.join('')+button('settle','查看结算','hot')+'</div>';
  }
  function result(r,archive=false) {
    const delta=r.seats[r.me].delta;
    const {multiplier}=score(r.bid,r.bombs,r.spring);
    const summary=(r.change==null?'':'积分 '+sign(r.change)+'　')+(r.solo?'单人练习':gold+sign(delta));
    return '<div class="dd-center"><h1>'+(delta>0?'胜利！':'惜败')+'</h1>'+
      '<p>'+r.bid+' 分 × '+multiplier+' 倍　'+(r.bombs?'炸弹 '+r.bombs+'　':'')+r.spring+'</p>'+
      '<div class="dd-score">'+r.seats.map((p,i)=>'<div><b>'+(r.landlord===i?'地主':'农民')+'</b><span>'+
        esc(p.name)+(i===r.me?'（我）':'')+'</span><strong>'+sign(p.delta)+' 分</strong></div>').join('')+'</div>'+
      '<p>'+summary+'</p>'+(archive?button('history','返回记录'):'<div class="dd-row">'+(available()?button('lobby','返回大厅')+
        button(r.solo?'solo':'match','再来一局','hot'):button('exit','返回主页','hot'))+'</div>')+'</div>';
  }
  function records(rows) {
    return '<h2>历史记录</h2><div class="dd-history">'+(rows.length?rows.map((r,i)=>{
      const date=new Date(r.at+8*3600000).toISOString().slice(5,16).replace('T',' ');
      const won=r.seats[r.me].delta>0;
      return button('detail'+i,'<span>'+date+'<br>'+(r.solo?'单人':r.solo===false?'匹配':'旧局')+' · '+(r.me===r.landlord?'地主':'农民')+'</span>'+
        '<b>'+(won?'胜':'负')+'</b><span>'+(r.change==null?'':'积分 '+sign(r.change))+(r.solo?'':'<br>'+gold+sign(r.seats[r.me].delta))+'</span>');
    }).join(''):'<p>暂无对局</p>')+'</div>'+button('back','关闭','hot');
  }
  function table(t) {
    if (t.phase==='wait') return '<div class="dd-center"><h1>正在凑桌</h1><p>'+t.seats.map(p=>esc(p.name)).join('、')+
      '　'+t.seats.length+' / 3</p><p>剩余 <time></time></p>'+button('leave','取消匹配')+'</div>';
    const me=t.me, mine=me===t.turn, bidding=t.phase==='bid';
    const role=i=>bidding?'':i===t.landlord?'地主':'农民';
    function seat(i) {
      const p=t.seats[i];
      return '<div class="dd-seat '+(t.turn===i?'active':'')+'"><div class="dd-face" data-seat="'+i+'"></div><strong><span>'+esc(p.name)+'</span><small>'+p.points+'分</small></strong>'+
        '<div>'+role(i)+(p.auto?' 托管':'')+' · '+p.count+'张</div><b>'+esc(p.action)+'</b></div>';
    }
    let actions='';
    if (mine) {
      if (bidding) {
        actions=button('bid0','不叫');
        for(let n=t.bid+1;n<=3;n++) actions+=button('bid'+n,n+' 分',n===3?'hot':'');
      } else actions=(t.last?button('pass','不出'):'')+button('clear','重选')+button('hint','提示')+button('play','出牌','hot');
    }
    const last=t.last;
    const {unit,multiplier,capped}=score(t.bid,t.bombs,false,t.hold||stake);
    return '<div class="dd-game"><div class="dd-seats">'+seat((me+2)%3)+'<div class="dd-pot">'+
      (bidding?'<div class="dd-backs">◆　◆　◆</div>':cards(t.bottom,'mini'))+
      '<div>'+(bidding?'叫分 '+t.bid:t.bid+' 分 × '+multiplier+' 倍')+'</div></div>'+seat((me+1)%3)+'</div>'+
      '<div class="dd-trick"><div class="dd-stamp" aria-hidden="true">♠ ♥ ♣ ♦</div>'+(last?'<div>'+(last.seat===me?'我':esc(t.seats[last.seat].name))+' · '+last.type+'</div>'+cards(last.cards,'trick'):
        '<strong>'+(bidding?'叫地主':mine?'请领出一手牌':'等待领牌')+'</strong>')+'</div>'+
      '<div class="dd-turn">'+(mine?'轮到你':esc(t.seats[t.turn].name)+(bidding?' 叫分':' 出牌'))+'　<time></time> 秒</div>'+
      '<div class="dd-row">'+actions+'</div><div class="dd-self">我 '+role(me)+' · '+t.hand.length+' 张　'+
      (bidding?'':( (capped?'封顶 ':'当前 ')+(me===t.landlord?2:1)*unit+(t.solo?' 分　':' 金松果　')))+(t.seats[me].action||'')+'</div>'+cards(t.hand,'hand')+'</div>';
  }
  const rules='<h2>玩法</h2><p>北京时间 2027 年 1 月 1 日至 14 日，15 日零点截止。已开局可继续打完。</p><p>叫 1～3 分，最高分拿底牌。地主先出，任一人出完即全队获胜。每手 25 秒，超时自动出牌。</p>'+
    '<p>点选或滑动选牌，重复点提示可换方案。炸弹压普通牌，王炸最大。</p>'+
    '<p>两种模式都计积分，最低 0 分。炸弹、王炸、春天和反春各翻倍。农民每人最多 10 分，地主两份最多 20 分。</p>'+
    '<p>单人开桌 · 免费，只计积分。退出无冷却。</p>'+
    '<p>真人匹配 · 至少需要 20 金松果，匹配时暂扣 20 个。最多等待 5 分钟，3 名真人到齐即开局。超时或取消全额退回，不扣积分、不触发冷却。每分 1 金松果，结算退还差额。</p>'+
    '<p>开局后退出由脚本代打，照常结算。真人匹配退出后 10 分钟内不能再进。</p>';

  function resultSound(result) {
    playSound(result.seats[result.me].delta>0?'landlordWin':'landlordLoss');
  }
  let opened=false,watch=0;
  function stopWatching() {
    clearInterval(watch);
    watch=0;
  }
  function watchSettlement() {
    stopWatching();
    let checking=false;
    const owner=Net.sessionId;
    const timer=setInterval(async ()=>{
      if (checking || document.hidden) return;
      if (owner!==Net.sessionId) { clearInterval(timer); return; }
      checking=true;
      try {
        const s=await Online.get(endpoint);
        if (timer!==watch || owner!==Net.sessionId || s.delegated) return;
        stopWatching();
        Online.markResync();
        if (s.result) Online.toast('斗地主托管结束，金松果 '+sign(s.result.seats[s.result.me].delta));
      } catch (_) {} finally { checking=false; }
    },6000);
    watch=timer;
  }
  async function open() {
    if (opened) return;
    opened=true;
    const owner=Net.sessionId;
    let state;
    try { state=await Online.get(endpoint); }
    catch(e) {
      if (owner===Net.sessionId) { opened=false; Online.toast(Online.errText(e)); }
      return;
    }
    if (owner!==Net.sessionId) return;
    if (!state.open && !state.table) {
      opened=false;
      Online.toast('当前不在活动时间内');
      syncEntry();
      return;
    }
    if (state.cooldown>state.now || state.delegated) {
      opened=false;
      const msg=state.delegated?'本局正在托管':'上局已结算 '+sign(state.result && state.result.seats[state.result.me].delta||0)+' 金松果';
      Online.toast(msg+(state.cooldown>state.now?'，冷却剩余 '+Math.ceil((state.cooldown-state.now)/1000)+' 秒':''));
      if (!state.delegated) Online.syncState().catch(()=>Online.markResync());
      return;
    }
    if (window.SfSfx) window.SfSfx.prepare('landlord');
    let skipCooldown=state.localTest && localStorage.getItem('dd-test-skip')!=='0';
    const root=document.createElement('section');
    root.id='dd-root';
    root.innerHTML='<div class="dd-board"><header></header><main></main><div class="dd-toast"></div><aside hidden></aside></div>';
    document.body.appendChild(root);
    const el=q=>root.querySelector(q);
    let screen=state.table?'table':'lobby', selected=new Set(), hint=0, drift=0;
    let busy=false,reading=false,epoch=0,noticeTimer,clock,poll;
    function notify(text) {
      el('.dd-toast').textContent=text;
      clearTimeout(noticeTimer);
      noticeTimer=setTimeout(()=>el('.dd-toast').textContent='',2300);
    }
    function updateClock() {
      if (!busy && !state.table && screen==='lobby' && !available()) {
        close();
        Online.toast('元旦斗地主活动已结束');
        return;
      }
      if (!state.table && screen==='result' && !available() && el('[data-op="lobby"]')) draw();
      const time=el('time');
      if (!time) return;
      const seconds=Math.max(0,Math.ceil((state.table.due-Date.now()-drift)/1000));
      time.textContent=state.table.phase==='wait'
        ? Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
        : seconds;
    }
    function paint() {
      root.querySelectorAll('[data-card]').forEach(b=>b.classList.toggle('chosen',selected.has(+b.dataset.card)));
    }
    // 每次轮转会重画牌面，保留两份已装扮的 SVG，只有装备变化才重新装配。
    const portraits=new Map();
    function dress(t) {
      for (const slot of root.querySelectorAll('[data-seat]')) {
        const index=+slot.dataset.seat;
        const gears=t.seats[index].gears||[], sig=JSON.stringify(gears);
        let entry=portraits.get(index);
        if (!entry || entry.sig!==sig) {
          const host=document.createElement('div');
          entry={sig,host};
          portraits.set(index,entry);
          slot.appendChild(host);
          SfStatus.mountDressedSquirrel(host,gears).catch(()=>{
            host.innerHTML='<img alt="" src="images/ui/characters/squirrel-classic.png">';
            portraits.delete(index);
          });
        } else if (!slot.contains(entry.host)) slot.appendChild(entry.host);
      }
    }
    function draw() {
      drag=null;
      const t=state.table;
      Main.cardMusic((t && t.phase!=='wait') || screen==='reveal' ? 'audio/landlord-play.mp3' : 'audio/landlord-lobby.mp3');
      el('header').innerHTML=button('exit',t?'退出':'返回','plain')+
        '<b class="dd-wallet">'+gold+state.gold+' <span>积分 '+state.points+'</span></b><nav>'+
        button('history','历史记录','plain')+button('rules','玩法','plain')+'</nav>';
      el('main').innerHTML=t?table(t):screen==='reveal'?reveal(state.result):screen==='result'?result(state.result):lobby();
      if (t) dress(t);
      updateClock();
      paint();
    }
    const unsubscribe=Online.on('logout',()=>close(true));
    function close(loggedOut=false) {
      if (!root.isConnected) return;
      clearInterval(clock);clearInterval(poll);clearTimeout(noticeTimer);
      document.removeEventListener('keydown',key,true);
      unsubscribe();root.remove();opened=false;epoch++;
      Main.cardMusic(null);
      if (!available()) { resumable=false;syncEntry(); }
      if (loggedOut) return;
      Online.syncState().catch(()=>Online.markResync());
    }
    let past=[],modalSeq=0;
    async function showHistory() {
      modal('<p>读取记录…</p>'+button('back','关闭'));
      const mine=modalSeq;
      try {
        const data=await Online.get(endpoint+'?history=1');
        if (mine!==modalSeq || !root.isConnected) return;
        past=data.history;
        modal(records(past));
      } catch(e) {
        if (mine!==modalSeq || !root.isConnected) return;
        modal('');notify(Online.errText(e));
      }
    }
    function modal(html) {
      modalSeq++;
      el('aside').hidden=!html;
      el('aside').innerHTML=html?'<div>'+html+'</div>':'';
    }
    function exit() {
      if (busy) return;
      if (!state.table && screen==='reveal') return settleView();
      if (!state.table) return close();
      if (state.table.phase==='wait') return send('leave');
      if (state.table.solo) {
        modal('<h2>退出练习？</h2><p>托管至结束，只计积分，无冷却。</p><div class="dd-row">'+
          button('back','继续')+button('leave','退出','hot')+'</div>');
        return;
      }
      modal('<h2>退出牌局？</h2><p>脚本将代打到结束，金松果照常结算。</p>'+
        (state.localTest?'<label><input type="checkbox" id="dd-skip" '+(skipCooldown?'checked':'')+'> 本地测试关闭 10 分钟冷却</label>':'<p>退出后 10 分钟内无法再次进入。</p>')+
        '<div class="dd-row" style="margin-top:1em">'+
        button('back','继续打牌')+button('leave','托管并退出','hot')+'</div>');
    }
    function key(e) {
      if (e.key==='Escape') {
        e.preventDefault();e.stopImmediatePropagation();
        if (!el('aside').hidden) modal(''); else exit();
      }
    }
    function settleView() {
      if (screen!=='reveal' || state.table) return;
      screen='result';
      resultSound(state.result);
      draw();
    }
    function accept(s,cancelled=false) {
      drift=s.now-Date.now();
      if (s.delegated || s.cooldown>s.now) return close();
      const prev=state.table;
      state=s;
      if (prev && s.table && prev.seq===s.table.seq && prev.id===s.table.id) return dress(s.table);
      if (s.table && s.table.hand && (!prev || !prev.hand || (s.table.phase==='bid' && !s.table.seats.some(p=>p.action)))) {
        playSound('landlordDeal');
      } else if (s.table && s.table.last && (!prev || !prev.last || s.table.last.cards[0]!==prev.last.cards[0])) {
        playSound(s.table.last.power?'landlordBomb':'landlordCard');
      }
      if (!s.table) {
        const finished=prev && s.result && s.result.id===prev.id;
        screen=finished?'reveal':'lobby';
        if (prev && prev.phase==='wait' && !cancelled && !finished) {
          notify('匹配失败，金松果已退回');
        }
        if (finished) playSound(s.result.last.power?'landlordBomb':'landlordCard');
        modal('');
        Online.syncState().catch(()=>Online.markResync());
      }
      if (!s.table || handSize(prev)!==handSize(s.table)) selected.clear();
      hint=0;
      draw();
    }
    async function refresh() {
      if (reading || busy || !root.isConnected) return;
      const before=epoch;
      reading=true;
      try {
        const s=await Online.get(endpoint);
        if (epoch===before) accept(s);
      } catch(e) { if (epoch===before) notify('连接中断，正在重试…'); }
      finally { reading=false; }
    }
    async function send(op,extra={}) {
      if (busy) return;
      const t=state.table;
      if ((op==='match'||op==='solo') && !available()) {
        Online.toast('元旦斗地主活动已结束');
        return close();
      }
      if (op==='match' && state.gold<stake) {
        notify('至少需要 '+stake+' 个金松果才能开桌');
        return refresh();
      }
      busy=true;epoch++;
      try {
        if (op==='leave' && el('#dd-skip')) {
          skipCooldown=el('#dd-skip').checked;
          localStorage.setItem('dd-test-skip',skipCooldown?'1':'0');
          extra.skipCooldown=skipCooldown;
        }
        const action=t ? {op,id:t.id,seq:t.seq,phase:t.phase} : {op};
        const s=await Online.post(endpoint,{...action,...extra});
        if (!root.isConnected) return;
        if (op==='leave') {
          if (t.phase==='wait') return accept(s,true);
          if (s.delegated) watchSettlement();
          else if (s.result && s.result.id===t.id) {
            resultSound(s.result);
            Online.toast(s.result.solo?'练习结束，积分 '+sign(s.result.change):'托管已结算，金松果 '+sign(s.result.seats[s.result.me].delta));
          }
          return close();
        }
        accept(s);
      } catch(e) {
        if (!root.isConnected) return;
        modal('');notify(Online.errText(e));
        busy=false;refresh();
      } finally { busy=false; }
    }
    let drag=null;
    function selectRange(end) {
      selected=new Set(drag.before);
      const a=drag.index,b=drag.cards.indexOf(end);
      if (b<0) return;
      for (const card of drag.cards.slice(Math.min(a,b),Math.max(a,b)+1)) {
        const id=+card.dataset.card;
        if (drag.remove) selected.delete(id); else selected.add(id);
      }
      paint();
    }
    root.onpointerdown=e=>{
      const card=e.target.closest('[data-card]');
      if (!card || busy || !e.isPrimary || e.button!==0) return;
      const cards=[...root.querySelectorAll('[data-card]')];
      drag={cards,index:cards.indexOf(card),before:selected,remove:selected.has(+card.dataset.card)};
      root.setPointerCapture(e.pointerId);
      selectRange(card);
    };
    root.onpointermove=e=>{
      if (!drag || !e.isPrimary) return;
      const hit=document.elementFromPoint(e.clientX,e.clientY);
      const card=hit && hit.closest('[data-card]');
      if (card && drag.cards.includes(card)) selectRange(card);
    };
    root.onlostpointercapture=()=>{drag=null;};
    root.onclick=e=>{
      const b=e.target.closest('button');
      if (!b || busy) return;
      const op=b.dataset.op,t=state.table;
      if (b.dataset.card!=null && e.detail===0) {
        const id=+b.dataset.card;
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        paint();return;
      }
      if (op==='exit') exit();
      else if (op==='settle') settleView();
      else if (op==='history') showHistory();
      else if (op && op.startsWith('detail')) modal(result(past[+op.slice(6)],true));
      else if (op==='rules') modal((skipCooldown?rules.replace('真人匹配退出后 10 分钟内不能再进','本地测试已关闭匹配冷却'):rules)+button('back','知道了','hot'));
      else if (op==='back') modal('');
      else if (op==='lobby') { screen=op;draw(); }
      else if (['solo','match','leave'].includes(op)) send(op);
      else if (op && op.startsWith('bid')) send('bid',{n:+op.slice(-1)});
      else if (op==='pass') send('play',{cards:[]});
      else if (op==='play') {
        if (!selected.size) return notify('请先点选手牌');
        send('play',{cards:[...selected]});
      } else if (op==='hint') {
        const options=moves(t.hand,t.last);
        if (!options.length) return notify('没有更大的牌，可以选择不出');
        selected=new Set(options[hint++%options.length].cards);paint();
      } else if (op==='clear') {selected.clear();paint();}
    };
    document.addEventListener('keydown',key,true);
    drift=state.now-Date.now();
    draw();
    clock=setInterval(updateClock,250);
    poll=setInterval(()=>{ if (state.table && !document.hidden) refresh(); },700);
  }
  let entry,entryTimer,resumable=false,checked=false;
  function syncEntry() {
    clearTimeout(entryTimer);
    if (!entry || !entry.isConnected) return;
    const event=eventInfo();
    const now=Online.serverNow();
    entry.hidden=!(available() || resumable);
    if (!event || event.preview) return;
    if (now<event.end) {
      const next=now<event.start?event.start:event.end;
      entryTimer=setTimeout(syncEntry,Math.min(60000,Math.max(1,Math.ceil(next-now))));
    } else if (!checked && !opened) {
      // 截止后重新登录，只有仍在牌桌的玩家需要入口。
      checked=true;
      const owner=Net.sessionId;
      Online.get(endpoint).then(s=>{
        if (Net.sessionId!==owner) return;
        resumable=!!s.table && s.table.phase!=='wait';
        syncEntry();
      }).catch(()=>{
        if (Net.sessionId!==owner) return;
        checked=false;
        entryTimer=setTimeout(syncEntry,10000);
      });
    }
  }
  Online.on('logout',()=>{
    stopWatching();
    checked=false;resumable=false;opened=false;
    clearTimeout(entryTimer);entry=null;
  });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) syncEntry();});
  window.Landlord={mount(host) {
    const btn=document.createElement('button');
    btn.className='dd-entry';
    btn.setAttribute('aria-label','元旦斗地主');
    btn.innerHTML='<span class="dd-orbit"></span><i>A<em>♠</em></i><i>A<em>♥</em></i><b>斗地主</b>';
    btn.onclick=e=>{e.stopPropagation();open();};
    entry=btn;
    btn.hidden=true;
    host.appendChild(btn);
    syncEntry();
  }};
})();
