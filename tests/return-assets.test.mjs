import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { readMotions } from '../lib/motions.js'

// Pages live in `motions/opt/` since the shipped sheets are re-encoded there;
// the recorded studies name them from `motions/`, so compare stems only.
const stemOf=file=>String(file).replace(/^opt\//, '').replace(/\.(png|webp)$/, '')
const fileOf=(action,frame)=>{const p=action.pages[action.frameMap[frame].page];return stemOf(typeof p==='string'?p:p.file)}
for(const id of ['whale','sakura','stella','yuzu'])test(`${id} dedicated return poses preserve the opening, idle endpoint and original audio`,()=>{
 const record=JSON.parse(fs.readFileSync(`docs/animation-studies/return-repair-20261117/${id}/registration.json`,'utf8'))
 const action=readMotions({dir:path.resolve('assets/packs',id)}).find(a=>a.id===(id==='whale'?'hug':'personal'))
 assert.equal(action.frames,24)
 const frames=action.frameMap.slice(15,23)
 assert.equal(new Set(frames.map(f=>`${f.page}:${f.cell}`)).size,8)
 assert.ok(frames.every(f=>stemOf(action.pages[f.page].file)==='return-20261117'))
 for(let i=0;i<15;i++){
  assert.equal(fileOf(action,i),fileOf(record.before,i));assert.equal(action.frameMap[i].cell,record.before.frameMap[i].cell)
  assert.deepEqual(action.registration.frames[i],record.before.registration.frames[i])
 }
 assert.equal(fileOf(action,23),fileOf(record.before,23));assert.deepEqual(action.registration.frames[23],record.before.registration.frames[23])
 assert.equal(createHash('sha256').update(fs.readFileSync(action.voice.abs)).digest('hex'),record.voiceSha256)
 assert.equal(new Set(action.frameMap.map(f=>f.page)).size,action.pages.length)
})
