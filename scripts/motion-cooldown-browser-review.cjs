async page => {
 const origin=page.url().split('/').slice(0,3).join('/');
 await page.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:'whale',motionVoiceEnabled:true,motionVoiceCooldownSeconds:120,motionVoiceMuteDuringFocus:true,volume:0.5}});
 const context=await page.context().browser().newContext();const p=await context.newPage();
 try {
  await p.addInitScript(()=>{
   let offset=0;const nativeNow=Date.now;Date.now=()=>nativeNow()+offset;window.__advance=ms=>offset+=ms;
   window.__speech=0;const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__speech++;return play.call(this)};
  });
  await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  async function preview(){
   await p.locator('.dmp-gear').evaluate(e=>e.click());await p.locator('[data-act="motion-choice"]').selectOption('wave');
   await p.locator('[data-act="motion-preview"]').evaluate(e=>e.click());
   await p.waitForFunction(()=>document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'));
   await p.waitForFunction(()=>!document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'),null,{timeout:12000});
  }
  await preview();const first=await p.evaluate(()=>window.__speech);
  await preview();const second=await p.evaluate(()=>window.__speech);
  await p.evaluate(()=>window.__advance(120000));await preview();const third=await p.evaluate(()=>window.__speech);
  // Each gear click also plays one UI click. Subtract those three explicit
  // interactions; the remaining attempts belong to motion speech.
  const speech=[first-1,second-first-1,third-second-1];
  if(speech.join(',')!=='1,0,1')throw Error(JSON.stringify({first,second,third,speech}));
  return {audioAttemptsIncludingGearClicks:[first,second,third],motionVoiceAttempts:speech,cooldownSuppressesOnlySpeech:true,manualPreviewHonorsCooldown:true};
 }finally{await context.close()}
}
