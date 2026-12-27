async page => {
 const origin=page.url().split('/').slice(0,3).join('/');
 await page.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:'whale',motionVoiceEnabled:false}});
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 const cdp=await page.context().browser().newBrowserCDPSession();
 const cpu=async()=>(await cdp.send('SystemInfo.getProcessInfo')).processInfo;
 const delta=(a,b)=>b.reduce((sum,p)=>sum+Math.max(0,p.cpuTime-(a.find(old=>old.id===p.id)?.cpuTime||0)),0);
 await page.locator('.dmp-gear').evaluate(e=>e.click());await page.locator('[data-act="motion-choice"]').selectOption('wave');
 await page.locator('.dmp-gear').evaluate(e=>e.click());await page.waitForTimeout(2000);
 const samples=[];
 async function sample(label,ms){const before=await cpu(),start=Date.now();await page.waitForTimeout(ms);const after=await cpu(),elapsed=Date.now()-start;samples.push({label,elapsedMs:elapsed,cpuMs:delta(before,after)*1000,singleCorePercent:delta(before,after)*100000/elapsed,processCpuMs:after.map(p=>({id:p.id,type:p.type,cpuMs:Math.max(0,p.cpuTime-(before.find(old=>old.id===p.id)?.cpuTime||0))*1000}))})}
 await sample('idle',5000);await page.emulateMedia({reducedMotion:'reduce'});await page.waitForTimeout(200);await sample('reducedMotion',5000);
 await page.emulateMedia({reducedMotion:'no-preference'});await page.locator('.dmp-gear').evaluate(e=>e.click());await page.locator('[data-act="motion-preview"]').evaluate(e=>e.click());await page.waitForFunction(()=>document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'));
 await sample('playing',1200);
 return {samples,processes:(await cpu()).map(({id,type})=>({id,type})),scope:'Dedicated test browser after 2s warmup, settings closed; all browser processes, single-core equivalent, voice off, headless compositor may differ from real host'};
}
