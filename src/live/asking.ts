// How Live has to be asked. It stands still during every question, allows none from inside a report, repeats values that did not
// change, and says the first one late. All of that ends here: the rest of `live` hears only of real changes, and asks in jobs.
import type { LiveSet, Of, Values } from './port'
import { isSame, numberIn } from './values'

/** After this many questions, the rest waits, so that Live can go on. The last job may still ask a few more. */
const enough = 12
/** Live gets half as long again as each piece took. */
const breath = 0.5

type Heard = {
  /** Gets the value at once, and then each time that it is really different. */
  readonly read?: (now: Values) => void
  /** Hears of each real change, after `read`. Without it, `anythingChanged` does. */
  readonly changed?: () => void
  readonly repeated?: () => void
}
/** Things that are watched together, until they are let go together. */
export type Hold = {
  /** Reads a value, and watches it from then on. */
  readonly keep: (of: Of, property: string, heard: Heard) => void
  /** The same for a number. The last one stays when the thing is gone. */
  readonly keepNumber: (of: Of, property: string, write: (now: number) => void, changed?: () => void) => void
  /** Hears each time that something is announced, for what cannot be read. */
  readonly listen: (of: Of, property: string, told: () => void) => void
  readonly release: () => void
}

/** Does jobs, in short pieces. Only a job may ask something. `done` is called each time that no job is left. */
export type Asking = ReturnType<typeof askingFor>
export function askingFor(live: LiveSet, anythingChanged: () => void, done: () => void) {
  let jobs: (() => void)[] = []
  let next = 0
  let asked = 0
  let isPlanned = false
  let took = 0
  let isStopped = false
  const waiting: Record<string, boolean> = {}
  let held: (() => void)[][] = []

  const after = (milliseconds: number, work: () => void) => { live.after(milliseconds, () => { if (!isStopped) work() }) }
  function plan(): void {
    if (isPlanned) return
    isPlanned = true
    after(Math.max(1, took * breath), piece)
  }
  function piece(): void {
    isPlanned = false
    asked = 0
    const from = live.now()
    let isWell = false
    try {
      for (let job = jobs[next]; job && asked < enough; job = jobs[next]) {
        next++
        job()
      }
      isWell = true
    } finally {
      took = live.now() - from
      // Also when a job failed, or everything after it would wait forever.
      if (next < jobs.length || !isWell) plan()
    }
    if (next < jobs.length) return
    jobs = []
    next = 0
    done()
  }

  const get = (of: Of, property: string) => (asked++, live.get(of, property))
  /** Does it later, after everything that is already waiting. Each job asks Live at most eight things. */
  function later(job: () => void): void {
    jobs.push(job)
    plan()
  }

  function hold(): Hold {
    const stops: (() => void)[] = []
    held.push(stops)
    const isHeld = () => stops.length > 0
    function watch(of: Of, property: string, told: (now: Values, isFirst: boolean) => void): void {
      asked++
      let isFirst = true
      stops.push(live.watch(of, property, (now) => {
        const wasFirst = isFirst
        isFirst = false
        if (isHeld() && !isStopped) told(now, wasFirst)
      }))
    }
    const keep: Hold['keep'] = (of, property, { read, changed = anythingChanged, repeated }) => {
      let last = get(of, property)
      read?.(last)
      watch(of, property, (now, isFirst) => {
        if (!isSame(last, now)) {
          last = now
          read?.(now)
          changed()
        } else if (!isFirst) repeated?.()
      })
    }
    return {
      keep,
      keepNumber: (of, property, write, changed) => { keep(of, property, { read: (now) => { if (!isNaN(numberIn(now))) write(numberIn(now)) }, changed }) },
      listen: (of, property, told) => { watch(of, property, (_, isFirst) => { if (!isFirst) told() }) },
      release: () => {
        held = held.filter((one) => one !== stops)
        for (const stop of stops.splice(0)) later(() => { asked++; stop() })
      },
    }
  }

  return {
    get, later, after, hold, now: live.now,
    words: (slider: Of, value: number) => (asked++, live.words(slider, value)),
    /** Does it later, but only once if it was already waiting under this name. */
    once: (name: string, job: () => void) => {
      if (waiting[name]) return
      waiting[name] = true
      later(() => {
        waiting[name] = false
        job()
      })
    },
    isDone: () => jobs.length === 0,
    /** Nothing is asked, watched or done any more. */
    stop: () => {
      isStopped = true
      for (const stops of held) for (const stop of stops) stop()
    },
  }
}
