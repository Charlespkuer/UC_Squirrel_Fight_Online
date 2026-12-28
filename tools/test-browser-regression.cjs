#!/usr/bin/env node
'use strict';
/* Real-browser regression: classic UI screenshots + low-end Android WebView proxy
 * (mobile 360x640 @2x, 4x CPU throttle): home load, rAF frame time, long-running memory. */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'out', 'browser-regression');

function findBrowser() {
  const env = process.env.CHROME_PATH;
  const candidates = [];
  if (env) candidates.push(env);
  if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      candidates.push(
        path.join(base, 'Google/Chrome/Application/chrome.exe'),
        path.join(base, 'Microsoft/Edge/Application/msedge.exe')
      );
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium', '/usr/bin/chromium-browser'
    );
  }
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

async function connect(url, onEvent) {
  const ws = new WebSocket(url);
  const pending = new Map();
  let seq = 0;
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new Error('浏览器调试端口连接失败'));
  });
  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) {
      const cb = pending.get(msg.id);
      if (!cb) return;
      pending.delete(msg.id);
      if (msg.error) cb.fail(new Error(msg.error.message));
      else cb.ok(msg.result);
    } else if (msg.method && onEvent) {
      onEvent(msg);
    }
  };
  ws.onclose = () => {
    for (const cb of pending.values()) cb.fail(new Error('浏览器已关闭'));
    pending.clear();
  };
  return (method, params = {}) => new Promise((ok, fail) => {
    pending.set(++seq, { ok, fail });
    ws.send(JSON.stringify({ id: seq, method, params }));
  });
}

function pngInfo(buf) {
  assert.equal(buf.readUInt32BE(0), 0x89504e47, '截图不是合法 PNG');
  assert.equal(buf.toString('hex', 12, 16), '49484452', 'PNG 缺少 IHDR');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function quantile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

async function main() {
  const browserPath = findBrowser();
  if (!browserPath) {
    console.log('SKIP 真实浏览器回归：未找到 Chrome/Edge（可设 CHROME_PATH）');
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssdz-browser-'));
  Object.assign(process.env, {
    GAME_ROOT: ROOT,
    DATA_DIR: path.join(temp, 'data'),
    BIND: '127.0.0.1',
    ALLOW_BROWSER_DEVICES: 'true',
    LOG_LEVEL: 'warn',
  });
  let server;
  let browser;
  let send;
  const exceptions = [];
  const badResponses = [];
  try {
    const preview = process.argv.includes('--family-preview');
    let origin;
    if (preview) {
      require('./build-family-preview.cjs');
      origin = require('node:url').pathToFileURL(path.join(ROOT,'out','family-preview.html')).href;
    } else {
      const running = await require('../server/index').start(0);
      server = running.server;
      origin = 'http://127.0.0.1:' + running.port;
    }
    browser = spawn(browserPath, [
      '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
      '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
      '--disable-extensions', '--mute-audio', '--disable-gpu',
      '--proxy-server=http://127.0.0.1:1', '--proxy-bypass-list=127.0.0.1',
      '--user-data-dir=' + path.join(temp, 'profile'),
      '--remote-debugging-port=0', 'about:blank',
    ], { windowsHide: true, stdio: 'ignore' });

    const activePort = path.join(temp, 'profile', 'DevToolsActivePort');
    for (let i = 0; i < 200 && !fs.existsSync(activePort); i++) await sleep(100);
    if (!fs.existsSync(activePort)) throw new Error('浏览器启动超时');
    const port = Number(fs.readFileSync(activePort, 'utf8').split('\n')[0]);
    const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    const page = pages.find((p) => p.type === 'page');
    if (!page) throw new Error('浏览器没有页面目标');
    send = await connect(page.webSocketDebuggerUrl, (msg) => {
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails || {};
        exceptions.push((d.exception && d.exception.description) || d.text || 'runtime exception');
      } else if (msg.method === 'Network.responseReceived') {
        const r = msg.params.response || {};
        if (Number(r.status) >= 400 && !/\/favicon\.ico/.test(String(r.url || ''))) {
          badResponses.push(Number(r.status) + ' ' + String(r.url || ''));
        }
      }
    });

    const evaluate = async (expression) => {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) {
        throw new Error((result.exceptionDetails.exception && result.exceptionDetails.exception.description) || result.exceptionDetails.text);
      }
      return result.result.value;
    };
    const waitFor = async (expression, timeoutMs, label) => {
      const started = Date.now();
      for (;;) {
        if (await evaluate(expression)) return Date.now() - started;
        if (Date.now() - started > timeoutMs) throw new Error('等待超时：' + label);
        await sleep(100);
      }
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('HeapProfiler.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    await send('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Linux; Android 11; SM-A105F) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.82 Mobile Safari/537.36',
    });
    await send('Emulation.setCPUThrottlingRate', { rate: 4 });
    if (!preview) await send('Page.addScriptToEvaluateOnNewDocument', {
      source: "localStorage.setItem('ssdz-online-base',location.origin);localStorage.setItem('ssdz-online-first-run-done','1');localStorage.setItem('ssdz-online-notice-seen','1');localStorage.setItem('ssdz-online-release-seen','99.0.0')",
    });

    const navStarted = Date.now();
    if (preview) {
      await send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await send('Page.navigate', { url: origin });
      const shot=async name=>fs.writeFileSync(path.join(OUT,'preview-'+name+'.png'),
        Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
      try {
        await require('./test-family-preview.cjs')({send,evaluate,waitFor,shot,sleep});
      } catch(e) {
        await shot('error');
        console.error(exceptions,await evaluate('window.__errs'));
        throw e;
      }
      assert.deepEqual(exceptions,[]);
      assert.deepEqual(badResponses,[]);
      console.log('PASS offline family preview');
      return;
    }
    await send('Page.navigate', { url: origin + '/' });
    const loginReadyMs = await waitFor("!!document.querySelector('.online-login-card')", 20000, '登录页');

    const analyzeShot = async (base64) => evaluate(`(async()=>{
      const img=new Image();img.src='data:image/png;base64,${base64}';await img.decode();
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const x=c.getContext('2d');x.drawImage(img,0,0);
      const d=x.getImageData(0,0,c.width,c.height).data;
      const colors=new Set();let r=0,g=0,b=0,n=0,nonBlack=0,nonWhite=0;
      const step=37;
      for(let i=0;i<d.length;i+=4*step){
        const R=d[i],G=d[i+1],B=d[i+2];r+=R;g+=G;b+=B;n++;
        if(R+G+B>40)nonBlack++;
        if(R+G+B<735)nonWhite++;
        colors.add(((R>>4)<<8)|((G>>4)<<4)|(B>>4));
      }
      return {width:img.width,height:img.height,mean:[Math.round(r/n),Math.round(g/n),Math.round(b/n)],
        nonBlack:+(nonBlack/n).toFixed(3),nonWhite:+(nonWhite/n).toFixed(3),colors:colors.size};
    })()`);
    const shots = {};
    const shot = async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(data, 'base64');
      const info = pngInfo(buf);
      const metrics = await analyzeShot(data);
      const file = path.join(OUT, name + '.png');
      fs.writeFileSync(file, buf);
      const result = { ...info, ...metrics, bytes: buf.length, file,
        sha256: crypto.createHash('sha256').update(buf).digest('hex') };
      shots[name] = result;
      return result;
    };

    await sleep(700);
    await shot('login');

    const accountId = await evaluate("Online.register('浏览器回归','BrowserTest88').then(r=>r.profile.account.accountId)");
    require('../server/game/store').runOnSave(accountId, ({ save, api }) => {
      if (process.argv.includes('--hd-pets')) {
        save.pets = []; save.petsCapacity = 38;
        for (let id = 1; id <= 31; id++) assert.ok(api.grantPet({id, level: 1}).ok);
        for (let id = 33; id <= 39; id++) assert.ok(api.grantPet({id, level: 1}).ok);
      }
      save.level = process.argv.includes('--family') ? 55 : 30;
      if (process.argv.includes('--family')) {
        save.goldPoint = 5000;
        save.dailyStatsDate = require('../server/config').localDate();
        save.dailyWins = 3;
      }
      save.tutorial = { step: 99 };
      if (save.props) save.props[87] = 3;
    }, { snapshotSource: 'browser-regression' });
    await evaluate("Online.syncState().then(()=>true)");
    await evaluate("OnlineUI.enterGame().then(()=>true)");
    await waitFor("!!document.querySelector('#ui .ssfight-home svg')", 20000, '经典主页');
    const homeReadyMs = Date.now() - navStarted;
    await sleep(900);
    await shot('home');

    if (process.argv.includes('--family')) {
      await send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await require('./test-family-browser.cjs')({ evaluate, waitFor, shot, sleep, accountId, send });
      assert.deepEqual(exceptions, []);
      assert.deepEqual(badResponses, []);
      console.log('PASS family');
      return;
    }

    if (process.argv.includes('--hd-pets')) {
      await send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await require('./test-hd-pets.cjs')({ evaluate, waitFor, shot, sleep });
      assert.deepEqual(exceptions, []);
      assert.deepEqual(badResponses, []);
      console.log('PASS HD pets');
      return;
    }

    if (process.argv.includes('--audio')) {
      await send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await require('./test-fight-audio.cjs')({ send, evaluate, waitFor });
      assert.deepEqual(exceptions, []);
      assert.deepEqual(badResponses, []);
      console.log('PASS 战斗音效回归');
      return;
    }

    const frameDurations = await evaluate(`new Promise(resolve=>{
      const out=[];let last=performance.now(),start=last;
      function tick(now){out.push(now-last);last=now;
        if(now-start>=2500)resolve(out);else requestAnimationFrame(tick);}
      requestAnimationFrame(tick);
    })`);
    const sortedFrames = frameDurations.slice().sort((a, b) => a - b);
    const frameMs = {
      count: frameDurations.length,
      avg: +(frameDurations.reduce((a, b) => a + b, 0) / Math.max(1, frameDurations.length)).toFixed(1),
      p95: +quantile(sortedFrames, 0.95).toFixed(1),
      max: +Math.max(...frameDurations).toFixed(1),
    };

    for (const screen of ['status', 'bag', 'gears', 'challenge']) {
      await evaluate('UI.runAction(' + JSON.stringify(screen) + ');true');
      await sleep(900);
      await shot(screen);
    }

    await evaluate('UI.runAction("home");true');
    await sleep(400);
    await send('HeapProfiler.collectGarbage');
    const heapBefore = await send('Runtime.getHeapUsage');
    const domBefore = await evaluate('document.getElementsByTagName("*").length');
    const cycle = ['status', 'bag', 'gears', 'challenge', 'village', 'home'];
    for (let round = 0; round < 5; round++) {
      for (const screen of cycle) {
        await evaluate('UI.runAction(' + JSON.stringify(screen) + ');true');
        await sleep(120);
      }
    }
    await evaluate('UI.runAction("home");true');
    await sleep(300);
    await send('HeapProfiler.collectGarbage');
    const heapAfter = await send('Runtime.getHeapUsage');
    const domAfter = await evaluate('document.getElementsByTagName("*").length');
    const heapDeltaMB = +((heapAfter.usedSize - heapBefore.usedSize) / 1048576).toFixed(2);
    const domDelta = domAfter - domBefore;

    const report = {
      browser: browserPath, platform: process.platform,
      viewport: '640x360@2x mobile dpr2 CPU 4x',
      loginReadyMs, homeReadyMs, frameMs,
      heap: { before: heapBefore.usedSize, after: heapAfter.usedSize, deltaMB: heapDeltaMB },
      dom: { before: domBefore, after: domAfter, delta: domDelta },
      screenshots: shots, exceptions, badResponses,
    };
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));

    for (const name of ['login', 'home', 'status', 'bag', 'gears', 'challenge']) {
      const s = shots[name];
      assert.ok(s, '缺少截图 ' + name);
      assert.equal(s.width, 1280, name + ' 截图宽度应为 1280');
      assert.equal(s.height, 720, name + ' 截图高度应为 720');
      assert.ok(s.bytes > 12000, name + ' 截图过小，可能空白');
      assert.ok(s.colors >= 16, name + ' 颜色过少，可能空白：' + s.colors);
      assert.ok(s.nonBlack >= 0.25, name + ' 暗部占比过低：' + s.nonBlack);
      assert.ok(s.nonWhite >= 0.05, name + ' 内容过少：' + s.nonWhite);
    }
    assert.ok(shots.home.mean[1] >= shots.home.mean[0] && shots.home.mean[1] >= shots.home.mean[2],
      '经典主页应以绿色为主：' + JSON.stringify(shots.home.mean));
    assert.ok(shots.status.sha256 !== shots.home.sha256 && shots.bag.sha256 !== shots.status.sha256,
      '不同页面截图不能完全相同');
    assert.ok(loginReadyMs < 15000, '低端 WebView 登录页加载过慢：' + loginReadyMs + 'ms');
    assert.ok(homeReadyMs < 20000, '低端 WebView 首页加载过慢：' + homeReadyMs + 'ms');
    assert.ok(frameMs.count >= 30 && frameMs.avg <= 90 && frameMs.p95 <= 180,
      '低端 WebView 动画帧时间超预算：' + JSON.stringify(frameMs));
    assert.ok(heapDeltaMB <= 12, '长时间切换页面 JS 堆增长过大：' + heapDeltaMB + 'MB');
    assert.ok(domDelta <= 1500, '长时间切换页面 DOM 节点增长过大：' + domDelta);
    assert.deepEqual(exceptions, [], '页面有 JS 异常');
    assert.deepEqual(badResponses, [], '页面有 4xx/5xx 请求');

    console.log('PASS 真实浏览器经典 UI 截图回归（' + path.basename(browserPath) + '）');
    console.log('PASS 低端 Android WebView 代理：登录 ' + loginReadyMs + 'ms / 首页 ' + homeReadyMs +
      'ms / 帧 ' + JSON.stringify(frameMs) + ' / 堆增长 ' + heapDeltaMB + 'MB');
    console.log('截图与报告：' + OUT);
  } finally {
    if (send && browser && browser.exitCode === null) {
      await Promise.race([send('Browser.close').catch(() => {}), sleep(1500)]);
    }
    if (browser && browser.exitCode === null) {
      await Promise.race([new Promise((r) => browser.once('exit', r)), sleep(2000)]);
      if (browser.exitCode === null) browser.kill();
    }
    if (server) { server.close(); server.closeAllConnections(); }
    if (server) try { require('../server/db').close(); } catch (_) {}
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
  }
}

main().catch((e) => {
  console.error(e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
