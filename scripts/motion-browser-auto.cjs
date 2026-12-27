async page => {
 await page.request.post('http://127.0.0.1:8773/probe/event',{data:{type:'turn/end',data:{turn:1,reason:{kind:'completed'}}}});
 await page.request.put('http://127.0.0.1:8773/dsh-moonpet/api/config',{data:{spritePack:'sakura',idleMotionEnabled:true}});
 await page.waitForTimeout(6200);
 await page.addInitScript(()=>Math.random=()=>0);
 await page.clock.install();
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 await page.clock.runFor(19000);
 if(await page.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Played before 20 seconds');
 await page.clock.runFor(2100);
 await page.locator('.dmp-root.dmp-motion-playing').waitFor({state:'attached',timeout:5000});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.waitForFunction(()=>!document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'));
 await page.clock.runFor(50000);
 if(await page.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Reduced motion ignored');
 return {noEarlyReplay:true,automaticIdlePlayback:true,reducedMotionStops:true};
}
