# 松鼠大战 Online —— 项目入口

> 这是**联机版**（服务器权威）仓库；单机版在 `E:\Squirrel_Fight`，两边共用大量 `js/` 代码，
> 差异都挂在 `window.__SSDZ_ONLINE__` 上（见 §3）。
> **本仓库只有联机版网页入口** `scripts/index-online.html`。单机版入口、现代 canvas 战斗、
> 单机出包链已于 2026-11-10 退役到 `reference/retired/2026-11-10-online-b0/`（见 §5）。
> **联机版只开放经典界面**：原版有元件的页面一律用 `images/ssfight/ui/` 渲染；原版没有的
> 联机功能（登录 / 征战 / 论坛 / 设置 / 无尽塔）用经典配色自建 DOM，不自绘原版已有元件。

## 0. 服务器凭据在哪儿（新窗口不用再问用户）

| 要什么 | 看哪里 |
|---|---|
| 主机 / 账号 / **密码** / 端口 | `server/deploy/credentials.local.json`（**已 gitignore**） |
| 机器规格、部署形态、安全善后 | `docs/服务器与部署.md` |
| 联机协议与架构决策 | `server/` 代码与 `shared/actions.json`（方案文档已删除，以代码为准） |
| 经济口径（该删/该降的奖励渠道） | `docs/奖励与经济.md` |
| **GitHub 远端 / Release** | `https://github.com/Charlespkuer/UC_Squirrel_Fight_Online`（`origin`，分支 `main`；发版打 `v<版本>` tag，Release 附五个安装包） |

密码**不要写进命令行历史**，用 `Get-Content ... | ConvertFrom-Json` 读进变量再传给 ssh / scp。

## 0.4 当前账号发放道具（联机服）

- 客户端在本机运行不代表存档在本机：联机服存档由线上服务器权威管理。用户要求给当前联机账号发道具、指定线上服务器或直接授权此发放，已包含该次必要的线上数据写入；不要先改本地存档、客户端文件或 localStorage，也不要把本地测试结果当成线上发放。只有明确指定本地测试服才操作本地库。账号身份或目标环境仍无法唯一确定时先查证，不能把本地账号 #1 当作线上账号。
- 先用现成只读入口核对线上玩家 ID、昵称及当前库存：从工作区外运行 `C:\Python314\python.exe E:\Squirrel_Fight_Online\server\deploy\admin-players.py --player <玩家ID或昵称> --json`。它读取 `server/deploy/credentials.local.json` 并通过 Paramiko 查询；不要打印凭据、手拼密码或反复猜 SSH 用户 / 路径。**所有经 Paramiko SSH 连线上的管理脚本**（`server/deploy/admin-players.py`、`tools/account-bag.py`、`tools/account-mail.py`）**都不要加 `python -I`**：Paramiko 装在该机用户包目录，`-I` 会屏蔽用户包、直接报 `No module named 'paramiko'`。昵称不唯一时使用玩家 ID；“当前账号”不能从最近登录或本地同名直接推定。再从 `js/gamedict.js` 核对道具名和 ID（转生果为 13），数量按用户要求。
- 给单个账号操作普通背包道具，优先使用 `tools/account-bag.py`（直接入包，支持 `--add` 或 `--set`）或 `tools/account-mail.py`（仅发待领取奖励邮件）。两者默认访问线上并只读预览；用 `--player-id` 或 `--account-id` 明确指定账号，绝不按最近登录推断。数字是不同 ID 空间，先查证再选。道具 ID 从 `js/gamedict.js` 核实；普通道具入口不支持幻兽及货币 / 经验（道具 8、15、40）；装备使用同一背包脚本的装备选项。
- 示例（玩家 ID、数量和请求 ID 仅示意）：`C:\Python314\python.exe E:\Squirrel_Fight_Online\tools\account-bag.py --player-id 100000 --item 13 --add 99 --request-id task-20261210-001`；邮件改用 `account-mail.py --player-id 100000 --item 13 --count 99 --text "管理员奖励" --request-id task-20261210-002`。先运行预览，核对目标、物品、原数量和 revision；用户已授权该次发放后，原命令追加 `--apply --expect-revision <预览revision>`。
- 每次新操作使用新 request-id；同一次重试必须使用相同 request-id 和参数。脚本通过同一事务保存操作记录与结果；超时或结果不明时先用相同参数预览，确认是否执行，禁止更换 ID 盲重试。若 revision 变化则重新预览再操作。邮件须由玩家领取才入背包；满额物品领取可能受到上限限制。仅 `--local-data-dir <目录>` 才操作明确指定的本地测试数据库。线上已有应用代码通过 SSH 执行，不上传文件、不发布、不重启。装备可直接入包，邮件附件目前只支持普通道具；幻兽和其他类型需寻找适用入口。
- 装备管理也用 `tools/account-bag.py`：先用 `--player-id <玩家ID> --gear-list` 只读列出装备名、key、词条、穿戴及宝石；`--gear-add <装备ID> --affixes 1:3,2:1` 发一件指定词条装备，`--gear-affixes <装备key> --affixes 3:2` 替换该装备全部词条，`--gear-remove <装备key>` 收回。词条格式为 ID:星级，星级 1–3，最多三条，ID 从 `js/gamedict.js` 的 attachmentMap 核对；发装备不填词条则为空，主属性默认字典基准，可用 `--gear-attr` 指定。每项修改必须提供独立 `--request-id`，先预览再加 `--apply --expect-revision <预览revision>`；重试沿用相同 ID 和参数。
- 按装备唯一 key 精确选择，不能仅凭装备 ID 或名称猜具体实例。收回穿戴中装备必须显式加 `--allow-equipped`；收回镶宝石装备必须加 `--allow-socketed`，宝石会一并收回。镶嵌中装备暂不支持改词条，应先通过游戏功能处理宝石。仅在用户明确要求相应结果时使用这些选项。
- `server/deploy/admin-players.py` 是只读查询；`server/admin-broadcast.js` 面向全服，不得用于单账号发放；`server/deploy/gift-black-set.cjs` 只发特定装备且拒绝开发账号。

## 0.5 部署边界（用户明确要求才上线）

- **未经用户明确要求，不要部署线上**：用户没说「部署 / 上线 / 发布到线上 / 更新服务器」时，只改代码、跑本地测试、出本地包；不要上传服务器、不要重启 `ssdz-online`、不要替换 `/var/lib/ssdz/downloads`、不要改线上版本清单。
- 每次线上发版都会让所有玩家收到更新提示并拉包：消耗服务器流量，也会打断玩家。频繁发版等于反复拉取玩家的更新需求；把改动攒到一个明确的发布点再一次部署。
- 从本机 Qwen4 工作区发版时，先读 `scripts/AGENTS.md` 的发布流程。用 `scripts\release-online.cmd --dry-run --json` 核对目标版本、待发公告和改动清单。只有用户明确要求发布时，才使用带目标版本的 `--publish` 或 `--resume`。
- 用户明确要求发布时，按 `docs/服务器与部署.md` §3 执行，并一次完成版本号 / 客户端包 / 服务端包；发布后验证 `/api/health`、`/api/update` 和下载页。
- 自动更新提示只负责通知，**只有设置页**允许从服务器下载整包；不要在启动弹窗或后台检查里直接下载/替换客户端。

## 0.6 发布包只留最新版（旧包直接删）

> 用户 2026-11-18 口径：pack **永远只保留最新版本**的包，旧包直接删掉，不做归档。

- **本地** `src-tauri/dist`：`tools/prune-dist.cjs` 按 `scripts/version.json` 只留当前版本的 EXE + arm64 / x86_64 APK + 两个 iOS IPA；旧版本直接删除。出包成功后自动调用，也可手动 `node tools/prune-dist.cjs --dry` 预览。
- **服务器** `/var/lib/ssdz/downloads`：`server/deploy/ssdz-deploy.sh` 在部署末尾按 `scripts/version.json` 清理，只留当前版本五个包（`manifests/` 除外）；旧版本直链随包一起删除。
- **发版前**确认当前版本五个包都已上传：EXE、arm64 APK、x86_64 APK、iOS IPA、iOS legacy IPA。缺包时部署脚本只告警、仍按版本清理旧包（所以缺哪个端，那个端会暂时没有下载包）。

## GitHub Actions 失败修复

用户要求修复远端 CI 时，先确定指定版本、标签或提交，用 `python scripts/github-ci-diagnose.py v<版本>` 获取该提交的运行、每个失败 job 与日志。当前提交可省略参数。检查输出的提交 SHA、运行次数、失败步骤及完整日志，不能把其他提交的最新失败当作目标。日志保存在 `out/github-ci/`。明确无运行记录、网络或认证失败时据实报告并诊断，别靠本地测试猜测远端结果。

从首个真实报错和堆栈追踪到工作流、测试及源代码，在可复现的平台和 Node 版本验证，修复后先运行相关测试。用户要求提交和推送时，检查已有工作区改动，仅提交本任务相关文件，推送后对新提交重新运行诊断并等待对应工作流结束。失败则读取新日志继续修复，直到目标检查通过或出现具体阻塞。不得把旧提交的结果、本地通过或其他 job 的通过当成新提交的 CI 通过。
## 1. 跑起来

**线上（已部署）**：`http://140.143.142.110:5896/` → 纯网页游玩端（手机/平板/电脑，无需安装；
`/play` 同页）；`http://140.143.142.110:5896/api/health` → `{"ok":true,...,"db":"ok"}`。
旧服 `111.229.39.217` 的 ssdz 内容已删除（2026-11-04），只保留 `dota-coach-cloud`（6200）；code-server 也已删除，不再可回滚。
EXE 自带资源，只走 API；地址由 `src-tauri/online-api.json` 决定，客户端会自己探测
https/http（见 `js/net.js` 的 `discover()`）。

> 游戏 API 走 HTTP **5896**（用户 2026-11-04 选定）；新服 80/443 属于同机已有的 Docker Caddy
> （open-webui / 单机网页 / 云存档），**不要覆盖**。旧服 443 未放行的历史决定见
> `docs/服务器与部署.md` §1.2；别再劝 TLS。

**本机开发**：

```powershell
# 1) 起联机服务（静态页 + /api，默认 127.0.0.1:3100）
node server/index.js

# 2) 浏览器打开
#    http://127.0.0.1:3100/            → 联机版入口（scripts/index-online.html）
```

同源访问时 `net.js` 自动用 `/api`；分离部署（静态在 Caddy、API 在别处）时：
`Net.configure({ base: 'http://<host>:3100' })` 或在 `localStorage['ssdz-online-base']` 里写地址。

**出 EXE**（两种产物、共用一份源码）：

- **轻壳**（开发机，仓库根 `squirrel_fight_online.exe`，几 MB）：`node tools/build-online-app.cjs --shell`。
  不带前端快照：启动时由 `src-tauri/src/shell.rs` 接管 `tauri://` 协议，从**仓库目录**读
  `js/ css/ images/`。所以**改代码不用重新打包**，刷新窗口（F5）或重开一次就是新的；
  只有改 Rust / 窗口配置才要重编（约 10~60 秒）。
- **完整包**（给玩家 / 发布，`src-tauri/dist/squirrel_fight_online.exe`，约 67 MB）：
  `node tools/build-online-app.cjs`。前端快照与清单编进 exe，裸机可跑；**不再覆盖根目录的轻壳**。

改服务器地址：`--api https://example.com` 或改 `src-tauri/online-api.json` 的 `base` / `fallbacks`。

> **从 Windows 对端同步源码**（开发机专用，不进客户端包）：先 `node tools/pull-win.cjs --dry` 看差异，
> 去掉 `--dry` 实拉；按对端 `.gitignore` 过滤，覆盖前备份到 `~/.peer/trash/win-pull/`。

> 轻壳排查：设 `SSDZ_SHELL_LOG=1` 后启动，找目录的结果与每个请求的「状态 / 路径 / 字节数」都会
> 追加写到 `%TEMP%\ssdz-online-shell.log`（改了文件但页面还是旧的，先看这里的字节数）。

> **本机 QA / 出包验证不得污染玩家客户端**：任何会改 `localStorage['ssdz-online-base']`、登录测试号
> 或重装客户端的本机测试，都必须用**隔离的 WebView2 配置目录**启动
> （`$env:WEBVIEW2_USER_DATA_FOLDER = "$PWD\out\qa-webview-<任务>"`），并且只连测试库；
> 否则会写进玩家自己的 `%LOCALAPPDATA%\com.ssdz.online\EBWebView`：正式服地址被换成已关闭的 QA 端口、
> Charles 的会话被测试号顶掉 —— 现象就是「新窗口上传完，本地连不上服务器」。
> 污染后：带 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=19224` 启动轻壳，
> 用 CDP 删掉 `ssdz-online-base`、把 `ssdz-online-last-good` 指回 `http://140.143.142.110:5896`、
> 清掉 `ssdz-online-account` / `ssdz-online-username` 后重新登录 Charles。
> 本地开玩前先 `node tools/build-online-app.cjs --shell` 把轻壳刷到当前版本，旧壳会被 `minVersion` 锁在更新窗。

> **构建只做一次验证**：`--web` 已经算过的快照指纹与逐文件 sha256 必须复用，不许构建完再
> spawn 一次 `--check`（同一份 96 MB 源码再读一遍）；`.so` 的 ABI / 16 KiB 对齐只在最终 APK
> 上验一次；签名 / badging / zipalign 各一次。`--check` 只用于单独检查已有快照。
> 细则见 `tools/AGENTS.md` 第 8 条 —— 不要为“保险”重复跑等价验证。

**部署服务端**：`docs/服务器与部署.md` §3（打包上传 → `ssdz-deploy.sh` → 自检 `/api/health`）。
⚠ 服务端也要 `js/`（它把 `js/*.js` 当游戏内核加载），客户端与服务端必须**同版本**一起更新。

## 2. 模块地图

```
server/                     服务器权威（唯一真值）
  index.js                  HTTP 入口：静态 + 路由表 + 错误处理
  config.js                 端口/赛季/天梯/征战/限流等全部常量（环境变量可覆盖）
  db.js                     node:sqlite 建表 + 事务 + WAL
  auth.js                   scrypt 密码、会话令牌、恢复码
  device.js                 设备指纹 / 一设备一账号 / 新设备登录提醒
  http.js                   JSON 收发 / gzip / 限流 / 路径匹配
  game/runtime.js           把 js/*.js 装进 Node（最小 DOM 桩）；withState 的同步约定
  game/store.js             权威存档读写原语（runOnSave / patch / revision）
  game/actions.js           动作白名单执行器（shared/actions.json 是唯一真值）
  game/fighter.js           存档 → 战斗体（与 main.js 同一套面板口径）
  game/battle.js            种子 / mulberry32 / 结果哈希 / 视角交换
  game/fight.js             随机挑战 / 天梯 / 关卡 / 竞技场 / 切磋 / 收徒 / 回放
  game/apprentice.js        联机师徒：人机师父 / 收真人徒弟 / 日供 / 逐出 / 出师
  game/campaign.js          征战：四人队列 + 服务端逐人算 + 掷骰分奖
  game/snapshot.js          每级战斗快照（升级落一条、同级换装新 revision）
  game/settlement.js        天梯积分档 / 每日次数 / 周奖励 / 赛季滚动
  game/visibility.js        临时隐身唯一判定：hiddenFilter / canSee / mutuallyVisible / assert*
  game/one-way.js           单向好友 owner / 可见配对（one_way_visible_pairs）
  game/maintenance.js       追加型表的保留期清理（combats / 消息 / 账本 / 周积分等）
  game/backup.js            自动整库备份（VACUUM INTO + 完整性检查 + 保留期）
  api/*.js                  路由实现（account / state / battle / ladder / social / campaign）

shared/actions.json         服务端动作白名单：mode=async|sync|local，客户端也从 /api/meta 拿这份

js/net.js                   唯一网络出口（令牌、超时、全局串行队列）
js/online.js                权威镜像 + 动作流水线 + 把 State 的口子收好
js/online-battle.js         战斗流程（请求 → 播录像 → 原版战果页）
js/online-ui.js             登录 / 公告 / 安全提醒 / OnlineUI 门面（共享件在 OnlineUI._）
js/online-campaign.js       征战页（原版 3437）+ 报名 / 匹配 watcher / 掷骰
js/online-social.js         天梯对手 / 好友 / 邀请 / 论坛
js/online-settings.js       联机设置 / 账号弹窗 / 主人同步
js/campaign-data.js         征战首领表 / 门票 / 奖励池（浏览器与服务端共用）
js/tower-loader.js          无尽塔脚本 / 样式按需加载（首次进塔时才拉）
js/state.js 等              与单机版同源；联机差异全部挂在 __SSDZ_ONLINE__ 上
js/ui-base.js              共用界面基础件（toast / hitRegion / 图标 / favicon）

scripts/index-online.html   联机版唯一网页入口与脚本加载链（不含现代战斗 / 调试 / 单机页）

src-tauri/src/lib.rs        桌面命令注册（设备指纹 / 主人同步 / 一键打包）
src-tauri/src/shell.rs      轻壳：接管 tauri:// 协议，从仓库磁盘读页面（--features thin-shell）
src-tauri/src/client_update.rs  主人「一键同步更改」：下载完整包并整包替换
```

## 3. 三条不要破坏的约定

1. **服务器权威**：进度只由 `POST /api/action`（或 `/api/battle`）在服务端改。
   客户端 `State.save()` 是空操作；`gainExp/addGold/fightReward/recordBattle` 等发奖函数被替换成抛错。
   页面要发奖就跑服务端动作，不要绕过。
2. **动作分类**：`shared/actions.json` 里
   `sync`（确定性，可本地预测）由 `js/online.js` 自动包一层「本地算 + 上行确认」；
   `async`（含随机数）必须 `await Online.call('名字', …)`，**不许本地算**；
   `local` 只影响界面偏好。新增动作时先改这个 JSON，再改服务端执行器（一般不用改）。
3. **只有经典界面**：`UIMODES` 只有 `classic`、`switchMode` 恒拒绝、存档不写 `__dual*`。
   现代 canvas 战斗 / 调试入口 / 挑战塔**不在联机版**（对应文件已退役到 `reference/retired/`）；
   无尽塔是唯一保留的非原版 DOM 界面（村庄右上角小径，20 级解锁）。
   `js/debug.js` 只作为测试夹具保留，**不加载、不打包**。
   新增界面先查 `images/ssfight/ui/symbol-index.json` 有没有原版元件，**能复用就不要自绘**；
   原版没有的联机页（登录 / 设置 / 论坛）用经典配色自建，不要引入现代整屏图。

### 隐身口径（服务端唯一真值）

- 临时隐身（`hidden_accounts`）与单向隐身（`one_way_hidden_accounts`）都只改他人视图，不改存档、评分与关系；`hidden_until` 到点自动失效，读路径一律用 `hidden_until > now`，不设定时任务。
- 公共面（天梯 / 名次 / 周报 / 随机与天梯候选 / 征战助战）：普通视角排除隐身，隐身视角含全体；`one_way_visible_pairs` 不参与公共面，避免配对改变天梯名次。
- 社交面（搜索 / 好友 / 师徒 / 留言 / 直连面板）：普通视角排除隐身，隐身视角含全体，可见配对互相可见；好友申请 / 切磋 / 收徒 / 留言必须双向可见。
- 入口只认 `server/game/visibility.js`：`hiddenFilter`（SQL + 参数）、`canSee`（查看）、`mutuallyVisible`（互动）、`assertVisible/assertMutual`、`hiddenIdsAt`（批量）。业务模块不要再手写 `NOT EXISTS hidden_accounts`，也不要再拼 `isHidden(a) || isHidden(b)`。
- 消息 / 战报统一走 `server/game/fight.js` 的 `message()`：收件人看不见发件人时直接丢弃，避免从战报或复仇入口反推出隐身账号；单向隐身的任一关系面同样按不可见处理。
- 隐身师徒关系只影响视图：隐藏的徒弟不占师父的收徒名额，也不能被关卡「先上阵」召出（`applyPrenticeStatsInto` 会把隐藏徒弟从 `save.prentices` 镜像摘掉）；隐藏的师父不阻止徒弟另拜，旧师父不可见时收徒战改打徒弟本人，不能把旧师父面板带出来。
- 论坛与同房间队伍是显式共享场景，不参与隐身过滤；回归见 `tools/test-online-visibility.cjs`。隐身规则属于内部口径，只记在本文件与 `docs/更新记录.md`，不写入发布说明 `nextNotes`。

### 清理历史逻辑

- 从实际入口追踪调用者。核对 `scripts/index-online.html`、按需加载、服务端路由和动作白名单、构建入口、跨机工具与测试。测试若只调用废弃入口，应迁到现行入口并保留业务断言。
- 一条业务规则只保留一个生成入口。普通人机配装走 `State.genAI`，以人机最终等级为准，穿戴限制和品质从装备字典读取。联机页面消费服务端快照，连接未就绪时提示重试。
- 旧写法和旧数据分开判断。停止写入已替代的格式前，查存档、快照、待结算记录和回放；仍需读取的格式收在读取边界。回放使用已存面板与种子，读档时不要重新生成装备。
- 只有确有调用者或数据依赖的兼容才保留。记录它服务的入口、平台或历史数据及移除条件。iOS 15–25 仍是支持的构建目标；判断时检查生产和测试启动参数。
- 随机规则用固定种子测试当前入口，覆盖门槛两侧和概率范围。删除冗余分支时保留原本验证的业务结果，避免用只匹配实现文本的断言固化旧路径。

### 全仓核心代码审查

- 先以 `scripts/index-online.html` 的加载链和 `server/index.js` 的实际路由划分范围。按联机状态与动作、战斗与数值、持久化、玩法、经典界面与更新入口分批核查。
- 联机动作从 `shared/actions.json` 追到 `js/online.js` 和 `server/game/actions.js`。战斗从 `/api/battle` 追到 `server/game/fight.js`、`js/sim.js` 及相关回归。存档一致性先核对 `server/game/store.js` 的写入与版本边界。
- 先查看各区域的入口，再用符号搜索定位值得细看的调用点和测试断言。每批记下发现、源码行号和待核实项。收尾说明实际覆盖、抽样和未覆盖的部分，优先给出有证据和可验证的优化建议。

## 4. 验证

| 命令 | 守什么 |
|---|---|
| `node tools/test-online-api.cjs` | 服务器端到端：注册/登录/动作白名单/战斗/回放/天梯/好友/征战/静态 |
| `node tools/test-online-visibility.cjs` | 隐身口径：公共面 / 社交面 / 双向互动 / 可见配对 / 到期恢复 |
| `node tools/test-online-apprentice.cjs` | 联机师徒端到端：拜师人机 / 打师父收徒 / 真人日供 10%+10% / 逐出 / 出师 |
| `node tools/test-online-economy.cjs` | 联机版经济收口（任务/礼包/日贡/重开/商店/碎片合成/征战令） |
| `node tools/test-online-swap.cjs` | 防守视角交换：随机 200 场，交换两次必须回原值 |
| `node tools/test-online-creator.cjs` | 创作者设备白名单：浏览器端 / 注册名额 / 一机多号；普通设备仍受限 |
| `node tools/test-online-client.cjs` | 客户端会话生命周期 / 轻壳 / 战斗回放 / 征战页 |
| `node tools/test-online-api-surface.cjs` | 加载链里的 `State.<名字>` 都存在；融合价唯一真值 `fusionCostOf` |
| `node tools/test-state.cjs` | 数值规则（联机差异不该动它） |
| `node tools/test-ssfight-render.cjs` | 经典界面显示层 |
| `node tools/check-asset-paths.cjs` / `check-encodings.cjs` | 资源引用（已退役现代素材按前缀跳过）、文本编码 |

> **测试先静音**：安卓模拟器（`SSDZ_ONLINE_ABI=x86_64` 的测试包）一律带 `-no-audio` 启动，Chrome 带
> `--mute-audio`，桌面壳 / 真机先关系统媒体音量，测完恢复；只有要验音频才单独放开。
> 别用游戏内「静音」顶替 —— 那是持久化偏好（`ssdz-online-settings`），会留给下次打开的人。

> `test-ssfight-render.cjs` 2026-11-10 修过一次“假绿”：`checkConcurrentAssetLoad` 的失败重试请求没有应答，
> Promise 永不 resolve、事件循环空了就以 0 退出，约 40 项断言从未执行。现在它会真正跑完（含
> `checkDualSaveAndDebugGate` 的联机口径：只有 classic、加载链不引入 debug）。改这个套件前先确认它真的打印 PASS。

## 5. 文档与素材

- 经典界面维护：`js/ssfight/AGENTS.md`。
- 变更日志只有一份：`docs/更新记录.md`（**最新批次在最上面**）。不要新增过程报告。
- 每次完成玩家可感知的改动，把玩家能看到的变化写入 `scripts/version.json` 的 `nextNotes` 数组，随改动一并提交。已发布公告保持原样；一键发布会消耗待发说明，并更新游戏内公告、更新提示和 GitHub Release。内部维护无需单独写入公告。
- 运行时素材在 `images/ssfight/ui/`；本机参考素材目录叫 **`reference/`**（单数；历史文档里写作
  `references/`，`check-*` 工具两种拼写都跳过）。它不进仓库、不被运行时依赖；
  `reference/retired/` 存放已退场素材（2026-11 起，附 `deadset.json` 清单），已加入 `.gitignore`。
- **2026-11-10 退役批次**：单机入口 / 现代 canvas 战斗 / 单机启动器 / 单机出包链 / 现代整屏图
  共 59 个文件、7.4 MB，移到 `reference/retired/2026-11-10-online-b0/`（`deadset.json` 有逐文件原因）。
  `js/debug.js` 与 `css/debug.css` 是**测试夹具**，保留但不加载、不打包（`build-online-app.cjs` 排除）。

## 6. 注释规范（唯一口径）

注释只写**代码本身表达不了的约束**，给下一个 agent 改代码时避坑；不写历史、不写用户原话、不写“这段在做什么”。

保留（一条最多 3 行，优先 `//`）：

- 不变量 / 调用顺序 / 唯一真值：谁必须先于谁、哪个字段只能有一个写入口。
- 跨文件耦合：改这里必须同步改 X。
- 平台或运行时坑：iOS / Android / WebView、缓存、异步生命周期、缩放与裁切。
- 数据来源：生成文件、服务端下发字段、原版元件号。
- 安全 / 权威边界：服务端权威、不可信输入、回放校验。

删除：

- `/* ===== */`、`/* ---- */` 横幅、章节号、【UC1】目录、Ctrl+F 索引。
- “以前 / 原来 / 旧版 / 用户 2026-xx 口径 / 报的 bug”等历史叙述和用户原话。
- 复述代码的 JSDoc / 行内注释、被注释掉的代码、过时引用。
- 面向人的排版说明、日期、署名、emoji 强调（`⚠` 只用于真陷阱）。

格式：

- 文件头最多 2 行：文件名 + 生成 / 不要手改（如适用）。
- 局部注释用 `//`；只有跨多行的契约才用 `/* */`，且不超过 3 行。
- 需要标签时用 `// TRAP:` / `// CONTRACT:` / `// WHY:`，不要自造标签。
- 改代码时顺手删掉不再成立的注释；注释与代码冲突时以代码为准，先改注释再改代码。
