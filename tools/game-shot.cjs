'use strict';
// Node 22+，独立浏览器配置与临时数据库。MCP 父进程不加载游戏运行时。
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const root = path.resolve(__dirname, '..');
const screens = {首页:'home',村庄:'village',活动:'daily',状态:'status',道具:'bag',装备:'gears',商店:'shop',消息:'messages',系统:'system',挑战:'challenge',开始挑战:'challenge',好友:'friends',祭坛:'village-altar',幻兽牧场:'village-beast',神迹:'village-miracle',征战:'village-war'};
const schema = {
  name: 'game_screenshot',
  description: 'Run local Squirrel Fight Online in hidden Chrome with a fresh offline test server. Capture PNG under project out/. Each call starts fresh. For multiple views use steps in one call. Return paths for qwen-vision inspect_image.',
  inputSchema: { type:'object', additionalProperties:false, properties:{
    folder:{type:'string',description:'Project out subdirectory, e.g. out/界面检查'},
    name:{type:'string',description:'Final PNG filename'},
    scene:{type:'string',enum:['home','login','tutorial'],default:'home'},
    level:{type:'integer',minimum:1,maximum:60,description:'Local home character level, default 30'},
    width:{type:'integer',minimum:320,maximum:2560},height:{type:'integer',minimum:320,maximum:2560},
    steps:{type:'array',maxItems:30,items:{type:'object',additionalProperties:false,properties:{
      screen:{type:'string',enum:Object.keys(screens),description:'Open named game screen'},
      x:{type:'integer'},y:{type:'integer'},text:{type:'string',description:'Click visible exact button text or title instead of x,y'},
      eval:{type:'string',description:'Run JS in page; return [x,y] to click or {done:true} for side effects only'},
      wait:{type:'integer',description:'Milliseconds after click or before capture',minimum:0,maximum:10000},
      shot:{type:'string',description:'Optional intermediate PNG filename'}
    }}}
  }}
};
function integer(n,min,max) {
  if (!Number.isInteger(n) || n<min || n>max) throw Error('Expected integer '+min+'..'+max);
  return n;
}
function output(folder='out/game-shots') {
  const base = path.join(root,'out');
  const dir = path.isAbsolute(folder) ? path.resolve(folder) :
    path.resolve(/^out([\\/]|$)/i.test(folder)?root:base,folder);
  const rel = path.relative(base,dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw Error('Only project out/ is allowed');
  let current = root;
  for (const part of ['out', ...rel.split(path.sep).filter(Boolean)]) {
    if (/[<>:"|?*]|[ .]$/.test(part)) throw Error('Invalid directory');
    current = path.join(current,part);
    if (!fs.existsSync(current)) fs.mkdirSync(current);
    if (fs.lstatSync(current).isSymbolicLink()) throw Error('No linked output directories');
  }
  return current;
}
async function connect(url) {
  const ws = new WebSocket(url), pending = new Map();
  let seq=0;
  await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=()=>fail(Error('Chrome connection failed'));});
  ws.onmessage=({data})=>{
    const {id,result,error}=JSON.parse(data);
    if (!pending.has(id)) return;
    const cb=pending.get(id); pending.delete(id);
    if (error) cb.fail(Error(error.message)); else cb.ok(result);
  };
  ws.onclose=()=>{for (const cb of pending.values()) cb.fail(Error('Chrome closed')); pending.clear();};
  return (method,params={})=>new Promise((ok,fail)=>{
    pending.set(++seq,{ok,fail}); ws.send(JSON.stringify({id:seq,method,params}));
  });
}
async function capture({folder,name='home',scene='home',level=30,width=1280,height=800,steps=[]}) {
  integer(width,320,2560); integer(height,320,2560);
  if (!['home','login','tutorial'].includes(scene) || !Array.isArray(steps) || steps.length>30) throw Error('Invalid scene or steps');
  const dir=output(folder), files=[];
  const chrome=[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap(d=>['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].map(f=>path.join(d,f))).find(f=>fs.existsSync(f));
  if (!chrome) throw Error('Chrome or Edge required');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ssdz-shot-'));
  const profile=path.join(temp,'profile');
  Object.assign(process.env,{GAME_ROOT:root,DATA_DIR:path.join(temp,'data'),BIND:'127.0.0.1',ALLOW_BROWSER_DEVICES:'true',LOG_LEVEL:'warn'});
  let browser,send,server;
  const timer=setTimeout(()=>{browser?.kill();process.exit(1);},90000);
  try {
    const running=await require('../server/index').start(0);
    server=running.server;
    const origin='http://127.0.0.1:'+running.port;
    browser=spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--mute-audio','--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=127.0.0.1',
      '--disable-extensions','--user-data-dir='+profile,'--remote-debugging-port=0','about:blank'],{windowsHide:true,stdio:'ignore'});
    const active=path.join(profile,'DevToolsActivePort');
    for(let i=0;i<150 && !fs.existsSync(active);i++) await sleep(100);
    const port=Number(fs.readFileSync(active,'utf8').split('\n')[0]);
    const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    send=await connect(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
    const evaluate=async expression=>{
      const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('ssdz-online-base',location.origin);localStorage.setItem('ssdz-online-first-run-done','1');localStorage.setItem('ssdz-online-notice-seen','1');localStorage.setItem('ssdz-online-release-seen','99.0.0')"});
    await send('Page.navigate',{url:origin+'/'});
    for(let i=0;i<200;i++){
      if(await evaluate("!!document.querySelector('.online-login-card')")) break;
      if(i===199) throw Error('Login timeout: '+await evaluate('document.body.innerText.slice(0,180)'));
      await sleep(100);
    }
    if(scene!=='login'){
      const id=await evaluate("Online.register('截图松鼠','ShotTest88').then(r=>r.profile.account.accountId)");
      if(scene==='home'){
        require('../server/game/store').runOnSave(id,({save})=>{
          save.level=integer(level,1,60);
          save.tutorial={step:99};
          if (save.props) save.props[87]=3; // 征战令：解锁「征战报名」类弹窗供截图
        },{snapshotSource:'local-shot'});
        await evaluate("Online.syncState().then(()=>true)");
      }
      await evaluate("OnlineUI.enterGame().then(()=>true)");
    }
    await sleep(1500);
    async function shot(file) {
      const stem=file.replace(/\.png$/i,'');
      if(!/^[\p{L}\p{N}_ -]{1,90}$/u.test(stem)) throw Error('Invalid PNG name');
      const data=Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64');
      for(let i=0;;i++){
        const dest=path.join(dir,stem+(i?'-'+i:'')+'.png');
        try {fs.writeFileSync(dest,data,{flag:'wx'});files.push(dest);break;}
        catch(e){if(e.code!=='EEXIST') throw e;}
      }
    }
    for(const s of steps){
      let {x,y}=s;
      const screen=s.screen || (Object.hasOwn(screens,s.text) ? s.text : null);
      if(screen){
        if(!Object.hasOwn(screens,screen) || scene==='login') throw Error('Invalid game screen');
        await evaluate('UI.runAction('+JSON.stringify(screens[screen])+');true');
      } else if(s.text){
        // 文本步骤：找到精确匹配的可点元素，先滚动到视野内（模拟真实点击），再取屏幕坐标。
        const pos=await evaluate("(()=>{const t="+JSON.stringify(s.text)+";for(const e of document.querySelectorAll('button,[title],[role=button],a,[aria-label]')){const r=e.getBoundingClientRect();if(r.width&&r.height&&[e.title,e.innerText?.trim(),e.getAttribute('aria-label')].includes(t)){e.scrollIntoView({block:'center',inline:'center'});break;}}const r2=document.body?null:0;return null})()");
        // 重新取坐标（滚动后位置已变）；等一帧让滚动落位。
        await sleep(120);
        const pos2=await evaluate("(()=>{const t="+JSON.stringify(s.text)+";for(const e of document.querySelectorAll('button,[title],[role=button],a,[aria-label]')){const r=e.getBoundingClientRect();if(r.width&&r.height&&[e.title,e.innerText?.trim(),e.getAttribute('aria-label')].includes(t))return [Math.floor(r.x+r.width/2),Math.floor(r.y+r.height/2)]}})()");
        if(!pos2) throw Error('Button not found: '+s.text);
        [x,y]=pos2;
      } else if(s.eval){
        // eval 步骤：在页面里执行任意 JS；可返回 [x,y] 表示点击坐标，或对象/空表示只执行不点击。
        const out=await evaluate(s.eval);
        if(out && Array.isArray(out) && out.length===2){ x=out[0]; y=out[1]; }
        else if(out) console.error('[eval]',JSON.stringify(out));
      }
      if(x!=null||y!=null){
        integer(x,0,width-1);integer(y,0,height-1);
        for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
      }
      await sleep(integer(s.wait??(screen?1200:500),0,10000));
      if(s.shot) await shot(s.shot);
    }
    await shot(name);
    return {files,width,height,visible:await evaluate('document.body.innerText.slice(0,250)')};
  } finally {
    if(send && browser.exitCode===null) await Promise.race([send('Browser.close').catch(()=>{}),sleep(1500)]);
    if(browser && browser.exitCode===null) await Promise.race([new Promise(r=>browser.once('exit',r)),sleep(2000)]);
    if(browser && browser.exitCode===null) browser.kill();
    server?.close();server?.closeAllConnections();
    require('../server/db').close();
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:6,retryDelay:150});
    clearTimeout(timer);
  }
}

function mcp(){
  const reply=(id,result)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,result})+'\n');
  require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    let msg;
    try {msg=JSON.parse(line);} catch {return;}
    const {method,id,params}=msg;
    if(id===undefined)return;
    if(method==='initialize')return reply(id,{protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'game-shot',version:'1.0.0'}});
    if(method==='tools/list')return reply(id,{tools:[schema]});
    if(method==='ping')return reply(id,{});
    if(method!=='tools/call'||params.name!==schema.name)return process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32601,message:'Unknown method/tool'}})+'\n');
    const arg=Buffer.from(JSON.stringify(params.arguments||{})).toString('base64');
    require('node:child_process').execFile(process.execPath,[__filename,'--worker',arg],{windowsHide:true,timeout:100000},(err,out,stderr)=>{
      reply(id,{isError:!!err,content:[{type:'text',text:err?(stderr||err.message).slice(-1200):out.trim()}]});
    });
  });
}
if(process.argv.includes('--mcp')) mcp();
else {
  console.log=console.error;
  const a=process.argv.slice(2);
  const options=a[0]==='--worker'?JSON.parse(Buffer.from(a[1],'base64')):a[0]==='--json'?JSON.parse(a[1]):{folder:a[0],name:a[1],scene:a[2]};
  capture(options).then(result=>process.stdout.write(JSON.stringify(result)+'\n',()=>process.exit(0)),
    e=>{console.error(e);process.exit(1);});
}
