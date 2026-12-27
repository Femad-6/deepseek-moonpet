/**
 * Promote `sprites/opt/*.webp` to be the shipped sprite, and put the PNG back
 * where it belongs: a local original.
 *
 * The Host used to need the PNG at runtime — for the alpha crop and the intrinsic
 * size — so the PNG had to ship, and WebP could only ride along as an extra file
 * under `opt/`. Both facts are now declared instead of detected: `pet.json` names
 * the WebP, `pack.json` carries the crop, and `pngSizeOfFile` reads a WebP header
 * just as well. So the package can ship one file per state instead of two.
 *
 * What this script does, per built-in pack:
 *   - copies `sprites/opt/<state>.webp` to `sprites/<state>.webp`;
 *   - rewrites `pet.json` and `pack.json` (`defaultSprite`) to the WebP names;
 *   - freezes the crop the Host used to detect from the PNG into `pack.json`,
 *     but only for packs that never declared one — the declared crop is what the
 *     client was already using;
 *   - writes `sprites/.npmignore` with `*.png`, so the originals stay in the
 *     working tree and out of the tarball;
 *   - removes `sprites/opt/`, which is now a duplicate.
 *
 * Run once after `optimize-sprite-webp.py`. The PNG originals are not deleted.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { pngVisibleCrop } from '../lib/png-alpha.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packsRoot = path.join(root, 'assets', 'packs')
const builtIn = ['moon', 'whale', 'sakura', 'stella', 'yuzu']

const summary = []

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

for (const id of builtIn) {
  const packDir = path.join(packsRoot, id)
  const spriteDir = path.join(packDir, 'sprites')
  const optDir = path.join(spriteDir, 'opt')
  if (!fs.existsSync(optDir)) {
    summary.push({ pack: id, skipped: 'no sprites/opt' })
    continue
  }

  const derivatives = fs.readdirSync(optDir).filter((name) => name.toLowerCase().endsWith('.webp'))
  const promoted = []
  for (const name of derivatives) {
    const target = path.join(spriteDir, name)
    fs.copyFileSync(path.join(optDir, name), target)
    promoted.push(name)
  }

  const petFile = path.join(packDir, 'pet.json')
  const pet = readJson(petFile)
  for (const [state, file] of Object.entries(pet.sprites || {})) {
    if (typeof file === 'string' && /\.png$/i.test(file)) pet.sprites[state] = file.replace(/\.png$/i, '.webp')
  }
  writeJson(petFile, pet)

  const packFile = path.join(packDir, 'pack.json')
  const meta = readJson(packFile)
  const previousDefault = meta.defaultSprite
  if (typeof meta.defaultSprite === 'string') meta.defaultSprite = meta.defaultSprite.replace(/\.png$/i, '.webp')
  let frozenCrop = null
  if (!meta.crop) {
    // The pack never declared a crop, so the Host derived it from the default
    // sprite's alpha box. Freeze that number before the PNG stops shipping.
    const source = path.join(spriteDir, String(previousDefault || 'idle.png'))
    const detected = pngVisibleCrop(fs.readFileSync(source))
    if (detected) {
      frozenCrop = { x: detected.x, y: detected.y, w: detected.w, h: detected.h }
      meta.crop = frozenCrop
    }
  }
  writeJson(packFile, meta)

  fs.writeFileSync(
    path.join(spriteDir, '.npmignore'),
    '# Local originals kept for re-generation; the package ships the WebP.\n*.png\n',
    'utf8',
  )
  fs.rmSync(optDir, { recursive: true, force: true })

  summary.push({ pack: id, promoted: promoted.length, defaultSprite: meta.defaultSprite, frozenCrop })
}

console.log(JSON.stringify(summary, null, 2))
