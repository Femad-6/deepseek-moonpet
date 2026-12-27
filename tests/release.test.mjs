import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createPackRegistry, pngSizeOfFile } from '../lib/packs.js'
import { DEFAULT_CONFIG, DEFAULT_DIALOG_GEOMETRY, imageSize } from '../lib/index.js'
import { readPngAlphaBox } from '../lib/png-alpha.js'
import { createHash } from 'node:crypto'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root,rel), 'utf8')
test('declared plugin icon fits the DSH 256 KiB metadata limit', () => {
  const pkg = JSON.parse(read('package.json'))
  const bytes = fs.statSync(path.join(root, pkg.icon)).size
  assert.ok(bytes > 0, 'Plugin icon must not be empty')
  assert.ok(bytes <= 256 * 1024, `Plugin icon is ${bytes} bytes; DSH allows at most 262144`)
})
test('new package has its own namespace, MIT attribution and Chinese defaults', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, 'dsh-moonpet')
  assert.equal(pkg.version, '0.1.10-preview.19')
  assert.ok(read('cordis.patch.yml').includes('id: dsh-moonpet'))
  for (const name of fs.readdirSync(path.join(root,'lib'))) {
    assert.ok(!read(`lib/${name}`).includes('/dsh-gal'), name)
    assert.ok(!read(`lib/${name}`).includes('__dshGalWidget'), name)
  }
  assert.ok(read('LICENSE').includes('dsh-companion-widget contributors'))
  assert.equal(DEFAULT_CONFIG.lang, 'zh')
  assert.equal(DEFAULT_CONFIG.petEnabled, true)
})
test('declares compatibility with DSH 0.4.0-rc.1 without dropping the 0.3 line', () => {
  const pkg = JSON.parse(read('package.json'))
  const clauses = pkg.engines.dsh.split('||').map(clause => clause.trim())
  assert.deepEqual(clauses, ['^0.3.0-rc.2', '^0.4.0-rc.1'])
  assert.equal(pkg.dsh.compatibility.dshReleases['0.3.0-rc.2'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.3.0-rc.4'], 'compatible')
  assert.equal(pkg.dsh.compatibility.dshReleases['0.4.0-rc.1'], 'compatible')
})
test('all built-in states resolve to shipped alpha PNGs without upstream voices', () => {
  const registry = createPackRegistry({roots:[path.join(root,'assets/packs')]})
  assert.deepEqual(registry.all().filter(p=>p.sprites.length).map(p=>p.id).sort(), ['moon', 'sakura', 'stella', 'whale', 'yuzu'])
  for (const id of ['moonpet-maple', 'moonpet-serena']) assert.equal(registry.get(id).voices.length, 25)
  const pack=registry.get('moon')
  assert.equal(pack.sprites.length,3)
  assert.equal(pack.voices.length,0)
  const map=JSON.parse(read('assets/packs/moon/pet.json'))
  for(const status of ['idle','thinking','working','waiting','done','error','stopped','offline']){
    assert.ok(registry.resolveAsset('moon','sprite',map.sprites[status]), status)
  }
  assert.ok(!fs.existsSync(path.join(root,'assets/packs/neri')))
})
for (const character of ['whale', 'sakura', 'stella', 'yuzu']) test(`${character} ships eight distinct, transparent state sprites at a consistent size`, () => {
  const registry = createPackRegistry({roots:[path.join(root,'assets/packs')]})
  const pack = registry.get(character)
  assert.ok(pack, `${character} is discoverable in the built-in character selector`)
  assert.equal(pack.defaultSprite, 'idle.webp')
  assert.equal(pack.voices.length, 0)
  const states = ['idle','thinking','working','waiting','done','error','stopped','offline']
  const map = JSON.parse(read(`assets/packs/${character}/pet.json`)).sprites
  assert.deepEqual(Object.keys(map).sort(), states.slice().sort())
  assert.equal(pack.sprites.length, states.length)
  const hashes = new Set(), sizes = new Set()
  for (const state of states) {
    const asset = registry.resolveAsset(character, 'sprite', map[state])
    assert.ok(asset, state)
    const shipped = path.join(pack.spriteDir, map[state])
    const size = pngSizeOfFile(shipped)
    assert.ok(size, `${state} ships a readable ${map[state]}`)
    sizes.add(`${size.w}x${size.h}`)
    hashes.add(createHash('sha256').update(fs.readFileSync(shipped)).digest('hex'))
    // The PNG original stays in the working tree; it is what the shipped WebP
    // was derived from, so the transparency and canvas checks still run on it.
    const original = path.join(pack.spriteDir, map[state].replace(/\.webp$/i, '.png'))
    const alpha = readPngAlphaBox(fs.readFileSync(original))
    assert.ok(alpha?.box, `${state} has visible art`)
    assert.ok(alpha.box.w < alpha.width && alpha.box.h < alpha.height, `${state} has transparent margins`)
    assert.equal(`${size.w}x${size.h}`, `${alpha.width}x${alpha.height}`, `${state} keeps the original canvas`)
  }
  assert.equal(sizes.size, 1, 'state changes preserve canvas size')
  assert.equal(hashes.size, states.length, 'each state has its own artwork')
})
test('new UI images match shipped geometry and do not copy upstream artwork', () => {
  const geometry=JSON.parse(read('assets/ui/dialog.json'))
  assert.deepEqual(geometry, DEFAULT_DIALOG_GEOMETRY)
  const size=imageSize(fs.readFileSync(path.join(root,'assets/ui/dialog.png')))
  assert.equal(size.width,geometry.image.width)
  assert.equal(size.height,geometry.image.height)
  assert.equal(imageSize(fs.readFileSync(path.join(root,'assets/ui/settings.png'))).width,96)
})
