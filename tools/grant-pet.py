#!/usr/bin/env python3
"""
Grant a pet to the current account via the online API.
Usage: python tools/grant-pet.py --pet-id 20 --level 40
"""
import json
import sys
import os

# Add parent dir to path so we can import credentials
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    import paramiko
except ImportError:
    print("需要 paramiko：python -m pip install paramiko", file=sys.stderr)
    sys.exit(1)

# Load credentials
cred_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 
                         'server', 'deploy', 'credentials.local.json')
with open(cred_path, 'r', encoding='utf-8') as f:
    cred = json.load(f)

host = cred['host']
port = cred.get('port', 22)
user = cred['user']
password = cred['password']

# Parse arguments
import argparse
parser = argparse.ArgumentParser(description='Grant a pet to current account')
parser.add_argument('--pet-id', type=int, required=True, help='Pet ID (e.g., 20 for 深海幽鲨)')
parser.add_argument('--level', type=int, required=True, help='Pet level (e.g., 40 for max level)')
parser.add_argument('--dry-run', action='store_true', help='Show what would be done without executing')
args = parser.parse_args()

print(f"目标服务器：{host}:{port}")
print(f"用户：{user}")
print(f"幻兽 ID：{args.pet_id}")
print(f"幻兽等级：{args.level}")

if args.dry_run:
    print("\n[DRY RUN] 不会执行任何操作")
    sys.exit(0)

# Connect via SSH
try:
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(
        hostname=host,
        port=port,
        username=user,
        password=password,
        timeout=20,
        banner_timeout=20,
        auth_timeout=20,
    )
    print("SSH 连接成功")
except paramiko.AuthenticationException:
    print("SSH 认证失败：检查 server/deploy/credentials.local.json 里的密码", file=sys.stderr)
    sys.exit(2)
except Exception as exc:
    print(f"连接失败：{exc}", file=sys.stderr)
    sys.exit(1)

# First, get the current account info and rev
# We need to find the account_id and current rev
# Let's query the database directly using node (since sqlite3 CLI may not be installed)
query_cmd = """
node -e "
const db = require('node:sqlite');
const conn = new db.DatabaseSync('/var/lib/ssdz/ssdz.db');
const rows = conn.prepare('SELECT account_id, json_extract(payload, \\\"$.rev\\\") as rev FROM saves ORDER BY updated_at DESC LIMIT 1').all();
console.log(JSON.stringify(rows));
conn.close();
"
"""

stdin, stdout, stderr = client.exec_command(query_cmd, timeout=30)
out = stdout.read().decode('utf-8', 'replace').strip()
err = stderr.read().decode('utf-8', 'replace').strip()
code = stdout.channel.recv_exit_status()

if code != 0:
    print(f"查询失败：{err}", file=sys.stderr)
    client.close()
    sys.exit(1)

if not out:
    print("没有找到存档记录", file=sys.stderr)
    client.close()
    sys.exit(1)

parts = out.split('|')
if len(parts) < 2:
    print(f"无法解析查询结果：{out}", file=sys.stderr)
    client.close()
    sys.exit(1)

account_id = parts[0].strip()
rev = int(parts[1].strip())

print(f"找到账号：account_id={account_id}, rev={rev}")

# Now call the grantPet action via the API
# We'll use curl from the server itself
grant_cmd = f"""
curl -s -X POST http://127.0.0.1:5896/api/action \\
  -H "Content-Type: application/json" \\
  -d '{{"name":"grantPet","args":[{{"id":{args.pet_id},"level":{args.level}}}],"rev":{rev}}}'
"""

stdin, stdout, stderr = client.exec_command(grant_cmd, timeout=30)
out = stdout.read().decode('utf-8', 'replace').strip()
err = stderr.read().decode('utf-8', 'replace').strip()
code = stdout.channel.recv_exit_status()

print(f"\nAPI 响应：")
print(out)

if err:
    print(f"错误：{err}", file=sys.stderr)

# Check if successful
try:
    result = json.loads(out)
    if result.get('ok'):
        print(f"\n✅ 成功！已发送幻兽 ID={args.pet_id}, 等级={args.level}")
        print(f"新 rev: {result.get('rev')}")
    else:
        print(f"\n❌ 失败：{result.get('error', '未知错误')}")
except json.JSONDecodeError:
    print(f"\n⚠️  无法解析响应，请检查上方输出")

client.close()