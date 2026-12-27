import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

function mount(options = {}) {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const context = vm.createContext({})
  vm.runInContext(source.slice(source.indexOf('  function createMotionImageCache('), source.indexOf('  // ── motion rendering')), context)
  let time = 0, notifications = 0
  const images = [], failed = []
  const cache = context.createMotionImageCache({ now: () => time,
    makeImage: () => { const image = {}; images.push(image); return image },
    loadSource: async url => url, onReady: () => notifications++, onFailure: url => failed.push(url), ...options })
  return { cache, images, failed, time: value => { time = value }, notifications: () => notifications,
    flush: () => new Promise(resolve => setImmediate(resolve)) }
}

test('failed motion pages retry after a bounded delay and late callbacks cannot revive old entries', async () => {
  const m = mount(), first = m.cache.get('/sheet.png')
  await m.flush();assert.equal(m.cache.get('/sheet.png'), first)
  m.images[0].onerror();assert.equal(first.failed, true)
  m.time(4999);assert.equal(m.cache.get('/sheet.png'), first)
  m.time(5000);const next = m.cache.get('/sheet.png');assert.notEqual(next, first)
  await m.flush();m.images[0].onload();assert.equal(m.notifications(), 0)
  m.images[1].onload();assert.equal(next.ready, true);assert.equal(m.notifications(), 1)
  assert.deepEqual(m.failed, ['/sheet.png'])
})

test('hung motion loads expire, ignore late data and can recover without reloading the page', async () => {
  const loads = []
  const m = mount({ loadSource: () => new Promise(resolve => loads.push(resolve)) })
  const first = m.cache.get('/hung.png')
  await m.flush()
  m.time(10000);m.cache.get('/hung.png');assert.equal(first.failed, true)
  loads[0]('/stale-blob');await m.flush();assert.equal(m.images[0].src, undefined)
  m.time(15000);const second = m.cache.get('/hung.png')
  await m.flush()
  loads[1]('/fresh-blob');await m.flush();m.images[1].onload()
  assert.equal(second.ready, true);assert.equal(m.notifications(), 1)
})

test('evicted image callbacks do not wake playback and the cache stays bounded', async () => {
  const m = mount({ maxEntries: 2 })
  const first = m.cache.get('/a.png');m.cache.get('/b.png');m.cache.get('/c.png')
  await m.flush();m.images[0].onload();assert.equal(m.notifications(), 0)
  assert.notEqual(m.cache.get('/a.png'), first)
})

test('background freeze and resume both discard the interrupted motion', () => {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  const start = source.indexOf("  document.addEventListener('visibilitychange', stopIdleMotion)")
  const end = source.indexOf('  // ── polling', start)
  const events = new Map();let stops = 0
  const context = vm.createContext({document:{addEventListener:(name,fn)=>events.set(name,fn)},
    motionPreference:{addEventListener(){}},stopIdleMotion:()=>stops++,motionAudio:{setVolume(){}},
    motionVoiceGate:{allowed:()=>true},motionVoiceInput:()=>({})})
  vm.runInContext(source.slice(start,end),context)
  assert.equal(typeof events.get('freeze'),'function')
  events.get('freeze')();events.get('resume')()
  assert.equal(stops,2)
})
