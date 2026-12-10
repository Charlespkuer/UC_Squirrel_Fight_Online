# scripts/ 入口（联机版双击入口）

版本发布暂时保持在 `1.1.x`，默认递增补丁号；除非用户另行明确指定，不要切换主版本或次版本，也不要回退版本号。

这个目录只放**联机版双击能用的入口**（`.cmd` / `.command` 薄壳）和它们对应的逻辑：

- `start-online.cmd`：启动仓库根的联机轻壳 `squirrel_fight_online.exe`（没有就先跑 `build-online.cmd`）。
  开发时起服务端仍是 `node server/index.js`，浏览器打开 `http://127.0.0.1:3100/`（入口页
  `scripts/index-online.html`，服务端会把它映射成 `/`）。
- `build-online.cmd` → `node tools/build-online-app.cjs`：完整包 / 轻壳共用入口（参数原样透传）。
- `build-online-android.cmd` → `node tools/build-online-apk.cjs`：联机版安卓 APK。
- `claude-qwen.cmd`：双击启动 Claude Code 并连接本机 Qwen，项目目录作为附加工作区。Qwen 安装移动后，可通过 `QWEN4_HOME` 指定新位置。  图片内容优先用 `qwen-vision` 的 `inspect_image` 工具：传本地路径和具体问题，仅将视觉模型的文字观察送回主对话。剪贴板图片需先保存为本地文件。
- `release-online.cmd`：在 Windows 的 `main` 上自动提交未忽略的工作区改动并递增补丁版本，测试后构建 EXE、两种 APK，
  由配对 Mac 构建并拉回两种 IPA，再部署服务端和网页、推送 GitHub 提交及标签并发布五个安装包。
  `--dry-run` 离线显示计划，`--check` 检查前置条件，`--resume` 接续未完成的同一版本。
  更新说明取自 `version.json` 的 `nextNotes`，也可用 `--notes-file <UTF-8 文件>` 覆盖。
  `--min-version x.y.z` 显式收紧最低可玩版本（不高于目标版本）；低于它的非 iOS 客户端会被锁在更新窗。
  未指定时，最低版本仍等于当前版本就随发布提升到新版本；计划 JSON 的 `minVersion` / `forcedUpdate` 可直接核对。
  公告缺失或包含乱码时停止，发布时清除待发条目，并核对游戏内公告、更新接口和 GitHub Release 内容一致。
  可用 `--peer <名称>` 指定 Mac。
  GitHub 使用发布前实测通过的网络路径。显式设置的 HTTPS_PROXY 或 ALL_PROXY 优先；
  自动选择时检查 Windows 系统代理和 Clash Verge。如果 GitHub 被 hosts 重定向到本机且代理不可用，
  发布进程可以通过 Windows DNS 回退，必要时用阿里云的 HTTPS DNS 查询这三个 GitHub 域名。
  Git 和 gh 仍校验 GitHub 的 HTTPS 证书。瞬时错误会有限重试。
  比较公告时统一 CRLF、CR 和 LF，并去除首尾空白。正文、标点或段落有差异时停止发布。
  依赖 Python 3.11+、Paramiko、Git、GitHub CLI 和现有三端构建环境。SSH 使用本机部署凭据和
  `known_hosts`（或凭据里的 `hostKeySha256`）。发布状态保存在 `out/release-online/pending.json`。
- `一键同步.*` → `sync/sync-win.ps1`（Windows 菜单）→ `sync/sync.js`（双机同步逻辑，零依赖 Node）。
  端口 / 口令 / 对端在 `sync/sync.config.json`（本机私货，不进仓库）；日志写 `save/`
  （`sync.out.log` / `sync.err.log`，运行时产物）。
  **两台机器的端口必须一样**（新版默认 18788；8788 落在 Windows 的保留段 8719-8818，
  非管理员绑不上）。换端口：`node scripts/sync/sync.js port <新端口>` → 两台都改 →
  `node scripts/sync/sync.js restart`，Windows 上再跑一次 `firewall` 放行新端口。
- 忽略规则：以仓库根 `.gitignore` 为准（前导 `/` 只锚定游戏根，改完不用重启服务）。
  被忽略的路径**永远不会同步**；`diffWithPeer` 会把「对端有、但被本机规则挡住」的文件列出来，
  看到那段提示就去改 `.gitignore` / `config.ignore`。
- `restart-sync.cmd` → `node sync/sync.js restart`（改过口令或端口后跑一次）。

> **2026-11-10 退役**：单机版启动器（`启动游戏.*` / `停止游戏.command` / `start-game.ps1` /
> `game-exit-watch.sh` / `serve.js` / `serve.py` / `update-game.js`）、单机出包入口
> （`打包.cmd` / `清缓存.cmd` / `一键打包IPA.command`）与单机网页入口 `index.html` 已移到
> `reference/retired/2026-11-10-online-b0/`。本仓库不再提供单机版运行/出包。

## 从 Qwen4 工作区发布

双击 `claude-qwen.cmd` 进入项目工作流。Claude Code 与本地 Qwen 负责审查改动、整理 `nextNotes` 和解读检查结果，发布脚本直接执行固定步骤。

1. 运行 `scripts\release-online.cmd --dry-run --json`，检查 `targetVersion`、`minVersion` / `forcedUpdate`、`notes`、`changedPaths` 和 `blockers`。正式发布会提交 `changedPaths` 中的未忽略改动。只为玩家可感知的改动补 `nextNotes`，已有发布记录保持原样。默认目标为当前补丁号 +1；里程碑版本在 dry-run / check / publish 都显式加 `--target-version x.y.z`，禁止用改当前版本的方式凑目标。需要强制旧客户端更新时，在 dry-run / check / publish 都显式加 `--min-version <targetVersion>`。
2. 运行 `scripts\release-online.cmd --check --expect-version <targetVersion> --json`。它连接 GitHub、发布服务器和配对 Mac 检查前置条件。确认 `ok=true` 后使用这份检查结果。
3. 用户明确要求发布时运行 `scripts\release-online.cmd --publish --expect-version <targetVersion> --json`；指定里程碑版本时同时加 `--target-version <targetVersion>`。发布包含测试、出包和上传，为 `run_command` 配置覆盖完整流程的超时时间。以进程退出码与 `ok=true`、`phase=complete` 判断完成。
4. 失败后按 JSON 的 `phase`、`error` 和 `log` 定位。再次运行离线计划确认 `pending` 和 `targetVersion`，修复具体原因后用 `--resume --expect-version <targetVersion> --json` 续发该版本。

`--json` 将结果写到标准输出，进度和诊断写到标准错误。离线计划也会报告缺少公告等阻塞原因。凭据和签名由发布脚本直接使用，排障时查发布日志里的阶段与错误。

约定：`.cmd` 只放 **ASCII**（cmd.exe 读 UTF-8 中文会乱），中文与逻辑放 `.ps1`（必须带 UTF-8 BOM）或 `.js`；
任何进程都**不要拿游戏目录当工作目录**（会让整个文件夹没法改名 / 移动，见 `sync/sync.js` 注释）。
