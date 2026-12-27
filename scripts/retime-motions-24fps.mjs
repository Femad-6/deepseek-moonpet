/**
 * Re-time every idle motion to ~24 fps: each frame lasts `--ms` milliseconds
 * (default 42 → 24 frames = 1008 ms = 23.8 fps) instead of the previous
 * 75–120 ms per frame (8–13 fps). Motion artwork and voice clips are unchanged.
 *
 *   node scripts/retime-motions-24fps.mjs            # apply
 *   node scripts/retime-motions-24fps.mjs --check    # verify only
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const frameMs = Number(process.argv.includes('--ms') ? process.argv[process.argv.indexOf('--ms') + 1] : 42)
const check = process.argv.includes('--check')
const backupDir = path.join(root, 'work', 'optimization-20261216', 'motions-before-24fps')

if (!Number.isFinite(frameMs) || frameMs < 40 || frameMs > 3000) {
  console.error('frame duration must be 40–3000 ms')
  process.exit(1)
}

let changed = 0
let checked = 0
for (const character of ['whale', 'sakura', 'stella', 'yuzu']) {
  const manifest = path.join(root, 'assets', 'packs', character, 'motions.json')
  const raw = fs.readFileSync(manifest, 'utf8')
  const actions = JSON.parse(raw)
  let dirty = false
  for (const action of actions) {
    if (!Array.isArray(action.timings)) continue
    checked++
    if (action.timings.every((t) => t === frameMs)) continue
    if (check) {
      console.error(`not re-timed: ${character}/${action.id}`)
      process.exitCode = 1
      continue
    }
    action.timings = action.timings.map(() => frameMs)
    dirty = true
  }
  if (!dirty || check) continue
  fs.mkdirSync(backupDir, { recursive: true })
  const backup = path.join(backupDir, `${character}-motions.json`)
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, raw, 'utf8')
  fs.writeFileSync(manifest, `${JSON.stringify(actions, null, 2)}\n`, 'utf8')
  changed++
}
console.log(JSON.stringify({ frameMs, fps: Math.round((1000 / frameMs) * 10) / 10, actions: checked, filesChanged: changed, mode: check ? 'check' : 'apply' }))
