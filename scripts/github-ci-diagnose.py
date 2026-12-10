"""Inspect GitHub Actions runs for an exact commit or release tag."""

import argparse
from contextlib import ExitStack
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.stderr.reconfigure(encoding='utf-8', errors='replace')
spec = importlib.util.spec_from_file_location('release_online', ROOT / 'scripts/release-online.py')
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)


def main():
    parser = argparse.ArgumentParser(description='Inspect Actions runs for an exact local commit or tag')
    parser.add_argument('ref', nargs='?', default='HEAD', help='commit or tag, default HEAD')
    args = parser.parse_args()
    resolved = subprocess.run(['git', 'rev-parse', '--verify', f'{args.ref}^{{commit}}'], cwd=ROOT,
                              capture_output=True, text=True, timeout=15)
    if resolved.returncode:
        raise RuntimeError(f'无法解析本地提交或标签 {args.ref}，请先确认目标引用。')
    sha = resolved.stdout.strip()
    base = dict(os.environ, GIT_TERMINAL_PROMPT='0', GCM_INTERACTIVE='never')
    proxies = {key.lower(): value for key, value in base.items() if value}
    explicit = proxies.get('https_proxy') or proxies.get('all_proxy')
    if explicit and not proxies.get('https_proxy'):
        base['HTTPS_PROXY'] = explicit
    auth = release.gh_env(base)
    with ExitStack() as stack:
        for label, proxy in release.github_routes(stack, explicit):
            env = auth.copy()
            if proxy is not None:
                env = {key: value for key, value in env.items() if key.lower() not in release.PROXY_KEYS}
                env['HTTPS_PROXY'] = proxy
            result = release.github_read('gh', 'api', '--paginate', '--slurp',
                f'repos/{release.REPO}/actions/runs?head_sha={sha}&per_page=100', env=env,
                retry=bool(explicit or label.startswith('直连')))
            if result.returncode == 0:
                break
            detail = release.redact_diagnostic(result.stderr.strip(), env)
            if not release.transient_network_error(detail):
                raise RuntimeError(f'GitHub 查询失败（{label}）：{detail}')
            print(f'连接失败（{label}）：{detail}', file=sys.stderr)
        else:
            raise RuntimeError('GitHub 所有可用连接路径均失败。')

        def api(path, *, paginate=False):
            command = ['gh', 'api', '--allow-escape-sequences'] + (['--paginate', '--slurp'] if paginate else []) + [path]
            response = release.github_read(*command, env=env)
            if response.returncode:
                raise RuntimeError(release.redact_diagnostic(response.stderr.strip(), env))
            return response.stdout

        pages = json.loads(result.stdout)
        runs = [run for page in pages for run in page['workflow_runs'] if run['head_sha'] == sha]
        print(f'目标 {args.ref}  提交 {sha}  连接 {label}')
        if not runs:
            print('该提交没有找到 Actions 运行记录。')
            return
        output = ROOT / 'out' / 'github-ci'
        for run in runs:
            print(f"运行 {run['id']} | {run['name']} | attempt {run['run_attempt']} | {run['status']} | {run['conclusion']} | {run['html_url']}")
            pages = json.loads(api(f"repos/{release.REPO}/actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs?per_page=100", paginate=True))
            for job in (job for page in pages for job in page['jobs']):
                failed_steps = [step['name'] for step in job['steps'] if step['conclusion'] == 'failure']
                print(f"  job {job['id']} | {job['name']} | {job['status']} | {job['conclusion']} | 失败步骤 {', '.join(failed_steps) or '-'}")
                if job['conclusion'] != 'failure':
                    continue
                log = api(f"repos/{release.REPO}/actions/jobs/{job['id']}/logs")
                log = re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', '', log)
                output.mkdir(parents=True, exist_ok=True)
                path = output / f"run-{run['id']}-attempt-{run['run_attempt']}-job-{job['id']}.log"
                path.write_text(log, encoding='utf-8')
                print(f'  完整日志 {path}')
                lines = log.splitlines()
                hits = [i for i, line in enumerate(lines)
                        if re.search(r'##\[error\]|\b(?:FAIL(?:ED|URE)?|AssertionError|Error:|Exception:)\b|✗|\d+\s*项失败', line, re.I)]
                chosen = set()
                for index in hits[:12]:
                    chosen.update(range(max(0, index - 2), min(len(lines), index + 4)))
                for index in sorted(chosen):
                    print(f'  {index + 1}: {lines[index][:500]}')


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, subprocess.TimeoutExpired, OSError, ValueError) as exc:
        print(f'CI 诊断失败：{exc}', file=sys.stderr)
        sys.exit(1)
