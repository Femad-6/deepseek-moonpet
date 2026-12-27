import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStateBus } from '../lib/state-bus.js'

test('an unchanged snapshot is not announced twice', () => {
  const bus = createStateBus()
  const seen = []
  bus.subscribe((event) => seen.push(event))
  assert.equal(bus.publish({ status: 'idle', activeCount: 0 }), true)
  assert.equal(bus.publish({ status: 'idle', activeCount: 0 }), false, 'rebuilt but equal')
  assert.equal(bus.publish({ status: 'thinking', activeCount: 1 }), true)
  assert.equal(seen.length, 2)
  assert.equal(seen[1].seq, 2)
  assert.deepEqual(seen[1].state, { status: 'thinking', activeCount: 1 })
})

test('one broken listener does not starve the others', () => {
  const bus = createStateBus()
  let good = 0
  bus.subscribe(() => { throw new Error('consumer exploded') })
  bus.subscribe(() => { good++ })
  assert.equal(bus.publish({ status: 'working' }), true)
  assert.equal(good, 1)
  assert.equal(bus.size, 2)
})

test('unsubscribing twice is harmless and stops delivery', () => {
  const bus = createStateBus()
  let calls = 0
  const off = bus.subscribe(() => calls++)
  bus.publish({ status: 'idle' })
  off()
  off()
  bus.publish({ status: 'done' })
  assert.equal(calls, 1)
  assert.equal(bus.size, 0)
})

test('a value that cannot be serialised is dropped rather than thrown', () => {
  const bus = createStateBus()
  const circular = {}
  circular.self = circular
  assert.equal(bus.publish(circular), false)
  assert.equal(bus.current, null)
  assert.equal(bus.seq, 0)
})

test('current and seq follow the last announcement', () => {
  const bus = createStateBus({ now: () => 42 })
  bus.publish({ status: 'idle' })
  bus.publish({ status: 'working' })
  assert.deepEqual(bus.current, { status: 'working' })
  assert.equal(bus.seq, 2)
})
