"""Render diagnostic contact sheets; authored source PNGs are not modified."""
import json,math
from pathlib import Path
from PIL import Image,ImageDraw
root=Path(__file__).resolve().parents[1]/'docs/animation-studies/remaining-actions-v2'
library=json.loads((root/'library.json').read_text(encoding='utf-8'))
for ch in library:
 for action in ch['actions']:
  over=action['registration']['overflow'];left=over['left']+8;top=over['top']+8
  width=384+over['left']+over['right']+16;height=512+over['top']+over['bottom']+16
  tw=160;th=math.ceil(height*tw/width);grid=Image.new('RGB',(6*tw,4*(th+20)),(7,18,27));draw=ImageDraw.Draw(grid)
  pages=[Image.open(root/p['file']).convert('RGBA') for p in action['pages']]
  for f in range(24):
   mapping=action['frameMap'][f];meta=action['pages'][mapping['page']];source=pages[mapping['page']];cols=meta['columns'];rows=meta['rows'];cell=mapping['cell'];w=source.width//cols;h=source.height//rows
   tile=source.crop((cell%cols*w,cell//cols*h,cell%cols*w+w,cell//cols*h+h));p=action['registration']['frames'][f];tile=tile.resize((round(w*p['scale']),round(h*p['scale'])),Image.Resampling.LANCZOS)
   canvas=Image.new('RGBA',(width,height));canvas.alpha_composite(tile,(round(p['dx']+left),round(p['dy']+top)))
   back=Image.new('RGBA',(width,height),(7,18,27,255));back.alpha_composite(canvas);small=back.convert('RGB').resize((tw,th),Image.Resampling.LANCZOS)
   x=f%6*tw;y=f//6*(th+20);grid.paste(small,(x,y+20));draw.text((x+5,y+3),str(f+1),fill=(190,205,215))
  output=root/ch['id']/action['id']/'contact.png';grid.save(output)
  print(output,flush=True)
