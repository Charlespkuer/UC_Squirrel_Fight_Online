# 松鼠大战 Online（联机版）

服务端权威的《松鼠大战》怀旧复刻联机版：**客户端只负责显示和发送动作**，等级、装备、战斗、
掉落、天梯、征战、师徒与每日进度全部由服务器计算并落库，客户端不能本地发奖。

- 线上网页版：`http://140.143.142.110:5896/`（手机 / 平板 / 电脑浏览器直接玩，无需安装；进度与客户端互通，`/play` 是同一页面）

## 快速开始

需要 Node 24（服务端用内置 `node:sqlite`）。

```powershell
# 起联机服务（静态页 + /api，默认 127.0.0.1:3100）
# 浏览器登录/注册需要放行 browser 设备（线上 production 同样用 ALLOW_BROWSER_DEVICES=true）；
# 本机多次建号超过「同 IP 3 个账号」上限时，注册会提示 DEVICE_ACCOUNT_LIMIT，可加 ACCOUNTS_PER_IP=100 放宽。
ALLOW_BROWSER_DEVICES=true node server/index.js

# 浏览器打开
#   http://127.0.0.1:3100/        → 联机版入口 scripts/index-online.html
```

同源访问时 `js/net.js` 自动用 `/api`；分离部署时：
`Net.configure({ base: 'http://<host>:3100' })`，或写 `localStorage['ssdz-online-base']`。
客户端地址由 `src-tauri/online-api.json` 的 `base` / `fallbacks` 决定，启动时会并行探测。

## 构建客户端

两种产物共用同一份源码：

- **轻壳**（开发机，仓库根 `squirrel_fight_online.exe`，几 MB）：
  `node tools/build-online-app.cjs --shell`。不带前端快照，启动时由 `src-tauri/src/shell.rs`
  接管 `tauri://` 协议从仓库目录读 `js/ css/ images/` —— **改代码刷新窗口即可**。
- **完整包**（给玩家，`src-tauri/dist/squirrel_fight_online.exe`）：
  `node tools/build-online-app.cjs`。前端快照与清单编进 exe，裸机可跑。

`src-tauri/dist` **只保留当前版本**的包（EXE + arm64 / x86_64 APK + 两个 iOS IPA），
出包成功后由 `tools/prune-dist.cjs` 自动删除旧版本。

其它平台：

```powershell
node tools/build-online-apk.cjs                 # 安卓 arm64 正式包
$env:SSDZ_ONLINE_ABI='x86_64'; node tools/build-online-apk.cjs   # 本机模拟器测试包
node tools/build-online-ios.cjs                 # iOS（需要已配对的 Mac + scripts/sync 服务）
```

`--web` 生成前端快照与 `server/web-manifest.json`；`--check` 只校验已有快照。

## 测试

```powershell
node tools/run-tests.cjs --jobs 4      # 全部 44 个套件，4 路并行
node tools/run-tests.cjs --only online # 只跑联机专属套件
node tools/run-tests.cjs --serial      # 串行（排查顺序问题时用）
node tools/check-asset-paths.cjs       # 资源引用 / 大小写 / 断链
node tools/check-encodings.cjs         # UTF-8 与 .ps1 BOM
```

真实浏览器回归 `tools/test-browser-regression.cjs` 会自动查找本机 Chrome/Edge（也可设 `CHROME_PATH`），
以 640×360@2x 移动视口 + 4× CPU 降速截取经典登录/主页/状态/背包/装备/挑战页到
`out/browser-regression/`，并检查首页加载、动画帧时间、长时间切换页面内存与页面 JS/4xx 错误。
CI 与生产统一使用 Node 24。

## 目录

```
server/                 服务器权威（HTTP 入口、SQLite、动作白名单、战斗/天梯/征战/师徒/论坛）
shared/actions.json     动作白名单（mode=async|sync|local），客户端从 /api/meta 拿同一份
js/                     客户端游戏代码
  net.js                唯一网络出口（令牌 / 超时 / 全局串行队列）
  online.js             权威镜像 + 动作流水线 + State 口子收口
  online-*.js           联机页面模块（登录公告 / 战斗 / 征战 / 社交 / 设置 / 更新 / 下载）
  state.js sim.js ...   与单机版同源的数值内核（服务端也加载这几支）
  tower-*.js            无尽塔（首次进塔时由 tower-loader.js 按需加载）
  ssfight/              经典界面渲染器 + 13 个页面模块
  ui-base.js            共用界面基础件（toast / hitRegion / 图标）
scripts/                联机网页入口 index-online.html、启动/构建/发布脚本、双机同步
src-tauri/              轻壳 / 完整包 / 安卓 / iOS 外壳与设备指纹
images/ssfight/ui/      原版导出素材（运行时唯一的经典界面素材来源）
reference/              本机参考资料，不进仓库
```

## 文档

- [docs/服务器与部署.md](docs/服务器与部署.md)：部署、安全与排障
- [docs/奖励与经济.md](docs/奖励与经济.md)：经济口径
- [docs/剧情触发条件.md](docs/剧情触发条件.md)：剧情触发条件
- [docs/更新记录.md](docs/更新记录.md)：唯一的变更日志（最新批次在最上面）

## 许可

本项目以 [MIT License](LICENSE) 发布，Copyright (c) 2026 Charlespkuer。

本项目是《松鼠大战》（UC 乐园）的同人复刻：与原作者 / 原厂商无隶属或授权关系；原作素材
（名称、角色、美术、音频、原始数值数据）版权归原厂商所有，不在 MIT 许可范围内，权利人要求时
会立即下架或调整。

## 退役说明（2026-11-10）

单机网页入口、现代 canvas 战斗、单机启动器、单机出包链与现代整屏图已从仓库移出，
存档在开发机的 `reference/retired/2026-11-10-online-b0/`（逐文件原因见该目录 `deadset.json`；
`reference/` 不进仓库，也不随同步分发）。`js/debug.js` 与 `css/debug.css` 作为测试夹具保留，
但不加载、不打包。