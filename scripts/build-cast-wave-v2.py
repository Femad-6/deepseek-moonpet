"""Prepare the three approved-scope greeting animations; no other motions change."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
STUDY = ROOT/'docs/animation-studies/character-waves-v2'


def components(a, count):
    _, labels, stats, _ = cv2.connectedComponentsWithStats((a[:, :, 3] >= 128).astype('uint8'), 8)
    ids = sorted(range(1, len(stats)), key=lambda i:stats[i, 4], reverse=True)[:count]
    assert len(ids) == count
    return labels, stats, ids


def foot_x(labels, stats, component):
    x, y, w, h, area = map(int, stats[component])
    mask = labels == component
    mask[:y+h-max(8, h//12), :] = False
    return float(np.nonzero(mask)[1].mean())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--install', action='store_true')
    args = parser.parse_args()
    sources = json.loads((STUDY/'selected-sources.json').read_text(encoding='utf-8'))
    library, checks = [], []
    for character, name in [('sakura','樱铃'),('stella','星璃'),('yuzu','森柚')]:
        pack = ROOT/'assets/packs'/character
        original = np.array(Image.open(pack/'sprites/idle.png'))
        labels, stats, ids = components(original, 1)
        x, y, w, h, area = map(int, stats[ids[0]])
        reference = {'width':original.shape[1],'height':original.shape[0],
            'top':y,'bottom':y+h,'footX':foot_x(labels,stats,ids[0]),'visibleHeight':h}
        frames, pages, ratios = [], [], []
        for page in range(1,4):
            source = next(s for s in sources if s['character']==character and s['page']==page)
            path = STUDY/character/source['rawFile']
            image = Image.open(path)
            assert image.mode=='RGBA' and image.size==(1536,1024), f'Unexpected canvas: {path}'
            a = np.array(image)
            labels, stats, ids = components(a, 8)
            ids.sort(key=lambda i:stats[i,1]+stats[i,3]/2)
            ordered=[]
            for row in range(2):ordered.extend(sorted(ids[row*4:(row+1)*4],key=lambda i:stats[i,0]))
            heights=[int(stats[i,3]) for i in ordered]
            assert min(heights)>300 and max(heights)<512, f'Bad foreground matte: {path}'
            scale=reference['visibleHeight']/float(np.median(heights))
            keep=cv2.dilate((a[:,:,3]>=128).astype('uint8'),np.ones((7,7),dtype='uint8'))!=0
            clean=a.copy();clean[:,:,3][~keep]=0
            assert np.array_equal(clean[:,:,:3],a[:,:,:3])
            assert np.array_equal(clean[keep],a[keep])
            assert np.array_equal(clean[:,:,3]>=128,a[:,:,3]>=128)
            for index, component in enumerate(ordered):
                col,row=index%4,index//4
                bx,by,bw,bh,area=map(int,stats[component])
                assert bx>=col*384 and bx+bw<=(col+1)*384 and by>=row*512 and by+bh<=(row+1)*512, f'Clipped frame: {path}/{index}'
                cell=clean[row*512:(row+1)*512,col*384:(col+1)*384,3]
                assert not any(np.any(edge) for edge in [cell[0],cell[-1],cell[:,0],cell[:,-1]]), f'Nonempty frame border: {path}/{index}'
                sx=foot_x(labels,stats,component)-col*384
                sy=by+bh-row*512
                frames.append({'scale':scale,'dx':reference['footX']-sx*scale,'dy':reference['bottom']-sy*scale})
                ratios.append(bh*scale/reference['visibleHeight'])
            target=STUDY/character/f'wave-24-alpha-{page}.png'
            Image.fromarray(clean).save(target,compress_level=9)
            assert np.array_equal(np.asarray(Image.open(target)),clean)
            pages.append({'file':f'{character}/{target.name}','size':{'w':1536,'h':1024}})
            checks.append({'character':character,'page':page,'source':source['rawFile'],'output':target.name,
                'clearedPixels':int(np.sum((a[:,:,3]>0)&~keep)),'backgroundAlpha':0,'rgbUnchanged':True,
                'foregroundUnchanged':True,'frameBordersTransparent':True,'sha256':hashlib.sha256(target.read_bytes()).hexdigest()})
        assert min(ratios)>.99 and max(ratios)<1.01
        action={'id':'wave','name':'招手重制','columns':4,'rows':2,'frames':24,'timings':[75]*24,
            'pages':pages,'registration':{'reference':{k:reference[k] for k in ['width','height']},'frames':frames}}
        library.append({'id':character,'name':name,'idle':f'../../../assets/packs/{character}/sprites/idle.png',
            'reference':reference,'heightRatio':[min(ratios),max(ratios)],'action':action})
        print(f'{name}: 24 frames, height {min(ratios)*100:.3f}%..{max(ratios)*100:.3f}%, RGB/pose unchanged during alpha cleanup',flush=True)
    # All source sheets pass before changing any installed manifest.
    (STUDY/'library.json').write_text(json.dumps(library,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    (STUDY/'asset-check.json').write_text(json.dumps({'frames':72,'sheets':9,'checks':checks},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    if args.install:
        backup=ROOT/'work/cast-wave-before-20261110'
        for character in library:
            pack=ROOT/'assets/packs'/character['id'];folder=backup/character['id'];folder.mkdir(parents=True,exist_ok=True)
            if not (folder/'motions.json').exists():shutil.copyfile(pack/'motions.json',folder/'motions.json')
            definitions=json.loads((pack/'motions.json').read_text(encoding='utf-8'))
            wave=next(a for a in definitions if a['id']=='wave');old_voice=wave.get('voice')
            action=character['action'];files=[]
            for page in action['pages']:
                source=STUDY/page['file'];name=source.name;shutil.copyfile(source,pack/'motions'/name);files.append(name)
            wave.update({k:action[k] for k in ['columns','rows','frames','timings','registration']})
            wave['file']=files[0];wave['pages']=files
            assert wave.get('voice')==old_voice
            (pack/'motions.json').write_text(json.dumps(definitions,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print('Installed only the three wave mappings; old sprites and A voices retained.',flush=True)


if __name__=='__main__':main()
