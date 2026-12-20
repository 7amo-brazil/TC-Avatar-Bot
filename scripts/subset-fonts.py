import os
import subprocess
import sys
import tempfile

if len(sys.argv) < 2:
    sys.exit(__doc__)
src = sys.argv[1]
out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'fonts', 'NotoSansJP-Bold.ttf')

cps = set()
for hi in range(0xA1, 0xF5):
    for lo in range(0xA1, 0xFF):
        try:
            cps.add(ord(bytes([hi, lo]).decode('euc_jp')))
        except Exception:
            pass
for a, b in [(0x20, 0x7E), (0x2000, 0x206F), (0x3000, 0x303F), (0x3040, 0x30FF), (0xFF00, 0xFFEF), (0x2190, 0x21FF), (0x25A0, 0x25FF)]:
    cps.update(range(a, b + 1))

with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as f:
    f.write('\n'.join('U+%04X' % c for c in sorted(cps)))
subprocess.check_call(['pyftsubset', src, f'--unicodes-file={f.name}', '--layout-features=kern,liga,locl,ccmp', '--no-hinting', '--notdef-outline', f'--output-file={out}'])
os.unlink(f.name)
print('تم:', os.path.getsize(out) // 1024, 'KB')
