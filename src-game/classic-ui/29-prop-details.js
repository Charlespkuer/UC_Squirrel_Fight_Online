  function openProp(id,mode,opts) {
    opts=opts||{};
    const shop=mode===true,exchange=mode==='exchange';
    const backMode=shop?true:exchange?'exchange':false;
    const base=propMap.getValue(id),S=State.state();
    if(!base)return;

    if(shop && !opts.forceDom && window.SfPropUse && SfPropUse.openBuy
        && UI.currentUiMode && UI.currentUiMode()==='classic') {
      openClassicBuyProp(id, base, mode, backMode);
      return;
    }
    if(id===79||id===90){ openChestDetail(id,shop); return; }
    const isFragment=[24,25,26].includes(id),isConvertShard=id===GData.CONVERT_SHARD_ID,isSeed=[45,46].includes(id),isGem=State.gemLevel(id)>0,canUse=base.useType==='1';

    if (!shop && !exchange && canUse && !opts.forceDom && window.SfPropUse
        && UI.currentUiMode && UI.currentUiMode() === 'classic') {
      openClassicUseProp(id, base, mode, backMode);
      return;
    }

    const infoOnly = !shop && !canUse && !isFragment && !isSeed && !isConvertShard && !isGem && id !== 37;
    if (infoOnly && !opts.forceDom && window.SfPropUse && SfPropUse.openInfo
        && UI.currentUiMode && UI.currentUiMode() === 'classic') {
      openClassicInfoProp(id, base, mode, backMode);
      return;
    }
    const status=shop?State.purchaseStatus(id):null;
// 注意：用 State.ownedWSCount()（它把「师父驾到」排除在外）——那是拜师剧情赠送的技能，
// 不占武器/技能上限位；旧写法直接加 S.skills.length 会在学了师父驾到后提前显示「已满」。
    const wsNow=State.ownedWSCount?State.ownedWSCount():S.weapons.length+S.skills.length,wsMax=State.wsLimit(),wsFull=wsNow>=wsMax;
    const seedNote=isSeed?('<p class="small-label">武器/技能：<b class="'+(wsFull?'ws-full':'ws-ok')+'">'+wsNow+'/'+wsMax+(wsFull?'（已满，果实仍可合成，等有空位时再使用）':'（未满，可继续获得）')+'</b></p>'):'';
    const shardNote=isConvertShard?('<p class="small-label">当前 <b>'+(S.props[id]||0)+'</b>/'+GData.CONVERT_SHARD_COST+' 个　天梯赛战斗里点飘出来的三角碎片获得</p>'):'';
    const isPotion=!shop&&(id===1||id===2);
    const cap=State.energyHardCap();
    const batchCost=isGem?3:10;
    const batchGold=isGem?10:50;
    const fruitId=(id===45)?47:48;
    const batchName=isFragment?'装备':isSeed?propMap.getValue(fruitId).name:isConvertShard?'转化丸（随机）':'更高一级宝石';
// 每种道具当前能不能再来一次（材料/金币/体力上限），用来说明按钮为什么变灰
    const blockReason=()=>{
      if(shop){
        if(!status.remaining)return '今日已经卖完了，明天再来。';
        if(id===47 && Number(State.state().level) < 30) return '需要达到30级后才可购买此道具！';
        return '';
      }
      const now=(State.state().props[id]||0);
      if(isPotion)return State.state().energy>=cap?'体力已经满了，无法继续使用。':(now<1?'背包里没有体力药剂了。':'');
      if(isFragment||isSeed||isConvertShard){
        if(now<batchCost)return '材料不足：还需要 '+(batchCost-now)+' 个'+base.name+'。';
        if(S.goldPoint<batchGold)return '金松果不足：每次合成需要 '+batchGold+' 个。';
        return '';
      }
      if(isGem){
        if(State.gemLevel(id)>=7)return '七级宝石已是最高等级。';
        if(now<3)return '需要 3 个同级宝石。';
        if(S.goldPoint<10)return '金松果不足 10 个。';
        return '';
      }
      if(canUse)return now<1?'背包里没有这个道具了。':'';
      return '';
    };
    const liveOwn=()=>String(State.state().props[id]||0);
    const potionNote=isPotion?('<p class="small-label">体力：<b data-live="potion" class="'+((S.energy>S.maxEnergy)?'ws-full':'ws-ok')+'">'+S.energy+'/'+S.maxEnergy+'</b>'+
      (S.energy>S.maxEnergy?'（超出部分不自然回复，仍可用于挑战）':'')+'</p>'):'';
    const batchNote=(isFragment||isSeed||isConvertShard||isGem)?('<p class="small-label">每次合成：'+base.name+' ×'+batchCost+' + 金松果 ×'+batchGold+'　→　'+batchName+'</p>'):'';
    const content='<div class="detail-summary"><span class="item-icon">'+icon('prop',id)+'</span><div><h3 class="detail-name">'+esc(base.name)+'</h3><div class="detail-description">'+esc(base.remark||'')+'</div>'+
      '<div class="small-label">拥有 <b data-live="own">'+(State.bagCountOf?State.bagCountOf(id):(S.props[id]||0))+'</b> 个'+(shop?'　售价 '+goldPrice(base.price)+'<br>每日限购 '+status.limit+' 件，今日剩余 <b data-live="stock">'+status.remaining+'</b> 件':'')+'</div></div></div>'+
      seedNote+shardNote+potionNote+batchNote+
      (isGem?'<p class="small-label">3 个同级宝石 + 10 金松果合成高一级，成功率 '+Math.round(State.gemMergeRate(State.gemLevel(id))*100)+'%（0.88 的材料等级次方）；失败有 50% 几率一颗材料降 1 级（1级则碎裂）。</p>':'')+
      '<p class="small-label use-preview" data-live="hint" role="status"></p>';
// 主按钮只在真的有动作时才给；否则会出现「返回」和尾部的「返回」两个按钮
    const label=shop?(status.remaining?'购买':'今日售罄'):isFragment?'合成装备':isConvertShard?'合成转化丸':isSeed?'合成果实':isGem?'合成宝石':id===37?'分配属性':canUse?'使用':'';
    const stayOpen=!shop&&(isPotion||isFragment);
    const keepOpen=stayOpen||(shop&&status&&status.limit!==1);
    const useOne=async()=>{
      if(!shop&&!canUse&&!isFragment&&!isConvertShard&&!isSeed&&!isGem)return;
      if(!shop&&id===37){m.close();allocateAttributes();return;}

      if(!shop&&window.SfCompose&&UI.currentUiMode&&UI.currentUiMode()==='classic'
          &&(isFragment||isSeed||isConvertShard||isGem)){
        m.close();
        SfCompose.open(id,{onClose:()=>openBag(backMode,bagPage)});
        return;
      }
// 注意顺序：宝石要先判断 isGem，否则「使用」类道具（礼包、果实、转生果…）会被当成宝石合成
      // 联机版：购买是 sync（守卫自动上行）；使用/合成/合成宝石含随机数，必须 await 服务端。
      let r=shop?State.buyProp(id,1)
        :isPotion?await StateCall('useProp',id)
        :isFragment?await StateCall('composeGear',id)
        :isSeed?State.composeSeed(id)
        :isConvertShard?await StateCall('composeConvertPill')
        :isGem?await StateCall('mergeGems',id)
        :await StateCall('useProp',id);
      if(!r.ok&&r.needsUnfreezeConfirm){
        const ok=await confirmUnfreezeUse(r.preview);
        if(!ok)return;
        r=await StateCall('useProp',id,'confirm');
      }
      if(!r.ok&&r.needsFruitChoice){m.close();fruitChoiceDialog(r);return;}
      if(!r.ok&&r.needsBlackChoice){m.close();blackCardDialog(r);return;}
      if(!r.ok&&r.needsBlackGearChoice){m.close();blackGearBoxDialog(r);return;}

      if(!shop&&window.SfGuide&&SfGuide.onPropUsed&&SfGuide.onPropUsed(id,base.name,r,m))return;
      announcePropResult(r);
      if(!r.ok)return;
      if(showUseLevelUps(r,()=>openBag(backMode,bagPage))){m.close();return;}
      if(keepOpen){syncLive();return;}
      m.close();
      openBag(backMode,bagPage);
    };
    const buttons=[];
    if(label)buttons.push({label,close:!keepOpen,run:useOne});
    buttons.push({label:'返回',cls:'muted',run:()=>openBag(backMode,bagPage)});
    const m=modal(shop?'道具商店':'道具详情',content,buttons,{small:true});

    if (window.SfGuide && SfGuide.onPropDetail) { try { SfGuide.onPropDetail(id, mode); } catch (e) {} }

    function syncLive(){
      const now=State.state();
      const set=(key,value)=>{const el=$('[data-live="'+key+'"]',m.element);if(el)el.textContent=value;};
      set('own',liveOwn()); set('gold',now.goldPoint);
      if(shop){const st=State.purchaseStatus(id);set('stock',st.remaining);status.remaining=st.remaining;}
      const potion=$('[data-live="potion"]',m.element);
      if(potion){
        potion.textContent=now.energy+'/'+now.maxEnergy;
        potion.className=now.energy>now.maxEnergy?'ws-full':'ws-ok';
        const note=$('[data-live="potion"]',m.element).parentElement;
        const extra=now.energy>now.maxEnergy?'（超出部分不自然回复，仍可用于挑战）':'';
        if(note)note.innerHTML='体力：<b data-live="potion" class="'+(now.energy>now.maxEnergy?'ws-full':'ws-ok')+'">'+now.energy+'/'+now.maxEnergy+'</b>'+extra;
      }
      const reason=blockReason();
      const hint=$('[data-live="hint"]',m.element);
      if(hint){hint.textContent=reason;hint.classList.toggle('full',!!reason);}
      const main=$('[data-action="0"]',m.element);
      if(main){main.disabled=!!reason;if(label)main.textContent=label;}
      if(shop&&!status.remaining)main.disabled=true;
      refreshHeader();
    }
    syncLive();
  }
