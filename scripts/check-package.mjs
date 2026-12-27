import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { readMotions } from '../lib/motions.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const required=['package.json','cordis.patch.yml','README.md','LICENSE','THIRD_PARTY_NOTICES.md','assets/NOTICE.md','assets/icon.svg','lib/index.js','lib/client.js','lib/pet-state.js','assets/ui/dialog.png','assets/ui/dialog.json','assets/ui/dialog-blank.png','assets/ui/dialog-blank.json','assets/ui/settings.png','assets/ui/click.wav','assets/packs/moon/pack.json','assets/packs/moon/pet.json']
required.push('lib/focus.js', 'lib/focus-client.js', 'lib/alert-player.js', 'lib/atomic-write.js')
required.push('assets/ui/dialog-handdrawn.svg')
required.push('lib/motions.js')
required.push('lib/state-bus.js', 'lib/client-module.js', 'lib/pack-import.js')
for (const character of ['whale', 'sakura', 'stella', 'yuzu']) {
  required.push(`assets/packs/${character}/motions.json`)
  const declared = JSON.parse(fs.readFileSync(path.join(root, `assets/packs/${character}/motions.json`), 'utf8'))
  const motions = readMotions({dir:path.join(root,'assets/packs',character)})
  assert.equal(motions.length,declared.length,`Invalid catalog: ${character}`)
  for (const motion of motions) {
    required.push(`assets/packs/${character}/motions/${motion.file}`)
    for (const page of motion.pages || []) required.push(`assets/packs/${character}/motions/${typeof page==='string'?page:page.file}`)
    if (motion.voice) required.push(`assets/packs/${character}/motions/audio/${motion.voice.file}`)
  }
}
for (const sound of ['bells', 'chime', 'wind', 'harp', 'water', 'piano', 'pulse', 'voice', 'soft', 'digital', 'triple']) required.push(`assets/alerts/${sound}.wav`)
for (const character of ['whale', 'sakura', 'stella', 'yuzu']) {
  required.push(`assets/packs/${character}/pack.json`, `assets/packs/${character}/pet.json`)
  for (const state of ['idle','thinking','working','waiting','done','error','stopped','offline']) {
    // The WebP is the shipped sprite: `pet.json` names it and `pack.json` carries
    // the crop, so nothing at runtime needs the PNG. It stays in the working tree
    // only, which is what `sprites/.npmignore` enforces.
    required.push(`assets/packs/${character}/sprites/${state}.webp`)
  }
}
for (const [pack, states] of [['moon', ['idle', 'thinking', 'wave']]]) {
  for (const state of states) required.push(`assets/packs/${pack}/sprites/${state}.webp`)
}
for(const file of required)assert.ok(fs.existsSync(path.join(root,file)),`Missing ${file}`)
// Shipping the WebP only pays off if it really is smaller than the local original.
for (const file of required.filter((entry) => /\/sprites\/[^/]+\.webp$/.test(entry))) {
  const shipped = fs.statSync(path.join(root, file)).size
  const original = path.join(root, file.replace(/\.webp$/, '.png'))
  if (!fs.existsSync(original)) continue
  assert.ok(shipped < fs.statSync(original).size, `Shipped WebP must beat its PNG: ${file}`)
}
const npmCli=process.env.npm_execpath || path.join(path.dirname(process.execPath),'node_modules/npm/bin/npm-cli.js')
const run=spawnSync(process.execPath,[npmCli,'pack','--dry-run','--json','--ignore-scripts'],{cwd:root,encoding:'utf8',windowsHide:true})
assert.equal(run.status,0,run.stderr)
const [manifest]=JSON.parse(run.stdout)
const files=manifest.files.map(file=>file.path)
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
const icon=manifest.files.find(file=>file.path===pkg.icon)
assert.ok(icon,`Not packed: plugin icon ${pkg.icon}`)
assert.ok(icon.size>0 && icon.size<=256*1024,`Plugin icon is ${icon.size} bytes; DSH allows 1 to 262144`)
for (const file of required) assert.ok(files.includes(file), `Not packed: ${file}`)
for(const file of files){
  assert.ok(!/^(work|tests|\.github|node_modules|dist)\//.test(file),`Unexpected ${file}`)
  assert.ok(!file.startsWith('docs/animation-studies/'), `Preview material must not be packed twice: ${file}`)
  assert.ok(!file.includes('neri'),`Upstream demo ${file}`)
  assert.ok(!/(^|\/)(\.env|\.dsh|credentials)/.test(file),`Private ${file}`)
  assert.ok(!/^assets\/packs\/[^/]+\/sprites\/[^/]+\.png$/.test(file), `Sprite PNG originals stay local: ${file}`)
  assert.ok(!/^assets\/packs\/(whale|sakura|stella|yuzu)\/motions\/[^/]+\.(png|webp)$/.test(file), `Lossless atlas and PNG sources stay local: ${file}`)
  if (/^assets\/packs\/(whale|sakura|stella|yuzu)\/motions\/opt\/[^/]+\.webp$/.test(file)) {
    assert.ok(required.includes(file), `Only the pages the manifest plays ship: ${file}`)
  }
}
assert.equal(manifest.name,'dsh-moonpet')
// All 24 animations have rebuilt multi-page timelines; inactive originals are excluded.
assert.ok(manifest.size<150*1024*1024,`Release unexpectedly large (${manifest.size} bytes)`)
console.log(JSON.stringify({name:manifest.name,version:manifest.version,bytes:manifest.size,files:files.length},null,2))
