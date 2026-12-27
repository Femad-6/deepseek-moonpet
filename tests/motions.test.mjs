import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { test } from 'node:test'

test('motion clock waits, avoids repeats, finishes and cancels on task or pack change', () => {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const start = source.indexOf('  function createMotionClock(')
  assert.notEqual(start, -1, 'motion clock must exist')
  const end = source.indexOf('  // ── motion rendering', start)
  const context = vm.createContext({})
  vm.runInContext(source.slice(start, end), context)
  let time = 0
  const clock = context.createMotionClock({ now: () => time, random: () => 0 })
  const actions = [{ id: 'a', timings: [100, 200] }, { id: 'b', timings: [100, 200] }]
  const input = { allowed: true, pack: 'whale', actions }
  assert.equal(clock.step(input), null)
  time = 19999; assert.equal(clock.step(input), null)
  time = 20000; assert.equal(clock.step(input).action.id, 'a')
  time = 20100; assert.equal(clock.step(input).frame, 1)
  time = 20300; assert.equal(clock.step(input), null)
  time = 40300; assert.equal(clock.step(input).action.id, 'b')
  assert.equal(clock.step({ ...input, allowed: false }), null)
  time = 50000; assert.equal(clock.step(input), null, 'busy time must not queue a replay')
  assert.equal(clock.step(input, true).action.id, 'a')
  assert.equal(clock.step({ ...input, pack: 'sakura' }), null)
  assert.equal(clock.step({ ...input, allowed: false }, true), null, 'manual preview cannot override task priority')
})

test('all four packs ship six resolvable motions outside the ordinary sprite pool', async () => {
  const { readMotions } = await import('../lib/motions.js')
  const { createPackRegistry } = await import('../lib/packs.js')
  const root = new URL('../assets/packs/', import.meta.url)
  const registry = createPackRegistry({ roots: [root.pathname.replace(/^\/(\w:)/, '$1')] })
  for (const id of ['whale', 'sakura', 'stella', 'yuzu']) {
    const pack = registry.get(id)
    const actions = readMotions(pack)
    assert.equal(actions.length, 6, id)
    assert.equal(actions.reduce((sum, a) => sum + a.timings.length, 0), 144)
    for (const action of actions) {
      assert.ok(fs.existsSync(action.abs))
      assert.ok(!pack.sprites.includes(path.basename(action.abs)))
      assert.equal(action.timings.length, action.frames)
      assert.ok(action.voice?.abs && fs.existsSync(action.voice.abs), `${id}/${action.id} has selected-A audio`)
    }
  }
})

test('each rebuilt wave resolves three sheets and fixed-body registration', async () => {
  const { readMotions } = await import('../lib/motions.js')
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const start = source.indexOf('  function motionFrameGeometry(')
  assert.notEqual(start, -1)
  const context = vm.createContext({})
  vm.runInContext(source.slice(start, source.indexOf('  // ── motion rendering', start)), context)
  for (const id of ['whale', 'sakura', 'stella', 'yuzu']) {
   const dir = path.resolve('assets/packs', id)
   const wave = readMotions({ dir }).find(action => action.id === 'wave')
   assert.equal(wave.frames, 24)
   assert.equal(wave.pages.length, 3)
   assert.equal(wave.registration.frames.length, 24)
   for (const page of wave.pages) assert.ok(fs.existsSync(page.abs))
   for (let frame = 0; frame < 24; frame++) {
    const geometry = context.motionFrameGeometry(wave, frame, 384, 512)
    assert.equal(geometry.page, Math.floor(frame / 8))
    assert.equal(geometry.sx, (frame % 4) * 384)
    assert.equal(geometry.sy, (Math.floor(frame / 4) % 2) * 512)
    assert.ok(Math.abs(geometry.dx - wave.registration.frames[frame].dx) < 0.001)
    assert.ok(Math.abs(geometry.dh - 512 * wave.registration.frames[frame].scale) < 0.001)
   }
  }
})

test('motion holds its last frame for the voice, and can wait for media without changing run identity', () => {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const context = vm.createContext({})
  vm.runInContext(source.slice(source.indexOf('  function createMotionClock('), source.indexOf('  // ── motion rendering')), context)
  let time = 0
  const clock = context.createMotionClock({ now: () => time, random: () => 0 })
  const input = { allowed: true, pack: 'test', actions: [{ id: 'wave', timings: [100, 200], voice: { seconds: 1 } }] }
  const first = clock.step(input, true)
  time = 200; clock.sync(first.run)
  assert.equal(clock.step(input).run, first.run)
  time = 700; assert.equal(clock.step(input).frame, 1)
  time = 1300; assert.equal(clock.step(input), null)
})

test('motion audio cancels late loads, prevents duplicate playback, follows volume and does not retry rejected autoplay', async () => {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const start = source.indexOf('  function createMotionAudio(')
  assert.notEqual(start, -1)
  const context = vm.createContext({ setTimeout, clearTimeout })
  vm.runInContext(source.slice(start, source.indexOf('  // ── motion rendering', start)), context)
  const made = [], loads = []
  let volume = 0.5, allowed = true
  const player = context.createMotionAudio({
    loadSource: () => new Promise(resolve => loads.push(resolve)), getVolume: () => volume, allowed: () => allowed,
    makeAudio: src => { const audio = { src, volume: 0, paused: false, plays: 0, addEventListener() {}, removeAttribute() {}, load() {}, pause() { this.paused = true }, async play() { this.plays++ } }; made.push(audio); return audio },
  })
  const stale = player.start('old', '/old.wav'); player.stop(); loads.shift()('/old.wav'); await stale
  assert.equal(made.length, 0, 'cancelled load must never reach the speakers')
  const active = player.start('new', '/new.wav'); loads.shift()('/new.wav'); await active
  assert.equal(made[0].plays, 1); assert.equal(made[0].volume, 0.5)
  await player.start('new', '/new.wav'); assert.equal(loads.length, 0)
  player.setVolume(0); assert.equal(made[0].volume, 0)
  player.stop(); assert.equal(made[0].paused, true)
  volume = 0; await player.start('muted', '/muted.wav'); assert.equal(loads.length, 0)
  volume = 1; const late = player.start('blocked', '/blocked.wav'); allowed = false; loads.shift()('/blocked.wav'); await late
  assert.equal(made.length, 1)
  const rejected = context.createMotionAudio({ loadSource: async url => url, getVolume: () => 1, allowed: () => true,
    makeAudio: () => ({ addEventListener() {}, pause() {}, removeAttribute() {}, load() {}, play: async () => { throw Error('NotAllowedError') } }) })
  assert.equal(await rejected.start('blocked', '/voice.wav'), false)
  assert.equal(await rejected.start('blocked', '/voice.wav'), false)
  rejected.stop()
})

test('motion manifests reject traversal, invalid timing, crop and oversized inputs', async () => {
  const { readMotions } = await import('../lib/motions.js')
  const dir = path.resolve('work', `motions-${Date.now()}`)
  fs.mkdirSync(path.join(dir, 'motions'), { recursive: true })
  const source = new URL('../assets/packs/whale/motions/hug.png', import.meta.url)
  fs.copyFileSync(source, path.join(dir, 'motions', 'hug.png'))
  const valid = { id: 'hug', file: 'hug.png', columns: 4, rows: 2, frames: 8, timings: Array(8).fill(100) }
  const write = actions => fs.writeFileSync(path.join(dir, 'motions.json'), JSON.stringify(actions))
  write([valid]); assert.equal(readMotions({ dir }).length, 1)
  for (const patch of [{ file: '../motions/hug.png' }, { timings: [-1] }, { columns: 0 }, { frames: 1000 }, { rowRanges: [[0,999999],[0,2]] }]) {
    write([{ ...valid, ...patch }]); assert.deepEqual(readMotions({ dir }), [])
  }
  write(Array(25).fill(valid)); assert.deepEqual(readMotions({ dir }), [])
  write([{ ...valid, voice: { file: '../outside.wav', seconds: 1 } }])
  assert.equal(readMotions({ dir }).length, 1, 'invalid audio degrades to a silent motion')
  assert.equal(readMotions({ dir })[0].voice, undefined)
  write([{ ...valid, pages: ['hug.png', '../hug.png'], frames: 16, timings: Array(16).fill(100) }])
  assert.deepEqual(readMotions({ dir }), [], 'every page path is validated')
  write([{ ...valid, registration: { reference: { width: 384, height: 512 }, frames: Array(8).fill({ scale: 0, dx: 0, dy: 0 }) } }])
  assert.deepEqual(readMotions({ dir }), [], 'invalid registration cannot reach the canvas')
  fs.writeFileSync(path.join(dir,'motions.json'),JSON.stringify([valid])+' '.repeat(129*1024))
  assert.deepEqual(readMotions({dir}),[],'oversized motion manifests remain bounded')
})
