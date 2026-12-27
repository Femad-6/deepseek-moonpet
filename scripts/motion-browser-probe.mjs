// Isolated real-plugin HTTP surface for browser acceptance; never uses real credentials.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
process.env.DSH_HOME = path.resolve('work', `motion-browser-${Date.now()}`)
fs.mkdirSync(process.env.DSH_HOME, { recursive: true })
fs.writeFileSync(path.join(process.env.DSH_HOME, '.dsh-moonpet.json'), JSON.stringify({ spritePack: 'whale', idleMotionEnabled: true }))
const { apply } = await import('../lib/index.js')
const routes = new Map(), listeners = new Map(), disposers = []
apply({ webServer: { register(r) { routes.set(r.path, r.handler); return () => {} }, tapIndex() { return () => {} } }, credentials: { async resolve() { return null } }, on(name, fn) { listeners.set(name, fn); return () => {} }, effect(fn) { const stop = fn(); if (typeof stop === 'function') disposers.push(stop) } })
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  const previewVoice = url.pathname.match(/^\/assets\/packs\/(whale|sakura|stella|yuzu)\/motions\/audio\/([a-zA-Z0-9_-]+\.wav)$/)
  if (previewVoice) {
    const [, pack, file] = previewVoice
    req.url = `/dsh-moonpet/asset/motion-voice?${new URLSearchParams({ pack, file })}`
    return routes.get('/dsh-moonpet/asset/motion-voice')(req, res)
  }
  const candidate=url.pathname.match(/^\/probe\/(png|webp)\/(whale|sakura|stella|yuzu)\/([a-zA-Z0-9_-]+\.(?:png|webp))$/)
  if(candidate){
    const [,format,character,file]=candidate, pack=path.join('assets/packs',character), entries=JSON.parse(fs.readFileSync(path.join(pack,'motions.json'),'utf8'))
    const active=new Set(entries.flatMap(a=>[a.file,...(a.pages||[]).map(p=>typeof p==='string'?p:p.file)]))
    if(file.endsWith('.'+format)&&(active.has(file)||active.has(file.replace(/\.(png|webp)$/,format==='webp'?'.png':'.webp')))){res.writeHead(200,{'Content-Type':'image/'+format});res.end(fs.readFileSync(path.join(pack,'motions',file)));return}
  }
  if(url.pathname==='/review/return/index.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync('docs/animation-studies/return-repair-20261117/index.html'));return}
  const returnReview=url.pathname.match(/^\/review\/return\/(whale|sakura|stella|yuzu)\/index.html$/)
  if(returnReview){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(`docs/animation-studies/return-repair-20261117/${returnReview[1]}/index.html`));return}
  if (url.pathname === '/review/landing/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });res.end(fs.readFileSync('docs/animation-studies/landing-repair-20261117/index.html'));return
  }
  const castReview=url.pathname.match(/^\/review\/cast\/(sakura|stella|yuzu)\/index.html$/)
  if(castReview){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(`docs/animation-studies/cast-landing-repair-20261117/${castReview[1]}/index.html`));return}
  const castAsset=url.pathname.match(/^\/assets\/packs\/(whale|sakura|stella|yuzu)\/motions\/[a-zA-Z0-9_-]+\.(png|webp)$/)
  if (castAsset) {
    const character=castAsset[1], study=character==='whale'?'landing-repair-20261117':`cast-landing-repair-20261117/${character}`
    const report=JSON.parse(fs.readFileSync(`docs/animation-studies/${study}/registration.json`,'utf8'))
    const allowed=new Set([report.before,report.after].flatMap(a=>a.pages.map(p=>typeof p==='string'?p:p.file)))
    const returnRecord=`docs/animation-studies/return-repair-20261117/${character}/registration.json`
    if(fs.existsSync(returnRecord)){const r=JSON.parse(fs.readFileSync(returnRecord,'utf8'));for(const a of [r.before,r.after])for(const p of a.pages)allowed.add(typeof p==='string'?p:p.file)}
    if(allowed.has(path.basename(url.pathname))){res.writeHead(200,{'Content-Type':url.pathname.endsWith('.webp')?'image/webp':'image/png'});res.end(fs.readFileSync(path.join('assets/packs',character,'motions',path.basename(url.pathname))));return}
  }
  if (/^\/probe\/compression\/(original|png-optimize|webp-lossless)\/wave-v3-alpha-[123]\.(png|webp)$/.test(url.pathname)) {
    const parts=url.pathname.split('/'), file=parts.at(-1), variant=parts.at(-2)
    const dir=variant==='original'?'assets/packs/whale/motions':'work/optimization-20261117/compression'
    res.writeHead(200,{'Content-Type':file.endsWith('.webp')?'image/webp':'image/png'});res.end(fs.readFileSync(path.join(dir,file)));return
  }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset="utf-8"><title>MoonPet 插件动作验收</title><style>body{background:#eef3f7;font:18px system-ui;padding:32px}</style><p>MoonPet 实际插件页面 · 隔离验收</p><script defer src="/dsh-moonpet/client.js"></script><script defer src="/dsh-moonpet/focus-client.js"></script>'); return }
  if (url.pathname === '/probe/event' && req.method === 'POST') {
    let body = ''; for await (const chunk of req) body += chunk
    const event = JSON.parse(body); listeners.get('session/event')({ id: 'browser-probe' }, event)
    res.end('{}'); return
  }
  const handler = routes.get(url.pathname)
  if (!handler) { res.writeHead(404); res.end('{}'); return }
  try { await handler(req, res) } catch (error) { res.writeHead(500); res.end(String(error)) }
})
const port=Number(process.env.MOONPET_PROBE_PORT||8773)
server.listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
process.on('SIGINT', () => { for (const stop of disposers) stop(); server.close(() => process.exit(0)) })
