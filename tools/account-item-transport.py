#!/usr/bin/env python3
"""Shared transport for account-bag.py and account-mail.py."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
CORE = ROOT / "tools" / "account-item-core.cjs"


def main(mode):
    p = argparse.ArgumentParser(description="预览或修改指定账号的普通道具；默认连接线上、只预览。")
    target = p.add_mutually_exclusive_group(required=True)
    target.add_argument("--account-id", type=int, help="服务器内部账号 ID")
    target.add_argument("--player-id", type=int, help="游戏显示的玩家 ID")
    if mode == "bag":
        operation = p.add_mutually_exclusive_group(required=True)
        operation.add_argument("--item", type=int, help="普通道具 ID")
        operation.add_argument("--gold-deduct", type=int, metavar="N", help="从背包收回指定数量的金松果（1–100000）")
        operation.add_argument("--gear-list", action="store_true", help="只读列出装备及唯一 key")
        operation.add_argument("--gear-add", type=int, help="发放一件指定装备 ID")
        operation.add_argument("--gear-affixes", metavar="KEY", help="修改指定装备 key 的全部词条")
        operation.add_argument("--gear-remove", metavar="KEY", help="收回指定装备 key")
        p.add_argument("--affixes", help="词条列表 id:星级,id:星级；空字符串表示清空")
        p.add_argument("--gear-attr", type=int, help="新装备主属性；默认字典基准值")
        p.add_argument("--allow-equipped", action="store_true", help="允许收回穿戴中的装备")
        p.add_argument("--allow-socketed", action="store_true", help="允许收回含镶嵌宝石的装备（宝石随装备一起收回）")
    else:
        reward = p.add_mutually_exclusive_group(required=True)
        reward.add_argument("--item", type=int, help="普通道具 ID；先查游戏字典")
        reward.add_argument("--gold", type=int, help="金松果数量（1–100000）")
    if mode == "mail":
        p.add_argument("--props", metavar="ID:数量[,ID:数量...]",
                       help="一封邮件同时带多个普通道具，如 21:400,26:120,50:10；可与 --gold 同用")
    if mode == "bag":
        action = p.add_mutually_exclusive_group()
        action.add_argument("--add", type=int, help="增加数量（1–9999）")
        action.add_argument("--set", type=int, help="设为指定数量（0–9999）")
    else:
        p.add_argument("--count", type=int, help="邮件附件数量（1–9999）")
        p.add_argument("--text", default="管理员奖励", help="邮件正文，最多 200 字")
        p.add_argument("--title", help="邮件标题，最多 20 字；缺省「管理员奖励」")
    p.add_argument("--request-id", help="本次操作唯一 ID；预览和重试使用同一个 ID")
    p.add_argument("--expect-revision", type=int, help="apply 必须提供预览返回的 revision")
    p.add_argument("--apply", action="store_true", help="实际执行；不指定则只读预览")
    p.add_argument("--local-data-dir", type=Path, help="仅本地隔离测试：明确指定包含 ssdz.db 的目录")
    args = p.parse_args()
    gold_deduct_mode = mode == "bag" and args.gold_deduct is not None
    gear_mode = mode == "bag" and (args.gear_list or args.gear_add is not None or args.gear_affixes is not None or args.gear_remove is not None)
    if not (gear_mode and args.gear_list) and not re.fullmatch(r"[A-Za-z0-9_-]{8,80}", args.request_id or ""):
        p.error("--request-id 须为 8–80 位字母、数字、下划线或连字符")
    if args.apply and (args.expect_revision is None or args.expect_revision < 1):
        p.error("--apply 需要 --expect-revision（先查看预览）")
    kind = "account" if args.account_id is not None else "player"
    target_id = args.account_id if kind == "account" else args.player_id
    if target_id < 1:
        p.error("账号、玩家 ID 必须是正整数")
    if gear_mode:
        if args.add is not None or args.set is not None:
            p.error("装备操作不能使用普通道具 --add / --set")
        action = "list" if args.gear_list else "add" if args.gear_add is not None else "affixes" if args.gear_affixes is not None else "remove"
        if args.gear_list and args.apply:
            p.error("--gear-list 是只读操作")
        if action == "add" and args.gear_add < 1:
            p.error("装备 ID 必须是正整数")
        if action == "affixes" and args.affixes is None:
            p.error("--gear-affixes 需要 --affixes，例如 1:3,2:1")
        if action in ("list", "remove") and args.affixes is not None:
            p.error("该操作不能使用 --affixes")
        if action != "add" and args.gear_attr is not None:
            p.error("--gear-attr 只适用于发放装备")
        if args.gear_attr is not None and args.gear_attr < 1:
            p.error("--gear-attr 必须为正整数")
        if action != "remove" and (args.allow_equipped or args.allow_socketed):
            p.error("收回保护开关只用于 --gear-remove")
        req = {"mode":"gear", "action":action, "targetType":kind, "target":target_id,
               "gearId":args.gear_add, "gearKey":args.gear_affixes if action == "affixes" else args.gear_remove,
               "affixes":args.affixes, "attr":args.gear_attr, "allowEquipped":args.allow_equipped,
               "allowSocketed":args.allow_socketed, "requestId":args.request_id,
               "expectRevision":args.expect_revision, "apply":args.apply}
        return execute(req, args.local_data_dir, ROOT / "tools" / "account-gear-core.cjs")
    if gold_deduct_mode:
        if args.add is not None or args.set is not None:
            p.error("金松果收回不能与 --add / --set 同用")
        if args.affixes is not None or args.gear_attr is not None or args.allow_equipped or args.allow_socketed:
            p.error("装备选项不能用于金松果收回")
        if args.gold_deduct < 1 or args.gold_deduct > 100000:
            p.error("--gold-deduct 须在 1–100000")
        req = {"mode": "bag", "action": "gold-deduct", "targetType": kind, "target": target_id,
               "gold": args.gold_deduct, "requestId": args.request_id,
               "expectRevision": args.expect_revision, "apply": args.apply}
        return execute(req, args.local_data_dir, CORE)
    if mode == "bag" and (args.item is None or args.item < 1):
        p.error("道具 ID 必须是正整数")
    if mode == "bag" and (args.add is None) == (args.set is None):
        p.error("普通道具必须指定 --add 或 --set")
    if mode == "bag" and (args.affixes is not None or args.gear_attr is not None or args.allow_equipped or args.allow_socketed):
        p.error("装备选项不能用于普通道具")
    if mode == "mail" and args.count is not None and (args.count < 1 or args.count > 9999):
        p.error("--count 须在 1–9999")
    if mode == "mail" and args.gold is not None and (args.gold < 1 or args.gold > 100000):
        p.error("--gold 须在 1–100000（金松果）")
    if mode == "mail" and args.title is not None and not (1 <= len(args.title.strip()) <= 20):
        p.error("--title 须为 1–20 个字符")
    props = None
    if mode == "mail" and args.props is not None:
        if args.item is not None or args.count is not None:
            p.error("--props 不能与 --item / --count 同用")
        props = {}
        for part in args.props.split(","):
            part = part.strip()
            if not re.fullmatch(r"\d+:\d+", part):
                p.error("--props 格式须为 ID:数量，逗号分隔，如 21:400,26:120")
            pid, _, amount = part.partition(":")
            pid, amount = int(pid), int(amount)
            if pid < 1:
                p.error("道具 ID 必须是正整数")
            if amount < 1 or amount > 9999:
                p.error("props 数量须在 1–9999：" + part)
            if pid in props:
                p.error("props 道具 ID 重复：" + part)
            props[pid] = amount
    action = "mail" if mode == "mail" else ("add" if args.add is not None else "set")
    count = args.count if mode == "mail" else (args.add if action == "add" else args.set)
    req = {"mode":mode, "action":action, "targetType":kind, "target":target_id,
           "requestId":args.request_id,
           "expectRevision":args.expect_revision, "apply":args.apply}
    if mode == "mail":
        req["gold"] = args.gold
        req["text"] = args.text
        if args.title is not None:
            req["title"] = args.title
        if props is not None:
            req["props"] = {str(k): v for k, v in props.items()}
        elif args.count is not None:
            req["item"] = args.item
            req["count"] = count
    else:
        req["item"] = args.item
        req["count"] = count
        if count < (0 if action == "set" else 1) or count > 9999:
            p.error("数量超出范围")
    return execute(req, args.local_data_dir, CORE)


def execute(req, local_data_dir, core):
    packed = base64.b64encode(json.dumps(req, ensure_ascii=False).encode("utf-8")).decode("ascii")
    source = core.read_bytes()
    if local_data_dir is not None:
        env = os.environ.copy()
        env.update({"GAME_ROOT":str(ROOT), "DATA_DIR":str(local_data_dir.resolve()),
                    "SSDZ_ITEM_REQUEST":packed, "NODE_NO_WARNINGS":"1"})
        result = subprocess.run(["node", "-"], input=source, env=env, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=120)
        sys.stdout.buffer.write(result.stdout)
        sys.stderr.buffer.write(result.stderr)
        return result.returncode

    try:
        try:
            import paramiko
        except ModuleNotFoundError as exc:
            if exc.name != "paramiko":
                raise
            # 直接按 UTF-8 字节写 stderr：避免中文 Windows 默认 GBK 编码失败
            sys.stderr.buffer.write(
                "缺少 paramiko：本机该模块装在用户包目录，不要给本脚本加 -I（隔离模式会屏蔽用户包）。\n".encode("utf-8"))
            return 1
        credentials = json.loads((ROOT / "server/deploy/credentials.local.json").read_text(encoding="utf-8"))
        client = paramiko.SSHClient()
        client.load_system_host_keys()
        known = Path.home() / ".ssh" / "known_hosts"
        if known.is_file():
            client.load_host_keys(str(known))
        pinned = credentials.get("hostKeySha256")
        if pinned:
            class PinnedKey(paramiko.MissingHostKeyPolicy):
                def missing_host_key(self, client_, hostname, key):
                    actual = base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip("=")
                    if pinned != "SHA256:" + actual:
                        raise paramiko.SSHException("SSH host key fingerprint mismatch")
            client.set_missing_host_key_policy(PinnedKey())
        client.connect(credentials["host"], port=int(credentials.get("port") or 22),
                       username=credentials["user"], password=credentials.get("password"),
                       timeout=20, banner_timeout=20, auth_timeout=20)
        command = " ".join(shlex.quote(v) for v in (
            "sudo", "-n", "-u", "ssdz", "env", "NODE_NO_WARNINGS=1", "GAME_ROOT=/opt/ssdz",
            "DATA_DIR=/var/lib/ssdz", "SSDZ_ITEM_REQUEST=" + packed, "/opt/node22/bin/node", "-"))
        try:
            stdin, stdout, stderr = client.exec_command(command, timeout=120)
            stdin.write(source)
            stdin.channel.shutdown_write()
            output = stdout.read()
            errors = stderr.read()
            status = stdout.channel.recv_exit_status()
            sys.stdout.buffer.write(output)
            sys.stderr.buffer.write(errors)
            return status
        finally:
            client.close()
    except Exception as exc:
        print("远程执行失败：%s。结果不明时请用相同 request-id 先重新预览，勿更换 ID 重试。" % exc,
              file=sys.stderr)
        return 1


if __name__ == "__main__":
    modes = ("bag", "mail", "pass", "black-set", "pet")
    if len(sys.argv) < 2 or sys.argv[1] not in modes:
        print("用法：account-item-transport.py {bag,mail,pass,black-set,pet} --help")
        raise SystemExit(0 if "--help" in sys.argv else 2)
    mode = sys.argv.pop(1)
    if mode in ("bag", "mail"):
        raise SystemExit(main(mode))
    p = argparse.ArgumentParser(allow_abbrev=False, description="默认线上预览，--apply 执行。日期使用 YYYY-MM-DD。")
    target = p.add_mutually_exclusive_group(required=True)
    target.add_argument("--player-id", type=int)
    target.add_argument("--account-id", type=int)
    p.add_argument("--local-data-dir", type=Path)
    p.add_argument("--apply", action="store_true")
    if mode == "pet":
        p.add_argument("--pet-id", type=int, required=True)
        p.add_argument("--level", type=int, default=1)
        p.add_argument("--request-id", required=True)
        p.add_argument("--expect-revision", type=int)
        args = p.parse_args()
        if args.apply and not args.expect_revision:
            p.error("--apply 需要 --expect-revision")
        player = args.player_id is not None
        request = dict(mode="gear", action="pet", targetType="player" if player else "account",
                       target=args.player_id if player else args.account_id, petId=args.pet_id,
                       level=args.level, requestId=args.request_id, expectRevision=args.expect_revision,
                       apply=args.apply)
        raise SystemExit(execute(request, args.local_data_dir, ROOT / "tools/account-gear-core.cjs"))
    if mode == "pass":
        p.add_argument("--remove", action="store_true")
        p.add_argument("--start")
        length = p.add_mutually_exclusive_group()
        length.add_argument("--days", type=int, help="默认 88 天")
        length.add_argument("--end")
    else:
        p.add_argument("--date", required=True, help="同一账号同一日期只发一次")
    args = p.parse_args()
    req = vars(args).copy()
    req.pop("local_data_dir")
    req["mode"] = mode
    raise SystemExit(execute(req, args.local_data_dir, ROOT / "tools" / "account-grant-core.cjs"))
