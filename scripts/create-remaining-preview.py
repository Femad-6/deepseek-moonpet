"""Build an offline, lazy-loading preview for the 20 curated animations."""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];STUDY=ROOT/'docs/animation-studies/remaining-actions-v2'
library=json.loads((STUDY/'library.json').read_text(encoding='utf-8'))
source=(ROOT/'lib/client.js').read_text(encoding='utf-8');start=source.index('  function motionFrameGeometry(');end=source.index('  // ── motion rendering',start)
geometry=source[start:end]
template=r'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">
<title>MoonPet · 其余动作重制</title><style>
*{box-sizing:border-box}body{margin:0;background:#eef3f7;color:#243849;font:15px/1.65 system-ui,'Microsoft YaHei',sans-serif}main{max-width:1500px;margin:24px auto;padding:0 20px}h1{font-size:26px;margin:0}p{margin:6px 0 16px}.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.card{background:white;border:1px solid #dbe5ed;border-radius:16px;overflow:hidden}h2{font-size:18px;margin:14px 12px 2px}.caption{font-size:12px;color:#627789;margin:0 12px 8px}canvas{display:block;width:100%;height:auto;background:#07121b}.controls{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:16px 0}button,select{font:inherit;border:1px solid #bdcfdc;border-radius:8px;padding:7px 13px;background:white;color:inherit;cursor:pointer}input[type=range]{width:260px;accent-color:#337ca9}.note{font-size:13px;color:#607484}.light canvas{background:white}@media(max-width:850px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:480px){.cards{grid-template-columns:1fr}}
</style><main><h1>四位角色 · 其余五类动作重制</h1><p>选择动作，可同时比较四位角色。起止帧使用原立牌；轻跳保留连续离地位移，抬手和腾空区域留有额外画布。</p>
<div class="controls"><label>动作 <select id="action"><option value="0">左右张望</option><option value="1">伸懒腰</option><option value="2">打哈欠</option><option value="3">轻轻蹦跳</option><option value="4">各自专属动作</option></select></label><button id="toggle" disabled>暂停</button><button id="restart" disabled>重播切换</button><label>速度 <select id="speed"><option value="1">正常</option><option value="0.5">慢放0.5倍</option></select></label><label><input id="light" type="checkbox">浅色背景</label><label><input id="guides" type="checkbox" checked>脚底基准线</label></div>
<div class="cards" id="cards"></div><div class="controls"><label>逐帧 <input id="frame" type="range" min="0" max="23" value="0"></label><span id="status" role="status">加载素材…</span></div>
<p class="note">每组为24帧播放序列；少数不合格源帧已跳过或用邻近合格姿态替换，并非24张都独立采用。轻跳的生成屈膝与腾空姿态结合连续轨迹，避免页界跳位。视频不自动混播四路语音；插件中继续使用A版语音。</p>
<p class="note"><a href="generation-prompts.md">完整生成提示词</a> · <a href="asset-check.json">透明与尺度检查</a> · <a href="library.json">选帧与定位数据</a> · <a href="../character-waves-v2/index.html">三位招手预览</a></p></main><script>
const library=__DATA__;
__GEOMETRY__
const cache=new Map(),canvases=[];let selection=0,ready=false,running=!matchMedia('(prefers-reduced-motion: reduce)').matches,elapsed=0,last=0,manual=null,revision=0,recording=false;
const margins={top:16,left:16,right:16,bottom:16};for(const ch of library)for(const a of ch.actions)for(const k of Object.keys(margins))margins[k]=Math.max(margins[k],(a.registration.overflow?.[k]||0)+16);
const width=384+margins.left+margins.right,height=512+margins.top+margins.bottom;
function loadImage(file){if(!cache.has(file)){const image=new Image();image.src=file;cache.set(file,{image,promise:image.decode().then(()=>image)})}return cache.get(file).promise}
for(const ch of library){const card=document.createElement('section');card.className='card';const h=document.createElement('h2');h.textContent=ch.name;card.append(h);const p=document.createElement('p');p.className='caption';p.id='caption-'+ch.id;card.append(p);const canvas=document.createElement('canvas');canvas.id='player-'+ch.id;canvas.width=width;canvas.height=height;card.append(canvas);canvases.push(canvas);document.querySelector('#cards').append(card)}
async function chooseAction(index){const token=++revision;ready=false;selection=Number(index);elapsed=0;last=0;manual=null;document.querySelector('#status').textContent='加载动作…';document.querySelector('#action').value=String(selection);const files=new Set();
 for(let i=0;i<library.length;i++){const ch=library[i],a=ch.actions[selection];document.querySelector('#caption-'+ch.id).textContent=a.name+' · 24帧';files.add(ch.idle);for(const p of a.pages)files.add(p.file);canvases[i].getContext('2d').clearRect(0,0,width,height)}
 try{await Promise.all([...files].map(loadImage));if(token!==revision)return;ready=true;document.querySelector('#toggle').disabled=false;document.querySelector('#restart').disabled=false;paint();if(!recording)for(const key of cache.keys())if(cache.size>24&&!files.has(key))cache.delete(key)}catch(e){if(token===revision)document.querySelector('#status').textContent='素材加载失败：'+e.message}}
function paint(){if(!ready)return;const phase=elapsed%3900,active=manual!==null||phase>=700&&phase<3200;const t=manual!==null?manual*75:Math.max(0,phase-700),frame=Math.min(23,Math.floor(t/75));
 library.forEach((ch,i)=>{const ctx=canvases[i].getContext('2d');ctx.clearRect(0,0,width,height);const a=ch.actions[selection];if(!active)ctx.drawImage(cache.get(ch.idle).image,margins.left,margins.top,384,512);else{const g=motionFrameGeometry(a,frame,384,512);const image=cache.get(a.pages[g.page].file).image;ctx.drawImage(image,g.sx,g.sy,g.sw,g.sh,g.dx+margins.left,g.dy+margins.top,g.dw,g.dh)}if(document.querySelector('#guides').checked){ctx.save();ctx.setLineDash([5,5]);ctx.strokeStyle='#7a91a255';ctx.beginPath();ctx.moveTo(0,margins.top+ch.reference.bottom);ctx.lineTo(width,margins.top+ch.reference.bottom);ctx.stroke();ctx.restore()}});
 document.querySelector('#status').textContent=active?'第 '+(frame+1)+' /24帧':'原始待机姿态';if(manual===null)document.querySelector('#frame').value=frame;document.querySelector('#toggle').textContent=running?'暂停':'播放'}
function tick(now){if(running&&ready&&!document.hidden){if(last)elapsed+=Math.min(100,now-last)*Number(document.querySelector('#speed').value);paint()}last=now;requestAnimationFrame(tick)}
document.querySelector('#action').onchange=e=>chooseAction(e.target.value);document.querySelector('#toggle').onclick=()=>{running=!running;manual=null;last=0;paint()};document.querySelector('#restart').onclick=()=>{elapsed=0;last=0;manual=null;running=true;paint()};document.querySelector('#frame').oninput=e=>{running=false;manual=Number(e.target.value);paint()};document.querySelector('#light').onchange=e=>document.body.classList.toggle('light',e.target.checked);document.querySelector('#guides').onchange=paint;chooseAction(0);requestAnimationFrame(tick);
</script></html>'''
(STUDY/'index.html').write_text(template.replace('__DATA__',json.dumps(library,ensure_ascii=False,separators=(',',':'))).replace('__GEOMETRY__',geometry),encoding='utf-8')
prompts=['# 四位角色其余动作重制提示词\n\n工具：内置imagegen。脚本仅按已授权方式处理Alpha和播放定位；未调用远程语音服务。\n']
for ch in library:
 for a in ch['actions']:
  for n in range(1,4):
   meta=json.loads((STUDY/ch['id']/a['id']/f'raw-page-{n}.json').read_text(encoding='utf-8'))
   prompts.append(f'## {ch["name"]} · {a["name"]} · 第{n}页\n\n'+meta['prompt']+'\n')
(STUDY/'generation-prompts.md').write_text('\n'.join(prompts),encoding='utf-8')
print('Created offline lazy-loading preview and full prompt set.')
