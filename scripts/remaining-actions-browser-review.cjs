async page => {
 const origin=page.url().split('/').slice(0,3).join('/'),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__remainingFrames={};window.__remainingAudio=[];
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
   const value=draw.call(this,image,...args);const c=this.canvas;
   if(c.classList.contains('dmp-motion-canvas')){
    const id=c.dataset.motionAction,f=c.dataset.motionFrame,key=id+':'+f;
    if(!window.__remainingFrames[key])window.__remainingFrames[key]={id,frame:Number(f),maxAlpha:Math.max(...[[1,1],[c.width-2,1],[1,c.height-2],[c.width-2,c.height-2]].map(([x,y])=>this.getImageData(x,y,1,1).data[3]))};
   }return value;
  };
  const NativeAudio=window.Audio;
  window.Audio=function(src){const audio=new NativeAudio(src),record={audio,played:false,duration:0};window.__remainingAudio.push(record);audio.addEventListener('playing',()=>{record.played=true;record.duration=audio.duration});return audio};window.Audio.prototype=NativeAudio.prototype;
 });
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');const checked=[];
 for(const id of ['whale','sakura','stella','yuzu']){
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  const resources=page.locator('details').filter({has:page.locator('summary').filter({hasText:'字幕与资源'})});if(!await resources.evaluate(e=>e.open))await resources.locator('summary').click();
  await page.locator('[data-act="sprite-pack"]').selectOption(id);await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  const boot=await(await page.request.get(origin+'/dsh-moonpet/api/bootstrap')).json();
  const names=['look','stretch','yawn','hop',id==='whale'?'hug':'personal'];
  for(const action of names){
   if(!await page.locator('.dmp-panel').evaluate(p=>p.classList.contains('dmp-panel-open'))){await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true})}
   await page.locator('[data-act="motion-choice"]').selectOption(action);
   await page.evaluate(()=>{window.__remainingFrames={};window.__remainingAudio=[]});
   await page.locator('[data-act="motion-preview"]').click();
   await page.waitForFunction(action=>Object.values(window.__remainingFrames).filter(f=>f.id===action).length===24,action);
   const report=await page.evaluate(action=>{const frames=Object.values(window.__remainingFrames).filter(f=>f.id===action);return {frames:frames.length,maxBackgroundAlpha:Math.max(...frames.map(f=>f.maxAlpha)),voicePlayed:window.__remainingAudio.some(r=>r.played&&r.duration>1)}},action);
   if(report.maxBackgroundAlpha!==0||!report.voicePlayed)throw Error('Playback failed '+id+'/'+action+':'+JSON.stringify(report));
   const meta=boot.pet.motions.find(a=>a.id===action);if(!meta.frameMap||meta.frames!==24)throw Error('Mapped timeline missing');
   checked.push({id,action,...report});
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {actions:checked.length,frames:checked.reduce((s,r)=>s+r.frames,0),checked,pageErrors:errors};
}
