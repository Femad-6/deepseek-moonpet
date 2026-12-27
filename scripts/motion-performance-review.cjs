async page => {
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Performance.enable');
 await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 await page.locator('.dmp-sprite').hover({force:true});
 await page.locator('.dmp-gear').click({force:true});
 const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 const before=await metrics();await page.waitForTimeout(5000);const after=await metrics();
 await page.evaluate(()=>{window.__motionDraws=0;const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(...args){if(this.canvas.classList.contains('dmp-motion-canvas'))window.__motionDraws++;return draw.apply(this,args)}});
 const start=Date.now();await page.locator('[data-act="motion-preview"]').click();
 await page.waitForFunction(()=>window.__motionDraws>0);const firstDrawMs=Date.now()-start;
 const playingBefore=await metrics();await page.waitForTimeout(1200);const playingAfter=await metrics();
 return {idleSampleSeconds:5,idleTaskMs:(after.TaskDuration-before.TaskDuration)*1000,idleScriptMs:(after.ScriptDuration-before.ScriptDuration)*1000,heapBytes:after.JSHeapUsedSize,firstDrawMs,playingTaskMs:(playingAfter.TaskDuration-playingBefore.TaskDuration)*1000,draws:await page.evaluate(()=>window.__motionDraws),userAgent:await page.evaluate(()=>navigator.userAgent)};
}
