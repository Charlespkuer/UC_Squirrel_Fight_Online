#!/usr/bin/env bash
# Deploy into the existing Online service without rewriting its systemd settings.
set -euo pipefail

old=${1:?missing current version}
version=${2:?missing target version}
[[ "$old" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$old" != "$version" ]]
cd -- "$(dirname -- "$0")"
stage=$PWD
[[ "$stage" =~ ^/tmp/ssdz-release\.[A-Za-z0-9]{8}$ ]]
node=/opt/node22/bin/node
app=/opt/ssdz
data=/var/lib/ssdz
downloads=$data/downloads
url=http://127.0.0.1:5896
packages=(
  "squirrel_fight_online-$version.exe"
  "squirrel_fight_online-$version-arm64.apk"
  "squirrel_fight_online-$version-x86_64.apk"
  "squirrel_fight_online_${version}_ios_unsigned.ipa"
  "squirrel_fight_online_${version}_ios_legacy_unsigned.ipa"
)

exec 9>"$HOME/.ssdz-online-release.lock"
flock -n 9
sha256sum --check SHA256SUMS
mkdir unpack
tar -xzf ssdz-api.tgz -C unpack
test -f unpack/server/index.js
for name in "${packages[@]}"; do test -s "$name"; done

live=$(curl -fsS -m 8 "$url/api/health" | "$node" -pe 'JSON.parse(require("fs").readFileSync(0)).version')
[[ "$live" == "$old" || "$live" == "$version" ]]
[[ "$("$node" -p 'require("./unpack/scripts/version.json").version')" == "$version" ]]
[[ "$("$node" -p 'require("./unpack/server/web-manifest.json").version')" == "$version" ]]

verify() {
  curl -fsS -m 8 "$url/api/health" -o health.json
  curl -fsS -m 8 "$url/api/update" -o update.json
  curl -fsS -m 8 -H 'x-device-platform: ios' "$url/api/update" -o update-ios.json
  curl -fsS -m 8 "$url/web-manifest.json" -o web-manifest.json
  curl -fsSL -m 8 "$url/js/online-notice.js" -o online-notice.js
  curl -fsS -m 8 "$url/" -o index.html
  curl -fsS -m 8 "$url/download" -o download.html
  "$node" - "$version" "${packages[@]}" <<'JS'
const fs = require('node:fs');
const vm = require('node:vm');
const [version, ...names] = process.argv.slice(2);
const health = require('./health.json');
const update = require('./update.json');
const ios = require('./update-ios.json');
const policy = require('./unpack/server/update.json');
const release = require('./unpack/scripts/version.json');
const manifest = require('./web-manifest.json');
const expected = require('./unpack/server/web-manifest.json');
const keys = ['exe', 'apk', 'apkX86', 'ipa', 'ipaLegacy'];
const webVersion = fs.readFileSync('index.html', 'utf8').match(/__SSDZ_WEB_VERSION__="([^"]+)"/)?.[1];
const window = { __SSDZ_WEB_VERSION__: webVersion };
vm.runInNewContext(fs.readFileSync('online-notice.js', 'utf8'), { window });
const announcement = window.OnlineNotice?.releases?.[0];
if (!health.ok || health.db !== 'ok' || health.version !== version ||
    update.version !== version || update.minVersion !== String(policy.minVersion || '') ||
    ios.version !== version || ios.ipaVersion !== version || ios.ipaLegacyVersion !== version ||
    announcement?.version !== version || announcement?.date !== release.date ||
    announcement?.notes !== release.note || update.notes !== release.note || ios.notes !== release.note ||
    manifest.version !== version || manifest.build !== expected.build ||
    !(webVersion === version || webVersion?.startsWith(version + '-'))) {
  throw new Error('Health, update metadata or web version did not match this release');
}
const page = fs.readFileSync('download.html', 'utf8');
for (const [i, name] of names.entries()) {
  const key = keys[i];
  if (update[key] !== '/download/' + name || update[key + 'Size'] !== fs.statSync(name).size || !page.includes(name))
    throw new Error('Download metadata mismatch: ' + name);
}
JS
  for name in "${packages[@]}"; do
    curl -fsS -m 8 --head "$url/download/$name" >/dev/null
  done
}

if [[ "$live" == "$old" ]]; then
  # A configured enforcement verifier must still accept the new deployed source.
  if [[ "$(systemctl show ssdz-online -p ExecStartPre --value)" == *ssdz-verify-enforcement* ]] &&
     ! cmp -s unpack/server/game/enforcement.js "$app/server/game/enforcement.js"; then
    echo 'Enforcement source changed. Update the server verification pin through its established workflow first.' >&2
    exit 1
  fi
  sudo -n -u ssdz env DATA_DIR="$data" BACKUP_DIR="$data/backups" "$node" "$app/server/admin-backup.js"
  sudo -n install -d -o ssdz -g ssdz -m 755 "$downloads"
  for name in "${packages[@]}"; do
    sudo -n install -o ssdz -g ssdz -m 644 "$name" "$downloads/.$name.partial"
    sudo -n mv -f -- "$downloads/.$name.partial" "$downloads/$name"
  done
  new=$(sudo -n mktemp -d /opt/ssdz-next.XXXXXXXX)
  previous="/opt/ssdz-rollback-${stage##*.}"
  sudo -n cp -a unpack/. "$new/"
  sudo -n find "$new" -type d -exec chmod 755 {} +
  sudo -n find "$new" -type f -exec chmod 644 {} +
  sudo -n chown -R ssdz:ssdz "$new/server"
  rollback() {
    status=$?
    trap - EXIT
    if (( status != 0 )); then
      echo "Deployment failed. Restoring $old." >&2
      if [[ -d "$previous" ]]; then
        sudo -n systemctl stop ssdz-online || true
        if [[ -d "$app" ]]; then sudo -n mv -- "$app" "$new.failed"; fi
        sudo -n mv -- "$previous" "$app"
      fi
      sudo -n systemctl start ssdz-online
    fi
    exit "$status"
  }
  trap rollback EXIT
  sudo -n systemctl stop ssdz-online
  sudo -n mv -- "$app" "$previous"
  sudo -n mv -- "$new" "$app"
  sudo -n systemctl start ssdz-online
  for _ in {1..40}; do
    if curl -fsS -m 2 "$url/api/health" >/dev/null 2>&1; then break; fi
    sleep 1
  done
  verify
  trap - EXIT
  echo "Rollback code: $previous"
else
  verify
fi

for file in "$downloads"/squirrel_fight_online*; do
  [[ -f "$file" ]] || continue
  filename=${file##*/}
  if [[ "$filename" =~ ^squirrel_fight_online([-_][0-9]+\.[0-9]+\.[0-9]+)?([_-][A-Za-z0-9_]+)?\.(exe|apk|ipa)$ ]] &&
     ! printf '%s\n' "${packages[@]}" | grep -Fxq -- "$filename"; then
    sudo -n rm -f -- "$file"
  fi
done
echo "Server and web release $version verified"
cd /tmp
rm -rf -- "$stage"
