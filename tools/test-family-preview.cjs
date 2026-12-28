const assert=require('node:assert/strict');
module.exports=async({send,evaluate,waitFor,shot,sleep})=>{
  async function click(selector) {
    const node='document.querySelector('+JSON.stringify(selector)+')';
    await waitFor('!!'+node,2200,selector);
    const pos=await evaluate('(()=>{const r='+node+'.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
    for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,...pos,button:'left',clickCount:1});
    await sleep(230);
  }
  const run=async(...steps)=>{
    for(const key of steps){
      if(key.startsWith('#')) {
        // Fixed Chinese captions should all use a single filled path. Check
        // even the secondary buttons, which can silently fall back to text.
        const failures=await evaluate(`[...document.querySelectorAll('[data-family][aria-label]')]
          .filter(g=>g.dataset.family!=='preview' && /[一-龥]/.test(g.getAttribute('aria-label')))
          .filter(g=>{
            const caption=g.querySelector('g[aria-label]');
            const path=caption?.querySelector('path');
            if(!path || path.getAttribute('fill')==='none' || g.querySelector('text,image'))return true;
            const a=g.getBoundingClientRect(),b=path.getBoundingClientRect();
            return !b.width || b.left<a.left || b.right>a.right || b.top<a.top || b.bottom>a.bottom;
          }).map(g=>g.getAttribute('aria-label'))`);
        assert.deepEqual(failures,[],key);
        if (key==='#home'||key==='#requests') {
          assert.deepEqual(await evaluate(`(()=>{
            const page=document.querySelector('[data-family-page]');
            return [document.querySelectorAll('section > svg').length,
              document.querySelectorAll('[data-family-page]').length,
              !!document.querySelector('[attach-name=mc2]'),
              !!page.querySelector('rect[width="308"][height="131"]')];
          })()`),[1,1,false,false]);
        }
        await shot(key.slice(1));
      }
      else if(key.startsWith('@')) await click('[attach-name="'+key.slice(1)+'"]');
      else await click('[data-family="'+key+'"]');
    }
  };
  const fill=(id,value)=>evaluate('document.querySelector(\'[data-field="'+id+'"]\').value='+JSON.stringify(value));
  const moveTo=async selector=>{
    const pos=selector?await evaluate('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()'):{x:2,y:2};
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',...pos});
    await sleep(160);
  };
  const buttonState=selector=>evaluate(`(()=>{
    const g=document.querySelector(${JSON.stringify(selector)});
    const pop=g.querySelector(':scope > g.uc-pop'),cap=g.querySelector('g[aria-label]');
    const face=g.querySelector('[fill*="f94023"],[fill*="f94028"]');
    const order=[...pop.children],top=n=>{while(n&&n.parentNode!==pop)n=n.parentNode;return n;};
    return [!!g.querySelector('[fill*="f94023"]'),!!g.querySelector('[fill*="f94028"]'),
      cap.querySelector('path').getAttribute('stroke'),order.indexOf(top(face))<order.indexOf(top(cap))];
  })()`);
  await waitFor('!!document.querySelector("[attach-name=mc2]")',4500,'村庄');
  await sleep(450);
  await run('#village','@family-sign','#home');
  assert.deepEqual(await buttonState('[data-family="war"]'),[true,false,'#701e0a',true]);
  await moveTo('[data-family="war"]');
  assert.deepEqual(await buttonState('[data-family="war"]'),[false,true,'#28391c',true]);
  const pill=await evaluate(`(()=>{const g=document.querySelector('[data-family="preview"]');return [!!g&&g.classList.contains('uc-pop'),g?.querySelector('rect')?.getAttribute('fill')]})()`);
  assert.deepEqual(pill,[true,'#8d4814']);
  await moveTo('[data-family="preview"]');
  assert.equal(await evaluate(`document.querySelector('[data-family="preview"] rect').getAttribute('fill')`),'#b25f18');
  await moveTo(null);
  assert.deepEqual(await buttonState('[data-family="war"]'),[true,false,'#701e0a',true]);
  assert.equal(await evaluate(`document.querySelector('[data-family="preview"] rect').getAttribute('fill')`),'#8d4814');
  await run('war','#war','boss','#boss','defend');
  assert.ok(await evaluate('SfFamilyPreview.view().event.boss.damage>0'));
  await run('back','road','#road','rules','#rules','back','guard','#dispatch','convoy','#convoy','guardTeam','#guardTeam','back','back',
    'targets','#targets','rob0','#raid','fast','#robbed','attReports','#raidLog','details0','#duels','back','back',
    'guard','fast','#delivered','defReports','#defLog','back','news','#news','back','back','arena','#arena',
    'enlist','vote','#vote','next','vote2','yes','#votes','back','fast','history','#history','details1','#finalists','back','back',
    'fast','fast','#champion','vote','votes','#prize','prize0');
  assert.equal(await evaluate('SfFamilyPreview.view().gold'),200);
  await run('back','back','fights','#fights','back','back','members','manage1','spar','details0','back','back','back','preview','reset','members','#members','next','prev','manage1','#manage','role2','yes','back',
    'requests','#requests','accept0','reject0','back','notice','#notice','submit','logs','#logs','back',
    'quests','#quests','quest0','back','goods','#goods','next','next','#gear','next','prev','prev','prev','buy0','#confirm','yes');
  assert.equal(await evaluate('SfFamilyPreview.view().points'),1273);
  await sleep(1500);
  await run('back','chat','#chat');
  await fill('chat','你好！');
  await run('send','back','browse','#rank','find','#find');
  await fill('search','松风');
  await run('search','#search','clear','back','preview','#preview','demoRole4','#member','preview','demoRole0','#list',
    'apply0','pending','#pending','cancel0','back','create','#create');
  await fill('name','小森林');
  await run('submit','#new','village','#village1','@button7','preview','demoLevel10','village','#village10');
  const checkSign=async()=>{
    const geometry=await evaluate(`(()=>{
      const sign=document.querySelector('[attach-name="family-sign"]');
      const [plate,words,lv,num]=[1,2,3,4].map(d=>sign.querySelector('[depth="'+d+'"]').getBoundingClientRect());
      const pill=document.querySelector('[attach-name="button7"]');
      return [Math.abs(plate.left+plate.right-words.left-num.right)/plate.width,
        (lv.left-words.right)/plate.width,sign.querySelectorAll('text').length+pill.querySelectorAll('text').length];
    })()`);
    assert.ok(geometry[0]<.015 && geometry[1]>.01 && geometry[2]===0,JSON.stringify(geometry));
  };
  await checkSign();
  for(const level of [1,3,5,7]) {
    await run('@mc2','preview','demoLevel'+level,'village','#tier'+level);
    await checkSign();
  }
  await run('@mc2','preview','demoRole0','village','#unjoined','@family-sign','apply0','pending','back');
  await send('Emulation.setDeviceMetricsOverride',{width:568,height:320,deviceScaleFactor:1,mobile:true});
  await run('preview','demoRole2','#small','members','back','chat');
  await click('[data-field="chat"]');
  await send('Input.insertText',{text:'下页也保留草稿'});
  await run('next','prev');
  assert.equal(await evaluate('document.querySelector("input").value'),'下页也保留草稿');
  await run('send','back','preview','demoRole3','members','#guard');
  assert.equal(await evaluate('document.querySelectorAll("[data-family^=manage]").length'),0);
  await run('details1','#details','friend','back','preview','demoRole4','war','road','guard','#joinGuard','join','back','raid','#joinRaid','join');
  assert.ok(await evaluate('SfFamilyPreview.view().event.convoy.inTeam&&SfFamilyPreview.view().event.raid.inTeam'));
  await run('back','back','boss','fast','#ape','fast','#rabbit');
  assert.ok(await evaluate('!!document.querySelector("[attach-name=invasion] path")'));
  assert.deepEqual(await evaluate('window.__errs'),[]);
};
