import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { readZip, importPackZip, registerPackRepo } from '../lib/pack-import.js'

/** Build a tiny zip: stored or deflated entries. */
function makeZip(files) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data, deflate = false } of files) {
    const nameBuf = Buffer.from(name, 'utf8')
    const body = deflate ? zlib.deflateRawSync(data) : data
    const method = deflate ? 8 : 0
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, body)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(method, 10)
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

test('readZip reads stored and deflated entries', () => {
  const zip = makeZip([
    { name: 'a/hello.txt', data: Buffer.from('hello world'), deflate: true },
    { name: 'b/plain.json', data: Buffer.from('{"x":1}') },
    { name: 'c/dir/', data: Buffer.alloc(0) },
  ])
  const entries = readZip(zip)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].name, 'a/hello.txt')
  assert.equal(entries[0].data.toString(), 'hello world')
  assert.equal(entries[1].data.toString(), '{"x":1}')
})

test('a zip with an executable is refused only for that entry and cannot escape the pack folder', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-import-'))
  try {
    const zip = makeZip([
      { name: 'my pack/pack.json', data: Buffer.from(JSON.stringify({ id: 'test-import', displayName: 'Test Pack', description: 'x' })) },
      { name: 'my pack/sprites/idle.png', data: Buffer.from('fake-png-idle') },
      { name: 'my pack/sprites/thinking.webp', data: Buffer.from('fake-webp-thinking') },
      { name: 'my pack/run.exe', data: Buffer.from('MZ') },
      { name: '../../outside.png', data: Buffer.from('evil') },
    ])
    const result = importPackZip(zip, { packsRoot: tmp, fallbackName: 'whatever.zip' })
    assert.equal(result.id, 'test-import')
    assert.equal(result.spriteCount, 2)
    const dest = path.join(tmp, 'test-import')
    assert.ok(fs.existsSync(path.join(dest, 'sprites/idle.png')))
    assert.ok(!fs.existsSync(path.join(dest, 'run.exe')))
    assert.ok(!fs.existsSync(path.join(path.dirname(tmp), 'outside.png')))
    const pet = JSON.parse(fs.readFileSync(path.join(dest, 'pet.json'), 'utf8'))
    assert.equal(pet.sprites.idle, 'idle.png')
    assert.equal(pet.sprites.thinking, 'thinking.webp')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('registerPackRepo downloads a repository pack and records it', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moonpet-repo-'))
  try {
    const tree = {
      tree: [
        { path: 'pet/pack.json', type: 'blob', size: 40 },
        { path: 'pet/sprites/idle.png', type: 'blob', size: 10 },
        { path: 'README.md', type: 'blob', size: 100 },
      ],
    }
    const files = {
      'https://raw.githubusercontent.com/acme/pets/HEAD/pet/pack.json': JSON.stringify({ id: 'x', displayName: 'Acme Pet' }),
      'https://raw.githubusercontent.com/acme/pets/HEAD/pet/sprites/idle.png': 'fake-png-data',
    }
    const fetchImpl = async (url) => {
      if (url.startsWith('https://api.github.com/repos/acme/pets/git/trees/HEAD')) return { ok: true, status: 200, json: async () => tree }
      if (files[url]) return { ok: true, status: 200, arrayBuffer: async () => Buffer.from(files[url]) }
      return { ok: false, status: 404 }
    }
    const registryFile = path.join(tmp, 'registry.json')
    const packsRoot = path.join(tmp, 'packs')
    const result = await registerPackRepo('acme/pets', { packsRoot, registryFile, fetchImpl, now: () => 123 })
    assert.equal(result.id, 'gh-acme-pets')
    assert.equal(result.spriteCount, 1)
    const dest = path.join(packsRoot, 'gh-acme-pets')
    const meta = JSON.parse(fs.readFileSync(path.join(dest, 'pack.json'), 'utf8'))
    assert.equal(meta.id, 'gh-acme-pets')
    assert.ok(fs.existsSync(path.join(dest, 'sprites/idle.png')))
    assert.ok(!fs.existsSync(path.join(dest, 'README.md')))
    const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
    assert.equal(registry.packs['gh-acme-pets'].repo, 'acme/pets')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('registerPackRepo rejects malformed repository names before any network call', async () => {
  let called = 0
  const fetchImpl = async () => { called++; return { ok: false, status: 404 } }
  await assert.rejects(() => registerPackRepo('not a repo', { packsRoot: os.tmpdir(), fetchImpl }), /owner\/repo/)
  assert.equal(called, 0)
})
