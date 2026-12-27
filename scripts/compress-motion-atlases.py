"""Encode exact lossless WebP candidates; preserve every source PNG and manifest."""
import argparse, hashlib, json, time
from pathlib import Path
from PIL import Image

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--install',action='store_true');parser.add_argument('--character',choices=['whale','sakura','stella','yuzu']);args=parser.parse_args()
study=root/'work/optimization-20261117/webp-rollout';study.mkdir(parents=True,exist_ok=True)
report=[]
for character in ([args.character] if args.character else ['whale','sakura','stella','yuzu']):
    pack=root/'assets/packs'/character;manifest=pack/'motions.json';actions=json.loads(manifest.read_text(encoding='utf-8'))
    backup=study/f'{character}-motions-before.json'
    if not backup.exists():backup.write_bytes(manifest.read_bytes())
    if args.install:
        install_backup=study/f'{character}-motions-before-install.json'
        if not install_backup.exists():install_backup.write_bytes(manifest.read_bytes())
    files=sorted({a['file'] for a in actions}|{p if isinstance(p,str) else p['file'] for a in actions for p in a.get('pages',[])})
    replacements={}
    for name in files:
        if not name.endswith('.png') or name=='rest-reference.png':continue
        source=pack/'motions'/name;target=source.with_suffix('.webp');original=Image.open(source).convert('RGBA');rgba=original.tobytes();start=time.perf_counter()
        icc=original.info.get('icc_profile')
        if not target.exists() or Image.open(target).convert('RGBA').tobytes()!=rgba or Image.open(target).info.get('icc_profile')!=icc:
            original.save(target,format='WEBP',lossless=True,quality=100,method=4,exact=True,**({'icc_profile':icc} if icc else {}))
        decoded=Image.open(target).convert('RGBA');assert decoded.size==original.size and decoded.tobytes()==rgba,str(target)
        smaller=target.stat().st_size<source.stat().st_size
        if smaller:replacements[name]=target.name
        item={'character':character,'source':name,'candidate':target.name,'pngBytes':source.stat().st_size,'webpBytes':target.stat().st_size,'rgbaExact':True,'useWebp':smaller,'seconds':round(time.perf_counter()-start,3),'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
        report.append(item);print(json.dumps(item),flush=True)
        (study/f'{character}-report.json').write_text(json.dumps([r for r in report if r['character']==character],indent=2)+'\n',encoding='utf-8')
    if args.install:
        for action in actions:
            refs=[action['file']]+[p if isinstance(p,str) else p['file'] for p in action.get('pages',[])]
            action['alternates']={name:replacements[name] for name in refs if name in replacements}
        manifest.write_text(json.dumps(actions,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        active={a.get('alternates',{}).get(a['file'],a['file']) for a in actions}
        for a in actions:
            for p in a.get('pages',[]):
                name=p if isinstance(p,str) else p['file'];active.add(a.get('alternates',{}).get(name,name))
        ignore=pack/'motions/.npmignore';lines=ignore.read_text(encoding='utf-8').splitlines() if ignore.exists() else []
        lines=[line for line in lines if line not in active]
        lines.extend(p.name for p in sorted((pack/'motions').iterdir()) if p.is_file() and p.suffix in ('.png','.webp') and p.name not in active and p.name not in lines)
        ignore.write_text('\n'.join(lines)+'\n',encoding='utf-8')
print(json.dumps({'files':len(report),'pngBytes':sum(r['pngBytes'] for r in report),'selectedBytes':sum(min(r['pngBytes'],r['webpBytes']) for r in report)}),flush=True)
