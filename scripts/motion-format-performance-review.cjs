async page => {
 const origin=page.url().split('/').slice(0,3).join('/'),results=[];
 await page.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:'whale',motionVoiceEnabled:false}});
 for(let sample=0;sample<3;sample++)for(const format of ['png','webp']){
  const context=await page.context().browser().newContext(),p=await context.newPage();
  try{
   await p.addInitScript(()=>{window.__frames=[];const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(...args){const r=draw.apply(this,args);if(this.canvas.classList.contains('dmp-motion-canvas'))window.__frames.push({frame:Number(this.canvas.dataset.motionFrame),at:performance.now()});return r}});
   await p.route('**/dsh-moonpet/asset/motion?**',async route=>{
    const url=route.request().url(),pack=decodeURIComponent(url.match(/[?&]pack=([^&]+)/)[1]),file=decodeURIComponent(url.match(/[?&]file=([^&]+)/)[1]);
    const selected=format==='webp'&&file!=='rest-reference.png'?'webp':'png';
    const target=`${origin}/probe/${selected}/${pack}/${file.replace(/\.(png|webp)$/,'.'+selected)}`;
    const response=await p.request.get(target);await route.fulfill({response});
   });
   await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
   const cdp=await context.newCDPSession(p);await cdp.send('Performance.enable');
   const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   for(const cache of ['cold','warm']){
    await p.locator('.dmp-gear').evaluate(e=>e.click());await p.locator('[data-act="motion-choice"]').selectOption('wave');
    const before=await metrics();
    await p.evaluate(()=>{window.__frames=[];window.__started=performance.now();document.querySelector('[data-act="motion-preview"]').click()});
    await p.waitForFunction(()=>window.__frames.some(f=>f.frame===23),null,{timeout:12000});const after=await metrics();
    const record=await p.evaluate(()=>({firstDrawMs:window.__frames[0].at-window.__started,frames:new Set(window.__frames.map(f=>f.frame)).size}));
    results.push({sample,format,cache,...record,taskMs:(after.TaskDuration-before.TaskDuration)*1000,heapBytes:after.JSHeapUsedSize});
    await p.waitForFunction(()=>!document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'));
   }
  }finally{await context.close()}
 }
 const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)],summary=[];
 for(const format of ['png','webp'])for(const cache of ['cold','warm']){const rows=results.filter(r=>r.format===format&&r.cache===cache);summary.push({format,cache,firstDrawMedianMs:median(rows.map(r=>r.firstDrawMs)),taskMedianMs:median(rows.map(r=>r.taskMs)),heapMedianBytes:median(rows.map(r=>r.heapBytes)),allFrames:rows.every(r=>r.frames===24)})}
 return {summary,results,scope:'Three samples per format, fresh contexts then repeated playback; routed responses for both formats, voice off, not full renderer RSS'};
}
