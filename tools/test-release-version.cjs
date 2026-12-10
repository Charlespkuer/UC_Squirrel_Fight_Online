'use strict';
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const script = String.raw`
import importlib.util
import sys
spec = importlib.util.spec_from_file_location('release_online', sys.argv[1])
release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release)
assert release.next_version('1.1.1') == '1.1.2'
assert release.parse_version('1.2.0') > release.parse_version('1.1.999')
assert release.resolve_min_version('1.1.1', '1.1.2', '1.1.1') == '1.1.2'
assert release.resolve_min_version('1.1.1', '1.1.2', '1.1.0') == '1.1.0'
assert release.resolve_min_version('1.1.1', '1.1.2', '1.1.1', '1.1.2') == '1.1.2'
for bad in ('1.1.0', '1.1.3'):
    try:
        release.resolve_min_version('1.1.1', '1.1.2', '1.1.1', bad)
    except RuntimeError:
        continue
    raise AssertionError('accepted invalid min version: ' + bad)
for invalid in ('1.1.1000', '1.1000.0', '1.01.2', '4.195.0', '0.0.0'):
    try:
        release.parse_version(invalid)
    except RuntimeError:
        continue
    raise AssertionError('accepted invalid version: ' + invalid)
try:
    release.next_version('1.1.999')
except RuntimeError:
    pass
else:
    raise AssertionError('patch overflow accepted')
`;
execFileSync(process.platform === 'win32' ? 'python' : 'python3',
  ['-c', script, path.join(__dirname, '../scripts/release-online.py')], { stdio: 'inherit' });
console.log('PASS 发布版本递增、版本号范围及冲突保护');
