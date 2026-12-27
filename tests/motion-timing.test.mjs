import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('every idle motion is re-timed to ~24 fps (42 ms per frame)', () => {
  for (const character of ['whale', 'sakura', 'stella', 'yuzu']) {
    const actions = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'packs', character, 'motions.json'), 'utf8'))
    assert.equal(actions.length, 6, character)
    for (const action of actions) {
      assert.equal(action.timings.length, 24, `${character}/${action.id} frames`)
      assert.ok(action.timings.every((ms) => ms === 42), `${character}/${action.id} should run at 42 ms/frame`)
      const fps = 1000 / (action.timings.reduce((sum, ms) => sum + ms, 0) / action.timings.length)
      assert.ok(fps > 23 && fps < 25, `${character}/${action.id} fps ${fps}`)
    }
  }
})

test('built-in packs and motions carry English display names for the English UI', () => {
  for (const id of ['moon', 'whale', 'sakura', 'stella', 'yuzu', 'moonpet-maple', 'moonpet-serena']) {
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'packs', id, 'pack.json'), 'utf8'))
    assert.ok(meta.displayNameEn && !/[\u4e00-\u9fff]/.test(meta.displayNameEn), `${id} displayNameEn`)
  }
  for (const character of ['whale', 'sakura', 'stella', 'yuzu']) {
    const actions = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'packs', character, 'motions.json'), 'utf8'))
    for (const action of actions) assert.ok(action.nameEn && !/[\u4e00-\u9fff]/.test(action.nameEn), `${character}/${action.id} nameEn`)
  }
})

test('the widget carries an English UI dictionary and the language toggle', () => {
  const source = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  assert.ok(source.includes('const UI_EN = {'))
  assert.ok(source.includes("function t(text)"))
  assert.ok(source.includes('function localizeDom(scope)'))
  assert.ok(source.includes("window.__dshMoonPetT = t"))
  assert.ok(source.includes('Taking you there'))
})
