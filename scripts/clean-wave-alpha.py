"""Remove the confirmed background-alpha wash without redrawing any pixels.

Explicitly approved by the user on 2026-11-09. Original sheets and manifest
remain backed up; this writes new files and switches only Whale's wave pages.
"""
from io import BytesIO
import hashlib
import json
from pathlib import Path
import shutil

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT/'assets/packs/whale'
BACKUP = ROOT/'work/wave-alpha-before-20261109'
BACKUP.mkdir(parents=True, exist_ok=True)
manifest_file = PACK/'motions.json'
if not (BACKUP/'motions.json').exists():
    shutil.copyfile(manifest_file, BACKUP/'motions.json')
records, new_names = [], []
for page in (1, 2, 3):
    source = PACK/'motions'/f'wave-v3-{page}.png'
    target = PACK/'motions'/f'wave-v3-alpha-{page}.png'
    if not (BACKUP/source.name).exists():
        shutil.copyfile(source, BACKUP/source.name)
    image = Image.open(source)
    assert image.mode == 'RGBA' and image.size == (1536, 1024)
    original = np.array(image)
    alpha = original[:, :, 3]
    # Keep all solid/semitransparent character pixels and a three-pixel band
    # around them. The band retains the original antialiasing on the silhouette.
    core = (alpha >= 128).astype('uint8')
    keep = cv2.dilate(core, np.ones((7, 7), dtype='uint8')) != 0
    cleaned = original.copy()
    cleaned[:, :, 3][~keep] = 0
    assert np.array_equal(cleaned[:, :, :3], original[:, :, :3]), 'RGB must be unchanged'
    assert np.array_equal(cleaned[keep], original[keep]), 'Character and edge pixels must be unchanged'
    assert np.array_equal(cleaned[:, :, 3] >= 128, alpha >= 128), 'Pose/registration mask must be unchanged'
    assert not np.any(cleaned[:, :, 3][~keep]), 'Background must be fully transparent'
    # Every atlas-cell perimeter is empty; this directly catches rectangular
    # low-opacity panels that were visible on the user's dark Harness theme.
    for row in range(2):
        for col in range(4):
            cell = cleaned[row*512:(row+1)*512, col*384:(col+1)*384, 3]
            assert not any(np.any(edge) for edge in (cell[0], cell[-1], cell[:, 0], cell[:, -1]))
    output = BytesIO()
    Image.fromarray(cleaned).save(output, format='PNG', compress_level=9)
    data = output.getvalue()
    if target.exists():
        assert target.read_bytes() == data, f'Refusing to replace a different existing file: {target.name}'
    else:
        target.write_bytes(data)
    reread = np.asarray(Image.open(target))
    assert np.array_equal(reread, cleaned)
    record = {'source':source.name,'output':target.name,'size':list(image.size),
        'coreAlphaThreshold':128,'edgeBandPixels':3,
        'clearedPixelCount':int(np.sum((alpha > 0) & ~keep)),
        'backgroundAlphaAfter':int(cleaned[:, :, 3][~keep].max()),
        'rgbUnchanged':True,'characterAndEdgesUnchanged':True,'registrationMaskUnchanged':True,
        'allEightCellPerimetersTransparent':True,
        'sha256':hashlib.sha256(data).hexdigest()}
    records.append(record);new_names.append(target.name)
    print(json.dumps(record, ensure_ascii=False), flush=True)
actions = json.loads(manifest_file.read_text(encoding='utf-8'))
wave = next(action for action in actions if action['id'] == 'wave')
before_geometry = {key:wave[key] for key in ('columns','rows','frames','timings','registration','voice')}
wave['file'] = new_names[0]
wave['pages'] = new_names
assert before_geometry == {key:wave[key] for key in before_geometry}
manifest_file.write_text(json.dumps(actions,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
report = {'date':'2026-11-09','method':'alpha-only background cleanup; no image generation/redraw',
    'unchanged':['RGB','canvas size','frame coordinates','registration','timings','voice'],
    'pages':records}
(BACKUP/'cleanup-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('PASS: all three sheets cleaned and activated; original sheets retained.',flush=True)
