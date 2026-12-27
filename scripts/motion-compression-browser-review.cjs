async page => page.evaluate(async()=>{
 const results=[];
 for(let n=1;n<=3;n++){
  let reference=null;
  for(const variant of ['original','png-optimize','webp-lossless']){
   const file=`wave-v3-alpha-${n}.${variant==='webp-lossless'?'webp':'png'}`;
   const blob=await(await fetch(`/probe/compression/${variant}/${file}`)).blob(),times=[];
   let bitmap;
   for(let i=0;i<9;i++){const start=performance.now();bitmap=await createImageBitmap(blob);times.push(performance.now()-start);if(i<8)bitmap.close()}
   const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
   const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(bitmap,0,0);bitmap.close();
   const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
   if(!reference)reference=pixels;
   let differingChannels=0,maxRgbDelta=0,maxAlphaDelta=0,maxCompositeDelta=0;
   for(let i=0;i<pixels.length;i++){const delta=Math.abs(pixels[i]-reference[i]);if(delta)differingChannels++;if(i%4===3)maxAlphaDelta=Math.max(maxAlphaDelta,delta);else {maxRgbDelta=Math.max(maxRgbDelta,delta);maxCompositeDelta=Math.max(maxCompositeDelta,delta*pixels[i-i%4+3]/255)}}
   const equal=differingChannels===0;
   times.sort((a,b)=>a-b);results.push({page:n,variant,bytes:blob.size,decodeMedianMs:times[4],canvasRgbaExact:equal,differingChannels,maxRgbDelta,maxAlphaDelta,maxCompositeDelta});
  }
 }
 return {results,userAgent:navigator.userAgent,method:'9 createImageBitmap decodes per blob, median; pixels compared after canvas compositing'};
})
