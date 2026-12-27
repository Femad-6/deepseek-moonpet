async page => {
 const origin=page.url().split('/').slice(0,3).join('/'), results=[], errors=[];
 for(const context of page.context().browser().contexts())if(context!==page.context())await context.close();
 await page.request.post(origin+'/dsh-moonpet/api/focus',{data:{action:'stop'}});
 const cases=[['whale',1,1920,1080],['sakura',1.25,1536,864],['stella',1.5,1280,720],['yuzu',2,960,540]];
 for(const [pack,dpr,width,height] of cases){
  await page.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:pack,idleMotionEnabled:true,motionVoiceEnabled:true,motionVoiceMuteDuringFocus:true,motionVoiceCooldownSeconds:0,volume:0.5,pos:{hx:'right',hd:0,vy:'bottom',vd:0}}});
  const context=await page.context().browser().newContext({viewport:{width,height},deviceScaleFactor:dpr});
  const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
   window.__frames={};window.__voices=0;
   const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__voices++;return play.call(this)};
   const draw=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(...args){const result=draw.apply(this,args),c=this.canvas;if(c.classList.contains('dmp-motion-canvas')){const key=c.dataset.motionAction+':'+c.dataset.motionFrame;window.__frames[key]=true;}return result;};
  });
  await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  const boot=await(await p.request.get(origin+'/dsh-moonpet/api/bootstrap')).json();
  for(const action of boot.pet.motions){
   await p.locator('.dmp-sprite').hover({force:true});if(!await p.locator('.dmp-panel').evaluate(e=>e.classList.contains('dmp-panel-open')))await p.locator('.dmp-gear').evaluate(e=>e.click());
   await p.locator('[data-act="motion-choice"]').selectOption(action.id);
   await p.evaluate(()=>{window.__frames={};window.__voices=0});
   await p.locator('[data-act="motion-preview"]').evaluate(e=>e.click());
   try { await p.waitForFunction(id=>Object.keys(window.__frames).filter(k=>k.startsWith(id+':')).length===24,action.id,{timeout:12000}) }
   catch { throw Error(JSON.stringify({pack,action:action.id,seen:await p.evaluate(()=>Object.keys(window.__frames)),status:await p.locator('.dmp-root').getAttribute('data-pet-status')})) }
   const record={pack,dpr,width,height,action:action.id,...await p.evaluate(()=>({frames:Object.keys(window.__frames).length,voiceAttempts:window.__voices}))};
   if(record.voiceAttempts!==1)throw Error('Voice attempts '+JSON.stringify(record));
   results.push(record);
  }
  // Focus mute must allow animation yet create no speech, even on manual preview.
  await p.request.post(origin+'/dsh-moonpet/api/focus',{data:{action:'start',settings:{workMinutes:25,reminderMode:'off'}}});
  await p.waitForTimeout(1500);
  await p.waitForFunction(()=>!document.querySelector('.dmp-root').classList.contains('dmp-dialog-on'));
  await p.locator('.dmp-sprite').hover({force:true});if(!await p.locator('.dmp-panel').evaluate(e=>e.classList.contains('dmp-panel-open')))await p.locator('.dmp-gear').evaluate(e=>e.click());
  await p.evaluate(()=>{window.__frames={};window.__voices=0});await p.locator('[data-act="motion-preview"]').evaluate(e=>e.click());
  await p.waitForFunction(()=>Object.keys(window.__frames).length>=5);
  if(await p.evaluate(()=>window.__voices)!==0)throw Error('Focus speech '+pack);
  await p.emulateMedia({reducedMotion:'reduce'});await p.waitForTimeout(100);
  if(await p.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Reduced motion '+pack);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.locator('.dmp-gear').evaluate(e=>e.click());await p.locator('[data-act="motion-preview"]').evaluate(e=>e.click());
  await p.waitForFunction(()=>document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'));
  const turn=1000+cases.findIndex(c=>c[0]===pack);
  await Promise.all([p.request.post(origin+'/probe/event',{data:{type:'turn/start',data:{turn}}}),p.evaluate(()=>document.dispatchEvent(new Event('moonpet:focus-alarm')))]);
  if(await p.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Alarm priority '+pack);
  await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='thinking');
  if(await p.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Task priority '+pack);
  await p.request.post(origin+'/probe/event',{data:{type:'turn/end',data:{turn,reason:{kind:'aborted'}}}});
  await p.request.post(origin+'/dsh-moonpet/api/focus',{data:{action:'stop'}});
  await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle',null,{timeout:10000});
  await context.close();
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {results,pageErrors:errors,scope:'Isolated Edge, emulated DPR/viewports. Physical multi-monitor and native host resume require manual verification.'};
}

