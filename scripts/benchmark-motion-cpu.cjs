/**
 * Motion playback CPU benchmark (Electron, hidden renderer).
 *
 * Reproduces what the widget does for one idle motion — decode a 4×2 WebP atlas
 * page, clear a 384×512 canvas and drawImage the current cell whenever the frame
 * clock advances — and compares the old frame clock (75 ms ≈ 13 fps) with the
 * new one (42 ms ≈ 24 fps). Renderer CPU is read from app.getAppMetrics() for
 * the page's own OS process, normalized to one core (100 = one full core).
 *
 *   "<electron.exe>" scripts/benchmark-motion-cpu.cjs [outputDir]
 *
 * The numbers are for this machine and an isolated hidden window; they show the
 * relative cost of the two clocks, not absolute values for the DSH renderer.
 */
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')

const root = path.resolve(__dirname, '..')
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'work', 'benchmark-20261216')
fs.mkdirSync(outDir, { recursive: true })
const motionsDir = path.join(root, 'assets', 'packs', 'whale', 'motions', 'opt')
const atlases = ['yawn-24-alpha-1.webp', 'yawn-24-alpha-2.webp', 'yawn-24-alpha-3.webp'].map((name) => pathToFileURL(path.join(motionsDir, name)).href)

const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#111}canvas{display:block;width:384px;height:512px}</style>
<canvas id="c" width="384" height="512"></canvas>
<script>
const imgs = ${JSON.stringify(atlases)}.map((src) => { const img = new Image(); img.src = src; return img })
const ctx = document.getElementById('c').getContext('2d')
window.ready = Promise.all(imgs.map((img) => new Promise((resolve, reject) => { if (img.complete && img.naturalWidth) resolve(); else { img.onload = resolve; img.onerror = () => reject(new Error('image failed')) } }))).then(() => true)
window.runPhase = (frameMs, durationMs) => new Promise((resolve) => {
  if (!(frameMs > 0)) { setTimeout(() => resolve(0), durationMs); return }
  let frame = 0
  const start = performance.now()
  let next = start
  function step() {
    const cell = frame % 8
    ctx.clearRect(0, 0, 384, 512)
    ctx.drawImage(imgs[frame % 3], (cell % 4) * 384, Math.floor(cell / 4) * 512, 384, 512, 0, 0, 384, 512)
    frame += 1
    next += frameMs
    if (performance.now() - start >= durationMs) resolve(frame)
    else setTimeout(step, Math.max(0, next - performance.now()))
  }
  step()
})
</script>`
const htmlPath = path.join(outDir, 'motion-bench.html')
fs.writeFileSync(htmlPath, html, 'utf8')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 420, height: 540, webPreferences: { backgroundThrottling: false } })
  await win.loadURL(pathToFileURL(htmlPath).href)
  await win.webContents.executeJavaScript('window.ready')
  const pid = win.webContents.getOSProcessId()
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  async function phase(label, frameMs) {
    app.getAppMetrics()
    await wait(400)
    const readCpuMs = () => {
      try {
        const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid}).TotalProcessorTime.TotalMilliseconds`], { encoding: 'utf8', windowsHide: true })
        return Number(out.trim())
      } catch { return null }
    }
    const cpuStart = readCpuMs()
    const wallStart = Date.now()
    const samples = []
    const timer = setInterval(() => {
      const m = app.getAppMetrics().find((entry) => entry.pid === pid)
      if (m) samples.push(m.cpu.percentCPUUsage)
    }, 300)
    const frames = await win.webContents.executeJavaScript(`window.runPhase(${frameMs}, 6000)`)
    clearInterval(timer)
    const cpuEnd = readCpuMs()
    const wallMs = Date.now() - wallStart
    const warm = samples.slice(Math.floor(samples.length * 0.2))
    const avg = warm.reduce((a, b) => a + b, 0) / Math.max(1, warm.length)
    const peak = warm.reduce((a, b) => Math.max(a, b), 0)
    const cpuPercentFromOs = cpuStart !== null && cpuEnd !== null && wallMs > 0 ? Math.round(((cpuEnd - cpuStart) / wallMs) * 1000) / 10 : null
    return { label, frameMs, effectiveFps: Math.round((frames / 6) * 10) / 10, rendererCpuPercentOneCore: Math.round(avg * 10) / 10, peakPercentOneCore: Math.round(peak * 10) / 10, rendererCpuPercentFromOsCounters: cpuPercentFromOs, cpuMs: cpuStart !== null && cpuEnd !== null ? Math.round(cpuEnd - cpuStart) : null, wallMs, samples: warm.length }
  }

  const results = []
  await phase('warmup-75ms', 75)
  results.push(await phase('idle-baseline', 0))
  results.push(await phase('old-75ms-r1', 75))
  results.push(await phase('new-42ms-r1', 42))
  results.push(await phase('new-42ms-r2', 42))
  results.push(await phase('old-75ms-r2', 75))
  results.push(await phase('idle-baseline-2', 0))
  const out = { platform: process.platform, electron: process.versions.electron, cpu: require('node:os').cpus()[0] && require('node:os').cpus()[0].model, cores: require('node:os').cpus().length, results }
  fs.writeFileSync(path.join(outDir, 'motion-cpu-result.json'), `${JSON.stringify(out, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify(out, null, 2))
  app.quit()
}).catch((err) => { console.error('benchmark failed:', err); app.exit(1) })
