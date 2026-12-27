import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import os from 'node:os'

function helpers() {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const context = vm.createContext({ setTimeout, clearTimeout })
  vm.runInContext(source.slice(source.indexOf('  function createMotionClock('), source.indexOf('  // ── motion rendering')), context)
  return context
}

test('voice cooldown is independent of motion, survives stop, and focus can mute without reserving a slot', () => {
  let time = 0
  const gate = helpers().createMotionVoiceGate({ now: () => time })
  const input = { enabled: true, volume: 1, cooldownSeconds: 120, muteDuringFocus: true }
  assert.equal(gate.reserve(1, { ...input, focus: { status: 'running', mode: 'work' } }), false)
  assert.equal(gate.reserve(1, input), true)
  assert.equal(gate.reserve(1, input), true, 'same run retains its decision')
  time = 30000
  assert.equal(gate.reserve(2, input), false)
  time = 120000
  assert.equal(gate.reserve(3, { ...input, volume: 0 }), false)
  assert.equal(gate.reserve(4, input), true)
  assert.equal(gate.allowed({ ...input, focus: { status: 'running', mode: 'work' } }), false)
  assert.equal(gate.allowed({ ...input, focus: { status: 'running', mode: 'break' } }), true)
})

test('motion clock exposes idle and next frame deadlines without continuous polling', () => {
  let time = 0
  const clock = helpers().createMotionClock({ now: () => time, random: () => 0 })
  const input = { allowed: true, pack: 'test', actions: [{ id: 'hop', timings: [100, 200] }], voiceEnabled: false }
  clock.step(input)
  assert.equal(clock.waitMs(), 20000)
  time = 20000; clock.step(input)
  assert.equal(clock.waitMs(), 100)
  time = 20100; clock.step(input)
  assert.equal(clock.waitMs(), 200)
  clock.reset()
  assert.equal(clock.waitMs(), 1000)
})

test('motion reader reuses validated catalogs and refreshes after its bounded lifetime', async () => {
  const { createMotionReader } = await import('../lib/motions.js')
  let time = 0
  const read = createMotionReader({ now: () => time, ttlMs: 2000 })
  const pack = { dir: path.resolve('assets/packs/whale') }
  const first = read(pack)
  assert.equal(first.length, 6)
  assert.equal(read(pack), first)
  time = 2001
  assert.equal(read(pack), first, 'unchanged dependencies keep the parsed catalog')
})

test('cached catalog observes manifest edits immediately and invalid assets after the refresh window', async () => {
  const { createMotionReader } = await import('../lib/motions.js')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-cache-'))
  fs.mkdirSync(path.join(dir, 'motions'))
  const file = path.join(dir, 'motions', 'sheet.png')
  fs.copyFileSync(path.resolve('assets/packs/whale/motions/hug.png'), file)
  const manifest = path.join(dir, 'motions.json')
  const action = { id: 'hug', file: 'sheet.png', columns: 4, rows: 2, frames: 8, timings: Array(8).fill(100) }
  fs.writeFileSync(manifest, JSON.stringify([action]))
  let time = 0
  const read = createMotionReader({ now: () => time })
  assert.equal(read({ dir })[0].id, 'hug')
  fs.writeFileSync(manifest, JSON.stringify([{ ...action, id: 'changed' }]))
  assert.equal(read({ dir })[0].id, 'changed')
  fs.writeFileSync(file, 'invalid PNG')
  time = 2001
  assert.equal(read({ dir }).length, 0)
  fs.copyFileSync(path.resolve('assets/packs/whale/motions/hug.png'), file)
  time = 4002
  assert.equal(read({ dir })[0].id, 'changed', 'asset repairs invalidate a rejected catalog too')
  // Keep the isolated temporary fixture for inspection; no directory deletion.
})
