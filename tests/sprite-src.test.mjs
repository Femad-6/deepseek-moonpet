import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')

/**
 * Evaluate just the capability probe and `spriteSrc` out of the client IIFE.
 *
 * `const` bindings stay inside the script, so the slice ends with an explicit
 * hand-off through the context's global.
 */
function load({ webp }) {
  const start = source.indexOf('  const SPRITE_WEBP = ')
  const end = source.indexOf('  /**', source.indexOf('  function spriteSrc('))
  assert.notEqual(start, -1, 'SPRITE_WEBP probe is gone')
  assert.notEqual(end, -1, 'spriteSrc is gone')
  const context = vm.createContext({
    document: {
      createElement: () => ({ toDataURL: () => (webp ? 'data:image/webp;base64,AAAA' : 'data:image/png;base64,AAAA') }),
    },
    ROUTE: '/dsh-moonpet',
  })
  vm.runInContext(`${source.slice(start, end)}\n;globalThis.__probe = { SPRITE_WEBP, spriteSrc }`, context)
  return context.__probe
}

test('a webp-capable client asks the sprite route for the derivative', () => {
  const probe = load({ webp: true })
  assert.equal(probe.SPRITE_WEBP, true)
  assert.equal(
    probe.spriteSrc('/dsh-moonpet/asset/sprite?pack=whale&file=idle.png&v=12-345'),
    '/dsh-moonpet/asset/sprite?pack=whale&file=idle.png&v=12-345&fmt=webp',
  )
})

test('the marker is not added twice', () => {
  const probe = load({ webp: true })
  const once = probe.spriteSrc('/dsh-moonpet/asset/sprite?pack=whale&file=idle.png')
  assert.equal(probe.spriteSrc(once), once)
})

test('a client without webp, or art from anywhere else, keeps the plain url', () => {
  const plain = '/dsh-moonpet/asset/sprite?pack=whale&file=idle.png'
  assert.equal(load({ webp: false }).spriteSrc(plain), plain)
  const probe = load({ webp: true })
  assert.equal(probe.spriteSrc('/dsh-moonpet/asset/ui/dialog.png'), '/dsh-moonpet/asset/ui/dialog.png')
  assert.equal(probe.spriteSrc(''), '')
  assert.equal(probe.spriteSrc(undefined), undefined)
})

test('a decoder that throws is treated as no webp support', () => {
  const start = source.indexOf('  const SPRITE_WEBP = ')
  const end = source.indexOf('\n', source.indexOf('})()', start)) + 1
  const context = vm.createContext({
    document: { createElement: () => { throw new Error('canvas unavailable') } },
  })
  vm.runInContext(`${source.slice(start, end)}\n;globalThis.__webp = SPRITE_WEBP`, context)
  assert.equal(context.__webp, false)
})
