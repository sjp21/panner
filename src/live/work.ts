import type { LiveSet } from './port'

/** After this many questions, the rest waits, so that Live can go on. The last job may still ask a few more. */
const enough = 12
/** Live gets half as long again as each piece took. */
const breath = 0.5

export type Work = {
  /** Does it later, after everything that is already waiting. Each job asks Live at most eight things. */
  readonly add: (job: () => void) => void
  /** Whether nothing is waiting. */
  readonly isDone: () => boolean
  readonly stop: () => void
}

/**
 * Asks Live everything in short pieces. A big set takes thousands of questions, and Live stands still during each piece.
 * `done` is called each time that nothing is left to do.
 */
export function workFor(live: LiveSet, done: () => void): { readonly live: LiveSet; readonly work: Work } {
  let jobs: (() => void)[] = []
  let next = 0
  let asked = 0
  let isPlanned = false
  let took = 0
  let isStopped = false

  const plan = () => {
    if (isPlanned || isStopped) return
    isPlanned = true
    live.after(Math.max(1, took * breath), piece)
  }
  function piece(): void {
    isPlanned = false
    asked = 0
    const from = live.now()
    let isWell = false
    try {
      for (let job = jobs[next]; job && !isStopped && asked < enough; job = jobs[next]) {
        next++
        job()
      }
      isWell = true
    } finally {
      took = live.now() - from
      // Also when a job failed, or everything after it would wait forever.
      if (next < jobs.length || !isWell) plan()
    }
    if (next < jobs.length || isStopped) return
    jobs = []
    next = 0
    done()
  }

  return {
    live: {
      ...live,
      get: (of, property) => (asked++, live.get(of, property)),
      watch: (of, property, told) => {
        asked++
        const stop = live.watch(of, property, told)
        return () => {
          asked++
          stop()
        }
      },
      words: (slider, value) => (asked++, live.words(slider, value)),
    },
    work: {
      add: (job) => {
        jobs.push(job)
        plan()
      },
      isDone: () => jobs.length === 0,
      stop: () => { isStopped = true },
    },
  }
}
