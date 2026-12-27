"""Write `sprites/opt/<name>.webp` for every static sprite.

The PNG stays the source of truth: `packs.js` reads its pixel size and its alpha
crop, and `pet.json` keeps naming the PNG. The derivative exists only so the
sprite route can hand a WebP-capable client ~1/8 of the bytes under the same
URL. `--check` verifies the derivatives without writing, for CI.

    python scripts/optimize-sprite-webp.py            # write or refresh
    python scripts/optimize-sprite-webp.py --check    # verify only
    python scripts/optimize-sprite-webp.py --quality 90
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
packs_dir = root / 'assets' / 'packs'

parser = argparse.ArgumentParser()
parser.add_argument('--quality', type=int, default=88, help='WebP quality (default 88)')
parser.add_argument('--check', action='store_true', help='verify derivatives, write nothing')
parser.add_argument('--pack', action='append', help='limit to one pack id (repeatable)')
args = parser.parse_args()

rows = []
problems = []
before = after = 0

for pack in sorted(p for p in packs_dir.iterdir() if p.is_dir()):
    if args.pack and pack.name not in args.pack:
        continue
    sprite_dir = pack / 'sprites'
    if not sprite_dir.is_dir():
        continue
    out_dir = sprite_dir / 'opt'
    for source in sorted(sprite_dir.glob('*.png')):
        target = out_dir / (source.stem + '.webp')
        png_bytes = source.stat().st_size
        stale = (not target.exists()) or target.stat().st_mtime < source.stat().st_mtime
        if args.check:
            if not target.exists():
                problems.append(f'{pack.name}/{source.name}: no derivative')
                continue
            webp_bytes = target.stat().st_size
        else:
            grown = target.exists() and target.stat().st_size >= png_bytes
            if stale or grown:
                img = Image.open(source)
                img.load()
                out_dir.mkdir(parents=True, exist_ok=True)
                save_args = {'quality': args.quality, 'alpha_quality': 100, 'method': 6}
                icc = img.info.get('icc_profile')
                if icc:
                    save_args['icc_profile'] = icc
                img.convert('RGBA').save(target, 'WEBP', **save_args)
            webp_bytes = target.stat().st_size
        before += png_bytes
        after += webp_bytes
        if webp_bytes >= png_bytes:
            problems.append(f'{pack.name}/{source.name}: derivative is not smaller ({webp_bytes} >= {png_bytes})')
        rows.append({
            'pack': pack.name,
            'file': source.name,
            'pngBytes': png_bytes,
            'webpBytes': webp_bytes,
            'ratio': round(webp_bytes / png_bytes, 4),
        })

for row in rows:
    print(json.dumps(row))
if rows:
    print(f'-- {len(rows)} sprite(s): {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB '
          f'({100 * (1 - after / before):.0f}% saved)')
if problems:
    for problem in problems:
        print(f'!! {problem}', file=sys.stderr)
    sys.exit(1)
