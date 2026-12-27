"""Create an offline before/after player. No raster assets are edited."""
from pathlib import Path
import json
import argparse, os
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--character',choices=['whale','sakura','stella','yuzu'],default='whale');parser.add_argument('--kind',choices=['landing','return'],default='landing');args=parser.parse_args()
study=root/'docs/animation-studies'/(f'return-repair-20261117/{args.character}' if args.kind=='return' else ('landing-repair-20261117' if args.character=='whale' else f'cast-landing-repair-20261117/{args.character}'))
title={'whale':'鲸蓝','sakura':'樱铃','stella':'星璃','yuzu':'森柚'}[args.character]
report=json.loads((study/'registration.json').read_text(encoding='utf-8'))
template='''<!doctype html><meta charset="utf-8"><title>鲸蓝 · 落地姿态修补</title>
<style>body{background:#101e2c;color:#e2eaf4;font:16px system-ui;margin:32px}h1{font-size:24px}.pair{display:flex;gap:20px;flex-wrap:wrap}figure{margin:0}canvas{width:384px;max-width:44vw;background:repeating-conic-gradient(#1b2d3d 0 25%,#23394a 0 50%) 0/24px 24px;border-radius:12px}button,input{margin:16px 8px 0 0}p{max-width:850px;line-height:1.6}.light canvas{background:repeating-conic-gradient(#eef4fa 0 25%,#dce5ee 0 50%) 0/24px 24px}</style>
<h1>鲸蓝轻跳 · 落地姿态修补</h1><p>左：原回退姿态；右：补入 8 个下降、缓冲、站稳姿态。第 24 帧回原立牌。滑块可逐帧比较，未重画其他动作。</p>
<button id="play">播放 / 暂停</button><button id="voice" disabled>带语音预览</button><button id="light">切换背景</button><input id="frame" type="range" min="0" max="23" value="0"><output id="label"></output><p id="voice-status" role="status"></p>
<div class="pair"><figure><figcaption>修改前</figcaption><canvas width="512" height="640"></canvas></figure><figure><figcaption>修改后</figcaption><canvas width="512" height="640"></canvas></figure></div>
<script>const models=MODELS, canvases=[...document.querySelectorAll('canvas')], images=[],slider=document.querySelector('#frame');let frame=0,playing=true,timer;
const assetBase='../../../assets/packs/whale/motions/', voice=models[1].voice;
const voiceButton=document.querySelector('#voice'),voiceStatus=document.querySelector('#voice-status');
const audio=voice?.file?new Audio(assetBase+'audio/'+encodeURIComponent(voice.file)):null;
let ready=false,voiceRun=0;
function stopVoice(){voiceRun++;if(audio){audio.pause();audio.currentTime=0}voiceStatus.textContent=''}
async function setup(){try{for(const a of models){const pages=a.pages||[a];images.push(await Promise.all(pages.map(p=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=assetBase+(typeof p==='string'?p:p.file)}))))}ready=true;voiceButton.disabled=!audio;draw()}catch{voiceStatus.textContent='动作图集加载失败'}}
function draw(){clearTimeout(timer);models.forEach((a,i)=>{const map=a.frameMap[frame],p=a.pages[map.page],cols=typeof p==='string'?a.columns:p.columns,rows=typeof p==='string'?a.rows:p.rows,img=images[i][map.page],w=img.width/cols,h=img.height/rows,r=a.registration.frames[frame],ctx=canvases[i].getContext('2d');ctx.clearRect(0,0,512,640);ctx.drawImage(img,map.cell%cols*w,Math.floor(map.cell/cols)*h,w,h,r.dx+64,r.dy+64,w*r.scale,h*r.scale);ctx.strokeStyle='#ccab6655';ctx.beginPath();ctx.moveTo(0,576);ctx.lineTo(512,576);ctx.stroke();});slider.value=frame;document.querySelector('#label').value='帧 '+(frame+1)+' / 24';if(playing)timer=setTimeout(()=>{frame=(frame+1)%24;draw()},models[1].timings[frame]);}
slider.oninput=()=>{if(!ready)return;stopVoice();playing=false;frame=Number(slider.value);draw()};
document.querySelector('#play').onclick=()=>{if(!ready)return;stopVoice();playing=!playing;draw()};
voiceButton.onclick=async()=>{
  stopVoice();const run=voiceRun;
  playing=true;frame=0;draw();
  try{await audio.play();if(run===voiceRun)voiceStatus.textContent=voice.text||'正在播放动作语音'}
  catch{if(run===voiceRun)voiceStatus.textContent='语音播放失败，请检查音频文件或浏览器设置'}
};
document.querySelector('#light').onclick=()=>document.body.classList.toggle('light');setup();</script>'''
assetbase=os.path.relpath(root/'assets/packs'/args.character/'motions',study).replace('\\','/')+'/'
template=template.replace('鲸蓝',title).replace('../../../assets/packs/whale/motions/',assetbase)
if args.kind=='return':template=template.replace('轻跳','专属动作').replace('落地姿态修补','收手衔接修补').replace('下降、缓冲、站稳','收手、表情恢复').replace('原回退姿态','原收手姿态')
(study/'index.html').write_text(template.replace('MODELS',json.dumps([report['before'],report['after']],ensure_ascii=False)),encoding='utf-8')
print(study/'index.html')
