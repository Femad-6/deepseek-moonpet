"""Lossy WebP candidates for motion atlases. Opt-in: nothing is installed by default.

The shipped pipeline encodes atlases losslessly (`compress-motion-atlases.py`) and
asserts RGBA identity. That guarantee costs size: one 4x2 page of 384x512 cells is
~1.5 MB. The same page at q92 with alpha untouched is ~0.3 MB — the alpha channel
still matches byte for byte, only RGB inside the figure changes.

Because that is a visual decision rather than a mechanical one, this script writes
into `work/` unless `--install` is passed:

    python scripts/optimize-motion-atlases-lossy.py --character whale
    python scripts/optimize-motion-atlases-lossy.py --install          # all four
    python scripts/optimize-motion-atlases-lossy.py --check            # verify an install

With `--install` the candidates move to `motions/opt/`, each manifest's
`alternates` points at them, and the lossless `.webp` siblings are excluded from
the npm package through `motions/.npmignore`. The PNG originals are never touched,
and every manifest is backed up under `work/optimization-20261213/` first.
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
work = root / 'work' / 'optimization-20261213'

parser = argparse.ArgumentParser()
parser.add_argument('--quality', type=int, default=92, help='WebP quality (default 92)')
parser.add_argument('--method', type=int, default=4, help='WebP effort, 0-6 (default 4)')
parser.add_argument('--character', action='append', choices=['whale', 'sakura', 'stella', 'yuzu'])
parser.add_argument('--install', action='store_true', help='write into motions/opt and repoint manifests')
parser.add_argument('--check', action='store_true', help='verify installed candidates, write nothing')
args = parser.parse_args()

characters = args.character or ['whale', 'sakura', 'stella', 'yuzu']
rows = []
problems = []
before = after = 0


def page_names(actions):
    names = []
    for action in actions:
        for ref in [action.get('file')] + list(action.get('pages') or []):
            name = ref if isinstance(ref, str) else ref.get('file')
            if name and name not in names:
                names.append(name)
    return names


for character in characters:
    pack = root / 'assets' / 'packs' / character
    manifest = pack / 'motions.json'
    if not manifest.exists():
        continue
    actions = json.loads(manifest.read_text(encoding='utf-8'))
    out_dir = (pack / 'motions' / 'opt') if args.install else (work / 'motion-lossy' / character)
    replacements = {}
    for name in page_names(actions):
        if not name.lower().endswith('.png'):
            continue
        source = pack / 'motions' / name
        if not source.exists():
            problems.append(f'{character}: missing source page {name}')
            continue
        target = out_dir / (Path(name).stem + '.webp')
        source_bytes = source.stat().st_size
        stale = (not target.exists()) or target.stat().st_mtime < source.stat().st_mtime
        if args.check:
            if not target.exists():
                problems.append(f'{character}/{name}: no candidate at {target.relative_to(root)}')
                continue
        elif stale:
            original = Image.open(source)
            original.load()
            save_args = {'quality': args.quality, 'alpha_quality': 100, 'method': args.method}
            icc = original.info.get('icc_profile')
            if icc:
                save_args['icc_profile'] = icc
            out_dir.mkdir(parents=True, exist_ok=True)
            original.convert('RGBA').save(target, 'WEBP', **save_args)
        if not target.exists():
            continue
        packed = Image.open(target).convert('RGBA')
        original = Image.open(source).convert('RGBA')
        if packed.size != original.size:
            problems.append(f'{character}/{name}: candidate is {packed.size}, expected {original.size}')
            continue
        alpha_src, alpha_out = original.getchannel('A').tobytes(), packed.getchannel('A').tobytes()
        worst = max(abs(a - b) for a, b in zip(alpha_src, alpha_out))
        if worst > 1:
            problems.append(f'{character}/{name}: alpha drifted by {worst}/255')
        if original.getchannel('A').getbbox() != packed.getchannel('A').getbbox():
            problems.append(f'{character}/{name}: visible alpha bounds moved')
        target_bytes = target.stat().st_size
        before += source_bytes
        after += target_bytes
        replacements[name] = f'opt/{Path(name).stem}.webp'
        rows.append({
            'character': character,
            'page': name,
            'losslessBytes': source_bytes,
            'candidateBytes': target_bytes,
            'ratio': round(target_bytes / source_bytes, 4),
            'alphaMaxDelta': worst,
        })

    if args.install and not args.check:
        work.mkdir(parents=True, exist_ok=True)
        backup = work / f'{character}-motions-before-lossy.json'
        if not backup.exists():
            backup.write_bytes(manifest.read_bytes())
        for action in actions:
            refs = [action.get('file')] + [p if isinstance(p, str) else p.get('file') for p in (action.get('pages') or [])]
            action['alternates'] = {name: replacements[name] for name in refs if name in replacements}
        manifest.write_text(json.dumps(actions, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        ignore = pack / 'motions' / '.npmignore'
        lines = ignore.read_text(encoding='utf-8').splitlines() if ignore.exists() else []
        # `/*.webp` is anchored to motions/ so `opt/*.webp` (the shipped pages) stays packed.
        if '/*.webp' not in lines:
            ignore.write_text('\n'.join(lines + ['/*.webp']) + '\n', encoding='utf-8')

for row in rows:
    print(json.dumps(row))
if rows:
    print(f'-- {len(rows)} page(s): {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB '
          f'({100 * (1 - after / before):.0f}% saved)')
if problems:
    for problem in problems:
        print(f'!! {problem}', file=sys.stderr)
    sys.exit(1)
