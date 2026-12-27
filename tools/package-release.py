"""Package the tested web build and a source snapshot for the publishing assistant."""
from pathlib import Path
import hashlib
import json
import zipfile
from datetime import datetime, timezone

root = Path(__file__).resolve().parent.parent
out = root / 'release'
out.mkdir(exist_ok=True)
version = json.loads((root / 'package.json').read_text(encoding='utf-8'))['version']

qa = json.loads((root / 'tests/last-run.json').read_text(encoding='utf-8'))
portrait = json.loads((root / 'tests/results/portrait.json').read_text(encoding='utf-8'))
release_check = json.loads((root / 'tests/results/release-check.json').read_text(encoding='utf-8'))
assert qa['ok'] and qa['failed'] == 0 and qa['passed'] == qa['totalChecks'], 'Browser regression has not passed'
assert len(portrait['results']) == 4 and portrait['errors'] == [], 'Portrait checks have not passed'
assert portrait['natural']['state']['lastResult']['plantsAlive'] >= 1, 'Natural countdown survival failed'
assert len(release_check['checks']) == 5 and release_check['errors'] == [], 'Release checks have not passed'
build_time = (root / 'dist/index.html').stat().st_mtime_ns
runtime_sources = [root / 'index.html', root / 'vite.config.js', *list((root / 'src').rglob('*.js')), *list((root / 'src').rglob('*.css'))]
assert all(f.stat().st_mtime_ns <= build_time for f in runtime_sources), 'Build is older than its runtime sources'

def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()

def archive(name, entries):
    target = out / name
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for file, relative in sorted(entries, key=lambda item: item[1]):
            z.write(file, relative)
    with zipfile.ZipFile(target) as z:
        assert z.testzip() is None
        assert all(not name.startswith('/') and '..' not in Path(name).parts for name in z.namelist())
    return {'name': name, 'bytes': target.stat().st_size, 'sha256': digest(target)}

web_files = [(f, f.relative_to(root / 'dist').as_posix()) for f in (root / 'dist').rglob('*') if f.is_file()]
assert any(name == 'index.html' for _, name in web_files)
assert any(name == 'THIRD_PARTY_NOTICES.txt' for _, name in web_files)
assert any(name == 'art/app-icon.png' for _, name in web_files)
artifacts = [archive(f'gaishi-xiaoji-v{version}-web.zip', web_files)]

source = []
for name in ['src', 'public', 'docs']:
    source.extend((f, f.relative_to(root).as_posix()) for f in (root / name).rglob('*') if f.is_file())
for name in ['index.html', 'package.json', 'package-lock.json', 'vite.config.js', 'README.md', 'tests/e2e.mjs', 'tests/README.md', 'tests/last-run.json', 'tests/v23-qa.log', 'tests/v23-portrait.log']:
    f = root / name
    source.append((f, name))
for f in (root / 'tools').iterdir():
    if f.is_file() and f.suffix in ['.mjs', '.py']:
        source.append((f, f.relative_to(root).as_posix()))
for f in (root / 'tests/results').iterdir():
    if f.is_file() and f.suffix in ['.json', '.log'] and not f.name.startswith('preview'):
        source.append((f, f.relative_to(root).as_posix()))
for name in ['390x844-garden.png', '320x568-mixed.png', '320x568-result.png', 'natural-60s-result.png']:
    f = root / 'tests/screenshots/v23' / name
    if f.is_file():
        source.append((f, f.relative_to(root).as_posix()))
artifacts.append(archive(f'gaishi-xiaoji-v{version}-source.zip', source))

manifest = {
    'game': '盖世小鸡 · 珍植保卫战', 'version': version,
    'packagedAt': datetime.now(timezone.utc).isoformat(),
    'projectRoot': str(root), 'webEntry': 'index.html', 'resourceBase': './',
    'artifacts': artifacts,
    'webFiles': [{'path': name, 'bytes': f.stat().st_size, 'sha256': digest(f)} for f, name in sorted(web_files, key=lambda item: item[1])],
    'sourceFiles': [{'path': name, 'sha256': digest(f)} for f, name in sorted(source, key=lambda item: item[1])],
}
(out / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'version': version, 'artifacts': artifacts, 'webFiles': len(web_files), 'sourceFiles': len(source)}, ensure_ascii=False))
