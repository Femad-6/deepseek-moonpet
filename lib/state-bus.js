/**
 * One place where the pet's state changes are announced.
 *
 * Until now the widget was the only consumer of its own state: it polled
 * `/api/state` every second and that was that. Anything else that wanted to know
 * what the pet was doing — a second widget, a stream overlay, a wallpaper
 * bridge — had to poll too, or read the session events and re-derive the
 * aggregation. This bus is the small seam that makes the state observable:
 *
 *   - the Host publishes a snapshot whenever the aggregation actually changes,
 *   - `ctx.set('moonpet', …)` exposes `getState()`/`subscribe()` to other
 *     Cordis plugins in the same process,
 *   - `/dsh-moonpet/api/events` streams the same snapshots as Server-Sent
 *     Events for anything that lives outside the process.
 *
 * Payloads are deduplicated by content, so a turn that fires six tool events
 * still announces one state when all six look the same. A listener that throws
 * is isolated: one broken consumer cannot take the widget down with it.
 */

/**
 * @param {{ now?: () => number }} [options]
 */
function createStateBus({ now = Date.now } = {}) {
  /** @type {Set<(event: { seq: number, at: number, state: unknown }) => void>} */
  const listeners = new Set()
  let lastText = null
  let lastState = null
  let seq = 0

  /**
   * Announce a snapshot. Returns `true` when it was new to the listeners.
   *
   * The text comparison is the whole point: the aggregation object is rebuilt on
   * every session event, and consumers must not be woken for a rebuilt-but-equal
   * snapshot.
   */
  function publish(state) {
    let text
    try {
      text = JSON.stringify(state)
    } catch {
      return false
    }
    if (text === lastText) return false
    lastText = text
    lastState = state
    seq += 1
    const event = { seq, at: now(), state }
    for (const listener of [...listeners]) {
      try {
        listener(event)
      } catch {
        // A consumer's failure is its own; keep feeding the others.
      }
    }
    return true
  }

  /** Subscribe; the returned function unsubscribes and is safe to call twice. */
  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {}
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return {
    publish,
    subscribe,
    /** Last published snapshot, or `null` before the first one. */
    get current() {
      return lastState
    },
    get seq() {
      return seq
    },
    get size() {
      return listeners.size
    },
  }
}

export { createStateBus }
