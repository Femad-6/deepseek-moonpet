import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'

const home = path.resolve('work', `pet-codex-state-test-${Date.now()}`)
process.env.DSH_HOME = home
const packDir = path.join(home, 'dsh-moonpet/packs/codexcat')
fs.mkdirSync(packDir, { recursive: true })
fs.writeFileSync(path.join(packDir, 'pet.json'), JSON.stringify({ id: 'codexcat', displayName: 'Codex Cat', spriteVersionNumber: 2, spritesheetPath: 'spritesheet.webp' }))
const sheet = Buffer.alloc(48)
sheet.write('RIFF', 0, 'latin1'); sheet.writeUInt32LE(40, 4); sheet.write('WEBP', 8, 'latin1'); sheet.write('VP8X', 12, 'latin1')
sheet.writeUIntLE(128 - 1, 24, 3); sheet.writeUIntLE(176 - 1, 27, 3)
fs.writeFileSync(path.join(packDir, 'spritesheet.webp'), sheet)
fs.writeFileSync(path.join(home, '.dsh-moonpet.json'), JSON.stringify({ spritePack: 'codexcat', petEnabled: true, idleMotionEnabled: false }))

const { apply } = await import('../lib/index.js')
const routes = new Map(); const listeners = new Map()
apply({
  webServer: { register(r) { routes.set(r.path, r.handler); return () => {} }, tapIndex() { return () => {} } },
  credentials: { async resolve() { return null } },
  on(name, fn) { listeners.set(name, fn); return () => {} },
  effect(fn) { fn() },
})
async function read(route, method = 'GET', body = '') {
  return new Promise((resolve, reject) => {
    const req = new Readable({ read() {} }); req.url = route; req.method = method; req.headers = {}
    const res = { writeHead() {}, end(data) { resolve(JSON.parse(String(data))) } }
    Promise.resolve(routes.get(route.split('?')[0])(req, res)).catch(reject)
    req.push(body || null); if (body) req.push(null)
  })
}

test('a Codex pack drives state sprites as cells of its spritesheet', async () => {
  const result = await read('/dsh-moonpet/api/turn')
  assert.equal(result.pet.enabled, true)
  assert.equal(result.pet.sprite.file, 'spritesheet.webp')
  assert.deepEqual(result.pet.sprite.size, { w: 128, h: 176 })
  assert.equal(result.pet.sprite.crop.x, 0)
  assert.equal(result.pet.sprite.crop.y, 0)
  assert.equal(result.pet.sprite.crop.w, 16 / 128)
  assert.equal(result.pet.sprite.crop.h, 16 / 176)
  assert.match(result.pet.sprite.url, /cell=idle/)
  // 'done' is row 4 (jumping) of the Codex atlas.
  assert.equal(result.pet.interactionSprite.crop.y, (4 * 16) / 176)
})

test('a Codex pack has no random click sprites (only its state cells)', async () => {
  const result = await read('/dsh-moonpet/api/next?spritePack=codexcat')
  assert.equal(result.ok, true)
  assert.equal(result.sprite, null)
})
