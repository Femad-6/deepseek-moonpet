async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.request.post('http://127.0.0.1:8773/probe/event',{data:{type:'turn/end',data:{turn:1,reason:{kind:'completed'}}}});
 await page.request.put('http://127.0.0.1:8773/dsh-moonpet/api/config',{data:{spritePack:'whale',idleMotionEnabled:true,motionVoiceEnabled:false}});
 await page.waitForTimeout(6300);
 await page.addInitScript(()=>{
  window.__alphaFrames={};const original=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
   const value=original.call(this,image,...args);
   if(this.canvas.classList.contains('dmp-motion-canvas')){
    const c=this.canvas,w=c.width,h=c.height,key=(image.currentSrc||image.src)+':'+args[0]+':'+args[1];
    if(!window.__alphaFrames[key]){
     const points=[[1,1],[w-2,1],[1,h-2],[w-2,h-2],[0,Math.floor(h/2)],[w-1,Math.floor(h/2)]];
     const alpha=points.map(([x,y])=>this.getImageData(x,y,1,1).data[3]);
     window.__alphaFrames[key]={alpha,image:c.toDataURL(),width:w,height:h};
    }
   }return value;
  };
 });
 await page.reload();await page.waitForFunction(()=>document.querySelector('.dmp-root')?.dataset.petStatus==='idle');
 await page.evaluate(()=>{document.body.style.background='#07121b';document.body.style.color='white'});
 const boot=await(await page.request.get('http://127.0.0.1:8773/dsh-moonpet/api/bootstrap')).json();
 const wave=boot.pet.motions.find(a=>a.id==='wave');
 if(!wave.pages.every(p=>p.file.startsWith('wave-v3-alpha-')))throw Error('Old sheets still active');
 await page.locator('.dmp-sprite').hover({force:true});await page.locator('.dmp-gear').click({force:true});
 await page.getByRole('button',{name:'预览新招手',exact:true}).click();
 await page.waitForFunction(()=>Object.keys(window.__alphaFrames).length===24);
 const report=await page.evaluate(async()=>{
  const frames=Object.values(window.__alphaFrames),max=Math.max(...frames.flatMap(f=>f.alpha));
  const images=await Promise.all(frames.map(async f=>{const i=new Image();i.src=f.image;await i.decode();return i}));
  const w=frames[0].width,h=frames[0].height;
  const grid=document.createElement('canvas');grid.id='alpha-review-grid';grid.width=(w+12)*6;grid.height=(h+28)*4;
  const ctx=grid.getContext('2d');ctx.fillStyle='#07121b';ctx.fillRect(0,0,grid.width,grid.height);
  images.forEach((image,i)=>{const x=i%6*(w+12)+6,y=Math.floor(i/6)*(h+28)+22;ctx.drawImage(image,x,y);ctx.fillStyle='#bdcbd5';ctx.font='13px sans-serif';ctx.fillText(String(i+1),x,y-5)});
  document.body.prepend(grid);
  const single=document.createElement('canvas');single.id='alpha-review-single';single.width=w;single.height=h;
  const s=single.getContext('2d');s.fillStyle='#07121b';s.fillRect(0,0,w,h);s.drawImage(images[23],0,0);document.body.prepend(single);
  return {frames:frames.length,maxBackgroundAlpha:max};
 });
 if(report.maxBackgroundAlpha!==0)throw Error('Background corners are not fully transparent: '+report.maxBackgroundAlpha);
 await page.locator('.dmp-root').evaluate(el=>el.style.visibility='hidden');
 await page.locator('#alpha-review-grid').screenshot({path:'work/wave-alpha-all-24-dark.png'});
 await page.locator('#alpha-review-single').screenshot({path:'work/wave-alpha-dark-fixed.png'});
 if(errors.length)throw Error(errors.join('\n'));
 return {...report,activeSheets:wave.pages.map(p=>p.file),pageErrors:errors};
}
