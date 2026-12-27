"""Register imagegen landing poses; optionally apply the approved alpha-only cleanup."""
import argparse, hashlib, json, math, shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('image');parser.add_argument('--install',action='store_true')
parser.add_argument('--character',choices=['whale','sakura','stella','yuzu'],default='whale')
parser.add_argument('--kind',choices=['landing','return'],default='landing')
parser.add_argument('--clean-background-alpha',action='store_true',help='Previously approved: clear only remote alpha <= 3 noise; preserve RGB and foreground edges')
parser.add_argument('--alpha-noise-limit',type=int,choices=range(1,17),default=3,help='Upper bound for measured remote background noise; never changes the protected foreground neighborhood')
args=parser.parse_args()
study=root/'docs/animation-studies'/ (f'return-repair-20261117/{args.character}' if args.kind=='return' else ('landing-repair-20261117' if args.character=='whale' else f'cast-landing-repair-20261117/{args.character}'))
study.mkdir(parents=True,exist_ok=True)
source=Path(args.image);stem='hop-landing' if args.kind=='landing' else 'return';raw=study/f'{args.character}-{stem}-8.png'
if source.resolve()!=raw.resolve():shutil.copyfile(source,raw)
atlas=np.array(Image.open(raw).convert('RGBA'));assert atlas.shape==(1024,1536,4)
generated=atlas.copy();output=raw
if args.clean_background_alpha:
    keep=np.array(Image.fromarray((atlas[:,:,3]>=128).astype('uint8')*255).filter(ImageFilter.MaxFilter(7)))>0
    atlas[:,:,3][~keep & (atlas[:,:,3]<=args.alpha_noise_limit)]=0
    assert np.array_equal(atlas[:,:,:3],generated[:,:,:3]) and np.array_equal(atlas[keep],generated[keep])
    output=study/f'{args.character}-{stem}-8-alpha.png'
    Image.fromarray(atlas).save(output,compress_level=9)
pack=root/'assets/packs'/args.character;idle=np.array(Image.open(pack/'sprites/idle.png').convert('RGBA'))
def measure(a):
    yy,xx=np.nonzero(a[:,:,3]>=128);assert len(xx)>10000
    bottom=int(yy.max())+1;foot=(yy>=bottom-max(8,(bottom-int(yy.min()))//12))
    return {'height':bottom-int(yy.min()),'bottom':bottom,'footX':float(xx[foot].mean()),'left':int(xx.min()),'right':int(xx.max())+1,'top':int(yy.min())}
ref=measure(idle);cells=[]
for cell in range(8):
    a=atlas[cell//4*512:(cell//4+1)*512,cell%4*384:(cell%4+1)*384]
    m=measure(a);assert m['left']>0 and m['right']<384 and m['top']>0 and m['bottom']<512
    assert max(int(a[y,x,3]) for x,y in [(0,0),(383,0),(0,511),(383,511)])==0
    if args.clean_background_alpha:assert max(a[0,:,3].max(),a[-1,:,3].max(),a[:,0,3].max(),a[:,-1,3].max())==0
    cells.append(m)
# Last pose is upright. Use one scale for the whole page to preserve knee
# compression rather than inflating the character during the landing.
scale=ref['height']/cells[-1]['height']
definitions=json.loads((pack/'motions.json').read_text(encoding='utf-8'))
actionid='hop' if args.kind=='landing' else ('hug' if args.character=='whale' else 'personal')
action=next(a for a in definitions if a['id']==actionid)
record=study/'registration.json'
before=json.loads(record.read_text(encoding='utf-8'))['before'] if record.exists() else json.loads(json.dumps(action))
name='hop-landing-20261117.png' if args.kind=='landing' else 'return-20261117.png'
page=next((i for i,p in enumerate(action['pages']) if isinstance(p,dict) and p['file']==name),len(action['pages']))
if page==len(action['pages']):action['pages'].append({'file':name,'columns':4,'rows':2})
previous=action['frameMap'][14];spec=action['pages'][previous['page']]
filename=spec if isinstance(spec,str) else spec['file'];cols=action['columns'] if isinstance(spec,str) else spec['columns'];rows=action['rows'] if isinstance(spec,str) else spec['rows']
image=np.array(Image.open(pack/'motions'/filename).convert('RGBA'));w=image.shape[1]//cols;h=image.shape[0]//rows;cell=previous['cell']
pre=measure(image[cell//cols*h:(cell//cols+1)*h,cell%cols*w:(cell%cols+1)*w]);f=action['registration']['frames'][14]
lift=max(0,min(ref['height']*.12,ref['bottom']-(f['dy']+pre['bottom']*f['scale'])))
lifts=[-lift*.75,-lift*.4,-lift*.12,0,0,0,0,0] if args.kind=='landing' else [0]*8
for i,(m,lift) in enumerate(zip(cells,lifts),15):
    action['frameMap'][i]={'page':page,'cell':i-15}
    action['registration']['frames'][i]={'scale':scale,'dx':ref['footX']-m['footX']*scale,'dy':ref['bottom']+lift-m['bottom']*scale}
action['timings']=[75]*15+([65,65,80,100,90,90,100,110,110] if args.kind=='landing' else [70,70,80,80,90,100,110,120,120])
action['revision']=f'{args.kind}-20261117'
# Include the entire generated cell in the overflow budget, conservatively.
over=action['registration'].setdefault('overflow',{})
for i in range(15,23):
    f=action['registration']['frames'][i]
    for key,value in [('left',-f['dx']),('top',-f['dy']),('right',f['dx']+384*scale-384),('bottom',f['dy']+512*scale-512)]:over[key]=max(over.get(key,0),math.ceil(max(0,value)))
used=sorted(set(frame['page'] for frame in action['frameMap']))
remap={old:new for new,old in enumerate(used)}
action['pages']=[action['pages'][i] for i in used]
action['frameMap']=[{'page':remap[f['page']],'cell':f['cell']} for f in action['frameMap']]
report={'character':args.character,'source':str(source),'generator':'built-in imagegen','sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'sourceSha256':hashlib.sha256(raw.read_bytes()).hexdigest(),'pixelsUnmodified':not args.clean_background_alpha,'rgbUnchanged':bool(np.array_equal(atlas[:,:,:3],generated[:,:,:3])),'backgroundAlphaCleanup':args.clean_background_alpha,'framesReplaced':list(range(16,24)),'cells':cells,'scale':scale,'lifts':lifts,'before':before,'after':action}
report['repairKind']=args.kind
report['alphaNoiseLimit']=args.alpha_noise_limit if args.clean_background_alpha else 0
report['voiceSha256']=hashlib.sha256((pack/'motions/audio'/action['voice']['file']).read_bytes()).hexdigest()
(study/'registration.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
if args.install:
    backup=study/'motions-before.json'
    if not backup.exists():shutil.copyfile(pack/'motions.json',backup)
    shutil.copyfile(output,pack/'motions'/name)
    (pack/'motions.json').write_text(json.dumps(definitions,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    active={a['file'] for a in definitions}
    active.update(p if isinstance(p,str) else p['file'] for a in definitions for p in a.get('pages',[]))
    ignore=pack/'motions/.npmignore'
    lines=ignore.read_text(encoding='utf-8').splitlines() if ignore.exists() else ['# Inactive originals retained locally; active pages only in npm.']
    lines=[line for line in lines if line not in active]
    lines.extend(p.name for p in sorted((pack/'motions').glob('*.png')) if p.name not in active and p.name not in lines)
    ignore.write_text('\n'.join(lines)+'\n',encoding='utf-8')
print(json.dumps({'scale':scale,'cells':cells,'installed':args.install},indent=2))
