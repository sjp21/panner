/** Lets only so many run at the same time. @param {number} most */
export function limit(most) {
  let running = 0
  /** @type {(() => void)[]} */
  const waiting = []
  /** @template T @param {() => Promise<T>} run @returns {Promise<T>} */
  return async (run) => {
    if (running >= most) await new Promise((/** @type {(value?: undefined) => void} */ go) => { waiting.push(go) })
    else running++
    try {
      return await run()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}
