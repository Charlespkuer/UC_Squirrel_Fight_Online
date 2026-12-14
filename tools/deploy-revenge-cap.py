#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""§0.5 纯服务端同步：同一条战报复仇 5 次上限（server/game/fight.js + server/config.js）。

步骤：备份线上两文件 -> SFTP 上传 -> chown ssdz:ssdz / 644 -> 重启 ssdz-online -> 健康检查。
任何一步失败立即退出，线上保持原样（或从备份恢复）。
"""
import os, sys, json, io, hashlib, datetime
import paramiko

ROOT = r'E:\Squirrel_Fight_Online'
CRED = os.path.join(ROOT, 'server', 'deploy', 'credentials.local.json')

FILES = {
    # 本地工作区文件 -> 线上路径
    os.path.join(ROOT, 'server', 'game', 'fight.js'): '/opt/ssdz/server/game/fight.js',
    os.path.join(ROOT, 'server', 'config.js'): '/opt/ssdz/server/config.js',
}

def md5_bytes(b):
    return hashlib.md5(b).hexdigest()

def run_sftp(client, cmd):
    stdin, stdout, stderr = client.exec_command(cmd, timeout=60)
    out = stdout.read().decode('utf-8', 'replace').strip()
    stderr.read().decode('utf-8', 'replace').strip()
    return out

def main():
    cred = json.load(open(CRED, encoding='utf-8'))
    host, port = cred['host'], int(cred.get('port') or 22)
    user, pw = cred['user'], cred['password']
    stamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
    backup_dir = '/opt/ssdz/deploy-backups'

    local = {}
    for lp in FILES:
        raw = open(lp, 'rb').read()
        local[lp] = raw
        if b'\r\n' in raw:
            print('FAIL: %s 含 CRLF，拒绝上传（服务器文件必须是 LF）' % lp)
            return 1
    print('本地文件 md5:', {os.path.basename(lp): md5_bytes(raw) for lp, raw in local.items()})

    cli = paramiko.SSHClient()
    cli.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    cli.connect(host, port=port, username=user, password=pw,
                timeout=20, banner_timeout=20, auth_timeout=20)

    def run(cmd, check=True):
        stdin, stdout, stderr = cli.exec_command(cmd, timeout=60)
        out = stdout.read().decode('utf-8', 'replace')
        err = stderr.read().decode('utf-8', 'replace')
        code = stdout.channel.recv_exit_status()
        if out.strip():
            print(out.strip())
        if err.strip():
            print('STDERR:', err.strip(), file=sys.stderr)
        if check and code != 0:
            print('FAIL: 命令退出码 %d: %s' % (code, cmd))
            cli.close()
            raise SystemExit(1)
        return code, out, err

    try:
        # 1. 备份（ubuntu 对 /opt/ssdz 有写权限？先试，不行用 sudo）
        rc, out, _ = run('mkdir -p %s && cp -a /opt/ssdz/server/game/fight.js %s/fight.js.%s.bak '
                         '&& cp -a /opt/ssdz/server/config.js %s/config.js.%s.bak && ls -la %s/'
                         % (backup_dir, backup_dir, stamp, backup_dir, stamp, backup_dir), check=False)
        if rc != 0:
            run('sudo -n mkdir -p %s && sudo -n chown %s %s' % (backup_dir, user, backup_dir))
            run('sudo -n cp -a /opt/ssdz/server/game/fight.js %s/fight.js.%s.bak '
                '&& sudo -n cp -a /opt/ssdz/server/config.js %s/config.js.%s.bak && sudo -n ls -la %s/'
                % (backup_dir, backup_dir, stamp, backup_dir, stamp, backup_dir))
        print('== 备份完成 ==')

        # 2. 上传到 /tmp，再原子安装
        sftp = cli.open_sftp()
        for lp, raw in local.items():
            remote_tmp = '/tmp/ssdz-deploy-%s-%s' % (stamp, os.path.basename(lp))
            with sftp.open(remote_tmp, 'wb') as f:
                f.write(raw)
            remote_md5 = run_sftp(cli, 'md5sum %s' % remote_tmp).split()[0]
            if remote_md5 != md5_bytes(raw):
                print('FAIL: 上传校验失败 %s' % remote_tmp)
                return 1
            print('上传校验 OK:', remote_tmp, remote_md5)
        sftp.close()

        install = ' && '.join(
            'sudo -n install -o ssdz -g ssdz -m 644 /tmp/ssdz-deploy-%s-%s %s'
            % (stamp, os.path.basename(lp), dest)
            for lp, dest in FILES.items())
        run(install)
        print('== 安装完成，校验线上 md5 ==')
        run('md5sum ' + ' '.join(FILES.values()))

        # 3. 语法检查 + 重启
        run('cd /opt/ssdz/server && node --check config.js && node --check game/fight.js && echo 语法OK')
        run('sudo -n systemctl restart ssdz-online && sleep 2 && systemctl is-active ssdz-online')

        # 4. 健康检查
        run('curl -sf http://127.0.0.1:%s/api/health || exit 1' % cred.get('apiPort', 5896))
        print('== 部署完成 ==')
        cli.close()
        return 0
    except SystemExit:
        cli.close()
        raise