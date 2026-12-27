/**
 * Character-pack import: a .zip from the user's disk, or a GitHub repository
 * registered by owner/repo.
 *
 * Both end up as an ordinary folder under `<DSH_HOME>/dsh-moonpet/packs/<id>/`
 * — the same layout a pack dropped there by hand already has. Nothing about the
 * runtime changes: `packs.js` scans that folder on the next read.
 *
 * Input is untrusted. A zip may not escape the pack folder, may not carry
 * executable content, and may not be a decompression bomb: every entry name is
 * normalised and checked, only image/audio/text extensions are written, and
 * entry count / per-file / total uncompressed sizes are bounded.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ALLOWED_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|wav|mp3|ogg|oga|m4a|aac|flac|json|csv|md|txt)$/i
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp)$/i
const STATES = ['idle', 'thinking', 'working', 'waiting', 'done', 'error', 'stopped', 'offline']

const LIMITS = {
  maxEntries: 3000,
  maxFile: 16 * 1024 * 1024,
  maxTotal: 160 * 1024 * 1024,
  maxFiles: 400,
}

/**
 * Read a zip archive from memory (central directory → local headers).
 * Supports stored (0) and deflate (8) entries; zip64 is rejected.
 */
export function readZip(buf, limits = LIMITS) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('不是有效的 zip 文件')
  // End of central directory record: scan backwards for its signature.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 zip 文件（找不到目录）')
  const count = buf.readUInt16LE(eocd + 10)
  let offset = buf.readUInt32LE(eocd + 16)
  if (count === 0xffff || offset === 0xffffffff) throw new Error('不支持 zip64 压缩包')
  if (count > limits.maxEntries) throw new Error(`压缩包条目过多（${count}）`)
  const out = []
  let total = 0
  for (let n = 0; n < count; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('zip 目录损坏')
    const method = buf.readUInt16LE(offset + 10)
    const compressed = buf.readUInt32LE(offset + 20)
    const uncompressed = buf.readUInt32LE(offset + 24)
    const nameLen = buf.readUInt16LE(offset + 28)
    const extraLen = buf.readUInt16LE(offset + 30)
    const commentLen = buf.readUInt16LE(offset + 32)
    const localOffset = buf.readUInt32LE(offset + 42)
    const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8')
    offset += 46 + nameLen + extraLen + commentLen
    if (name.endsWith('/')) continue // directory entry
    if (uncompressed > limits.maxFile) throw new Error(`文件过大：${name}`)
    total += uncompressed
    if (total > limits.maxTotal) throw new Error('压缩包解压后体积过大')
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('zip 本地文件头损坏')
    const localNameLen = buf.readUInt16LE(localOffset + 26)
    const localExtraLen = buf.readUInt16LE(localOffset + 28)
    const start = localOffset + 30 + localNameLen + localExtraLen
    const raw = buf.subarray(start, start + compressed)
    let data
    if (method === 0) data = Buffer.from(raw)
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: limits.maxFile })
    else throw new Error(`不支持的压缩方式（${method}）：${name}`)
    if (data.length > limits.maxFile) throw new Error(`文件过大：${name}`)
    out.push({ name, data })
  }
  return out
}

/** Normalise a zip entry name; null when it is unsafe or irrelevant. */
function safeEntryName(raw) {
  const name = String(raw || '').replace(/\\/g, '/')
  if (!name || name.startsWith('/') || /^[a-zA-Z]:/.test(name)) return null
  const parts = name.split('/').filter((part) => part !== '' && part !== '.')
  if (parts.some((part) => part === '..' || part.startsWith('__MACOSX'))) return null
  if (parts.some((part) => part.startsWith('.'))) return null
  if (!ALLOWED_EXT.test(name)) return null
  return parts.join('/')
}

function slug(raw, fallback = 'pack') {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return s || fallback
}

function readJson(buf) {
  try { const v = JSON.parse(buf.toString('utf8')); return v && typeof v === 'object' ? v : null } catch { return null }
}

/**
 * Import a zip as a character pack.
 *
 * Accepted layouts: `pack.json` / `pet.json` / `sprites/` at the zip root or
 * inside one enclosing folder. When `pet.json` is missing it is synthesised from
 * state-named images (`idle.webp`, `thinking.png`, …) so plain folders work too.
 *
 * @returns {{ id: string, displayName: string, files: number, spriteCount: number, replaced: boolean }}
 */
export function importPackZip(zipBytes, { packsRoot, fallbackName = 'imported' }) {
  const raw = readZip(zipBytes)
  const entries = raw.map((e) => ({ name: safeEntryName(e.name), data: e.data })).filter((e) => e.name !== null)
  if (entries.length === 0) throw new Error('压缩包里没有可用的素材（只接受图片、音频与文本清单）')

  // Find the pack root: the shallowest folder holding a manifest or a sprites/ dir.
  let root = ''
  const manifest = entries.find((e) => /(^|\/)(pack|pet)\.json$/.test(e.name) && e.name.split('/').length <= 3)
  if (manifest) root = manifest.name.replace(/[^/]+$/, '')
  else {
    const sprite = entries.find((e) => /(^|\/)sprites?\/[^/]+$/i.test(e.name))
    if (sprite) root = sprite.name.replace(/sprites?\/[^/]+$/i, '')
    else {
      // Single enclosing folder, otherwise the root itself.
      const first = entries[0].name.split('/')
      root = first.length > 1 && entries.every((e) => e.name.startsWith(`${first[0]}/`)) ? `${first[0]}/` : ''
    }
  }
  const files = entries.filter((e) => e.name.startsWith(root)).map((e) => ({ name: e.name.slice(root.length), data: e.data })).filter((e) => e.name && !e.name.includes('..'))
  if (files.length > LIMITS.maxFiles) throw new Error('角色包文件过多')
  const byName = new Map(files.map((f) => [f.name, f]))
  const packJson = byName.get('pack.json')
  const meta = packJson ? readJson(packJson.data) || {} : {}
  const petJsonEntry = byName.get('pet.json')
  const petMeta = petJsonEntry ? readJson(petJsonEntry.data) || {} : {}
  // Codex pet package: pet.json has a spritesheetPath (8-column atlas) instead
  // of a MoonPet state map. Keep that pet.json untouched; packs.js recognises it.
  const isCodex = typeof petMeta.spritesheetPath === 'string' && !petMeta.sprites
  const nameStem = path.basename(fallbackName).replace(/\.zip$/i, '')
  const id = slug(typeof meta.id === 'string' && meta.id ? meta.id : (typeof petMeta.id === 'string' && petMeta.id ? petMeta.id : nameStem), 'imported')
  const displayName = typeof meta.displayName === 'string' && meta.displayName
    ? meta.displayName
    : (typeof petMeta.displayName === 'string' && petMeta.displayName ? petMeta.displayName : (nameStem || id))
  const description = typeof meta.description === 'string' && meta.description
    ? meta.description
    : (typeof petMeta.description === 'string' && petMeta.description ? petMeta.description : '')
  const sprites = files.filter((f) => (/(^|\/)(sprites?|立绘|立ち絵)\/[^/]+$/i.test(f.name) || !f.name.includes('/')) && IMAGE_EXT.test(f.name))
  if (sprites.length === 0) throw new Error('角色包里没有找到立绘图片（放在 sprites/ 目录下）')

  // Synthesise a missing pet.json from state-named images.
  if (!byName.has('pet.json')) {
    const stemMap = new Map()
    for (const file of sprites) {
      const stem = path.basename(file.name).replace(IMAGE_EXT, '').toLowerCase()
      if (STATES.includes(stem) && !stemMap.has(stem)) stemMap.set(stem, path.basename(file.name))
    }
    if (stemMap.size > 0) {
      const map = {}
      for (const state of STATES) map[state] = stemMap.get(state) || stemMap.get('idle') || stemMap.get('thinking') || stemMap.get('wave') || stemMap.get('done') || [...stemMap.values()][0]
      files.push({ name: 'pet.json', data: Buffer.from(JSON.stringify({ sprites: map }, null, 2)) })
    }
  }
  if (!byName.has('pack.json')) {
    files.push({ name: 'pack.json', data: Buffer.from(JSON.stringify({ id, displayName, description: description || '导入的角色包', ...(isCodex ? { codexPet: true } : {}) }, null, 2)) })
  } else if (meta.id !== id) {
    // The folder name is the pack id; keep pack.json in sync so the settings
    // panel shows the same id the registry scans.
    files[files.indexOf(packJson)] = { name: 'pack.json', data: Buffer.from(JSON.stringify({ ...meta, id, ...(isCodex ? { codexPet: true } : {}) }, null, 2)) }
  }

  fs.mkdirSync(packsRoot, { recursive: true })
  let finalId = id
  let replaced = false
  const dest = path.join(packsRoot, finalId)
  if (PACK_ID_RESERVED.has(finalId)) finalId = `${finalId}-imported`
  const target = path.join(packsRoot, finalId)
  if (fs.existsSync(target)) replaced = true
  const staging = `${target}.tmp-${process.pid}-${Date.now()}`
  fs.rmSync(staging, { recursive: true, force: true })
  for (const file of files) {
    const out = path.join(staging, file.name)
    const rel = path.relative(staging, out)
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, file.data)
  }
  fs.rmSync(target, { recursive: true, force: true })
  fs.renameSync(staging, target)
  // The manifest's id must match the folder that now holds it.
  return { id: finalId, displayName: typeof meta.displayName === 'string' ? meta.displayName : (nameStem || finalId), files: files.length, spriteCount: sprites.length, replaced, dest }
}

const PACK_ID_RESERVED = new Set(['moon', 'whale', 'sakura', 'stella', 'yuzu', 'moonpet-serena', 'moonpet-maple'])

/**
 * Register a GitHub repository as a character pack: list its files through the
 * GitHub tree API, download the pack files, and install them like a zip import.
 *
 * @param {string} repo `owner/repo`
 * @param {{ packsRoot: string, registryFile?: string, fetchImpl?: typeof fetch, now?: () => number }} options
 */
export async function registerPackRepo(repo, { packsRoot, registryFile, fetchImpl = fetch, now = Date.now }) {
  const match = /^([A-Za-z0-9][A-Za-z0-9_.-]{0,38})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,99})$/.exec(String(repo || '').trim())
  if (!match) throw new Error('仓库格式应为 owner/repo')
  const owner = match[1]
  const name = match[2]
  const id = slug(`gh-${owner}-${name}`)
  const api = `https://api.github.com/repos/${owner}/${name}/git/trees/HEAD?recursive=1`
  let res
  try {
    res = await fetchImpl(api, {
      headers: { 'User-Agent': 'dsh-moonpet', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20000),
    })
  } catch (err) {
    throw new Error(`无法访问 GitHub：${String((err && err.message) || err)}`)
  }
  if (res.status === 403 || res.status === 429) throw new Error('GitHub API 速率受限，请稍后再试')
  if (res.status === 404) throw new Error('仓库不存在或不是公开仓库')
  if (!res.ok) throw new Error(`GitHub 返回 HTTP ${res.status}`)
  const tree = await res.json()
  if (!tree || !Array.isArray(tree.tree)) throw new Error('GitHub 返回的目录不可用')
  if (tree.truncated) throw new Error('仓库文件过多，GitHub 未能返回完整目录')
  const blobs = tree.tree.filter((e) => e && e.type === 'blob' && typeof e.path === 'string')

  // Pack root: shallowest folder containing pack.json / pet.json, else the
  // folder holding sprites/.
  const manifest = blobs.filter((e) => /(^|\/)(pack|pet)\.json$/.test(e.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0]
  let root = ''
  if (manifest) root = manifest.path.replace(/[^/]+$/, '')
  else {
    const sprite = blobs.find((e) => /(^|\/)sprites?\/[^/]+$/i.test(e.path))
    if (!sprite) throw new Error('仓库里没有找到角色包（需要 pack.json / pet.json 或 sprites/ 目录）')
    root = sprite.path.replace(/sprites?\/[^/]+$/i, '')
  }
  const pick = blobs.filter((e) => e.path.startsWith(root) && ALLOWED_EXT.test(e.path) && !e.path.split('/').some((p) => p.startsWith('.')))
  if (pick.length === 0) throw new Error('仓库里没有可用的素材文件')
  if (pick.length > LIMITS.maxFiles) throw new Error('角色包文件过多')
  let total = 0
  for (const e of pick) {
    if (Number(e.size) > LIMITS.maxFile) throw new Error(`文件过大：${e.path}`)
    total += Number(e.size) || 0
  }
  if (total > LIMITS.maxTotal) throw new Error('角色包体积过大')

  const files = []
  for (const e of pick) {
    const rel = e.path.slice(root.length)
    const url = `https://raw.githubusercontent.com/${owner}/${name}/HEAD/${e.path.split('/').map(encodeURIComponent).join('/')}`
    let raw
    try {
      raw = await fetchImpl(url, { headers: { 'User-Agent': 'dsh-moonpet' }, signal: AbortSignal.timeout(20000) })
    } catch (err) {
      throw new Error(`下载失败：${rel}（${String((err && err.message) || err)}）`)
    }
    if (!raw.ok) throw new Error(`下载失败：${rel}（HTTP ${raw.status}）`)
    const data = Buffer.from(await raw.arrayBuffer())
    if (data.length > LIMITS.maxFile) throw new Error(`文件过大：${rel}`)
    total += 0
    files.push({ name: rel, data })
  }
  // Reuse the zip installer's validation + layout by writing the fetched files
  // through the same staging path.
  let packJson = files.find((f) => f.name === 'pack.json')
  let meta = packJson ? readJson(packJson.data) || {} : {}
  const petEntry = files.find((f) => f.name === 'pet.json')
  const petMeta = petEntry ? readJson(petEntry.data) || {} : {}
  const isCodex = typeof petMeta.spritesheetPath === 'string' && !petMeta.sprites
  const sprites = files.filter((f) => IMAGE_EXT.test(f.name) && /^(sprites?|立绘|立ち絵)\//i.test(f.name) || (!f.name.includes('/') && IMAGE_EXT.test(f.name)))
  if (sprites.length === 0) throw new Error('角色包里没有找到立绘图片')
  if (!files.some((f) => f.name === 'pet.json')) {
    const stemMap = new Map()
    for (const file of sprites) {
      const stem = path.basename(file.name).replace(IMAGE_EXT, '').toLowerCase()
      if (STATES.includes(stem) && !stemMap.has(stem)) stemMap.set(stem, path.basename(file.name))
    }
    if (stemMap.size > 0) {
      const map = {}
      for (const state of STATES) map[state] = stemMap.get(state) || stemMap.get('idle') || [...stemMap.values()][0]
      files.push({ name: 'pet.json', data: Buffer.from(JSON.stringify({ sprites: map }, null, 2)) })
    }
  }
  const displayName = typeof meta.displayName === 'string' && meta.displayName
    ? meta.displayName
    : (typeof petMeta.displayName === 'string' && petMeta.displayName ? petMeta.displayName : `${owner}/${name}`)
  const packMeta = packJson ? { ...meta, id, ...(isCodex ? { codexPet: true } : {}) } : { id, displayName, description: `来自 GitHub ${owner}/${name}`, ...(isCodex ? { codexPet: true } : {}) }
  const packIdx = files.indexOf(packJson)
  if (packIdx >= 0) files[packIdx] = { name: 'pack.json', data: Buffer.from(JSON.stringify(packMeta, null, 2)) }
  else files.push({ name: 'pack.json', data: Buffer.from(JSON.stringify(packMeta, null, 2)) })

  fs.mkdirSync(packsRoot, { recursive: true })
  const target = path.join(packsRoot, id)
  const staging = `${target}.tmp-${process.pid}-${Date.now()}`
  fs.rmSync(staging, { recursive: true, force: true })
  for (const file of files) {
    const out = path.join(staging, file.name)
    const rel = path.relative(staging, out)
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue
    fs.mkdirSync(path.dirname(out), { recursive: true })
    fs.writeFileSync(out, file.data)
  }
  fs.rmSync(target, { recursive: true, force: true })
  fs.renameSync(staging, target)

  if (registryFile) {
    let registry = { version: 1, packs: {} }
    try { const parsed = JSON.parse(fs.readFileSync(registryFile, 'utf8')); if (parsed && typeof parsed === 'object') registry = { version: 1, packs: { ...(parsed.packs || {}) } } } catch { /* first registration */ }
    registry.packs[id] = { repo: `${owner}/${name}`, id, displayName, at: now(), files: files.length }
    fs.mkdirSync(path.dirname(registryFile), { recursive: true })
    fs.writeFileSync(registryFile, `${JSON.stringify(registry, null, 2)}\n`, 'utf8')
  }
  return { id, displayName, files: files.length, spriteCount: sprites.length, repo: `${owner}/${name}` }
}

export { ALLOWED_EXT, LIMITS }
