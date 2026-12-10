# 快速档项目约定

完整规则见根 AGENTS.md；修改前读取适用的上级及子目录 AGENTS.md，按任务读取相关章节。
- 未经用户明确要求不得部署线上、上传、重启服务或更改线上下载与版本。发布前读 scripts/AGENTS.md 并执行 scripts\release-online.cmd --dry-run --json；发布后检查 /api/health、/api/update 和下载页。凭据在 server/deploy/credentials.local.json；勿输出或写入命令历史。
- 给指定联机账号发普通道具：先用 `server/deploy/admin-players.py --player <玩家ID或昵称> --json` 核实线上账号；直接入背包用 `tools/account-bag.py`，待领取邮件用 `tools/account-mail.py`。默认线上只读预览；按根 `AGENTS.md` §0.4 核对参数、revision 和 request-id 后执行。不要改本地库或用全服广播代替单账号发放。
- 装备管理用 `tools/account-bag.py --gear-list` 查询实例 key，再用 `--gear-add`、`--gear-affixes` 或 `--gear-remove`；预览、revision 和 request-id 规则及穿戴 / 宝石保护见根 `AGENTS.md` §0.4。装备不支持通过物品邮件发放。
- 服务端权威：进度只通过 POST /api/action 或 /api/battle 修改；State.save() 为空操作，客户端发奖会抛错。动作先登记 shared/actions.json：sync 本地预测后确认，async 必须 await Online.call(...)，local 只管界面偏好。
- 联机版只有 classic；新增界面先查 images/ssfight/ui/symbol-index.json。自动更新只通知，整包只能在设置页下载。
- 玩家可感知改动写入 scripts/version.json 的 nextNotes。按根 AGENTS.md §4 运行相关验证；修 CI 用 python scripts/github-ci-diagnose.py，核对指定提交 SHA 与失败日志，推送后检查新提交。
- 本地启动、模块、隐身、文档素材和注释规则分别见根 AGENTS.md §1–6；注释只写代码无法表达的约束。测试默认静音，不改游戏持久化静音设置。
