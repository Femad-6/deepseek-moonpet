async page => {
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.style.visibility==='visible');
 const previews=[];
 for(const id of ['whale','sakura','stella','yuzu']){
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  const resources=page.locator('details').filter({has:page.locator('summary').filter({hasText:'字幕与资源'})});
  if(!await resources.evaluate(e=>e.open))await resources.locator('summary').click();
  await page.locator('[data-act="sprite-pack"]').selectOption(id);
  await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
  // Reopen renders the latest host motion catalog after the pack switch.
  await page.locator('[data-act="close"]').click();
  await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
  await page.locator('[data-act="motion-preview"]:not([disabled])').waitFor();
  await page.locator('[data-act="motion-preview"]').click();
  await page.locator('.dmp-root.dmp-motion-playing').waitFor({state:'attached'});
  const first=await page.locator('.dmp-motion-canvas').evaluate(c=>c.toDataURL());
  await page.waitForTimeout(700);
  const second=await page.locator('.dmp-motion-canvas').evaluate(c=>c.toDataURL());
  if(first===second)throw Error('Frames did not animate for '+id);
  await page.screenshot({path:'work/motion-plugin-'+id+'.png'});
  previews.push(id);
 }
 await page.request.post('http://127.0.0.1:8773/probe/event',{data:{type:'turn/start',data:{turn:1}}});
 await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='thinking');
 if(await page.locator('.dmp-root').evaluate(r=>r.classList.contains('dmp-motion-playing')))throw Error('Task did not interrupt');
 await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
 await page.locator('[data-act="idle-motion"]').uncheck();
 await page.waitForTimeout(250);
 const config=await(await page.request.get('http://127.0.0.1:8773/dsh-moonpet/api/config')).json();
 if(config.config.idleMotionEnabled!==false)throw Error('Setting not persisted');
 if(errors.length)throw Error(errors.join('\n'));
 return {previews,frameChanges:true,taskInterrupts:true,optOutPersists:true,pageErrors:errors};
}

