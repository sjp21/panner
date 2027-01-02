// A clock that stands still until the test moves it, for the page and, put in front of its code, for its worker.
function heldClock() {
  let now = 1_800_000_000_000
  let last = 0
  /** @type {Map<number, { work: () => void, at: number, every: number | undefined }>} */
  const timers = new Map()
  /** @param {() => void} work @param {number} [wait] @param {number} [every] */
  const add = (work, wait = 0, every) => { timers.set(++last, { work, at: now + Math.max(1, wait), every }); return last }
  Date.now = () => now
  performance.now = () => now - 1_800_000_000_000
  const forget = (/** @type {number} */ id) => { timers.delete(id) }
  Object.assign(globalThis, {
    setTimeout: (/** @type {() => void} */ work, /** @type {number} */ wait) => add(work, wait),
    setInterval: (/** @type {() => void} */ work, /** @type {number} */ wait) => add(work, wait, Math.max(1, wait)),
    clearTimeout: forget,
    clearInterval: forget,
  })
  return (/** @type {number} */ to) => {
    now = Math.max(now, to)
    for (;;) {
      const [id, due] = [...timers].filter(([, { at }]) => at <= now).sort(([, a], [, b]) => a.at - b.at)[0] ?? []
      if (id === undefined || !due) return now
      if (due.every) due.at += due.every
      else timers.delete(id)
      due.work()
    }
  }
}
