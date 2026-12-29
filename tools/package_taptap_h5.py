#!/usr/bin/env python3
"""Package the TapTap developer-platform H5 build into gaishi-xiaoji-h5.zip."""
from pathlib import Path
import hashlib
import json
import shutil
import zipfile

root = Path(__file__).resolve().parent.parent
source = root / 'publish' / 'taptap-platform' / 'gaishi-xiaoji'
target = root / 'publish' / 'taptap-platform' / 'gaishi-xiaoji-h5.zip'

files = sorted(f for f in source.rglob('*') if f.is_file())
assert any(f.relative_to(source).as_posix() == 'index.html' for f in files), 'index.html missing'
assert any(f.relative_to(source).as_posix() == 'THIRD_PARTY_NOTICES.txt' for f in files), 'THIRD_PARTY_NOTICES.txt missing'
assert any(f.relative_to(source).as_posix() == 'taptap-ad.js' for f in files), 'taptap-ad.js missing'

with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for file in files:
        arcname = 'gaishi-xiaoji/' + file.relative_to(source).as_posix()
        z.write(file, arcname)

with zipfile.ZipFile(target) as z:
    assert z.testzip() is None
    entries = sorted(z.namelist())

sha256 = hashlib.sha256(target.read_bytes()).hexdigest()
result = {
    'zip': target.relative_to(root).as_posix(),
    'bytes': target.stat().st_size,
    'sha256': sha256,
    'entries': entries,
    'entry_count': len(entries),
    'entrypoint': 'gaishi-xiaoji/index.html',
}
(root / 'publish' / 'taptap-platform' / 'h5-package-manifest.json').write_text(
    json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8'
)
print(json.dumps(result, ensure_ascii=False, indent=2))
