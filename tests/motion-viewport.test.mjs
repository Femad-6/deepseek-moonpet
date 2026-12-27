import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import { test } from 'node:test'

test('manual preview labels and selects every rebuilt action, not only waving', () => {
 const source=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
 const start=source.indexOf('  function motionPreviewTitle(')
 assert.notEqual(start,-1)
 const context=vm.createContext({})
 vm.runInContext(source.slice(start,source.indexOf('  function createMotionClock(',start)),context)
 const pet={motions:[{id:'wave',name:'开心招手',pages:[{}]},{id:'hop',name:'轻轻蹦跳',pages:[{}]},{id:'yawn',name:'打哈欠',pages:[{}]}]}
 assert.equal(context.motionPreviewTitle(pet,'wave'),'预览新招手')
 assert.equal(context.motionPreviewTitle(pet,'hop'),'预览轻轻蹦跳')
 assert.equal(context.motionPreviewTitle(pet,'yawn'),'预览打哈欠')
 assert.equal(context.motionPreviewTitle(pet,'unknown'),'预览动作')
})

test('motion selector recovers when a disabled catalog is enabled again', () => {
 const source=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
 const start=source.indexOf('  function syncMotionChoices(')
 assert.notEqual(start,-1)
 const ui={motionPreview:{disabled:true},motionChoice:{value:'hop',innerHTML:'',dataset:{}}}
 const context=vm.createContext({ui,escapeHtml:value=>String(value)})
 vm.runInContext(source.slice(start,source.indexOf('  function createMotionClock(',start)),context)
 context.syncMotionChoices({motions:[]});assert.equal(ui.motionChoice.disabled,true)
 ui.motionPreview.disabled=false
 context.syncMotionChoices({motions:[{id:'wave',name:'招手',pages:[{}]},{id:'hop',name:'轻跳'}]})
 assert.equal(ui.motionChoice.disabled,false);assert.equal(ui.motionChoice.value,'wave')
 ui.motionChoice.value='hop';context.syncMotionChoices({motions:[{id:'wave',name:'招手',pages:[{}]},{id:'hop',name:'轻跳'}]})
 assert.equal(ui.motionChoice.value,'hop');assert.equal(ui.motionPreview.textContent,'预览轻跳')
})

test('frame mapping can return exactly to the original portrait and retain overscan', () => {
 const source=fs.readFileSync(new URL('../lib/client.js',import.meta.url),'utf8')
 const start=source.indexOf('  function motionFrameGeometry('),end=source.indexOf('  // ── motion rendering',start)
 const context=vm.createContext({});vm.runInContext(source.slice(start,end),context)
 const frames=Array.from({length:24},()=>({scale:1.2,dx:-10,dy:-60}))
 frames[23]={scale:1,dx:0,dy:0}
 const action={columns:4,rows:2,frames:24,pages:[{size:{w:1536,h:1024}},{size:{w:1536,h:1024}},{size:{w:1536,h:1024}},{columns:1,rows:1,size:{w:384,h:512}}],
  frameMap:Array.from({length:24},(_,i)=>({page:Math.floor(i/8),cell:i%8})),registration:{reference:{width:384,height:512},frames,overflow:{top:70,left:10,right:10,bottom:5}}}
 action.frameMap[23]={page:3,cell:0}
 const last=context.motionFrameGeometry(action,23,384,512)
 assert.equal(last.page,3);assert.equal(last.sw,384);assert.equal(last.sh,512)
 assert.equal(last.dx,0);assert.equal(last.dy,0);assert.equal(last.dw,384);assert.equal(last.dh,512)
 const bounds=context.motionCanvasBounds(action,192,256)
 assert.equal(bounds.top,35);assert.equal(bounds.left,5);assert.equal(bounds.right,5);assert.equal(bounds.bottom,3)
 assert.equal(bounds.width,202);assert.equal(bounds.height,294)
})

test('host validates mapped pages, registration overflow, and per-page grids', async () => {
 const {readMotions}=await import('../lib/motions.js')
 const dir=path.resolve('work',`mapped-motion-${Date.now()}`);fs.mkdirSync(path.join(dir,'motions'),{recursive:true})
 fs.copyFileSync(new URL('../assets/packs/whale/motions/hug.png',import.meta.url),path.join(dir,'motions','sheet.png'))
 fs.copyFileSync(new URL('../assets/packs/whale/sprites/idle.png',import.meta.url),path.join(dir,'motions','rest.png'))
 const base={id:'hug',file:'sheet.png',columns:4,rows:2,frames:8,timings:Array(8).fill(100),
  pages:['sheet.png',{file:'rest.png',columns:1,rows:1}],frameMap:Array.from({length:8},(_,i)=>({page:i===7?1:0,cell:i===7?0:i})),
  registration:{reference:{width:384,height:512},frames:Array(8).fill({scale:1,dx:0,dy:0}),overflow:{top:64}}}
 const write=value=>fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([value]))
 write(base);const result=readMotions({dir});assert.equal(result.length,1);assert.equal(result[0].pages[1].columns,1);assert.equal(result[0].registration.overflow.top,64)
 fs.copyFileSync(path.join(dir,'motions','sheet.png'),path.join(dir,'motions','sheet2.png'))
 write({id:'grid-mismatch',file:'sheet.png',columns:4,rows:2,frames:16,timings:Array(16).fill(100),pages:['sheet.png',{file:'sheet2.png',columns:1,rows:1}]})
 assert.equal(readMotions({dir}).length,0,'mixed page grids require an explicit frameMap')
 for(const frameMap of [[...base.frameMap.slice(1)],base.frameMap.map((f,i)=>i===7?{page:8,cell:0}:f),base.frameMap.map((f,i)=>i===7?{page:1,cell:2}:f)]){
  write({...base,frameMap});assert.equal(readMotions({dir}).length,0)
 }
 write({...base,registration:{...base.registration,overflow:{top:99999}}});assert.equal(readMotions({dir}).length,0)
})
