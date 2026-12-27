import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { readMotions } from '../lib/motions.js'

// The shipped sheets are re-encoded into `motions/opt/`, so compare page stems
// rather than the recorded bare names.
const stemOf = file => String(file).replace(/^opt\//, '').replace(/\.(png|webp)$/, '')

for (const id of ['whale', 'sakura', 'stella', 'yuzu']) test(`${id} landing uses eight distinct repair poses and returns to the previous exact idle`, () => {
  const study = id === 'whale' ? 'landing-repair-20261117' : `cast-landing-repair-20261117/${id}`
  const report = JSON.parse(fs.readFileSync(`docs/animation-studies/${study}/registration.json`, 'utf8'))
  const action = readMotions({ dir: path.resolve('assets/packs', id) }).find(a => a.id === 'hop')
  const repair = action.frameMap.slice(15, 23)
  assert.equal(new Set(repair.map(f => `${f.page}:${f.cell}`)).size, 8)
  assert.ok(repair.every(f => stemOf(action.pages[f.page].file) === 'hop-landing-20261117'))
  // `abs` points at the shipped WebP under opt/; the hash in the study is the PNG original.
  const shipped = action.pages[repair[0].page].abs
  const original = path.join(path.dirname(path.dirname(shipped)), `${path.basename(shipped, '.webp')}.png`)
  assert.equal(createHash('sha256').update(fs.readFileSync(original)).digest('hex'), report.sha256)
  const oldPage = report.before.pages[report.before.frameMap[23].page]
  assert.equal(stemOf(action.pages[action.frameMap[23].page].file), stemOf(typeof oldPage === 'string' ? oldPage : oldPage.file))
  assert.equal(action.frameMap[23].cell, report.before.frameMap[23].cell)
  assert.deepEqual(action.registration.frames[23], report.before.registration.frames[23])
  for (let i = 15; i < 23; i++) assert.equal(action.registration.frames[i].scale, report.scale, 'knee bending must not resize the head')
  assert.equal(action.timings.length, 24)
  assert.equal(new Set(action.frameMap.map(f => f.page)).size, action.pages.length, 'unused pages must not be decoded')
})
