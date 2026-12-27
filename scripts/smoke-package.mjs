/** Offline smoke check against an extracted npm package. Leaves its scratch files intact. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'

const packageDir=path.resolve(process.argv[2] || '.')
process.env.DSH_HOME=path.resolve('work',`package-smoke-${Date.now()}`)
const { apply }=await import(pathToFileURL(path.join(packageDir,'lib/index.js')).href)
const routes=new Map(), listeners=new Map()
apply({webServer:{register(route){routes.set(route.path,route.handler);return()=>{}},tapIndex(){return()=>{}}},credentials:{async resolve(){return null}},on(name,fn){listeners.set(name,fn);return()=>{}},effect(fn){fn()}})
async function read(route,headers={},method='GET',body=null){
  return new Promise((resolve,reject)=>{
    const req=new Readable({read(){}});req.method=method;req.url=route;req.headers=headers
    const handler=routes.get(route.split('?')[0]);assert.ok(handler,route)
    const res={writeHead(status,headers){this.status=status;this.headers=headers},end(bytes){resolve({status:this.status,headers:this.headers,bytes:Buffer.from(bytes??'')})}}
    Promise.resolve(handler(req,res)).catch(reject);if(body)req.push(body);req.push(null)
  })
}
const json=async route=>JSON.parse((await read(route)).bytes.toString())
const boot=await json('/dsh-moonpet/api/bootstrap')
assert.equal(boot.config.spritePack,'moon')
assert.equal(boot.config.lang,'zh')
assert.equal(boot.pet.enabled,true)
assert.equal(boot.pet.sprite.file,'idle.png')
const emit=(type,data)=>listeners.get('session/event')({id:'smoke'},{type,data})
for(const [type,data,status,file] of [
  ['turn/start',{turn:1},'thinking','thinking.png'],
  ['tool/call',{turn:1,callId:'t',name:'read_file',arguments:'{}'},'working','thinking.png'],
  ['approval/asked',{id:'a'},'waiting','wave.png'],
  ['approval/decided',{id:'a',outcome:'allowed-once'},'working','thinking.png'],
  ['tool/result',{turn:1,message:{toolCallId:'t',role:'tool',content:[]}},'thinking','thinking.png'],
  ['turn/end',{turn:1,reason:{kind:'completed'}},'done','wave.png']
]){
  emit(type,data);const response=await json('/dsh-moonpet/api/turn')
  assert.equal(response.pet.status,status);assert.equal(response.pet.sprite.file,file)
  const art=await read(response.pet.sprite.url)
  assert.equal(art.status,200);assert.equal(art.headers['Content-Type'],'image/png')
}
assert.equal((await read('/dsh-moonpet/api/turn',{host:'127.0.0.1',origin:'https://untrusted.invalid'})).status,403)
for(const name of ['dialog.png','dialog-handdrawn.svg','settings.png','click.wav'])assert.equal((await read(`/dsh-moonpet/asset/ui/${name}`)).status,200)
assert.equal(routes.has('/dsh-gal/api/turn'),false)
await read('/dsh-moonpet/api/config',{},'PUT',JSON.stringify({spritePack:'whale'}))
assert.equal((await json('/dsh-moonpet/api/bootstrap')).config.spritePack,'whale')
for(const [type,data,status] of [
  ['turn/start',{turn:2},'thinking'],
  ['tool/call',{turn:2,callId:'w',name:'read_file',arguments:'{}'},'working'],
  ['approval/asked',{id:'wa'},'waiting'],
  ['approval/decided',{id:'wa',outcome:'allowed-once'},'working'],
  ['tool/result',{turn:2,message:{toolCallId:'w',role:'tool',content:[]}},'thinking'],
  ['turn/end',{turn:2,reason:{kind:'completed'}},'done'],
  ['turn/start',{turn:3},'thinking'],
  ['turn/end',{turn:3,reason:{kind:'error'}},'error'],
  ['turn/start',{turn:4},'thinking'],
  ['turn/end',{turn:4,reason:{kind:'aborted'}},'stopped']
]){
  emit(type,data);const response=await json('/dsh-moonpet/api/turn')
  assert.equal(response.pet.status,status);assert.equal(response.pet.sprite.file,`${status}.png`)
  const art=await read(response.pet.sprite.url)
  assert.equal(art.status,200);assert.equal(art.headers['Content-Type'],'image/png')
}
for (const spritePack of ['whale', 'sakura', 'stella', 'yuzu']) {
  await read('/dsh-moonpet/api/config', {}, 'PUT', JSON.stringify({ spritePack, idleMotionEnabled: true }))
  const pet = (await json('/dsh-moonpet/api/bootstrap')).pet
  assert.equal(pet.motions.length, 6)
  for (const motion of pet.motions) {
    const art = await read(motion.url)
    assert.equal(art.status, 200)
    assert.equal(art.headers['Content-Type'], motion.file.endsWith('.webp') ? 'image/webp' : 'image/png')
    assert.ok(art.bytes.length > 1000)
    for (const page of motion.pages || []) {
      const result=await read(page.url);assert.equal(result.status,200)
      assert.equal(result.headers['Content-Type'],page.file.endsWith('.webp')?'image/webp':'image/png')
    }
    assert.ok(motion.voice?.url, 'selected-A motion voice is included')
    const voice = await read(motion.voice.url)
    assert.equal(voice.status, 200)
    assert.equal(voice.headers['Content-Type'], 'audio/wav')
    assert.equal(voice.bytes.toString('ascii', 0, 4), 'RIFF')
  }
}
for (const [voicePack, opening] of [['moonpet-maple', 'Hat in place'], ['moonpet-serena', '扶好小帽子']]) {
  await read('/dsh-moonpet/api/config', {}, 'PUT', JSON.stringify({ spritePack: 'yuzu', voicePack }))
  const next = await json('/dsh-moonpet/api/next')
  assert.equal(next.voicePack, voicePack)
  const pet = (await json('/dsh-moonpet/api/bootstrap')).pet
  const voice = pet.motions.find(motion => motion.id === 'personal').voice
  assert.ok(voice.text.startsWith(opening))
  for (const url of [next.voice.url, voice.url]) {
    const clip = await read(url)
    assert.equal(clip.status, 200)
    assert.equal(clip.bytes.toString('ascii', 0, 4), 'RIFF')
  }
}
console.log('Packed package smoke passed: states, motion assets, combined voice packs, UI routes and cross-origin guard.')
