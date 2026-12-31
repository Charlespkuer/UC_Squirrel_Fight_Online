"""Windows entry point for an Online release. Run via release-online.cmd."""

import argparse
from contextlib import ExitStack, contextmanager, redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import ip_address
import json
import os
from pathlib import Path
import re
import select
import shlex
import shutil
import socket
import subprocess
import sys
import tarfile
from threading import Thread
import time


ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / "out" / "release-online"
DIST = ROOT / "src-tauri" / "dist"
STATE = WORK / "pending.json"
REPO = "Charlespkuer/UC_Squirrel_Fight_Online"
GITHUB_HOSTS = ("api.github.com", "github.com", "uploads.github.com")
PROXY_KEYS = {"https_proxy", "http_proxy", "all_proxy", "no_proxy"}
VERSION = "scripts/version.json"
MANIFEST = "server/web-manifest.json"
TAURI = "src-tauri/tauri.conf.json"
VERSIONS = {VERSION, TAURI, MANIFEST, "server/update.json", "js/online-notice.js",
            "src-tauri/package.json", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock"}
REMOTE_SCRIPT = ROOT / "server/deploy/release-online.sh"
PUBLIC = ("server/", "js/", "shared/", "css/", "audio/", "images/")
PRIVATE_PATH = re.compile(
    r"(?:^|/)(?:credentials[^/]*|signing[^/]*|.*\.local\.json|.*\.(?:pem|key|p12|p8|jks|mobileprovision))$",
    re.I,
)
CLIENT_MAINTENANCE_FILE = re.compile(
    r"^images/ssfight/ui/(?:[^/]+-manifest\.json|manifest\.json|elements\.json|symbol-index\.json|textfields-index\.json)$"
)
CLIENT_EXCLUDED_FILES = {
    "images/ssfight/ui/tags-fight.json",
    "images/ssfight/ui/bitmap/7691_0.hd.jpg",
    "images/ssfight/ui/bitmap/3860_0.hd.jpg",
}
AUXILIARY = {"scripts/index-online.html", VERSION, "tools/rebuild-demon-progression.cjs",
             "tools/seed-demon-account.cjs"}


def normalize_note(text):
    return text.replace("\r\n", "\n").replace("\r", "\n").strip()


def run(*cmd, capture=False, env=None, stdin=None, check=True, timeout=None):
    try:
        if capture or timeout is not None or stdin is not None:
            result = subprocess.run(cmd, cwd=ROOT, env=env, input=stdin,
                                    capture_output=capture, text=True, encoding="utf-8",
                                    errors="replace", check=False, timeout=timeout)
        else:
            with subprocess.Popen(cmd, cwd=ROOT, env=env, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                  text=True, encoding="utf-8", errors="replace") as child:
                for line in child.stdout:
                    print(redact_diagnostic(line, os.environ if env is None else env), end="", flush=True)
                result = subprocess.CompletedProcess(cmd, child.wait())
    except subprocess.TimeoutExpired:
        if check:
            raise RuntimeError(f"{cmd[0]} {cmd[1]} 超时") from None
        result = subprocess.CompletedProcess(cmd, 1, "", "connection timed out")
    if check and result.returncode:
        if capture and result.stderr:
            print(result.stderr.strip(), flush=True)
        raise RuntimeError(f"{cmd[0]} {cmd[1]} 失败（退出码 {result.returncode}）")
    return result


def transient_network_error(detail):
    return re.search(r'timed?\s*out|timeout|connection (?:reset|refused|closed)|actively refused|'
                     r'(?:failed|could not) to connect|could not resolve (?:host|proxy)|'
                     r'temporary failure|temporarily unavailable|\b(?:502|503|504)\b|'
                     r'remote end hung up unexpectedly|unexpected disconnect|HTTP/2 stream.*closed|'
                     r'\bEOF\b|TLS handshake|SSL/TLS|Proxy CONNECT aborted',
                     detail, re.I)


def redact_diagnostic(detail, env):
    detail = re.sub(r'([a-z][a-z0-9+.-]*://)[^\s/]+@', r'\1[已隐藏]@', detail, flags=re.I)
    for name in ("GH_TOKEN", "GITHUB_TOKEN"):
        if token := env.get(name):
            detail = detail.replace(token, "[已隐藏]")
    return detail


def report_release_command(log_path, step, result, env, *, show_stdout=True):
    stdout = redact_diagnostic(result.stdout.strip(), env)
    stderr = redact_diagnostic(result.stderr.strip(), env)
    with log_path.open("a", encoding="utf-8") as log:
        log.write(f"[{datetime.now().astimezone().isoformat(timespec='seconds')}] "
                  f"{step}，退出码 {result.returncode}\n{stdout}\n{stderr}\n")
    if stdout and (show_stdout or result.returncode):
        print(stdout, flush=True)
    if stderr:
        print(stderr, file=sys.stderr, flush=True)


def github_read(*cmd, env, retry=True):
    result = run(*cmd, capture=True, env=env, check=False, timeout=30)
    if retry and result.returncode and transient_network_error(result.stderr):
        print("GitHub 只读请求遇到网络故障，重试一次。", flush=True)
        time.sleep(2)
        result = run(*cmd, capture=True, env=env, check=False, timeout=30)
    return result


def git(*args):
    return run("git", *args, capture=True).stdout.strip()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, value):
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def names(version):
    return [f"squirrel_fight_online-{version}.exe",
            f"squirrel_fight_online-{version}-arm64.apk",
            f"squirrel_fight_online-{version}-x86_64.apk",
            f"squirrel_fight_online_{version}_ios_unsigned.ipa",
            f"squirrel_fight_online_{version}_ios_legacy_unsigned.ipa"]


def parse_version(value):
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)", value):
        raise RuntimeError(f"版本号无效 {value}，必须是无前导零的三段数字")
    version = tuple(map(int, value.split(".")))
    major, minor, patch = version
    code = major * 1000000 + minor * 1000 + patch
    if minor > 999 or patch > 999 or not 0 < code <= 4194303:
        raise RuntimeError(f"版本号 {value} 超出 Android / iOS 构建号的安全范围")
    return version


def next_version(old):
    version = parse_version(old)
    if version[2] >= 999:
        raise RuntimeError("补丁号已达 999，请先调整版本号，以免 Android versionCode 冲突")
    result = ".".join(map(str, (*version[:2], version[2] + 1)))
    parse_version(result)
    return result


def resolve_min_version(old, version, current, requested=None):
    if requested is None:
        return version if current == old else current
    minimum = parse_version(requested)
    if minimum < parse_version(old):
        raise RuntimeError(f"最低版本 {requested} 不能低于当前版本 {old}")
    if minimum > parse_version(version):
        raise RuntimeError(f"最低版本 {requested} 不能高于发布版本 {version}")
    return requested


def release_note(data, notes_file):
    if notes_file:
        items = notes_file.read_text(encoding="utf-8-sig").splitlines()
    else:
        items = data.get("nextNotes", [])
    if not isinstance(items, list) or any(not isinstance(item, str) for item in items):
        raise RuntimeError("scripts/version.json 的 nextNotes 必须是字符串数组")
    items = [item.strip() for item in items if item.strip()]
    if not items:
        raise RuntimeError("缺少发布说明，请填写 scripts/version.json 的 nextNotes 或使用 --notes-file")
    if any("\ufffd" in item or re.fullmatch(r"[?？\s]+", item) for item in items):
        raise RuntimeError("发布说明含有乱码，请用 UTF-8 修复 nextNotes 或 --notes-file")
    return "\n".join(items)


def changes():
    modified = run("git", "diff", "--name-only", "-z", "HEAD", capture=True).stdout
    untracked = run("git", "ls-files", "--others", "--exclude-standard", "-z", capture=True).stdout
    return set((modified + untracked).split("\0")) - {""}


def release_blockers(paths):
    risky = {path for path in paths if PRIVATE_PATH.search(path)}
    added = run("git", "diff", "--cached", "--no-renames", "--diff-filter=A",
                "--name-only", "-z", capture=True).stdout
    if added:
        ignored = run("git", "check-ignore", "--no-index", "-z", "--stdin",
                      stdin=added, capture=True, check=False)
        if ignored.returncode not in (0, 1):
            raise RuntimeError("无法检查已暂存文件的忽略规则")
        risky.update(set(ignored.stdout.split("\0")) - {""})
    return ["本次发布将包含凭据、签名或被忽略的文件：" + ", ".join(sorted(risky))] if risky else []


def bump(state):
    def source(rel):
        return git("show", f"{state['base']}:{rel}")

    version, date, note = (state[key] for key in ("version", "date", "note"))
    data = json.loads(source(VERSION))
    data.pop("nextNotes", None)
    write_json(ROOT / VERSION, dict(data, version=version, date=date, note=note))
    for rel in (TAURI, "src-tauri/package.json"):
        write_json(ROOT / rel, dict(json.loads(source(rel)), version=version))
    policy = json.loads(source("server/update.json"))
    minimum = state.get("minVersion")
    if not minimum:
        minimum = version if policy.get("minVersion") == state["old"] else policy.get("minVersion")
    write_json(ROOT / "server/update.json",
               dict(policy, minVersion=minimum, releasedAt=date, notes=note))

    for rel in ("src-tauri/Cargo.toml", "src-tauri/Cargo.lock"):
        content, count = re.subn(r'(?m)(^name = "ssdz-online"\nversion = ")[^"]+',
                                 lambda match: match[1] + version, source(rel))
        if count != 1:
            raise RuntimeError(f"在 {rel} 找不到唯一的 ssdz-online 版本")
        (ROOT / rel).write_text(content + "\n", encoding="utf-8", newline="\n")
    notice = source("js/online-notice.js")
    marker = "  const releases = [\n"
    if notice.count(marker) != 1:
        raise RuntimeError("找不到更新公告列表")
    # 公告条目注入必须幂等：base 已带本版本条目（例如版本号与公告随修复一起进了 HEAD）时
    # 再注入一次会让 verify_notice 数到两条同版本而失败。
    if re.search(rf"version: '{re.escape(version)}',", notice):
        return
    entry = (f"    {{\n      version: '{version}', date: '{date}',\n"
             f"      notes: {json.dumps(note, ensure_ascii=False)},\n    }},\n")
    (ROOT / "js/online-notice.js").write_text(notice.replace(marker, marker + entry) + "\n",
                                             encoding="utf-8", newline="\n")


def build(state, peer):
    # APKs share their generated Android project and both refresh the web snapshot.
    api = read_json(ROOT / "src-tauri/online-api.json")["base"]
    run("node", "tools/build-online-app.cjs", "--api", api)
    staged = DIST / "squirrel_fight_online.exe"
    target = DIST / names(state["version"])[0]
    if staged.is_file():
        staged.replace(target)
    else:
        # build-online-app 会先 prune-dist；旧版带版本号的 EXE 与本次同版本时，
        # 旧逻辑可能把刚出包的无版本号文件删掉。这里直接从 cargo 产物装回，别让发布卡死。
        built = ROOT / "src-tauri/target/release/squirrel_fight_online.exe"
        if not built.is_file():
            raise RuntimeError("出包后找不到 EXE（dist 与 src-tauri/target/release 都没有）")
        shutil.copyfile(built, target)
    for abi in ("arm64", "x86_64"):
        run("node", "tools/build-online-apk.cjs", "--api", api, env=dict(os.environ, SSDZ_ONLINE_ABI=abi))
    run("node", "tools/build-online-ios.cjs", "--peer", peer, "--variant", "both", "--api", api)
    if read_json(ROOT / MANIFEST)["version"] != state["version"]:
        raise RuntimeError("网页资源清单版本错误")
    verify_notice("src-tauri/web/js/online-notice.js")


def verify_notice(path):
    run("node", "-e", """
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const manifest = require('./scripts/version.json');
const policy = require('./server/update.json');
const window = { __SSDZ_VERSION: manifest.version };
vm.runInNewContext(fs.readFileSync(process.argv[1], 'utf8'), { window });
const releases = window.OnlineNotice.releases;
assert.equal(releases.filter(r => r.version === manifest.version).length, 1);
assert.equal(releases[0].version, manifest.version);
assert.equal(releases[0].date, manifest.date);
assert.equal(releases[0].notes, manifest.note);
assert.equal(policy.notes, manifest.note);
""", path)


def fingerprint(path):
    if not path.is_file() or path.stat().st_size == 0:
        raise RuntimeError(f"缺少发布文件 {path.name}")
    with path.open("rb") as stream:
        return {"size": path.stat().st_size, "sha256": hashlib.file_digest(stream, "sha256").hexdigest()}


def package_server():
    bundle = WORK / "ssdz-api.tgz"
    temporary = bundle.with_suffix(".tmp")
    tracked = run("git", "ls-files", "-z", capture=True).stdout.split("\0")
    with tarfile.open(temporary, "w:gz", compresslevel=3) as archive:
        for rel in tracked:
            if not rel or not (rel in AUXILIARY or rel.startswith(PUBLIC)):
                continue
            if rel in CLIENT_EXCLUDED_FILES or CLIENT_MAINTENANCE_FILE.match(rel):
                continue
            if rel.startswith("server/deploy/") or any(part.startswith(".") for part in rel.split("/")):
                continue
            if re.search(r"(?:\.local\.json|\.pem|\.key|\.p12|\.db|\.sqlite.*)$", rel, re.I):
                continue
            path = ROOT / rel
            if path.resolve() != path or not path.is_file():
                raise RuntimeError(f"发布目录含链接或缺少受版本控制的文件 {rel}")
            archive.add(path, arcname=rel, recursive=False)
    temporary.replace(bundle)
    return bundle


def github_proxies():
    from urllib.request import getproxies_registry

    if proxy := getproxies_registry().get("https"):
        yield "Windows 系统代理", proxy
    config = Path(os.environ.get("APPDATA", "")) / "io.github.clash-verge-rev.clash-verge-rev" / "clash-verge.yaml"
    try:
        match = re.search(r"(?m)^mixed-port:\s*(\d+)\s*(?:#.*)?$", config.read_text(encoding="utf-8"))
        port = int(match.group(1)) if match else 0
        if 0 < port < 65536:
            with socket.create_connection(("127.0.0.1", port), timeout=1):
                yield "Clash Verge 代理", f"http://127.0.0.1:{port}"
    except (OSError, ValueError):
        pass


def github_uses_loopback():
    for host in GITHUB_HOSTS:
        try:
            addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        except socket.gaierror:
            continue
        if any(ip_address(address[4][0]).is_loopback for address in addresses):
            return True
    return False


def connect_github_dns(host):
    # Windows hosts overrides can send GitHub to a stopped or broken local accelerator.
    result = run("powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                 f"(Resolve-DnsName -Name '{host}' -Type A -NoHostsFile -DnsOnly -QuickTimeout).IPAddress",
                 capture=True, check=False, timeout=8)
    if upstream := connect_addresses(result.stdout.split()):
        return upstream

    # The system resolver can also return unreachable regional addresses.
    result = run("curl.exe", "-q", "--noproxy", "*", "-fsS", "--connect-timeout", "4", "--max-time", "7",
                 f"https://dns.alidns.com/resolve?name={host}&type=A", capture=True, check=False, timeout=8)
    if not result.returncode:
        answers = json.loads(result.stdout).get("Answer", [])
        if upstream := connect_addresses(answer["data"] for answer in answers if answer["type"] == 1):
            return upstream
    raise OSError(f"无法连接系统 DNS 返回的 GitHub 地址：{host}")


def connect_addresses(addresses):
    for address in addresses:
        if ip_address(address).is_global:
            try:
                return socket.create_connection((address, 443), timeout=4)
            except OSError:
                continue
    return None


class GitHubTunnel(BaseHTTPRequestHandler):
    def do_CONNECT(self):
        host, _, port = self.path.rpartition(":")
        if host not in GITHUB_HOSTS or port != "443":
            self.send_error(403)
            return
        try:
            upstream = connect_github_dns(host)
        except (OSError, ValueError):
            self.send_error(502, "GitHub DNS connection failed")
            return
        with upstream:
            self.send_response_only(200, "Connection Established")
            self.end_headers()
            self.connection.settimeout(30)
            peers = {self.connection: upstream, upstream: self.connection}
            try:
                while readable := select.select(tuple(peers), (), (), 120)[0]:
                    for source in readable:
                        chunk = source.recv(65536)
                        if not chunk:
                            return
                        peers[source].sendall(chunk)
            except OSError:
                return

    def log_message(self, *_args):
        pass


def github_dns_proxy(stack):
    server = ThreadingHTTPServer(("127.0.0.1", 0), GitHubTunnel)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    stack.callback(server.server_close)
    stack.callback(thread.join)
    stack.callback(server.shutdown)
    return f"http://127.0.0.1:{server.server_port}"


def gh_env(network_env):
    env = dict(network_env, GH_PROMPT_DISABLED="1")
    # gh.exe uses the Windows trust store. Conda's Python bundle can override it.
    if "__CONDA_OPENSSL_CERT_FILE_SET" in env:
        env.pop("SSL_CERT_FILE", None)
    if not env.get("GH_TOKEN") and not env.get("GITHUB_TOKEN"):
        status = run("gh", "auth", "token", "--hostname", "github.com", capture=True, env=env, check=False, timeout=15)
        token = status.stdout.strip() if not status.returncode else ""
        if not token:
            result = run("git", "credential", "fill", capture=True, env=env,
                         stdin=f"protocol=https\nhost=github.com\npath={REPO}.git\n\n", check=False, timeout=15)
            token = next((line[9:] for line in result.stdout.splitlines() if line.startswith("password=")), "")
        if not token:
            raise RuntimeError("找不到可用的 GitHub 凭据，请先运行 gh auth login")
        env["GH_TOKEN"] = token
    return env


def read_refs(tag, env, *, retry=True):
    return github_read("git", "ls-remote", "origin", "refs/heads/main", f"refs/tags/{tag}", env=env, retry=retry)


def parse_refs(result):
    return {ref: object_id for object_id, ref in (line.split() for line in result.stdout.splitlines())}


def github_routes(stack, explicit):
    if explicit:
        yield "环境变量代理", None
        return
    yield from github_proxies()
    if github_uses_loopback():
        # hosts 把 GitHub 指到本机加速器时，直连 127.0.0.1:443 仍可能正是可用路径；
        # 只有它也连不上才退回自建 DNS 隧道（部分加速器已停用）。
        yield "直连（hosts 本地加速）", None
        yield "独立 DNS 连接", github_dns_proxy(stack)
    else:
        yield "直连", None


def check_github(tag, stack):
    base_env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never")
    proxies = {key.lower(): value for key, value in base_env.items() if value}
    explicit = proxies.get("https_proxy") or proxies.get("all_proxy")
    if explicit and not proxies.get("https_proxy"):
        base_env["HTTPS_PROXY"] = explicit
    auth_env = gh_env(base_env)
    tested = set()
    for label, proxy in github_routes(stack, explicit):
        if proxy in tested:
            continue
        tested.add(proxy)
        env = base_env if proxy is None else {
            **{key: value for key, value in base_env.items() if key.lower() not in PROXY_KEYS}, "HTTPS_PROXY": proxy
        }
        api_env = auth_env.copy()
        if proxy is not None:
            api_env = {key: value for key, value in api_env.items() if key.lower() not in PROXY_KEYS}
            api_env["HTTPS_PROXY"] = proxy
        result = github_read("gh", "api", f"repos/{REPO}", "--jq", ".permissions.push",
                             env=api_env, retry=explicit or label.startswith("直连"))
        if not result.returncode:
            if result.stdout.strip() != "true":
                raise RuntimeError("GitHub 凭据缺少发布仓库的写权限")
            result = read_refs(tag, env, retry=explicit or label.startswith("直连"))
            if not result.returncode:
                print(f"GitHub 连接通过（{label}）", flush=True)
                return env, api_env, parse_refs(result)
        detail = redact_diagnostic(result.stderr.strip(), api_env)
        if not transient_network_error(detail):
            raise RuntimeError(f"GitHub 检查失败（{label}）：{detail}")
        print(f"GitHub 连接失败（{label}）：{detail}", file=sys.stderr, flush=True)
    raise RuntimeError("GitHub 连接检查失败，请检查网络或 HTTPS_PROXY 设置")


def push_release(commit, tag, refs, env):
    main_ref, tag_ref = "refs/heads/main", f"refs/tags/{tag}"
    if refs.get(main_ref) == commit and refs.get(tag_ref) == commit:
        print(f"GitHub main 和 {tag} 已指向发布提交。", flush=True)
        return
    log_path = WORK / f"git-push-{tag}.log"
    for attempt in (1, 2):
        result = run("git", "push", "--atomic", "--porcelain", "origin", f"{commit}:{main_ref}", tag_ref,
                     env=env, capture=True, check=False)
        report_release_command(log_path, f"{commit} 第 {attempt} 次推送", result, env)
        if result.returncode == 0:
            return
        if not transient_network_error(result.stderr):
            raise RuntimeError(f"Git 推送 {tag} 失败（退出码 {result.returncode}）。详见 {log_path}。")
        time.sleep(2)
        status = read_refs(tag, env)
        if status.returncode:
            report_release_command(log_path, f"查询 {tag} 的推送结果", status, env)
            raise RuntimeError(f"GitHub 连接中断，无法确认 {tag} 的推送结果。恢复连接后用 --resume 续发。"
                               f"详见 {log_path}。")
        refs = parse_refs(status)
        if refs.get(main_ref) == commit and refs.get(tag_ref) == commit:
            print(f"已确认 GitHub 收到 {tag}。", flush=True)
            return
        if attempt == 1:
            print(f"GitHub 尚未收到完整的 {tag} 推送，再试一次。", flush=True)
    raise RuntimeError(f"Git 推送 {tag} 失败（退出码 {result.returncode}）。恢复 GitHub 连接后用 --resume 续发。"
                       f"详见 {log_path}。")


def github(state, files, env, publish=False):
    tag = "v" + state["version"]
    log_path = WORK / f"github-release-{tag}.log"

    def gh(*args):
        result = run("gh", "release", *args, "--repo", REPO, env=env, capture=True, check=False)
        operation = args[0]
        report_release_command(log_path, f"GitHub Release {operation}", result, env, show_stdout=False)
        if result.returncode:
            detail = ("恢复 GitHub 连接后用 --resume 续发。"
                      if transient_network_error(result.stderr) else "")
            raise RuntimeError(f"GitHub Release {operation} 失败（退出码 {result.returncode}）。"
                               f"{detail}详见 {log_path}。")
        return result

    def view():
        return github_read("gh", "release", "view", tag, "--json", "isDraft,assets,url,body",
                           "--repo", REPO, env=env)

    release = view()
    if release.returncode:
        if publish or "release not found" not in release.stderr.lower():
            raise RuntimeError("读取 GitHub Release 失败：" + redact_diagnostic(release.stderr.strip(), env))
        gh("create", tag, "--verify-tag", "--draft", "--title", f"松鼠大战 Online {state['version']}",
           "--notes-file", str(WORK / "notes.md"))
        release = view()
        if release.returncode:
            raise RuntimeError("创建后无法读取 GitHub Release：" + redact_diagnostic(release.stderr.strip(), env))
    info = json.loads(release.stdout)
    existing = {asset["name"]: asset for asset in info["assets"]}
    missing = files.keys() - existing.keys()
    if missing and not publish and info["isDraft"]:
        print(f"正在上传 GitHub Release 的 {len(missing)} 个安装包。", flush=True)
        gh("upload", tag, *(str(DIST / name) for name in sorted(missing)))
        release = view()
        if release.returncode:
            raise RuntimeError("上传后无法读取 GitHub Release：" + redact_diagnostic(release.stderr.strip(), env))
        info = json.loads(release.stdout)
        existing = {asset["name"]: asset for asset in info["assets"]}
    if normalize_note(info["body"]) != normalize_note(state["note"]):
        raise RuntimeError(f"GitHub Release {tag} 的说明与游戏内公告不一致")
    for name, record in files.items():
        asset = existing.get(name)
        if not asset or asset["size"] != record["size"] or asset.get("state", "").lower() != "uploaded":
            raise RuntimeError(f"GitHub Release 资产缺失或不一致：{name}")
        if asset.get("digest") and asset["digest"] != "sha256:" + record["sha256"]:
            raise RuntimeError(f"GitHub Release 资产校验失败：{name}")
    if publish:
        if info["isDraft"]:
            gh("edit", tag, "--draft=false", "--latest")
            release = view()
            if release.returncode:
                detail = redact_diagnostic(release.stderr.strip(), env)
                raise RuntimeError(f"无法核实 GitHub Release {tag} 的发布结果。{detail}")
            info = json.loads(release.stdout)
            if info["isDraft"]:
                raise RuntimeError(f"GitHub 尚未确认 {tag} 已正式发布")
        print(info["url"], flush=True)
        return info["url"]


def ssh_source_address():
    if explicit := os.environ.get("SSDZ_SSH_SOURCE_IP"):
        return explicit
    if os.name != "nt":
        return None
    # Clash Verge 的 TUN 网卡会抢走默认路由，把 SSH 流量送进代理节点导致上传极慢；
    # 绑定物理网卡地址可让 Windows 选择真实局域网出口。可用 SSDZ_SSH_SOURCE_IP 显式覆盖。
    script = (
        "$routes = Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' "
        "-ErrorAction SilentlyContinue | Where-Object { $_.InterfaceAlias -notmatch "
        "'Mihomo|Clash|Verge|Tailscale|ZeroTier|vEthernet|Hyper-V|WSL|Loopback|Bluetooth|蓝牙' } "
        "| Sort-Object { $_.RouteMetric + $_.InterfaceMetric }; "
        "foreach ($r in $routes) { $ip = Get-NetIPAddress -InterfaceIndex $r.ifIndex "
        "-AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike '169.254.*' "
        "-and $_.PrefixOrigin -ne 'WellKnown' } | Sort-Object PrefixLength -Descending "
        "| Select-Object -First 1 -ExpandProperty IPAddress; if ($ip) { $ip; break } }"
    )
    result = run("powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script,
                 capture=True, check=False, timeout=8)
    lines = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    if result.returncode == 0 and lines:
        try:
            ip_address(lines[-1])
            return lines[-1]
        except ValueError:
            pass
    return None


def ssh_client():
    import paramiko

    settings = read_json(ROOT / "server/deploy/credentials.local.json")
    client = paramiko.SSHClient()
    client.load_system_host_keys()
    known_hosts = Path.home() / ".ssh" / "known_hosts"
    if known_hosts.is_file():
        client.load_host_keys(str(known_hosts))
    # Deployment credentials may pin the first connection when known_hosts has no entry.
    pinned = settings.get("hostKeySha256")
    if pinned:
        import base64

        class PinnedKey(paramiko.MissingHostKeyPolicy):
            def missing_host_key(self, client, hostname, key):
                actual = base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip("=")
                if pinned != "SHA256:" + actual:
                    raise paramiko.SSHException("部署服务器 SSH 指纹不匹配")

        client.set_missing_host_key_policy(PinnedKey())
    port = int(settings.get("port", 22))
    sock = None
    if source := ssh_source_address():
        try:
            sock = socket.create_connection((settings["host"], port), timeout=20,
                                            source_address=(source, 0))
        except OSError:
            sock = None
    try:
        client.connect(settings["host"], port=port,
                       username=settings["user"], password=settings.get("password"), timeout=20,
                       banner_timeout=20, auth_timeout=20, sock=sock)
    except BaseException:
        if sock is not None:
            sock.close()
        raise
    return client


def remote(client, command, stream=False):
    _, output, _ = client.exec_command(command, timeout=1800)
    output.channel.set_combine_stderr(True)
    lines = []
    for line in output:
        if stream:
            print(line, end="", flush=True)
        else:
            lines.append(line)
    if output.channel.recv_exit_status():
        raise RuntimeError("部署服务器命令失败：" + "".join(lines).strip())
    return "".join(lines).strip()


def live_version(client):
    return json.loads(remote(client, "curl -fsS -m 10 http://127.0.0.1:5896/api/health"))["version"]


def deploy(state, files):
    with ssh_client() as client:
        current = live_version(client)
        if current not in (state["old"], state["version"]):
            raise RuntimeError(f"线上版本已变为 {current}，停止部署")
        stage = remote(client, "mktemp -d /tmp/ssdz-release.XXXXXXXX")
        if not re.fullmatch(r"/tmp/ssdz-release\.[A-Za-z0-9]{8}", stage):
            raise RuntimeError("服务器暂存目录无效")
        print(f"服务器暂存目录 {stage}", flush=True)
        payload = [WORK / "ssdz-api.tgz", REMOTE_SCRIPT, *(DIST / name for name in files)]
        checks = {path.name: files.get(path.name) or fingerprint(path) for path in payload}
        with client.open_sftp() as sftp:
            for path in payload:
                print(f"上传 {path.name}", flush=True)
                sftp.put(str(path), f"{stage}/{path.name}")
            with sftp.file(f"{stage}/SHA256SUMS", "w") as manifest:
                for name, info in checks.items():
                    manifest.write(f"{info['sha256']}  {name}\n")
        command = " ".join(map(shlex.quote, ("bash", f"{stage}/{REMOTE_SCRIPT.name}",
                                            state["old"], state["version"])))
        remote(client, command, stream=True)


@contextmanager
def mirror_output():
    try:
        WORK.mkdir(parents=True, exist_ok=True)
        stream = (WORK / "release.log").open("a", encoding="utf-8")
    except OSError:
        yield
        return

    class Tee:
        def __init__(self, target):
            self.target = target

        def write(self, text):
            self.target.write(text)
            try:
                stream.write(text)
            except (OSError, ValueError):
                pass

        def flush(self):
            try:
                self.target.flush()
            except (OSError, ValueError):
                pass
            try:
                stream.flush()
            except (OSError, ValueError):
                pass

    with stream, redirect_stdout(Tee(sys.stdout)), redirect_stderr(Tee(sys.stderr)):
        stream.write("\n===== " + datetime.now().astimezone().isoformat(timespec="seconds") + " =====\n")
        stream.flush()
        yield


def main():
    parser = argparse.ArgumentParser(description="构建并发布松鼠大战 Online 全平台版本")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="仅显示版本和计划，无网络请求")
    mode.add_argument("--check", action="store_true", help="只读检查 GitHub、服务器和 Mac 构建前置条件")
    mode.add_argument("--publish", action="store_true", help="执行正式发布")
    mode.add_argument("--resume", action="store_true", help="继续未完成的同一版本")
    parser.add_argument("--prepare-only", action="store_true", help="仅本地构建并保留待续发状态，不推送或部署")
    parser.add_argument("--not-before", help="最早发布时刻，需含时区，与 --prepare-only 一起使用")
    parser.add_argument("--json", action="store_true", help="只在标准输出写一条 JSON 结果，进度写入标准错误")
    parser.add_argument("--expect-version", help="仅在目标版本匹配时继续，例如 1.0.105")
    parser.add_argument("--target-version", help="显式指定新版本，覆盖自动补丁号递增")
    parser.add_argument("--min-version", help="显式指定最低可玩版本，低于它的客户端强制更新")
    parser.add_argument("--peer", default="mac", help="iOS 构建对端名称")
    parser.add_argument("--notes-file", type=Path, help="指定 UTF-8 版本说明，覆盖 nextNotes")
    args = parser.parse_args()

    if args.prepare_only and not (args.publish or args.resume or args.dry_run or args.check):
        parser.error("--prepare-only 需要显式发布模式")
    if args.not_before and not args.prepare_only:
        parser.error("--not-before 需要 --prepare-only")
    if args.json and not any((args.dry_run, args.check, args.publish, args.resume)):
        parser.error("--json 需要明确指定 --dry-run、--check、--publish 或 --resume")
    operation = "plan" if args.dry_run else "check" if args.check else "resume" if args.resume else "publish"
    report = dict(operation=operation, ok=False, phase="local",
                  log="out/release-online/release.log", stateFile="out/release-online/pending.json")
    output = sys.stdout
    with ExitStack() as stack:
        if args.json:
            stack.enter_context(redirect_stdout(sys.stderr))
        if not args.dry_run:
            stack.enter_context(mirror_output())
        try:
            if not (args.dry_run or args.check):
                if os.name != "nt":
                    raise RuntimeError("请在 Windows 上运行正式发布")
                import msvcrt

                lock = stack.enter_context((WORK / "release.lock").open("ab"))
                try:
                    msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                except OSError as exc:
                    raise RuntimeError("已有发布脚本在运行") from exc
            execute(args, stack, report)
            report["ok"] = not report.get("blockers")
        except (RuntimeError, OSError, ValueError, ImportError, KeyError) as exc:
            report["error"] = redact_diagnostic(str(exc), os.environ)
            print(report["error"], file=sys.stderr, flush=True)
    if args.json:
        print(json.dumps(report, ensure_ascii=False), file=output, flush=True)
    return 0 if report["ok"] else 1


def execute(args, stack, report):
    def phase(name):
        report["phase"] = name
        print(f"[release] {name}", flush=True)

    pending = STATE.exists()
    blockers = []
    if pending:
        state = read_json(STATE)
        if args.notes_file:
            raise RuntimeError("已开始的发布使用最初的公告，请去掉 --notes-file")
        if args.publish:
            raise RuntimeError(f"已有未完成的 {state['version']}，请用 --resume --expect-version {state['version']} 续发")
        if not (args.resume or args.dry_run or args.check):
            print("检测到未完成的发布，继续原版本。", flush=True)
    elif args.resume:
        raise RuntimeError("没有可恢复的发布")
    else:
        manifest = read_json(ROOT / VERSION)
        old = manifest["version"]
        old_parts = parse_version(old)
        if read_json(ROOT / TAURI)["version"] != old:
            raise RuntimeError("Tauri 与网页版本不一致")
        if args.target_version:
            if parse_version(args.target_version) <= old_parts:
                raise RuntimeError(f"目标版本 {args.target_version} 必须高于当前版本 {old}")
        version = args.target_version or next_version(old)
        date = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
        try:
            note = release_note(manifest, args.notes_file)
        except RuntimeError as exc:
            if not args.dry_run:
                raise
            note = None
            blockers.append(str(exc))
        current_min = str(read_json(ROOT / "server/update.json").get("minVersion") or "")
        state = dict(old=old, version=version, date=date, note=note,
                     minVersion=resolve_min_version(old, version, current_min, args.min_version),
                     base=git("rev-parse", "HEAD"), peer=args.peer)

    if args.not_before:
        target = datetime.fromisoformat(args.not_before)
        if target.tzinfo is None or (pending and state.get("notBefore") != target.isoformat()):
            raise RuntimeError("指定完整时区，续发时不得改变预约时间")
        state["notBefore"] = target.isoformat()
        state["date"] = target.astimezone(timezone(timedelta(hours=8))).date().isoformat()
    report["notBefore"] = state.get("notBefore")
    version = state["version"]
    current_min = str(read_json(ROOT / "server/update.json").get("minVersion") or "")
    minimum = state.get("minVersion") or current_min
    if parse_version(version) <= parse_version(state["old"]):
        raise RuntimeError(f"目标版本 {version} 必须高于当前版本 {state['old']}")
    if pending and args.min_version and args.min_version != state.get("minVersion"):
        raise RuntimeError(f"已开始的发布最低版本为 {state.get('minVersion') or '未设置'}，"
                           f"不能改为 {args.min_version}")
    if pending and args.target_version and args.target_version != version:
        raise RuntimeError(f"已有未完成的 {version}，不能改用目标版本 {args.target_version}")
    tag = "v" + version
    dirty = changes()
    branch = git("branch", "--show-current")
    report.update(currentVersion=state["old"], targetVersion=version, tag=tag,
                  branch=branch, baseCommit=state["base"], peer=state["peer"], notes=state["note"],
                  currentMinVersion=current_min, minVersion=minimum, forcedUpdate=minimum == version,
                  artifacts=names(version), pending=pending, releaseCommit=state.get("commit"),
                  deployed=bool(state.get("deployed")), changedPaths=sorted(dirty))
    if args.expect_version and args.expect_version != version:
        raise RuntimeError(f"预期发布 {args.expect_version}，当前目标为 {version}。请重新核对计划。")
    if not pending:
        blockers.extend(release_blockers(dirty))
    report["blockers"] = blockers
    if args.dry_run:
        if not args.json:
            print(f"{state['old']} -> {version} | EXE / APK arm64 + x86_64 / IPA modern + legacy / Web")
            for name in report["artifacts"]:
                print(name)
            print(f"最低版本 {current_min or '未设置'} -> {minimum or '未设置'}"
                  + ("（低于该版本的客户端强制更新）" if minimum == version else ""))
            print(f"Mac: {state['peer']} | 服务器部署及验证 | GitHub {REPO} {tag}（五个安装包）")
            if state["note"]:
                print("更新公告：\n" + state["note"])
            for blocker in blockers:
                print(blocker, file=sys.stderr)
            if dirty:
                print("正式发布时会自动提交工作树中未忽略的改动。")
        return
    if blockers:
        raise RuntimeError("；".join(blockers))
    print(f"{state['old']} -> {version} | EXE / APK arm64 + x86_64 / IPA modern + legacy / Web", flush=True)
    if os.name != "nt" or branch != "main":
        raise RuntimeError("请从 Windows 上的 main 分支运行发布")
    for option in ("", "--push"):
        origin = git("remote", "get-url", *([option] if option else []), "origin")
        if origin.rstrip("/").removesuffix(".git") not in (
                f"https://github.com/{REPO}", f"git@github.com:{REPO}", f"ssh://git@github.com/{REPO}"):
            raise RuntimeError("origin 不是预期的发布仓库")
    resume_tool_changes = {"scripts/release-online.cmd", "scripts/release-online.py"}
    if pending and dirty - (VERSIONS if not state.get("commit") else resume_tool_changes):
        raise RuntimeError("发布开始后工作树发生变化，请先处理这些改动，再继续原版本")
    if not pending and dirty:
        print("当前未忽略的改动会自动提交并加入本次发布。", flush=True)
    head = git("rev-parse", "HEAD")
    if head != state["base"] and head != state.get("commit"):
        fixed_before_release = (pending and not state.get("commit") and not changes() - VERSIONS and
                                run("git", "merge-base", "--is-ancestor", state["base"], head,
                                    check=False, capture=True).returncode == 0)
        if fixed_before_release:
            state["base"] = head
            report["baseCommit"] = head
        # Recover if Git committed successfully just before the state file was saved.
        elif (not pending or state.get("commit") or changes() or
                git("log", "-1", "--format=%P") != state["base"] or
                git("log", "-1", "--format=%s") != f"release: {tag}"):
            raise RuntimeError("发布期间 HEAD 已改变")
        else:
            state["commit"] = head
            report["releaseCommit"] = head

    for rel in ("src-tauri/keys/online-release.jks", "src-tauri/keys/signing.local.json"):
        if not (ROOT / rel).is_file():
            raise RuntimeError("缺少现有 Android 发布签名文件 " + rel)
    phase("check-github")
    network_env, env, refs = check_github(tag, stack)
    remote_head = refs.get("refs/heads/main")
    if not remote_head or run("git", "merge-base", "--is-ancestor", remote_head, "HEAD",
                              check=False, capture=True).returncode:
        raise RuntimeError("本地 main 未包含 GitHub 的最新提交，请先同步分支")
    remote_tag = refs.get(f"refs/tags/{tag}")
    local_tag = git("tag", "--list", tag)
    if remote_tag and remote_tag != state.get("commit"):
        raise RuntimeError(f"远端标签 {tag} 已存在")
    if local_tag and git("rev-parse", tag) != state.get("commit"):
        raise RuntimeError(f"本地标签 {tag} 已存在")
    phase("check-server")
    with ssh_client() as client:
        current = live_version(client)
        if current != state["old"] and not (state.get("commit") and current == version):
            raise RuntimeError(f"线上版本 {current} 与此次发布的基线不一致")
        verifier = remote(client, "systemctl show ssdz-online -p ExecStartPre --value")
        if "ssdz-verify-enforcement" in verifier:
            remote(client, "/usr/local/bin/ssdz-verify-enforcement")
        if state.get("deployed") and current != version:
            state.pop("deployed")
            report["deployed"] = False
    if not state.get("commit"):
        phase("check-mac")
        run("node", "tools/build-online-ios.cjs", "--check", "--peer", state["peer"])
    if args.check:
        print("发布前置检查通过")
        phase("checked")
        return

    phase("prepare")
    if not pending and changes():
        run("git", "add", "-A")
        run("git", "commit", "-m", f"准备发布 {tag}")
        state["base"] = git("rev-parse", "HEAD")
        report["baseCommit"] = state["base"]
    WORK.mkdir(parents=True, exist_ok=True)
    write_json(STATE, state)
    report["pending"] = True
    (WORK / "notes.md").write_text(state["note"] + "\n", encoding="utf-8")
    if not state.get("commit"):
        bump(state)
        verify_notice("js/online-notice.js")
        phase("test")
        run("node", "tools/run-tests.cjs", "--jobs", "4")
        phase("build")
        build(state, state["peer"])
        state["files"] = {name: fingerprint(DIST / name) for name in names(version)}
        write_json(STATE, state)
        if changes() - VERSIONS or git("rev-parse", "HEAD") != state["base"]:
            raise RuntimeError("构建期间源代码发生变化，停止发布")
        run("git", "add", "--", *sorted(VERSIONS))
        run("git", "commit", "-m", f"release: {tag}", "--", *sorted(VERSIONS))
        state["commit"] = git("rev-parse", "HEAD")
        write_json(STATE, state)
        report["releaseCommit"] = state["commit"]
    else:
        if any(fingerprint(DIST / name) != state["files"][name] for name in names(version)):
            raise RuntimeError("已有发布包与构建记录不一致")
    if changes() - resume_tool_changes:
        raise RuntimeError("打包前工作树已变化")
    phase("package")
    package_server()
    if args.prepare_only:
        phase("prepared")
        return
    if state.get("notBefore") and time.time() < datetime.fromisoformat(state["notBefore"]).timestamp():
        raise RuntimeError("尚未到预约发布时间，不推送或部署")
    if not local_tag:
        run("git", "tag", tag, state["commit"])
    phase("push")
    push_release(state["commit"], tag, refs, network_env)
    phase("github-draft")
    github(state, state["files"], env)
    if not state.get("deployed"):
        phase("deploy")
        deploy(state, state["files"])
        state["deployed"] = True
        write_json(STATE, state)
        report["deployed"] = True
    phase("github-publish")
    report["releaseUrl"] = github(state, state["files"], env, publish=True)
    STATE.unlink()
    report["pending"] = False
    phase("complete")
    print(f"{tag} 发布完成", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
