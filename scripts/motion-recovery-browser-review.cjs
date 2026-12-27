async page => {
 const origin=page.url().split('/').slice(0,3).join('/');
 await page.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:'whale',motionVoiceEnabled:false}});
 const context=await page.context().browser().newContext(),p=await context.newPage();let blocked=0;
 try{
  await p.addInitScript(()=>{window.__draws=[];const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(...args){const r=draw.apply(this,args);if(this.canvas.classList.contains('dmp-motion-canvas'))window.__draws.push(Number(this.canvas.dataset.motionFrame));return r}});
  await p.route('**/dsh-moonpet/asset/motion?**',route=>{blocked++;return route.fulfill({status:503,body:'temporary failure'})});
  await p.goto(origin);await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  async function preview(){await p.locator('.dmp-gear').evaluate(e=>e.click());await p.locator('[data-act="motion-choice"]').selectOption('wave');await p.locator('[data-act="motion-preview"]').evaluate(e=>e.click())}
  await preview();await p.waitForTimeout(1000);
  if(blocked===0)throw Error('Fault was not injected');
  if(await p.evaluate(()=>window.__draws.length))throw Error('Drew a failed sheet');
  await p.unroute('**/dsh-moonpet/asset/motion?**');await p.waitForTimeout(5100);
  await preview();let recovered=true;
  try{await p.waitForFunction(()=>window.__draws.length>=5,null,{timeout:4000})}catch{recovered=false}
  const frames=await p.evaluate(()=>window.__draws);
  return {blockedRequests:blocked,recovered,firstFrame:frames[0]??null,draws:frames.length};
 }finally{await context.close()}
}
