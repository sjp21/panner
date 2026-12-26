// Shares the breaks out over all the processors there are.
import { Worker } from 'node:worker_threads'

/** @typedef {import('./worker.mjs').Break} Break */
/** @typedef {import('./worker.mjs').Measured} Measured */
/** @typedef {import('./worker.mjs').Outcome} Outcome */
/** @typedef {import('./worker.mjs').Task} Task */

/** Gives a worker one task and waits for the answer. @param {Worker} worker @param {Task} task @returns {Promise<never>} */
const ask = (worker, task) => new Promise((done, failed) => {
  worker.removeAllListeners()
  worker.on('error', failed)
  worker.on('message', (/** @type {{ done: never } | { failed: string }} */ answer) => {
    if ('failed' in answer) failed(new Error(answer.failed))
    else done(answer.done)
  })
  worker.postMessage(task)
})

/**
 * @param {number} processors
 * @param {ReadonlyMap<string, string>} coreTexts every file of core, by its path
 * @param {ReadonlyMap<string, string>} testTexts every file with tests, by its path
 */
export function startWorkers(processors, coreTexts, testTexts) {
  const core = [...coreTexts.keys()]
  const workers = Array.from({ length: Math.max(2, processors) }, () => new Worker(new URL('worker.mjs', import.meta.url), { workerData: new Map([...coreTexts, ...testTexts]) }))
  // Half of them run the tests on good code. The others get ready for the questions about types.
  const half = Math.ceil(workers.length / 2)
  /** @type {Promise<Measured>[]} */
  const measuring = workers.slice(0, half).map((worker, share) => ask(worker, { do: 'measure', core, files: [...testTexts.keys()], share, of: half }))
  // They are waited for in tryAll. Without this, a failure before that would stop Node with a worse message.
  for (const one of measuring) one.catch(() => undefined)

  /** Each worker takes the next piece of work as soon as it is free. @template T, R @param {readonly T[]} work @param {(piece: T) => Task} task @param {(piece: T, answer: R) => void} keep */
  const shareOut = async (work, task, keep) => {
    const waiting = work.values()
    await Promise.all(workers.map(async (worker, i) => {
      await measuring[i]
      for (const piece of waiting) keep(piece, await ask(worker, task(piece)))
    }))
  }
  /** Two pieces for each worker, because they do not all start at once. @param {readonly Break[]} breaks */
  const pieces = (breaks) => Array.from({ length: 2 * workers.length }, (_, piece) => breaks.filter((_, i) => i % (2 * workers.length) === piece)).filter(({ length }) => length > 0)

  return {
    /** @param {readonly Break[]} breaks @param {ReadonlyMap<string, string>} hints @returns {Promise<ReadonlyMap<string, Outcome>>} */
    async tryAll(breaks, hints) {
      try {
        /** @type {Map<string, Outcome>} */
        const outcomes = new Map()
        /** @param {readonly string[]} refused */
        const refuse = (refused) => { for (const id of refused) outcomes.set(id, { verdict: 'refused by types' }) }
        /** @type {Break[]} */
        const unsure = []
        await shareOut(pieces(breaks), (breaks) => ({ do: 'types', core, breaks }), (_, /** @type {{ refused: readonly string[], unsure: readonly Break[] }} */ answer) => {
          refuse(answer.refused)
          unsure.push(...answer.unsure)
        })
        await shareOut(pieces(unsure), (breaks) => ({ do: 'types of users', core, breaks }), (_, /** @type {readonly string[]} */ answer) => { refuse(answer) })

        const measured = await Promise.all(measuring)
        const all = { tests: measured.flatMap(({ tests }) => tests), counts: measured[0]?.counts ?? {}, most: Math.max(...measured.map(({ most }) => most)) }
        await Promise.all(workers.map((worker) => ask(worker, { do: 'learn', measured: all })))
        // Those that nothing caught last time go first, because they take the longest.
        const waiting = breaks.filter(({ id }) => !outcomes.has(id)).sort((a, b) => Number(hints.has(a.id)) - Number(hints.has(b.id)))
        await shareOut(waiting, (one) => ({ do: 'try', one, hint: hints.get(one.id) }), ({ id }, /** @type {Outcome} */ outcome) => { outcomes.set(id, outcome) })
        return outcomes
      } finally {
        await Promise.all(workers.map((worker) => worker.terminate()))
      }
    },
  }
}
