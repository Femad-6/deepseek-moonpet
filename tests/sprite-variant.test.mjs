import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pickSpriteVariant, variantPathFor } from '../lib/sprite-variant.js'

const abs = path.join(os.tmpdir(), 'pack', 'sprites', 'idle.png')

test('a derivative only answers a request that asked for webp', () => {
  const io = { existsSync: () => true, sizeOf: (p) => (p === variantPathFor(abs) ? 10 : 100) }
  assert.equal(pickSpriteVariant(abs, null, io), null)
  assert.equal(pickSpriteVariant(abs, '', io), null)
  assert.equal(pickSpriteVariant(abs, 'png', io), null)
  assert.deepEqual(pickSpriteVariant(abs, 'WEBP', io), { abs: variantPathFor(abs), mime: 'image/webp' })
})

test('the derivative sits in opt/ beside the original, same stem', () => {
  assert.equal(variantPathFor(abs), path.join(os.tmpdir(), 'pack', 'sprites', 'opt', 'idle.webp'))
})

test('a missing or larger derivative falls back to the original', () => {
  assert.equal(pickSpriteVariant(abs, 'webp', { existsSync: () => false, sizeOf: () => 1 }), null)
  const sizes = new Map([[variantPathFor(abs), 400], [abs, 400]])
  assert.equal(pickSpriteVariant(abs, 'webp', { existsSync: () => true, sizeOf: (p) => sizes.get(p) }), null)
})

test('an unreadable derivative is not worth a failed request', () => {
  const io = { existsSync: () => true, sizeOf: () => { throw new Error('EACCES') } }
  assert.equal(pickSpriteVariant(abs, 'webp', io), null)
})

test('a pack that keeps its PNG can still offer a WebP beside it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-pack-'))
  try {
    const sprites = path.join(dir, 'sprites')
    fs.mkdirSync(path.join(sprites, 'opt'), { recursive: true })
    const png = path.join(sprites, 'idle.png')
    fs.writeFileSync(png, Buffer.alloc(2048, 1))
    const derived = variantPathFor(png)
    fs.writeFileSync(derived, Buffer.alloc(256, 2))
    assert.deepEqual(pickSpriteVariant(png, 'webp'), { abs: derived, mime: 'image/webp' })
    assert.equal(pickSpriteVariant(png, null), null)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('the built-in packs ship the WebP itself, with no derivative left behind', () => {
  const packs = fileURLToPath(new URL('../assets/packs/', import.meta.url))
  for (const id of ['moon', 'whale', 'sakura', 'stella', 'yuzu']) {
    const sprites = path.join(packs, id, 'sprites')
    assert.ok(!fs.existsSync(path.join(sprites, 'opt')), `${id} still has a sprites/opt duplicate`)
    const pet = JSON.parse(fs.readFileSync(path.join(packs, id, 'pet.json'), 'utf8'))
    for (const [state, file] of Object.entries(pet.sprites)) {
      assert.match(file, /\.webp$/, `${id}/${state} should name the shipped WebP`)
      assert.ok(fs.existsSync(path.join(sprites, file)), `${id}/${state} is missing ${file}`)
    }
    const meta = JSON.parse(fs.readFileSync(path.join(packs, id, 'pack.json'), 'utf8'))
    assert.match(meta.defaultSprite, /\.webp$/, `${id} defaultSprite should name the shipped WebP`)
    assert.ok(meta.crop, `${id} must declare a crop now that the PNG is not shipped`)
  }
})
