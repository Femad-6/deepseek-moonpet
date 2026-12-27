"""Validate one generated 4x2 page and make an alpha-clean reference copy."""
import argparse,json
from pathlib import Path
import cv2,numpy as np
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('output',type=Path);p.add_argument('--single',action='store_true');a=p.parse_args()
im=Image.open(a.source).convert('RGBA');pixels=np.array(im)
if not a.single:assert im.size==(1536,1024),f'Wrong atlas size: {im.size}'
core=(pixels[:,:,3]>=128).astype('uint8');_,labels,stats,_=cv2.connectedComponentsWithStats(core,8)
count=1 if a.single else 8;ids=sorted(range(1,len(stats)),key=lambda i:stats[i,4],reverse=True)[:count]
assert len(ids)==count and all(stats[i,3]>220 and stats[i,3]<=(im.height if a.single else 508) for i in ids),'Unreliable matte / not eight complete figures'
if not a.single:
 ids.sort(key=lambda i:stats[i,1]+stats[i,3]/2);ordered=[]
 for row in range(2):ordered.extend(sorted(ids[row*4:(row+1)*4],key=lambda i:stats[i,0]))
 for n,i in enumerate(ordered):
  x,y,w,h,_=map(int,stats[i]);row,col=n//4,n%4
  assert x>col*384 and x+w<(col+1)*384 and y>row*512 and y+h<(row+1)*512,'Clipped main silhouette'
keep=cv2.dilate(core,np.ones((7,7),dtype='uint8'))!=0
pixels[:,:,3][~keep]=0;pixels[:,:,:3][pixels[:,:,3]==0]=0
a.output.parent.mkdir(parents=True,exist_ok=True);Image.fromarray(pixels).save(a.output)
print(json.dumps({'reference':str(a.output),'size':list(im.size),'figures':count,'heights':[int(stats[i,3]) for i in ids]},ensure_ascii=False))
