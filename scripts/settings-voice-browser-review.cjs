async page => {
 const origin=page.url().split('/').slice(0,3).join('/');
 const p=page;
 const errors=[], requests=[];p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{if(/\/asset\/motion|\/api\/next/.test(r.url()))requests.push([r.status(),r.url()])});
 const response=await p.request.put(origin+'/dsh-moonpet/api/config',{data:{spritePack:'yuzu',voicePack:'moonpet-serena',volume:.5,motionVoiceEnabled:true,motionVoiceCooldownSeconds:0,autoPlay:false}});
 if(!response.ok())throw Error('Fixture configuration failed');
 await p.addInitScript(()=>{
  const AudioElement=window.Audio;window.__speech=[];
  window.Audio=function(...args){const audio=new AudioElement(...args);window.__speech.push(audio);return audio};window.Audio.prototype=AudioElement.prototype;
 });
 await p.setViewportSize({width:390,height:650});await p.goto(origin);
 await p.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 const gear=p.locator('.dmp-gear');await gear.evaluate(e=>e.click());
 const tab=name=>p.locator(`[data-settings-tab="${name}"]`);
 const act=name=>p.locator(`[data-act="${name}"]`);
 const section=name=>p.locator(`[data-settings-page="${name}"]`);
 async function choose(name){
  await tab(name).click();
  if(!await section(name).isVisible()||await p.locator('[data-settings-page]:visible').count()!==1)throw Error(`Invalid visible sections: ${name}`);
  const bounds=await p.locator('.dmp-panel').boundingBox();
  if(bounds.x<-1||bounds.x+bounds.width>391||bounds.y<-1||bounds.y+bounds.height>651)throw Error(`Panel outside viewport: ${name}`);
 }
 await choose('general');
 if(await act('motion-voice-cooldown').isVisible()||!await act('volume').isVisible())throw Error('Common settings did not open first');
 await p.screenshot({path:'work/preview6-settings-general.png'});
 await choose('focus');await p.locator('[data-focus="start"]').waitFor();
 await choose('subtitles');await act('dialog-enabled').waitFor();
 await choose('audio');await act('voice-pack').selectOption('moonpet-maple');
 await p.waitForFunction(async()=>{const data=await(await fetch('/dsh-moonpet/api/turn')).json();return data.pet.motions.some(a=>a.id==='personal'&&a.voice?.url.includes('voicePack=moonpet-maple'))});
 if(await act('motion-voice-cooldown').isVisible())throw Error('Playback rules began expanded');
 await section('audio').locator('summary').click();await act('motion-voice-cooldown').waitFor();
 await section('audio').locator('summary').click();
 await p.screenshot({path:'work/preview6-settings-audio.png'});
 await act('motion-choice').selectOption('personal');
 await p.evaluate(()=>{window.__speech=[]});
 const actionResponse=p.waitForResponse(r=>r.url().includes('/asset/motion-voice?')&&r.url().includes('voicePack=moonpet-maple')&&r.ok(),{timeout:8000}).catch(()=>null);
 await act('motion-preview').click();
 if(!await actionResponse)throw Error(`Missing action audio request: ${JSON.stringify(requests)} ${await p.locator('.dmp-root').getAttribute('class')}`);
 await p.waitForFunction(()=>window.__speech.some(a=>!a.paused&&a.currentTime>.15));
 await p.waitForFunction(()=>!document.querySelector('.dmp-root').classList.contains('dmp-motion-playing'));
 await p.evaluate(()=>{window.__speech=[]});
 const clickResponse=p.waitForResponse(r=>r.url().includes('/api/next?')&&r.url().includes('voicePack=moonpet-maple')&&r.ok(),{timeout:8000}).catch(()=>null);
 await p.locator('.dmp-sprite').click();
 const click=await clickResponse;
 if(!click)throw Error(`Missing encouragement request: ${JSON.stringify(requests)}`);
 const clickData=await click.json();
 if(clickData.voicePack!=='moonpet-maple'||!clickData.voice?.url)throw Error('Click recording did not follow the pack');
 await p.waitForFunction(()=>window.__speech.some(a=>!a.paused&&a.currentTime>.15));
 if(errors.length)throw Error(errors.join('\n'));
 return {width:390,sections:4,actionAudio:true,clickAudio:true,selected:'moonpet-maple',pageErrors:errors};
}
