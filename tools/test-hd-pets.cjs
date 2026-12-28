// node tools/test-browser-regression.cjs --hd-pets
const assert = require('node:assert/strict');

module.exports = async function testPets({ evaluate, waitFor, shot, sleep }) {
  const ids = await evaluate(`(async () => {
    await SfVillage.openPage('beast');
    return State.pets().slice(-7).map(p=>p.id);
  })()`);
  assert.deepEqual(ids, [33,34,35,36,37,38,39]);
  const click = name => evaluate(`SfUiMain.toolkit.clipOf(SfVillage.view(), '${name}').g.dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  for (let page = 1; page < 6; page++) { await click('right'); await sleep(225); }
  const art = '.ssfight-pet-art img';
  await waitFor('document.querySelectorAll("'+art+'").length===5',5000,'page 6');
  await shot('hd-ranch6');
  await click('right');
  await waitFor('document.querySelectorAll("'+art+'").length===2',5000,'page 7');
  await shot('hd-ranch7');
  await click('c1');
  await waitFor('SfVillage.current()?.key==="beast-detail" && !!document.querySelector("img[src$=\\\"38.svg\\\"]")',5000,'poison card');
  await sleep(250);
  await shot('hd-poison');
  await evaluate(`(async () => {
    SfVillage.destroy();
    const pets=State.pets().slice(-7);
    const fighter=(name,offset)=>({name,level:30,hp:600,maxHp:600,power:40,agility:30,speed:30,
      pets:pets.slice(offset,offset+3),weapons:[],skills:[],gears:[],effects:{}});
    const rounds=[33,34,35,37,38,39].map((id,i)=>({action:'pet',isRound:0,attacker:i%2,petId:id,
      petSkillId:pets[id-33].skillId,dmg:id===39?26:0,healSelf:id===37?18:0,hpAfter:[550,550]}));
    window.mixFighter=fighter;
    window.summons={};
    const track=()=>{
      const svg=document.querySelector('svg.sf-hd-pet');
      if(svg && svg.querySelector(':scope > g > use')){
        const id=svg.dataset.pet;
        summons[id]=(summons[id]||0)+1;
      }
      if(!window.petEnd)requestAnimationFrame(track);
    };
    requestAnimationFrame(track);
    window.petEnd=false;
    window.ctrl=await SfFight.run({me:fighter('A',0),foe:fighter('B',4),kind:'challenge',
      result:{rounds,winner:0},skipChest:true,collectDrops:false,onEnd(){window.petEnd=true}});
    return true;
  })()`);
  for (const id of [33,34,35,37,38,39]) {
    await waitFor('summons[' + id + '] > 1', 16000, 'pet ' + id);
    await waitFor('document.querySelector("svg.sf-hd-pet[data-pet=\\"'+id+'\\"] > g > use") && document.querySelectorAll("svg.sf-hd-pet > g > use:not([display])").length >= 8',6000,'parts '+id);
    await sleep(({34:460,37:540,39:430})[id] || 300);
    const check = await evaluate(`(() => {
      const svg=document.querySelector('svg.sf-hd-pet');
      return [Number(svg.dataset.pet), !!svg.querySelector('image'), Array.from(svg.querySelectorAll('use')).every(u=>!!document.getElementById(u.href.baseVal.slice(1))),
        Array.from(document.querySelectorAll('.hd-pet-head')).filter(img=>img.parentNode.querySelector('path')).length];
    })()`);
    assert.deepEqual(check,[id,false,true,6]);
    await shot('hd-' + id);
    assert.equal(await evaluate('document.querySelectorAll(".hd-pet-head").length'), 6);
  }
  await waitFor('petEnd', 18000, 'settle');
  console.log(await evaluate('summons'));
  await evaluate(`(async () => {
    const me=mixFighter('A',2), foe=mixFighter('B',0);
    me.pets[0]={id:1}; foe.pets[1]={id:32};
    window.mixedEnd=false;
    window.ctrl=await SfFight.run({me,foe,kind:'challenge',skipChest:true,collectDrops:false,
      result:{winner:0,rounds:[{action:'pet',petId:37,attacker:0,healSelf:12,hpAfter:[600,600]}]},
      onEnd(){window.mixedEnd=true}});
    return true;
  })()`);
  await waitFor('document.querySelectorAll("svg.sf-hd-pet > g > use:not([display])").length >= 8',16000,'mixed HUD');
  await shot('hd-mixed');
  assert.equal(await evaluate(`document.querySelectorAll('.hd-pet-head').length`),4);
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.hd-pet-head')).some(i=>i.href.baseVal.endsWith('/36-head.svg') && i.parentNode.querySelector('path'))`),true);
  await evaluate('ctrl.skip(true)');
  await waitFor('mixedEnd',16000,'skip pet');

  assert.deepEqual(await evaluate('window.__errs || []'), []);
  assert.equal(await evaluate('document.querySelectorAll(".sf-hd-pet").length'), 0);
};
