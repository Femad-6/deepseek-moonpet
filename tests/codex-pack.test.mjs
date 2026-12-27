import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { createPackRegistry, pngSizeOfFile } from '../lib/packs.js'
import { importPackZip } from '../lib/pack-import.js'

/** Minimal WebP VP8X header the size parser understands (no pixel data needed for scanning). */
export function fakeWebp(width, height) {
  const b = Buffer.alloc(48)
  b.write('RIFF', 0, 'latin1')
  b.writeUInt32LE(40, 4)
  b.write('WEBP', 8, 'latin1')
  b.write('VP8X', 12, 'latin1')
  b.writeUIntLE(width - 1, 24, 3)
  b.writeUIntLE(height - 1, 27, 3)
  return b
}

function makeZip(files) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8')
    const body = zlib.deflateRawSync(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, body)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += 30 + nameBuf.length + body.length
  }
  const centralBuf = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, eocd])
}

test('a Codex v2 pet (8x11 spritesheet + pet.json) is recognised as a pack', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-codex-'))
  try {
    const dir = path.join(tmp, 'codexcat')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'pet.json'), JSON.stringify({ id: 'codexcat', displayName: 'Codex Cat', description: 'a cat', spriteVersionNumber: 2, spritesheetPath: 'spritesheet.webp' }))
    fs.writeFileSync(path.join(dir, 'spritesheet.webp'), fakeWebp(128, 176))
    assert.deepEqual(pngSizeOfFile(path.join(dir, 'spritesheet.webp')), { w: 128, h: 176 })
    const registry = createPackRegistry({ roots: [tmp] })
    const pack = registry.get('codexcat')
    assert.ok(pack, 'pack is discovered')
    assert.equal(pack.codex.version, 2)
    assert.equal(pack.codex.columns, 8)
    assert.equal(pack.codex.rows, 11)
    assert.equal(pack.codex.cellW, 16)
    assert.equal(pack.codex.cellH, 16)
    assert.ok(pack.sprites.includes('spritesheet.webp'))
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

test('importing a Codex .zip keeps its pet.json and creates a MoonPet pack.json', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-codex-zip-'))
  try {
    const pet = Buffer.from(JSON.stringify({ id: 'my-codex-cat', displayName: 'Codex Cat', description: 'a cat', spriteVersionNumber: 2, spritesheetPath: 'spritesheet.webp' }))
    const zip = makeZip([
      { name: 'my-codex-cat/pet.json', data: pet },
      { name: 'my-codex-cat/spritesheet.webp', data: fakeWebp(128, 176) },
    ])
    const result = importPackZip(zip, { packsRoot: tmp, fallbackName: 'upload.zip' })
    assert.equal(result.id, 'my-codex-cat')
    const dir = path.join(tmp, 'my-codex-cat')
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'pet.json'), 'utf8')), JSON.parse(pet.toString()))
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'))
    assert.equal(meta.displayName, 'Codex Cat')
    assert.equal(meta.codexPet, true)
    const registry = createPackRegistry({ roots: [tmp] })
    assert.equal(registry.get('my-codex-cat').codex.rows, 11)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})

test('a Codex v1 8x9 sheet is accepted as version 1', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-codex-v1-'))
  try {
    const dir = path.join(tmp, 'oldcat')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'pet.json'), JSON.stringify({ id: 'oldcat', spriteVersionNumber: 1, spritesheetPath: 'sheet.webp' }))
    fs.writeFileSync(path.join(dir, 'sheet.webp'), fakeWebp(64, 72))
    const pack = createPackRegistry({ roots: [tmp] }).get('oldcat')
    assert.equal(pack.codex.version, 1)
    assert.equal(pack.codex.rows, 9)
    assert.equal(pack.codex.cellW, 8)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
})
