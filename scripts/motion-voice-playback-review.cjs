async page => {
 const origin=page.url().split('/').slice(0,3).join('/');
 const context=await page.context().browser().newContext();
 const p=await context.newPage(),results=[];
 try{
  await p.addInitScript(()=>{
   const NativeAudio=window.Audio;
   window.__audio=[];
   window.Audio=function(...args){const audio=new NativeAudio(...args);window.__audio.push(audio);return audio};
   window.Audio.prototype=NativeAudio.prototype;
  });
  async function played(){
   await p.waitForFunction(()=>window.__audio.some(a=>!a.paused&&a.currentTime>.15&&a.volume>0));
   return p.evaluate(()=>window.__audio.find(a=>!a.paused&&a.currentTime>.15&&a.volume>0).duration);
  }
  for(const pack of ['whale','sakura','stella','yuzu']){
   const response=await p.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:pack,volume:.5,motionVoiceEnabled:true,motionVoiceCooldownSeconds:0}});
   if(!response.ok())throw Error(`Config failed for ${pack}`);
   for(const action of [pack==='whale'?'hug':'personal','hop']){
    await p.goto(origin);
    await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
    await p.locator('.dmp-gear').evaluate(e=>e.click());
    await p.locator('[data-act="motion-choice"]').selectOption(action);
    await p.evaluate(()=>{window.__audio=[]});
    await p.locator('[data-act="motion-preview"]').click();
    const pluginSeconds=await played();
    const review=action==='hop'?(pack==='whale'?'landing':`cast/${pack}`):`return/${pack}`;
    await p.goto(`${origin}/review/${review}/index.html`);
    await p.locator('#voice').click();
    const previewSeconds=await played();
    if(Math.abs(pluginSeconds-previewSeconds)>.01)throw Error(`Different clips: ${pack}/${action}`);
    await p.locator('#frame').fill('18');
    if(!await p.evaluate(()=>window.__audio.every(a=>a.paused)))throw Error(`Scrubbing did not stop audio: ${pack}/${action}`);
    results.push({pack,action,pluginSeconds,previewSeconds});
   }
  }
  return results;
 }finally{await context.close()}
}
