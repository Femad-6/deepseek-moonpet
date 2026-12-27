async page => {
 const origin=page.url().split('/').slice(0,3).join('/'),errors=[],results=[];
 page.on('pageerror',e=>errors.push(e.message));
 for(const character of ['sakura','stella','yuzu']){
  await page.goto(`${origin}/review/cast/${character}/index.html`);
  await page.waitForFunction(()=>document.querySelector('#label').value.length>0);
  await page.locator('#frame').fill('18');
  await page.screenshot({path:`work/optimization-20261117/${character}-landing-dark.png`});
  await page.locator('#light').click();await page.locator('#frame').fill('22');
  await page.screenshot({path:`work/optimization-20261117/${character}-landing-light.png`});
  results.push({character,title:await page.title(),frame:await page.locator('#label').textContent()});
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {results,pageErrors:errors};
}
