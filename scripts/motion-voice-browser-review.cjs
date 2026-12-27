async page => {
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  Math.random=()=>0;window.__voiceTrace=[];
  const NativeAudio=window.Audio;
  window.Audio=function(src){
   const audio=new NativeAudio(src),record={audio,src,played:false,duration:0};window.__voiceTrace.push(record);
   audio.addEventListener('playing',()=>{record.played=true;record.duration=audio.duration});return audio;
  };window.Audio.prototype=NativeAudio.prototype;
 });
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 const tested=[];
 for(const id of ['whale','sakura','stella','yuzu']){
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  const resources=page.locator('details').filter({has:page.locator('summary').filter({hasText:'字幕与资源'})});
  if(!await resources.evaluate(e=>e.open))await resources.locator('summary').click();
  await page.locator('[data-act="sprite-pack"]').selectOption(id);
  await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  await page.locator('[data-act="close"]').click();
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  const before=await page.evaluate(()=>window.__voiceTrace.filter(r=>r.played&&r.duration>1).length);
  await page.locator('[data-act="motion-preview"]:not([disabled])').click();
  await page.waitForFunction(n=>window.__voiceTrace.filter(r=>r.played&&r.duration>1).length>n,before);
  await page.locator('.dmp-root.dmp-motion-playing').waitFor({state:'attached'});
  const initial=await page.locator('.dmp-motion-canvas').evaluate(c=>c.toDataURL());
  await page.waitForTimeout(650);
  if(initial===await page.locator('.dmp-motion-canvas').evaluate(c=>c.toDataURL()))throw Error('Motion froze while audio played: '+id);
  await page.locator('[data-act="volume"]').evaluate(input=>{input.value='20';input.dispatchEvent(new Event('input',{bubbles:true}))});
  const volume=await page.evaluate(()=>window.__voiceTrace.filter(r=>r.played&&r.duration>1).at(-1).audio.volume);
  if(Math.abs(volume-0.2)>0.001)throw Error('Volume not synchronized');
  await page.locator('[data-act="volume"]').evaluate(input=>{input.value='50';input.dispatchEvent(new Event('input',{bubbles:true}))});
  tested.push(id);
 }
 await page.request.post('http://127.0.0.1:8773/probe/event',{data:{type:'turn/start',data:{turn:1}}});
 await page.waitForFunction(()=>document.querySelector('.dmp-root').dataset.petStatus==='thinking');
 if(!await page.evaluate(()=>window.__voiceTrace.filter(r=>r.played&&r.duration>1).at(-1).audio.paused))throw Error('Task did not stop motion audio');
 await page.request.post('http://127.0.0.1:8773/probe/event',{data:{type:'turn/end',data:{turn:1,reason:{kind:'completed'}}}});
 await page.waitForTimeout(6300);await page.waitForFunction(()=>document.querySelector('.dmp-root').dataset.petStatus==='idle');
 await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
 await page.locator('[data-act="motion-voice"]').uncheck();
 const before=await page.evaluate(()=>window.__voiceTrace.filter(r=>r.played&&r.duration>1).length);
 await page.locator('[data-act="motion-preview"]').click();
 await page.locator('.dmp-root.dmp-motion-playing').waitFor({state:'attached'});await page.waitForTimeout(700);
 if(before!==await page.evaluate(()=>window.__voiceTrace.filter(r=>r.played&&r.duration>1).length))throw Error('Muted motion still played voice');
 const config=await(await page.request.get('http://127.0.0.1:8773/dsh-moonpet/api/config')).json();
 if(config.config.motionVoiceEnabled!==false)throw Error('Voice preference not saved');
 if(errors.length)throw Error(errors.join('\n'));
 return {tested,audioDecodedAndPlayed:true,framesAdvance:true,volumeFollows:true,taskStopsAudio:true,independentMute:true,pageErrors:errors};
}
