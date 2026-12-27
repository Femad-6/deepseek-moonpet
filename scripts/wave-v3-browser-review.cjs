async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.__waveDraws=[];const original=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
   if(this.canvas.classList.contains('dmp-motion-canvas'))window.__waveDraws.push({src:image.currentSrc||image.src,args});
   return original.call(this,image,...args);
  };
 });
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 const boot=await(await page.request.get('http://127.0.0.1:8773/dsh-moonpet/api/bootstrap')).json();
 const wave=boot.pet.motions.find(a=>a.id==='wave');
 if(wave.frames!==24||wave.pages.length!==3||wave.registration.frames.length!==24)throw Error('New wave not loaded');
 for(const entry of wave.pages)if((await page.request.get('http://127.0.0.1:8773'+entry.url)).status()!==200)throw Error('Missing page');
 await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
 await page.getByRole('button',{name:'预览新招手',exact:true}).click();
 await page.waitForFunction(()=>new Set(window.__waveDraws.map(d=>d.src)).size===3);
 await page.screenshot({path:'work/whale-wave-v3-in-plugin.png'});
 const draws=await page.evaluate(()=>({pages:new Set(window.__waveDraws.map(d=>d.src)).size,count:window.__waveDraws.length,args:window.__waveDraws.at(-1).args}));
 if(draws.count<20)throw Error('Too few redraws for a continuous motion');
 await page.request.post('http://127.0.0.1:8773/probe/event',{data:{type:'turn/start',data:{turn:1}}});
 await page.waitForFunction(()=>document.querySelector('.dmp-root').dataset.petStatus==='thinking');
 if(await page.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Task did not stop new wave');
 if(errors.length)throw Error(errors.join('\n'));
 return {frames:24,pagesDrawn:draws.pages,redrawCount:draws.count,taskInterrupts:true,pageErrors:errors};
}
