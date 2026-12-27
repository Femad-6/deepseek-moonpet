"""One active whale wave atlas set; preserve originals and compare decoded RGBA."""
import hashlib, io, json, statistics, time
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
out = root / 'work/optimization-20261117/compression'
out.mkdir(parents=True, exist_ok=True)
motion = next(a for a in json.loads((root/'assets/packs/whale/motions.json').read_text(encoding='utf-8')) if a['id']=='wave')
results = []
for page in motion['pages']:
    name = page if isinstance(page, str) else page['file']
    source = root/'assets/packs/whale/motions'/name
    image = Image.open(source).convert('RGBA')
    original = image.tobytes()
    for variant in ['original', 'png-optimize', 'webp-lossless']:
        target = source
        if variant != 'original':
            target = out/(source.stem + ('.png' if variant=='png-optimize' else '.webp'))
            image.save(target, format='PNG', optimize=True, compress_level=9) if variant=='png-optimize' else image.save(target, format='WEBP', lossless=True, quality=100, method=6, exact=True)
        data = target.read_bytes()
        times = []
        for _ in range(12):
            start = time.perf_counter()
            decoded = Image.open(io.BytesIO(data)).convert('RGBA')
            decoded.load()
            times.append((time.perf_counter()-start)*1000)
        raw = decoded.tobytes()
        results.append(dict(source=name,variant=variant,file=str(target.relative_to(root)),bytes=len(data),rgbaExact=raw==original,alphaExact=decoded.getchannel('A').tobytes()==image.getchannel('A').tobytes(),decodeMedianMs=statistics.median(times),sha256=hashlib.sha256(data).hexdigest()))
        assert raw == original, f'RGBA differs: {target}'
report = dict(scope='Three whale wave atlas pages only; Pillow decode, browser decode measured separately',results=results)
(out/'report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report,indent=2))
