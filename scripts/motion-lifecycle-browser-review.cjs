async page => {
 const origin=page.url().split('/').slice(0,3).join('/');
 await page.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:'whale',motionVoiceEnabled:false}});
 const context=await page.context().browser().newContext(),p=await context.newPage();
 try{
  await p.addInitScript(()=>{window.__lifecycle=[];for(const name of ['freeze','resume','visibilitychange'])document.addEventListener(name,()=>window.__lifecycle.push({name,hidden:document.hidden}));});
  await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  async function preview(){if(!await p.locator('.dmp-panel').evaluate(e=>e.classList.contains('dmp-panel-open')))await p.locator('.dmp-gear').evaluate(e=>e.click());await p.locator('[data-act="motion-choice"]').selectOption('wave');await p.locator('[data-act="motion-preview"]').evaluate(e=>e.click());await p.waitForFunction(()=>document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'))}
  await preview();const cdp=await context.newCDPSession(p);
  await cdp.send('Page.setWebLifecycleState',{state:'frozen'});await page.waitForTimeout(500);await cdp.send('Page.setWebLifecycleState',{state:'active'});
  await p.waitForTimeout(150);
  const resumedPlaying=await p.locator('.dmp-root').evaluate(e=>e.classList.contains('dmp-motion-playing'));
  const lifecycle=await p.evaluate(()=>window.__lifecycle);
  const nativeFreezeObserved=lifecycle.some(e=>e.name==='freeze');
  // Some headless versions ignore freeze while a page is visible. Do not count
  // that as a native lifecycle pass: separately exercise the event handlers.
  await p.evaluate(()=>document.dispatchEvent(new Event('freeze')));
  const stoppedOnFreeze=await p.locator('.dmp-root').evaluate(e=>!e.classList.contains('dmp-motion-playing'));
  await p.evaluate(()=>document.dispatchEvent(new Event('resume')));await p.waitForTimeout(300);
  const stoppedAfterResume=await p.locator('.dmp-root').evaluate(e=>!e.classList.contains('dmp-motion-playing'));
  if(!stoppedOnFreeze||!stoppedAfterResume)throw Error('Lifecycle event handling failed');
  return {lifecycle,nativeFreezeObserved,resumedPlaying,stoppedOnFreeze,stoppedAfterResume,scope:nativeFreezeObserved?'Native browser freeze observed':'Native freeze inconclusive; synthetic event branches verified'};
 }finally{await context.close()}
}
