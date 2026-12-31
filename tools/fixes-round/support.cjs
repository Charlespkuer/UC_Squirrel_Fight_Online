'use strict';

const { test, assert, readSrc, setup } = require('./helpers.cjs');

test('需求137：自愿支持作者 —— 系统页入口 / 30 级一次性提示 / 打开系统浏览器', () => {
  const c = setup();
  const S = c.State;
  const uiSrc = readSrc('js', 'classic-ui.js');
  const mainSrc = readSrc('js', 'main.js');
  const rustSrc = readSrc('src-tauri', 'src', 'lib.rs');

  /* ① 链接只有一个来源（main.js 的 Main.SUPPORT），并且是爱发电那个地址 */
  assert.match(mainSrc, /url: 'https:\/\/ifdian\.net\/a\/Charlespkuer'/, '支持链接要写死成爱发电地址');
  assert.match(mainSrc, /function openExternal\(/, '要有一个统一的「打开外部链接」出口');
  assert.match(mainSrc, /function openSupport\(/, '还要有 openSupport 便捷入口');
  assert.match(mainSrc, /core\.invoke\('open_external'/, '安装版 / 安卓要走 Rust 命令');
  assert.match(mainSrc, /\/__open\?url=/, '轻壳模式要走内置服务器的 /__open');
  assert.match(mainSrc, /window\.open\(url, '_blank'/, '浏览器 / 便携版退回 window.open');
  assert.match(mainSrc, /SUPPORT, openExternal, openSupport/, '三个入口都要导出到 window.Main');

  /* ② 系统页最上方：支持面板 + 按钮（联机设置页源码口径） */
  const settingsSrc = readSrc('js', 'online-settings.js');
  const sysAt = settingsSrc.indexOf('function settingsPage()');
  assert.ok(sysAt > 0, '找不到联机设置页');
  const sysBody = settingsSrc.slice(sysAt, settingsSrc.indexOf('\n  }', sysAt));
  assert.match(sysBody, /supportPanelHtml/, '支持面板要放在系统页最上方');
  assert.match(uiSrc, /data-action="support"/, '按钮要挂 data-action=support');
  assert.match(sysBody, /openSupportModal\(\)/, '按钮要打开支持弹窗');
  assert.match(uiSrc, /function supportPanelHtml\(\)/, '要有面板构造器');
  assert.match(uiSrc, /喜欢这个复刻版/, '面板文案');
  const cssSrc = readSrc('css', 'classic-refine.css');
  assert.match(cssSrc, /\.support-panel\{/, '面板样式');
  assert.match(cssSrc, /\.support-input\{/, '「复制链接」输入框样式');

  /* ③ 30 级一次性提示：只在升级奖励处理完之后弹，且只弹一次（落存档） */
  assert.match(uiSrc, /function maybeSupportPrompt\(\)/, '要有一次性提示入口');
  assert.match(uiSrc, /if \(\$\('\.classic-modal-overlay'\)\) return false;/, '有别的弹窗时先不打扰');
  assert.match(uiSrc, /State\.supportPromptTake\(\)/, '取提示权要原子（落存档）');
  const promptAt = uiSrc.indexOf('function promptLevelUpChoices()');
  const promptBody = uiSrc.slice(promptAt, uiSrc.indexOf('\n  }', promptAt));
  assert.match(promptBody, /maybeSupportPrompt\(\);/, '必须在三选一 / 属性点都处理完之后才提示');
  assert.match(uiSrc, /openSupportModal,maybeSupportPrompt,supportPanelHtml/, '三个函数都要挂到 UI.classic（测试与调试可直呼）');

  /* ④ 存档口径：到 30 级埋点 → 取一次 → 不再提示；reset 只给调试用 */
  const st = c.State.state();
  st.supportPrompt = false; st.supportPromptShown = false;
  assert.equal(S.supportPromptPending(), false, '没到 30 级时不提示');
  st.level = 29; st.exp = 0;                     // setup 里默认 70 级，这里回到 29 级再升一级
  S.gainExp(c.GData.nextExp(29));
  assert.equal(st.level, 30, '应当刚好升到 30 级');
  assert.equal(S.supportPromptPending(), true, '到 30 级要埋下待提示标记');
  assert.equal(S.supportPromptTake(), true, '第一次取得到提示权');
  assert.equal(S.supportPromptPending(), false, '取过之后不再是待提示');
  assert.equal(S.supportPromptTake(), false, '不会重复提示');
  S.supportPromptReset();
  assert.equal(S.supportPromptPending(), true, '调试可以把它恢复成待提示');
  assert.equal(S.SUPPORT_LEVEL, 30, '提示等级写在 State 里');
  assert.match(readSrc('js', 'state.js'), /if \(S\.level >= SUPPORT_PROMPT_LEVEL\) S\.supportPrompt = true;/,
    'gainExp 里要埋点');

  /* ⑤ 真跑一遍 openExternal 的四条分支（把源码切出来在 vm 里跑） */
  const grab = (head) => {
    const i = mainSrc.indexOf(head);
    assert.ok(i >= 0, '找不到 ' + head);
    let k = mainSrc.indexOf('{', i), depth = 0, e = k;
    while (e < mainSrc.length) {
      const ch = mainSrc[e];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) break; }
      e++;
    }
    return mainSrc.slice(i, e + 1);
  };
  const code = grab('function viaOwnLocalServer()') + '\n' + grab('function plainWindowOpen(url)') + '\n' +
    grab('function openExternal(url)') + '\n' + 'out = openExternal(URL);';
  const runCase = (env) => {
    const opened = [], invoked = [];
    const ctx = {
      URL: 'https://ifdian.net/a/Charlespkuer',
      window: Object.assign({ location: env.location, __TAURI__: env.tauri }, env.win || {}),
      fetch: env.fetch,
      Promise, encodeURIComponent, console,
    };
    /* 桩：返回一个对象 = 开成功；返回 null = 被弹窗拦截（和真实浏览器一致）。 */
    ctx.window.open = (u) => { opened.push(u); return env.openResult === undefined ? {} : env.openResult; };
    require('node:vm').runInNewContext(code, ctx);
    return { result: ctx.out, opened, invoked };
  };
  // ① 安装版 / 安卓：tauri.localhost + IPC → 走 open_external 命令
  const invoked = [];
  const appCase = runCase({
    location: { hostname: 'tauri.localhost', port: '' },
    tauri: { core: { invoke: (cmd, args) => { invoked.push([cmd, args]); return Promise.resolve(); } } },
    fetch: undefined,
  });
  return Promise.resolve(appCase.result).then((ok) => {
    assert.equal(ok, true, '安装版应当成功');
    assert.equal(invoked[0][0], 'open_external', '要走 Rust 的 open_external 命令');
    assert.equal(invoked[0][1].url, 'https://ifdian.net/a/Charlespkuer', '参数是支持链接');
    /* ② 装了 opener 插件时优先用它 */
    const viaPlugin = [];
    const pluginCase = runCase({
      location: { hostname: 'tauri.localhost', port: '' },
      tauri: { opener: { openUrl: (u) => { viaPlugin.push(u); return Promise.resolve(); } },
        core: { invoke: () => { throw new Error('不该走 invoke'); } } },
      fetch: undefined,
    });
    return Promise.resolve(pluginCase.result).then(() => {
      assert.equal(viaPlugin.length, 1, '有 opener 插件时应当直接用插件');
      /* ③ 轻壳模式（Tauri + 本地服务器）：IPC 走不通，必须走 /__open（普通 HTTP） */
      let hit = 0;
      const shellCase = runCase({
        location: { hostname: '127.0.0.1', port: '8080' },
        tauri: { core: { invoke: () => { throw new Error('轻壳模式不该走 IPC'); } } },
        fetch: (u) => { hit++; assert.match(u, /^\/__open\?url=/, '要请求 /__open'); return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }); },
      });
      return Promise.resolve(shellCase.result).then((ok3) => {
        assert.equal(ok3, true, '轻壳模式 /__open 成功');
        assert.equal(hit, 1, '轻壳模式要走一次 /__open');
        assert.equal(shellCase.opened.length, 0, '成功了就不该再 window.open');
        let hit2 = 0;
        const missCase = runCase({
          location: { hostname: '127.0.0.1', port: '8080' },
          tauri: { core: { invoke: () => { throw new Error('轻壳模式不该走 IPC'); } } },
          fetch: () => { hit2++; return Promise.resolve({ ok: false, json: () => Promise.reject(new Error('404')) }); },
        });
        return Promise.resolve(missCase.result).then((ok4) => {
          assert.equal(ok4, true, '旧 exe 没有 /__open 时退回 window.open');
          assert.equal(hit2, 1, '试过一次 /__open');
          assert.equal(missCase.opened.length, 1, '要真的调用 window.open');
          /* ④ 便携版 / 网页版：不探测 /__open（会丢掉点击手势），直接同步 window.open */
          const portableCase = runCase({
            location: { hostname: '127.0.0.1', port: '8080' },
            fetch: () => { throw new Error('便携版不该去请求 /__open'); },
          });
          const browserCase = runCase({ location: { hostname: 'example.com', port: '' } });
          const blockedCase = runCase({ location: { hostname: 'example.com', port: '' }, openResult: null });
          return Promise.all([Promise.resolve(portableCase.result), Promise.resolve(browserCase.result), Promise.resolve(blockedCase.result)]).then(([p1, b1, b2]) => {
            assert.equal(p1, true, '便携版（本地服务器但没有 Tauri）直接 window.open');
            assert.equal(portableCase.opened.length, 1, '便携版要 window.open 一次');
            assert.equal(b1, true, '浏览器里 window.open 成功');
            assert.equal(b2, false, '被浏览器拦下时要返回 false（界面据此显示「复制链接」）');
            assert.match(uiSrc, /function showSupportFallback\(/, '要有「复制链接」兜底弹窗');
            assert.match(uiSrc, /function copyText\(/, '要有复制文本');
            /* ⑤ Rust 侧：单机轻壳有内置 HTTP 服务器，所以要有 /__open；
             * 联机版是 `thin-shell`（tauri:// 协议，没有 HTTP 服务器），/__open 不适用 ——
             * 外部链接暂时走 window.open / 「复制链接」兜底（opens in browser 的完整
             * `open_external` 命令待联机壳补，见 docs/更新记录.md 2026-11-10 批次）。 */
            const rustHasOpen = /if path == "\/__open"/.test(rustSrc);
            if (rustHasOpen) {
              assert.match(rustSrc, /fn open_api\(query: &str, out: &mut TcpStream\)/, '要有 /__open 的处理函数');
              assert.match(rustSrc, /fn open_external\(url: String\) -> Result<\(\), String>/, '要有 open_external 命令');
              assert.match(rustSrc, /generate_handler!\[[^\]]*open_external\]/,
                '命令要注册进 invoke_handler');
              assert.match(rustSrc, /fn spawn_opener\(url: &str\)/, '要有跨平台的系统打开器');
              assert.match(rustSrc, /android\.intent\.action\.VIEW/, '安卓走 Intent');
              assert.match(rustSrc, /!\url\.contains\(\[/, '链接要过滤 shell 元字符');
            } else {
              const cargoSrc = readSrc('src-tauri', 'Cargo.toml');
              assert.match(cargoSrc, /thin-shell/, '联机版应当是 thin-shell 构建');
              assert.match(readSrc('src-tauri', 'src', 'shell.rs'), /register_uri_scheme_protocol\("tauri"/,
                '联机轻壳应接管 tauri:// 协议');
              assert.ok(!rustHasOpen, '联机轻壳没有内置 HTTP 服务器，不应有 /__open 路由');
            }
          });
        });
      });
    });
  });
});
