"""Prepare the 20 remaining animations, preserving authored pixels and A voices."""
import argparse, hashlib, json, math, shutil
from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
STUDY=ROOT/'docs/animation-studies/remaining-actions-v2'
WORK=json.loads((STUDY/'work-order.json').read_text(encoding='utf-8'))
SIFT=cv2.SIFT_create(nfeatures=1800)
MATCH=cv2.BFMatcher(cv2.NORM_L2)
CACHE=json.loads((ROOT/'work/remaining-scale-analysis.json').read_text(encoding='utf-8')) if (ROOT/'work/remaining-scale-analysis.json').exists() else {'characters':{}}

def principal(a,count):
 _,labels,stats,_=cv2.connectedComponentsWithStats((a[:,:,3]>=128).astype('uint8'),8)
 ids=sorted(range(1,len(stats)),key=lambda i:stats[i,4],reverse=True)[:count]
 assert len(ids)==count
 ids.sort(key=lambda i:stats[i,1]+stats[i,3]/2)
 ordered=[]
 cols=1 if count==1 else 4
 for row in range(count//cols):ordered.extend(sorted(ids[row*cols:(row+1)*cols],key=lambda i:stats[i,0]))
 return labels,stats,ordered

def foot(labels,stats,i):
 x,y,w,h,area=map(int,stats[i]);mask=labels==i;mask[:y+h-max(8,h//12),:]=False
 ys,xs=np.nonzero(mask);return float(xs.mean()),y+h

def source_path(folder,metadata):
 p=Path(metadata['rawFile'])
 for candidate in [p,folder/p,folder.parent/p,folder/p.name]:
  if candidate.is_file():return candidate.resolve()
 raise FileNotFoundError(metadata['rawFile'])

def reference_features(a,bbox):
 x,y,w,h=bbox;mask=(a[:,:,3]>=128).astype('uint8')*255
 mask[:int(y+h*.28),:]=0
 # Central torso/skirt and shoes remain reliable while forearms move.
 yy,xx=np.indices(mask.shape);mask[((yy<y+h*.72)&((xx<x+w*.16)|(xx>x+w*.84)))]=0
 return SIFT.detectAndCompute(cv2.cvtColor(a[:,:,:3],cv2.COLOR_RGB2GRAY),mask)

def page_feature_scale(ch,action,page,path,a,kp,desc):
 cached=CACHE.get('characters',{}).get(ch,{}).get('actions',{}).get(action,[])
 if page<=len(cached):
  c=cached[page-1]
  if Path(c.get('rawFile','')).resolve()==path and c.get('status')=='reliable':
   return float(c['scale']),{'method':'cached foreground SIFT','reliableFrames':c['reliableFrames']}
 scales=[];inliers=[]
 for cell in range(8):
  crop=a[cell//4*512:(cell//4+1)*512,cell%4*384:(cell%4+1)*384]
  target,dd=SIFT.detectAndCompute(cv2.cvtColor(crop[:,:,:3],cv2.COLOR_RGB2GRAY),(crop[:,:,3]>=128).astype('uint8')*255)
  if dd is None or desc is None:continue
  pairs=MATCH.knnMatch(desc,dd,k=2);good=[m for pair in pairs if len(pair)==2 for m,n in [pair] if m.distance<.72*n.distance]
  if len(good)<8:continue
  src=np.float32([kp[m.queryIdx].pt for m in good]);dst=np.float32([target[m.trainIdx].pt for m in good])
  affine,ok=cv2.estimateAffinePartial2D(src,dst,method=cv2.RANSAC,ransacReprojThreshold=3,maxIters=4000,confidence=.995)
  if affine is None or ok is None:continue
  n=int(ok.sum());scale=math.hypot(float(affine[0,0]),float(affine[1,0]));extent=float(np.ptp(src[ok.ravel()>0],axis=0).max())
  if n>=8 and n/len(good)>=.35 and extent>=45 and .4<scale<1.5:scales.append(1/scale);inliers.append(n)
 assert len(scales)>=3,f'Unreliable scale matching: {ch}/{action}/page{page}'
 return float(np.median(scales)),{'method':'foreground SIFT','reliableFrames':len(scales),'minInliers':min(inliers)}

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--install',action='store_true');args=p.parse_args()
 library=[];checks=[];scale_checks=[]
 for char in WORK['characters']:
  ch=char['id'];pack=ROOT/'assets/packs'/ch;original=np.array(Image.open(pack/'sprites/idle.png').convert('RGBA'))
  labels,stats,ids=principal(original,1);bbox=list(map(int,stats[ids[0]][:4]));fx,fy=foot(labels,stats,ids[0])
  reference={'width':original.shape[1],'height':original.shape[0],'top':bbox[1],'bottom':fy,'footX':fx,'visibleHeight':bbox[3]}
  kp,desc=reference_features(original,bbox)
  entry={'id':ch,'name':char['name'],'reference':reference,'idle':f'../../../assets/packs/{ch}/sprites/idle.png','actions':[]}
  restfile=f'{ch}/rest-reference.png';shutil.copyfile(STUDY/ch/'reference-idle.png',STUDY/restfile)
  for template in WORK['actions']:
   action=char['personalId'] if template['id']=='personal' else template['id'];name=char['personalName'] if template['id']=='personal' else template['name'];folder=STUDY/ch/action
   page_data=[];feature_scales=[];pages=[]
   for page in range(1,4):
    metadata=json.loads((folder/f'raw-page-{page}.json').read_text(encoding='utf-8'));path=source_path(folder,metadata)
    im=Image.open(path);assert im.mode=='RGBA' and im.size==(1536,1024),str(path)
    a=np.array(im);lab,st,ordered=principal(a,8)
    heights=[int(st[i,3]) for i in ordered];assert min(heights)>220 and max(heights)<512,f'Invalid matte: {path}'
    keep=cv2.dilate((a[:,:,3]>=128).astype('uint8'),np.ones((7,7),dtype='uint8'))!=0
    clean=a.copy();clean[:,:,3][~keep]=0
    assert np.array_equal(clean[:,:,:3],a[:,:,:3]) and np.array_equal(clean[keep],a[keep])
    assert np.array_equal(clean[:,:,3]>=128,a[:,:,3]>=128)
    fs,analysis=page_feature_scale(ch,action,page,path,a,kp,desc);feature_scales.append(fs)
    cells=[]
    for n,i in enumerate(ordered):
     col,row=n%4,n//4;x,y,w,h,_=map(int,st[i]);assert x>=col*384 and x+w<=(col+1)*384 and y>=row*512 and y+h<=(row+1)*512,f'Clipped source: {path}/{n}'
     xfoot,yfoot=foot(lab,st,i);cells.append({'footX':xfoot-col*384,'footY':yfoot-row*512,'bbox':[x-col*384,y-row*512,w,h]})
    output=folder/f'{action}-24-alpha-{page}.png'
    if not output.exists() or not np.array_equal(np.asarray(Image.open(output)),clean):Image.fromarray(clean).save(output,compress_level=9)
    assert np.array_equal(np.asarray(Image.open(output)),clean)
    pages.append({'file':str(output.relative_to(STUDY)).replace('\\','/'),'columns':4,'rows':2,'size':{'w':1536,'h':1024}})
    page_data.append(cells);checks.append({'character':ch,'action':action,'page':page,'rawFile':str(path.relative_to(STUDY)).replace('\\','/'),'file':str(output.relative_to(STUDY)).replace('\\','/'),'rgbUnchanged':True,'foregroundUnchanged':True,'backgroundAlpha':0,'sha256':hashlib.sha256(output.read_bytes()).hexdigest()})
    scale_checks.append({'character':ch,'action':action,'page':page,'featureScale':fs,**analysis})
   # Anchor neutral scale to the original height; feature ratios correct only
   # page-to-page size drift, rather than letting a raised hand shrink the body.
   neutral=page_data[0][0];base=reference['visibleHeight']/neutral['bbox'][3]
   scales=[base*s/feature_scales[0] for s in feature_scales]
   frames=[];frame_map=[];raw_lifts=[]
   for n in range(24):
    page,cell=n//8,n%8;d=page_data[page][cell]
    ground=(page_data[0][0]['footY']*scales[0]*(1-page/2)+page_data[2][-1]['footY']*scales[2]*page/2)
    raw_lifts.append(d['footY']*scales[page]-ground)
   amplitude=min(reference['height']*.12,max(10,-min(raw_lifts))) if template.get('moving') else 0
   selected=list(range(24));aliases={}
   if ch=='sakura':
    if action=='stretch':aliases={9:8}
    if action=='look':aliases=dict(zip(range(17,25),[19,20,21,18,17,22,23,24]))
    if action=='yawn':aliases={9:11,10:11,16:15}
    if action=='personal':aliases={16:15}
    if action=='hop':aliases={n:16 for n in range(17,23)}
   if ch=='stella':
    if action=='yawn':aliases={9:11,10:11,16:15}
    if action=='hop':aliases={n:16 for n in range(17,23)}
   if ch=='yuzu':
    if action=='yawn':aliases={9:10,17:18}
    if action=='hop':aliases={21:14,22:15}
   if ch=='whale':
    if action=='look':aliases=dict(zip(range(17,25),[17,18,21,22,23,23,23,24]))
    if action=='stretch':aliases={9:8,10:8}
    if action=='yawn':aliases={9:11,10:11,16:15}
    if action=='hug':aliases=dict(zip(range(17,24),[8,7,6,5,4,3,2]))
    if action=='hop':aliases={17:16,18:4,19:3,20:2,21:1,22:1}
   for target,source in aliases.items():selected[target-1]=source-1
   for n,source in enumerate(selected):
    page,cell=source//8,source%8;d=page_data[page][cell];scale=scales[page]
    lift=-amplitude*math.sin(math.pi*(n-5)/15) if template.get('moving') and 5<n<20 else 0
    frames.append({'scale':scale,'dx':fx-d['footX']*scale,'dy':fy+lift-d['footY']*scale})
    frame_map.append({'page':page,'cell':cell})
   # Exact original portrait at start/end avoids an AI-redrawn idle swap.
   frame_map[0]={'page':3,'cell':0};frame_map[23]={'page':3,'cell':0};frames[0]={'scale':1,'dx':0,'dy':0};frames[23]={'scale':1,'dx':0,'dy':0}
   if template.get('moving'):frame_map[22]={'page':0,'cell':0};frames[22]={'scale':scales[0],'dx':fx-page_data[0][0]['footX']*scales[0],'dy':fy-page_data[0][0]['footY']*scales[0]}
   pages.append({'file':restfile,'columns':1,'rows':1,'size':{'w':reference['width'],'h':reference['height']}})
   left=top=right=bottom=0
   for n,f in enumerate(frames):
    mapped=frame_map[n]
    b=bbox if mapped['page']==3 else page_data[mapped['page']][mapped['cell']]['bbox']
    x,y,w,h=b;x0=f['dx']+x*f['scale'];y0=f['dy']+y*f['scale'];x1=x0+w*f['scale'];y1=y0+h*f['scale']
    left=max(left,-x0+4);top=max(top,-y0+4);right=max(right,x1-reference['width']+4);bottom=max(bottom,y1-reference['height']+4)
   overflow={k:max(0,math.ceil(v)) for k,v in [('top',top),('left',left),('right',right),('bottom',bottom)]}
   assert overflow['top']<=256 and overflow['bottom']<=256 and overflow['left']<=192 and overflow['right']<=192
   # Keep rejected/unused source pages in the study, not in the active package.
   used=sorted(set(frame['page'] for frame in frame_map));remap={old:new for new,old in enumerate(used)}
   pages=[pages[i] for i in used];frame_map=[{'page':remap[f['page']],'cell':f['cell']} for f in frame_map]
   model={'id':action,'name':name,'file':pages[0]['file'],'columns':4,'rows':2,'frames':24,'timings':[75]*24,'pages':pages,'frameMap':frame_map,
    'registration':{'reference':{k:reference[k] for k in ['width','height']},'frames':frames,'overflow':overflow},
    'calibration':{'neutralScale':base,'relativePageScales':[s/feature_scales[0] for s in feature_scales],'hopAmplitude':amplitude,'selectedSourceFrames':[i+1 for i in selected],'curatedTransitions':True}}
   entry['actions'].append(model)
   print(f'{ch}/{action}: 24 frames, page scales={scales}, overflow={overflow}, hop={amplitude:.1f}',flush=True)
  library.append(entry)
 (STUDY/'library.json').write_text(json.dumps(library,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 (STUDY/'asset-check.json').write_text(json.dumps({'actions':20,'frames':480,'sheets':60,'checks':checks,'scales':scale_checks},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 if args.install:
  backup=ROOT/'work/remaining-actions-before-20261110'
  for ch in library:
   pack=ROOT/'assets/packs'/ch['id'];folder=backup/ch['id'];folder.mkdir(parents=True,exist_ok=True)
   if not (folder/'motions.json').exists():shutil.copyfile(pack/'motions.json',folder/'motions.json')
   definitions=json.loads((pack/'motions.json').read_text(encoding='utf-8'))
   for action in ch['actions']:
    old=next(a for a in definitions if a['id']==action['id']);voice=old.get('voice');pages=[]
    for p in action['pages']:
     src=STUDY/p['file'];name=src.name;shutil.copyfile(src,pack/'motions'/name);pages.append({'file':name,'columns':p['columns'],'rows':p['rows']})
    old.update({k:action[k] for k in ['columns','rows','frames','timings','frameMap','registration']});old['file']=pages[0]['file'];old['pages']=pages;old.pop('rowRanges',None);assert old.get('voice')==voice
   (pack/'motions.json').write_text(json.dumps(definitions,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  print('Installed 20 rebuilt actions; waves, old assets and A voices retained.',flush=True)

if __name__=='__main__':main()
