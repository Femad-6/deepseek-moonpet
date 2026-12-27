import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createMotionReader } from '../lib/motions.js'

const webp=Buffer.from('UklGRiAAAABXRUJQVlA4TBMAAAAvAQAAEA8w//sfD/wPBxWI6H8AAA==','base64')
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8Dwn+E/QwMAEHkDfiHA/Y0AAAAASUVORK5CYII=','base64')
test('motion reader accepts lossless WebP and observes modified and repaired WebP dependencies',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'moonpet-webp-'));fs.mkdirSync(path.join(dir,'motions'))
 const image=path.join(dir,'motions','sheet.webp');fs.writeFileSync(image,webp)
 fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([{id:'wave',file:'sheet.webp',columns:2,rows:1,frames:2,timings:[100,100],pages:['sheet.webp']}]))
 let time=0;const read=createMotionReader({now:()=>time})
 const actions=read({dir});assert.equal(actions.length,1);assert.deepEqual(actions[0].size,{w:2,h:1})
 fs.writeFileSync(image,'invalid image');time=2001;assert.equal(read({dir}).length,0)
 fs.writeFileSync(image,webp);time=4002;assert.equal(read({dir}).length,1)
})

test('PNG-compatible manifests select validated WebP alternatives and recover through PNG fallback',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'moonpet-alternate-'));fs.mkdirSync(path.join(dir,'motions'))
 const primary=path.join(dir,'motions','sheet.png'),alternative=path.join(dir,'motions','sheet.webp')
 fs.writeFileSync(primary,png);fs.writeFileSync(alternative,webp)
 const action={id:'wave',file:'sheet.png',columns:2,rows:1,frames:2,timings:[100,100],pages:['sheet.png'],alternates:{'sheet.png':'sheet.webp'}}
 fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([action]))
 let time=0;const read=createMotionReader({now:()=>time})
 assert.equal(read({dir})[0].file,'sheet.webp')
 fs.writeFileSync(alternative,'bad image');time=2001
 assert.equal(read({dir})[0].file,'sheet.png')
 fs.writeFileSync(alternative,webp);time=4002
 assert.equal(read({dir})[0].file,'sheet.webp','repair must refresh even when primary metadata did not change')
 fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([{...action,alternates:{'sheet.png':'../outside.webp'}}]))
 assert.equal(read({dir})[0].file,'sheet.png','alternatives cannot escape the motions directory')
 fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([{...action,file:'../escape.png',alternates:{'../escape.png':'sheet.webp'}}]))
 assert.equal(read({dir}).length,0,'an alternate cannot make a malformed primary name valid')
})

test('packaged manifests can resolve WebP alternatives without shipping redundant primary PNGs',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'moonpet-packaged-webp-'));fs.mkdirSync(path.join(dir,'motions'))
 fs.writeFileSync(path.join(dir,'motions','sheet.webp'),webp)
 fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([{id:'wave',file:'sheet.png',columns:2,rows:1,frames:2,timings:[100,100],alternates:{'sheet.png':'sheet.webp'}}]))
 assert.equal(createMotionReader()({dir})[0]?.file,'sheet.webp')
})
