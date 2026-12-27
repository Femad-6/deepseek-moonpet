import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'

const home = path.resolve('work', `pet-state-api-test-${Date.now()}`)
process.env.DSH_HOME = home
const packDir = path.join(home, 'dsh-moonpet/packs/test')
fs.mkdirSync(path.join(packDir, 'sprites'), { recursive: true })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')
for (const file of ['idle.png', 'think.png']) fs.writeFileSync(path.join(packDir, 'sprites', file), png)
fs.writeFileSync(path.join(packDir, 'pack.json'), JSON.stringify({ id: 'test', defaultSprite: 'idle.png' }))
fs.writeFileSync(path.join(packDir, 'pet.json'), JSON.stringify({ sprites: { idle: 'idle.png', thinking: 'think.png' } }))
fs.writeFileSync(path.join(home, '.dsh-moonpet.json'), JSON.stringify({ spritePack: 'test', petEnabled: true }))

const { apply } = await import('../lib/index.js')

const routes = new Map()
const listeners = new Map()
let provided = null
apply({
  webServer: { register(r) { routes.set(r.path, r.handler); return () => {} }, tapIndex() { return () => {} } },
  credentials: { async resolve() { return null } },
  on(name, fn) { listeners.set(name, fn); return () => {} },
  effect(fn) { fn() },
  provide(name, value) { provided = { name, value }; return () => {} },
})

const send = (type, data, id = 'a') => listeners.get('session/event')({ id }, { type, data })
const tick = (ms = 260) => new Promise((resolve) => setTimeout(resolve, ms))

function openStream() {
  const chunks = []
  const req = new Readable({ read() {} })
  req.url = '/dsh-moonpet/api/events'
  req.method = 'GET'
  req.headers = {}
  const res = {
    headers: null,
    ended: false,
    writeHead(code, headers) { this.code = code; this.headers = headers },
    write(chunk) { chunks.push(String(chunk)) },
    end() { this.ended = true },
  }
  routes.get('/dsh-moonpet/api/events')(req, res)
  return { req, res, chunks, body: () => chunks.join('') }
}

test('the plugin registers a versioned state service for sibling plugins', () => {
  assert.equal(provided?.name, 'moonpet')
  assert.equal(provided.value.version, 1)
  const state = provided.value.getState()
  assert.equal(typeof state.status, 'string')
  assert.equal(typeof provided.value.subscribe, 'function')
})

test('a subscriber sees only real changes, not every session event', async () => {
  const seen = []
  const off = provided.value.subscribe((event) => seen.push(event))
  try {
    send('turn/start', { turn: 1 })
    await tick()
    assert.equal(seen.length, 1)
    assert.equal(seen[0].state.status, 'thinking')
    // A second tool event in the same turn must not wake the subscriber again
    // unless the aggregated state changes.
    send('turn/start', { turn: 1 })
    await tick()
    assert.equal(seen.length, 1)
    send('turn/end', { turn: 1, reason: { kind: 'completed' } })
    await tick()
    assert.equal(seen.length, 2)
    assert.equal(seen[1].state.status, 'done')
  } finally {
    off()
  }
})

test('the event stream opens with the current state and follows changes', async () => {
  const stream = openStream()
  assert.match(stream.res.headers['Content-Type'], /text\/event-stream/)
  assert.match(stream.body(), /event: state/)
  assert.match(stream.body(), /"status":/)
  const before = stream.chunks.length

  send('turn/start', { turn: 2 })
  await tick()
  const added = stream.chunks.slice(before).join('')
  assert.match(added, /"status":"thinking"/)
  assert.match(added, /^id: \d+/m)
  assert.match(added, /^event: state$/m)
})

test('closing the stream releases its subscription', () => {
  const subscriberCount = () => provided.value.subscribe(() => {})()
  const stream = openStream()
  stream.req.emit('close')
  assert.equal(stream.res.ended, true)
  // A publish after close must not write into the closed response.
  const before = stream.chunks.length
  send('turn/end', { turn: 2, reason: { kind: 'error' } })
  return tick().then(() => {
    assert.equal(stream.chunks.length, before)
    subscriberCount()
  })
})

test('a jump request is broadcast to every open event stream', async () => {
  const stream = openStream()
  const body = JSON.stringify({ sessionId: 'session-42' })
  const req = new Readable({ read() {} })
  req.url = '/dsh-moonpet/api/jump'
  req.method = 'POST'
  req.headers = {}
  const reply = await new Promise((resolve) => {
    const res = { writeHead() {}, end(data) { resolve(JSON.parse(String(data))) } }
    routes.get('/dsh-moonpet/api/jump')(req, res)
    req.push(body)
    req.push(null)
  })
  assert.equal(reply.ok, true)
  await tick(60)
  assert.match(stream.body(), /event: jump/)
  assert.match(stream.body(), /"sessionId":"session-42"/)
  stream.req.emit('close')
})
