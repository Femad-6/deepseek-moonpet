/**
 * WebP derivatives for a pack's static art.
 *
 * A sprite PNG is the source of truth: `packs.js` reads its pixel size and its
 * alpha crop to place the art, so the PNG has to stay. What it does not have to
 * stay is the *transfer* size — the same artwork re-encoded as WebP is roughly
 * an eighth of the bytes at the sizes these packs ship.
 *
 * So each pack may carry `sprites/opt/<name>.webp` beside the original
 * `sprites/<name>.png`. The sprite route offers that file only to a client that
 * asked for it (`&fmt=webp`) and only when it really is smaller, so an older
 * client, a browser without WebP, or a pack built before this existed keeps
 * getting exactly what it got before. Nothing else in the pack changes: file
 * names, `pet.json`, the alpha crop and the cache token all still come from the
 * PNG.
 *
 * `sprites/opt/` is a subdirectory, and the pack scanner only lists files
 * directly inside `sprites/`, so the derivatives never appear as extra art.
 */
import fs from 'node:fs'
import path from 'node:path'

/** Directory holding the derivatives, beside the originals. */
const VARIANT_DIR = 'opt'

/**
 * Path of the WebP derivative that belongs to a sprite file.
 *
 * @param {string} abs absolute path of the original art
 * @returns {string} absolute path of the derivative (which may not exist)
 */
function variantPathFor(abs) {
  return path.join(path.dirname(abs), VARIANT_DIR, `${path.basename(abs, path.extname(abs))}.webp`)
}

/**
 * Pick the derivative to serve, if any.
 *
 * A derivative is used only when the request asked for WebP, the file exists,
 * and it is genuinely smaller than the original. Every read is guarded: a pack
 * whose derivative directory is a file, is unreadable, or was deleted between
 * the check and the read simply gets the PNG.
 *
 * @param {string} abs absolute path of the requested original art
 * @param {string|null|undefined} format value of the `fmt` query parameter
 * @param {{ existsSync?: (p: string) => boolean, sizeOf?: (p: string) => number }} [io]
 * @returns {{ abs: string, mime: string }|null}
 */
function pickSpriteVariant(abs, format, io = {}) {
  if (String(format || '').toLowerCase() !== 'webp') return null
  const existsSync = io.existsSync || fs.existsSync
  const sizeOf = io.sizeOf || ((file) => fs.statSync(file).size)
  const variant = variantPathFor(abs)
  try {
    if (!existsSync(variant)) return null
    if (sizeOf(variant) >= sizeOf(abs)) return null
    return { abs: variant, mime: 'image/webp' }
  } catch {
    return null
  }
}

export { VARIANT_DIR, variantPathFor, pickSpriteVariant }
