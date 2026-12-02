#!/bin/bash
# 松鼠大战 Online 每日磁盘清理
# 只处理可再生成或已过期的数据；绝不删除 ssdz.db / downloads/ / 最近 48h 的备份。
# 由 ssdz-disk-clean.timer 每天触发；SSDZ_CLEAN_DRY=1 时只打印不执行。
set -u

LOG=/var/log/ssdz-disk-clean.log
USAGE=/var/log/ssdz-disk-usage.log
AUTO=/var/lib/ssdz/backup/auto
MANUAL=/var/lib/ssdz/backup/manual
DRY=${SSDZ_CLEAN_DRY:-0}

exec >>"$LOG" 2>&1
say() { echo "$(date '+%F %T') $*"; }
free_mb() { df -Pm / | awk 'NR==2{print $4}'; }
# run 用 eval 是为了在 dry-run 模式下把整条命令原样打印出来
run() { if [ "$DRY" = 1 ]; then echo "$(date '+%F %T') [dry] $*"; else eval "$@"; fi; }

say "=== start free=$(free_mb)MB dry=${DRY}"

# 1) /tmp 里 3 天没动的客户端/服务端构建包
run "find /tmp -maxdepth 1 -type f \( -name 'squirrel_fight_online*' -o -name 'ssdz-api-*.tgz' -o -name 'ssdz-css.tgz' \) -mtime +3 -delete"

# 2) apt 包缓存（可随时重新下载）
run "apt-get clean"

# 3) journal 双保险（journald.conf.d/99-size.conf 已封顶 300M）
run "journalctl --vacuum-size=300M -q"

# 4) Docker 悬空镜像与构建缓存；在跑的容器/镜像不动
run "docker image prune -f >/dev/null 2>&1"
run "docker builder prune -f --keep-storage 500MB >/dev/null 2>&1"

# 5) 自动备份：只留最新 2 份原始（约 2×库大小），其余压缩；压缩件保留 7 天。
#    服务端自己只按 56 份 .db 截断，压缩后不再被它计数，所以删除由这里兜底。
if [ -d "$AUTO" ]; then
  ls -1t "$AUTO"/ssdz-*.db 2>/dev/null | tail -n +3 | while IFS= read -r f; do
    say "gzip-auto $f"
    run "nice -n 19 ionice -c3 gzip -1 '$f'"
  done
  run "find '$AUTO' -maxdepth 1 -type f -name 'ssdz-*.db.gz' -mtime +7 -delete"
fi

# 6) 发版前手工备份：只留最新 2 份原始，其余压缩；压缩件保留 30 天
if [ -d "$MANUAL" ]; then
  ls -1t "$MANUAL"/*.db 2>/dev/null | tail -n +3 | while IFS= read -r f; do
    say "gzip-manual $f"
    run "nice -n 19 ionice -c3 gzip -1 '$f'"
  done
  run "find '$MANUAL' -maxdepth 1 -type f -name '*.db.gz' -mtime +30 -delete"
fi

# 6b) release-online.sh 的发版前整库快照（/var/lib/ssdz/backups）：
#     只留最近 48h 内为原始，其余压缩；压缩件保留 7 天。
RELEASE=/var/lib/ssdz/backups
if [ -d "$RELEASE" ]; then
  find "$RELEASE" -maxdepth 1 -type f -name 'ssdz-*.db' -mtime +1 -print0 |
    while IFS= read -r -d '' f; do
      say "gzip-release $f"
      run "nice -n 19 ionice -c3 gzip -1 '$f'"
    done
  run "find '$RELEASE' -maxdepth 1 -type f -name 'ssdz-*.db.gz' -mtime +7 -delete"
fi

# 6c) backup/ 顶层的发版前快照（pre-1.0.*.db 等）：压缩 48h 前的，压缩件保留 30 天。
ROOT=/var/lib/ssdz/backup
if [ -d "$ROOT" ]; then
  find "$ROOT" -maxdepth 1 -type f -name '*.db' -mtime +1 -print0 |
    while IFS= read -r -d '' f; do
      say "gzip-root $f"
      run "nice -n 19 ionice -c3 gzip -1 '$f'"
    done
  run "find '$ROOT' -maxdepth 1 -type f -name '*.db.gz' -mtime +30 -delete"
fi

# 7) npm 缓存超 500MB 才清（同机构建/安装用）
NPM_MB=$(du -sm /root/.npm 2>/dev/null | cut -f1)
if [ "${NPM_MB:-0}" -gt 500 ]; then
  say "npm-cache ${NPM_MB}MB -> clean"
  run "npm cache clean --force >/dev/null 2>&1 || rm -rf /root/.npm/_cacache"
fi

# 7b) pnpm store 超 800MB 才回收（openclaw 自动升级会重新长回来）
PNPM=$(ls -d /root/.nvm/versions/node/*/bin/pnpm 2>/dev/null | head -1)
STORE_MB=$(du -sm /root/.local/share/pnpm/store 2>/dev/null | cut -f1)
if [ -n "$PNPM" ] && [ "${STORE_MB:-0}" -gt 800 ]; then
  say "pnpm-store ${STORE_MB}MB -> prune"
  run "env HOME=/root '$PNPM' store prune >/dev/null 2>&1"
fi

# 8) 只剩 6GB 时降级：压缩件缩到 3 天，原始备份只留最新 1 份
if [ "$(free_mb)" -lt 6000 ]; then
  say "LOW-DISK free=$(free_mb)MB -> aggressive"
  run "find '$AUTO' -maxdepth 1 -type f -name 'ssdz-*.db.gz' -mtime +3 -delete"
  run "ls -1t '$AUTO'/ssdz-*.db 2>/dev/null | tail -n +2 | xargs -r rm -f"
fi

# 9) 每日占用快照，供趋势分析：日期,已用MB,可用MB,ssdzMB,containerdMB,rootMB,journal,库MB
if [ "$DRY" != 1 ]; then
  DB=$(stat -c %s /var/lib/ssdz/ssdz.db 2>/dev/null || echo 0)
  USED=$(df -Pm / | awk 'NR==2{print $3}')
  SSDZ=$(du -sm /var/lib/ssdz 2>/dev/null | cut -f1)
  CONT=$(du -sm /var/lib/containerd 2>/dev/null | cut -f1)
  ROOT=$(du -sm /root 2>/dev/null | cut -f1)
  JOUR=$(journalctl --disk-usage 2>/dev/null | grep -oE '[0-9.]+[MG]' | head -1)
  echo "$(date '+%F'),${USED},$(free_mb),${SSDZ},${CONT},${ROOT},${JOUR},$((DB/1048576))" >>"$USAGE"
fi

say "=== done free=$(free_mb)MB"
