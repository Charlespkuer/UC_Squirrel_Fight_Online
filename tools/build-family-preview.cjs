// node tools/build-family-preview.cjs — produce a file:// viewer in out/.
// Keep artwork and scripts linked to the checkout. Inline just the timeline
// and the reachable shape tags that Chromium would block fetch() from reading.
'use strict';
const fs=require('node:fs'), path=require('node:path');
require('./build-family.cjs');
const root=path.resolve(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(root,'images/ssfight/ui',file),'utf8'));
const timeline=read('timeline.json');
timeline.frames=timeline.frames.slice(0,30).map((v,i)=>i===29?v:[]);
const all=new Map([...read('tags-home.json'),...read('tags.json')].map(t=>[String(t.id),t]));
const needed=new Map();
function include(id){
  const t=all.get(String(id));
  if(!t||needed.has(t.id)) return;
  needed.set(t.id,t);
  for(const item of t.Sf||[]) if(item.id) include(item.id);
}
include(7140);
const assets={'tags.json':[...needed.values()],'timeline.json':timeline,'textfields.json':{},
  'tags-family-boss.json':read('tags-family-boss.json'),'tags-home.json':[],'tags-family.json':read('tags-family.json')};
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><base href="../">
<title>松鼠村庄 · 家族本地预览</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;background:#102f2b;display:grid;place-content:center;min-height:100dvh;overflow:hidden}
#ui{width:min(100vw,163.2653dvh);aspect-ratio:320/196;position:relative;user-select:none}
section,section>svg{width:100%;height:100%;display:block}
#note{position:absolute;pointer-events:none;top:32%;left:50%;transform:translateX(-50%);padding:.55em 1em;
background:#fff3cb;border-radius:1em;border:2px solid #b78240;color:#6b260d;font:bold clamp(12px,2vw,34px) sans-serif;white-space:nowrap}
.uc-pop,.sf-feedback{transform-box:fill-box;transform-origin:center;transition:transform .12s}
.sf-hover{transform:scale(1.035)}.pressed{transform:scale(.94)}
</style></head>
<body><main id="ui"><section class="classic-home ssfight-home"></section><div id="note" hidden></div></main>
<script>
window.__SSDZ_FAMILY_ENABLED__=true;
const tables=${JSON.stringify(assets).replace(/</g,'\\u003c')};
window.fetch=async url=>{
  const key=String(url).split('/').pop();
  if(!Object.hasOwn(tables,key)) throw Error('预览不加载外部数据 '+key);
  return {ok:true,json:async()=>tables[key]};
};
window.__errs=[];
</script>
${['render','ui-feedback','ui-main','ui-tower-path','family-type','family-events','family-preview','ui-family','ui-village'].map(f=>'<script src="js/ssfight/'+f+'.js"></script>').join('\n')}
<script>
const host=document.querySelector('section'),note=document.getElementById('note');
let timer;
function toast(msg){
  clearTimeout(timer);note.textContent=msg;note.hidden=false;
  timer=setTimeout(()=>note.hidden=true,1600);
}
window.State={state:()=>({level:88}),building:()=>({level:1})};
window.UI={classic:{toast},toast,async runAction(key){
  note.hidden=true;
  if(key==='village-family'){
    SfTowerPath.destroy(); SfUiMain.destroy();
    return SfVillage.open(host,key);
  }
  if(key==='village'){
    SfVillage.destroy();
    return SfUiMain.mountVillage(host);
  }
  toast('家族预览 · 请点击中间的大殿或家族按钮');
}};
UI.runAction('village');
</script></body></html>`;
const file=path.join(root,'out','family-preview.html');
fs.mkdirSync(path.dirname(file),{recursive:true});
fs.writeFileSync(file,html);
console.log(file,fs.statSync(file).size);

// Local proof sheet. The reference rasters are shown only here, never loaded
// by the game. Use the exact same path layout as the shipped controls.
const sourcePath='reference/HD-version/松鼠大战HD版方案/02_家族系统/images/ui/slices/resource_22/';
const samples=[[69,'家族'],[54,'家族聊天'],[58,'创建家族'],[6,'已申请'],[62,'修改'],[20,'任务'],[21,'族员'],[22,'福利']];
const captions='解散家族 退出家族 移出家族 转让族长 任命副族长 任命护法 任命族员 族长 副族长 护法 家族大殿 家族成员 家族福利 家族任务 家族聊天 家族排行 修改公告 家族公告 家族动态 入族申请 我的申请 请确认 查找家族 创建家族 确认创建 查找结果 成员管理 任务 返回 回村庄 成员 福利 聊天 申请 动态 排行 刷新 修改 兑换 领取 取消 确定 保存 查找 创建 已申请 管理 拒绝 同意 发送 撤回 上页 下页 未入族 本地预览 重置 族员 名称 公告 家族战 BOSS入侵 镖行天下 群英会 战报 切磋 加好友 历史 投票记录 押镖 劫镖 发起押镖 加入 规则 战斗详情 快进 参战 报名 领奖 参战成员';
const proof=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>家族字形对照</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><base href="../">
<style>
body{margin:0 auto;max-width:1180px;background:#ffefc9;color:#612c12;font:16px/1.6 "Microsoft YaHei",sans-serif;padding:16px}h2{font-size:20px;margin:10px 0}
section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,264px),1fr));gap:6px}article{background:#544333;color:#fff5da;border-radius:12px;display:grid;justify-items:center;align-items:center;padding:8px}
img{height:52px;width:95%;object-fit:contain}svg{display:block;width:100%;height:auto}
main{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,207px),1fr))}
main svg{border-radius:40px;box-shadow:inset 0 3px 3px #fffbaa,0 2px #b56d22;background:linear-gradient(#fff294,#ffbb3d 60%,#f1820e);outline:2px solid #692608}
</style><h2>HD 原图（上）与游戏 SVG（下）</h2>
<section>${samples.map(([id,text])=>'<article><img src="'+sourcePath+id+'.png" alt="'+text+'"><svg aria-label="'+text+'" viewBox="0 0 238 58"></svg></article>').join('')}</section>
<h2>家族标题与按钮</h2><main>${captions.split(' ').map(text=>'<svg aria-label="'+text+'" viewBox="0 0 210 62"></svg>').join('')}</main>
<script src="js/ssfight/family-type.js"></script><script>
for(const node of document.querySelectorAll('svg')){
  const ref=node.parentElement.tagName==='ARTICLE',text=node.getAttribute('aria-label');
  const gold=['任务','福利','族员'].includes(text);
  if(!SfFamilyType.draw(node,text,ref?119:105,ref?29:31,ref?41:34,ref?201:182,
    ref?'#231b14':'#701e0a',ref&&gold?'#ffd778':'white')) throw Error(text);
}
</script></html>`;
fs.writeFileSync(path.join(root,'out','family-type-proof.html'),proof);
