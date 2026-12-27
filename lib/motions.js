import fs from 'node:fs'
import path from 'node:path'
import { pngSizeOfFile } from './packs.js'

function readVoice(root, voice) {
  try {
    if (!voice || typeof voice.file !== 'string' || !/^[a-zA-Z0-9_-]+\.wav$/.test(voice.file)) return null
    if (!Number.isFinite(voice.seconds) || voice.seconds < 0.2 || voice.seconds > 15) return null
    const abs = fs.realpathSync(path.join(root, 'motions', 'audio', voice.file))
    const rel = path.relative(root, abs), stat = fs.statSync(abs)
    if (rel.startsWith('..') || path.isAbsolute(rel) || !stat.isFile() || stat.size > 2 * 1024 * 1024) return null
    const fd = fs.openSync(abs, 'r'), header = Buffer.alloc(12)
    try { fs.readSync(fd, header, 0, 12, 0) } finally { fs.closeSync(fd) }
    if (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WAVE') return null
    return { file: voice.file, text: typeof voice.text === 'string' ? voice.text.slice(0, 160) : '', seconds: voice.seconds, abs, version: `${Math.round(stat.mtimeMs)}-${stat.size}` }
  } catch { return null }
}

const motionVoiceCatalogs = new WeakMap()

// The registry refreshes pack objects periodically, including user packs.
export function readPackMotionVoices(pack) {
  if (!pack?.dir) return null
  if (motionVoiceCatalogs.has(pack)) return motionVoiceCatalogs.get(pack)
  let catalog = null
  try {
    const root = fs.realpathSync(pack.dir)
    const manifest = path.join(root, 'motion-voices.json')
    if (fs.statSync(manifest).size <= 32768) {
      const entries = Object.entries(JSON.parse(fs.readFileSync(manifest, 'utf8')))
      if (entries.length <= 64) {
        catalog = new Map()
        for (const [key, value] of entries) {
          if (!/^[a-z0-9-]{1,80}$/.test(key)) continue
          const voice = readVoice(root, value)
          if (voice) catalog.set(key, voice)
        }
      }
    }
  } catch { /* Older packs can keep using the character's recordings. */ }
  motionVoiceCatalogs.set(pack, catalog)
  return catalog
}

// Motion sheets live outside sprites/: ordinary click/voice selection must
// never mistake a sheet containing many characters for a single portrait.
function loadMotions(pack) {
  if (!pack?.dir) return []
  try {
    const manifest = path.join(pack.dir, 'motions.json')
    if (fs.statSync(manifest).size > 128 * 1024) return []
    const entries = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    if (!Array.isArray(entries) || entries.length > 24) return []
    const root = fs.realpathSync(pack.dir)
    const ids = new Set()
    return entries.flatMap(rawEntry => {
      try {
        // `opt/` is the one subdirectory a page may live in: the shipped pages are
        // re-encoded there, while the PNG originals stay beside `motions.json`.
        const selectFile = file => {
          if (typeof file !== 'string' || !/^(?:opt\/)?[a-zA-Z0-9_-]+\.(?:png|webp)$/.test(file)) return file
          const candidate = rawEntry?.alternates?.[file]
          if (typeof candidate !== 'string' || !/^(?:opt\/)?[a-zA-Z0-9_-]+\.webp$/.test(candidate)) return file
          try {
            const abs = fs.realpathSync(path.join(root, 'motions', candidate)), rel = path.relative(root, abs), stat = fs.statSync(abs)
            const size = pngSizeOfFile(abs)
            if (!rel.startsWith('..') && !path.isAbsolute(rel) && stat.isFile() && stat.size <= 8 * 1024 * 1024 && size && size.w * size.h <= 16000000) return candidate
          } catch {}
          return file
        }
        const entry = { ...rawEntry, file: selectFile(rawEntry.file), ...(Array.isArray(rawEntry.pages) ? {
          pages: rawEntry.pages.map(p => typeof p === 'string' ? selectFile(p) : { ...p, file: selectFile(p.file) }),
        } : {}) }
        const { id, file, columns, rows, frames, timings, rowRanges, pages: pageFiles, registration: rawRegistration, frameMap } = entry
        if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id) || ids.has(id)) return []
        if (typeof file !== 'string' || !/^(?:opt\/)?[a-zA-Z0-9_-]+\.(?:png|webp)$/.test(file)) return []
        const pageNames = Array.isArray(pageFiles) ? pageFiles.map(page => typeof page === 'string' ? page : page?.file) : []
        if (pageFiles !== undefined && (!Array.isArray(pageFiles) || pageFiles.length < 1 || pageFiles.length > 8 || pageNames[0] !== file || new Set(pageNames).size !== pageNames.length)) return []
        if (![columns, rows, frames].every(Number.isInteger) || columns < 1 || columns > 16 || rows < 1 || rows > 16 || frames < 2 || frames > 60 || (frameMap === undefined && frames !== columns * rows * (pageFiles?.length || 1))) return []
        if (frameMap !== undefined && (!pageFiles || rowRanges || !Array.isArray(frameMap) || frameMap.length !== frames)) return []
        if (!Array.isArray(timings) || timings.length !== frames || !timings.every(n => Number.isFinite(n) && n >= 40 && n <= 3000) || timings.reduce((s, n) => s + n, 0) > 15000) return []
        const abs = fs.realpathSync(path.join(root, 'motions', file))
        const rel = path.relative(root, abs)
        if (rel.startsWith('..') || path.isAbsolute(rel)) return []
        const stat = fs.statSync(abs)
        if (!stat.isFile() || stat.size > 8 * 1024 * 1024) return []
        const size = pngSizeOfFile(abs)
        if (!size || size.w < columns || size.h < rows || size.w * size.h > 16000000) return []
        if (rowRanges !== undefined && (!Array.isArray(rowRanges) || rowRanges.length !== rows || !rowRanges.every((range, i) => Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) && range[0] >= 0 && range[1] > range[0] && range[1] <= size.h && (i === 0 || range[0] >= rowRanges[i - 1][1])))) return []
        let pages, registration
        if (pageFiles) {
          pages = pageFiles.map(spec => {
            const name = typeof spec === 'string' ? spec : spec.file
            const pageColumns = typeof spec === 'string' ? columns : spec.columns
            const pageRows = typeof spec === 'string' ? rows : spec.rows
            if (typeof name !== 'string' || !/^(?:opt\/)?[a-zA-Z0-9_-]+\.(?:png|webp)$/.test(name)) throw new Error('Invalid motion page')
            if (![pageColumns,pageRows].every(n => Number.isInteger(n) && n >= 1 && n <= 16)) throw new Error('Invalid motion grid')
            const abs = fs.realpathSync(path.join(root, 'motions', name)), rel = path.relative(root, abs), stat = fs.statSync(abs)
            if (rel.startsWith('..') || path.isAbsolute(rel) || !stat.isFile() || stat.size > 8 * 1024 * 1024) throw new Error('Invalid motion page')
            const size = pngSizeOfFile(abs)
            if (!size || size.w < pageColumns || size.h < pageRows || size.w * size.h > 16000000) throw new Error('Invalid motion page')
            return { file: name, abs, size, columns:pageColumns, rows:pageRows, version: `${Math.round(stat.mtimeMs)}-${stat.size}` }
          })
          if (frameMap === undefined && pages.some(page => page.size.w !== size.w || page.size.h !== size.h || page.columns !== columns || page.rows !== rows)) return []
          if (frameMap && !frameMap.every(frame => Number.isInteger(frame.page) && frame.page >= 0 && frame.page < pages.length && Number.isInteger(frame.cell) && frame.cell >= 0 && frame.cell < pages[frame.page].columns * pages[frame.page].rows)) return []
        }
        if (rawRegistration !== undefined) {
          const ref = rawRegistration.reference
          if (!ref || ![ref.width, ref.height].every(n => Number.isFinite(n) && n >= 1 && n <= 4096) || !Array.isArray(rawRegistration.frames) || rawRegistration.frames.length !== frames) return []
          if (!rawRegistration.frames.every(frame => Number.isFinite(frame.scale) && frame.scale >= 0.1 && frame.scale <= 8 && Number.isFinite(frame.dx) && Math.abs(frame.dx) <= ref.width * 2 && Number.isFinite(frame.dy) && Math.abs(frame.dy) <= ref.height * 2)) return []
          const overflow = rawRegistration.overflow || {}
          if (!['top','left','right','bottom'].every(key => overflow[key] === undefined || (Number.isFinite(overflow[key]) && overflow[key] >= 0 && overflow[key] <= (['left','right'].includes(key) ? ref.width : ref.height) / 2))) return []
          registration = { reference: { width: ref.width, height: ref.height }, frames: rawRegistration.frames.map(({ scale, dx, dy }) => ({ scale, dx, dy })), ...(rawRegistration.overflow ? {overflow:Object.fromEntries(['top','left','right','bottom'].map(key=>[key,overflow[key]||0]))} : {}) }
        }
        ids.add(id)
        const voice = readVoice(root, entry.voice)
        return [{ id, name: typeof entry.name === 'string' ? entry.name.slice(0, 40) : id, ...(typeof entry.nameEn === 'string' ? { nameEn: entry.nameEn.slice(0, 60) } : {}), file, columns, rows, frames, timings, ...(rowRanges ? { rowRanges } : {}), ...(pages ? { pages } : {}), ...(frameMap ? {frameMap:frameMap.map(({page,cell})=>({page,cell}))} : {}), ...(registration ? { registration } : {}), ...(voice ? { voice } : {}), size, abs, version: `${Math.round(stat.mtimeMs)}-${stat.size}` }]
      } catch { return [] }
    })
  } catch { return [] }
}

// Validate file metadata periodically; do not reparse every status poll. Include
// real paths so replaced pages/symlinks cannot retain a cached asset indefinitely.
export function createMotionReader({ now = Date.now, ttlMs = 2000 } = {}) {
  const cache = new Map()
  function signature(files) {
    return files.map(file => {
      try { const real = fs.realpathSync(file), s = fs.statSync(real); return `${real}:${s.size}:${s.mtimeMs}:${s.ctimeMs}` }
      catch { return `${file}:missing` }
    }).join('|')
  }
  return pack => {
    if (!pack?.dir) return []
    const key = path.resolve(pack.dir), time = now(), old = cache.get(key)
    const manifest = path.join(key, 'motions.json')
    let stamp
    try { const s = fs.statSync(manifest); stamp = `${s.size}:${s.mtimeMs}:${s.ctimeMs}` } catch { stamp = 'missing' }
    if (old && stamp === old.stamp && time < old.expires) return old.actions
    if (old && stamp === old.stamp && signature(old.files) === old.signature) { old.expires = time + ttlMs; return old.actions }
    const actions = loadMotions(pack)
    const dependencies = [manifest]
    // Track even rejected/missing pages so repairing an asset does not require
    // touching the manifest. Names are bounded before constructing paths.
    try {
      if (fs.statSync(manifest).size <= 128 * 1024) {
        const entries = JSON.parse(fs.readFileSync(manifest, 'utf8'))
        if (Array.isArray(entries) && entries.length <= 24) for (const entry of entries) {
          for (const file of [entry?.file, ...(Array.isArray(entry?.pages) ? entry.pages.slice(0, 8).map(p => typeof p === 'string' ? p : p?.file) : [])]) {
            if (typeof file === 'string' && /^[a-zA-Z0-9_-]+\.(?:png|webp)$/.test(file)) {
              dependencies.push(path.join(key, 'motions', file))
              const candidate = entry?.alternates?.[file]
              if (typeof candidate === 'string' && /^[a-zA-Z0-9_-]+\.webp$/.test(candidate)) dependencies.push(path.join(key, 'motions', candidate))
            }
          }
          if (typeof entry?.voice?.file === 'string' && /^[a-zA-Z0-9_-]+\.wav$/.test(entry.voice.file)) dependencies.push(path.join(key, 'motions', 'audio', entry.voice.file))
        }
      }
    } catch {}
    const files = [...new Set(dependencies)]
    cache.delete(key)
    cache.set(key, { actions, files, stamp, signature: signature(files), expires: time + ttlMs })
    if (cache.size > 32) cache.delete(cache.keys().next().value)
    return actions
  }
}

export const readMotions = createMotionReader()
