"""Independently decode all active WebP atlases and compare original RGBA and ICC."""
from pathlib import Path
import hashlib,json
from PIL import Image
root=Path(__file__).resolve().parents[1];rows=[]
for character in ['whale','sakura','stella','yuzu']:
    pack=root/'assets/packs'/character;actions=json.loads((pack/'motions.json').read_text(encoding='utf-8'))
    names={a.get('alternates',{}).get(a['file'],a['file']) for a in actions}
    for action in actions:
        for page in action.get('pages',[]):
            name=page if isinstance(page,str) else page['file'];names.add(action.get('alternates',{}).get(name,name))
    names=sorted(names)
    assert 'rest-reference.png' in names,'Original idle endpoint must remain PNG'
    for name in names:
        if not name.endswith('.webp'):continue
        source=pack/'motions'/name.replace('.webp','.png');encoded=pack/'motions'/name
        original=Image.open(source);candidate=Image.open(encoded)
        a=original.convert('RGBA');b=candidate.convert('RGBA')
        assert a.size==b.size and a.tobytes()==b.tobytes(),str(encoded)
        assert original.info.get('icc_profile')==candidate.info.get('icc_profile'),str(encoded)
        rows.append({'character':character,'png':source.name,'webp':name,'pngBytes':source.stat().st_size,'webpBytes':encoded.stat().st_size,'rgbaExact':True,'iccExact':True,'rgbaSha256':hashlib.sha256(a.tobytes()).hexdigest(),'pngSha256':hashlib.sha256(source.read_bytes()).hexdigest(),'webpSha256':hashlib.sha256(encoded.read_bytes()).hexdigest()})
summary={'files':len(rows),'pngBytes':sum(r['pngBytes'] for r in rows),'webpBytes':sum(r['webpBytes'] for r in rows)}
summary['savedBytes']=summary['pngBytes']-summary['webpBytes']
(root/'docs/motion-encoding-report.json').write_text(json.dumps({'summary':summary,'files':rows},indent=2)+'\n',encoding='utf-8')
print(json.dumps(summary))
