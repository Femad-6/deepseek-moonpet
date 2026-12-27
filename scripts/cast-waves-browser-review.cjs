async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__castFrames={};window.__castAudio=[];
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
   const value=draw.call(this,image,...args);
   if(this.canvas.classList.contains('dmp-motion-canvas')){
    const c=this.canvas,key=(image.currentSrc||image.src)+':'+args[0]+':'+args[1];
    if(!window.__castFrames[key])window.__castFrames[key]={src:image.currentSrc||image.src,alpha:[[1,1],[c.width-2,1],[1,c.height-2],[c.width-2,c.height-2]].map(([x,y])=>this.getImageData(x,y,1,1).data[3])};
   }return value;
  };
  const NativeAudio=window.Audio;
  window.Audio=function(src){const audio=new NativeAudio(src),record={audio,played:false,duration:0};window.__castAudio.push(record);audio.addEventListener('playing',()=>{record.played=true;record.duration=audio.duration});return audio};window.Audio.prototype=NativeAudio.prototype;
 });
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 const checked=[];
 for(const id of ['sakura','stella','yuzu']){
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  const resources=page.locator('details').filter({has:page.locator('summary').filter({hasText:'字幕与资源'})});
  if(!await resources.evaluate(e=>e.open))await resources.locator('summary').click();
  await page.locator('[data-act="sprite-pack"]').selectOption(id);
  await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  await page.locator('[data-act="close"]').click();
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  await page.evaluate(()=>{window.__castFrames={};window.__castAudio=[]});
  await page.getByRole('button',{name:'预览新招手',exact:true}).click();
  await page.waitForFunction(()=>Object.keys(window.__castFrames).length===24);
  const report=await page.evaluate(()=>({frames:Object.keys(window.__castFrames).length,pages:new Set(Object.values(window.__castFrames).map(f=>f.src)).size,maxBackgroundAlpha:Math.max(...Object.values(window.__castFrames).flatMap(f=>f.alpha)),voicePlayed:window.__castAudio.some(a=>a.played&&a.duration>1)}));
  if(report.pages!==3||report.maxBackgroundAlpha!==0||!report.voicePlayed)throw Error('Playback check failed '+id+': '+JSON.stringify(report));
  await page.screenshot({path:'work/cast-wave-'+id+'-in-plugin.png'});checked.push({id,...report});
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {checked,pageErrors:errors};
}
