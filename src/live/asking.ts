import type { LiveSet, Of, Values } from './port'
import { idsIn, isSame, numberIn } from './values'

const enoughForOnePiece = 12
const restForEachMillisecond = 0.5

type Heard = {
  readonly read?: (now: Values) => void
  readonly changed?: () => void
  readonly repeated?: () => void
}
export type Hold = {
  readonly keep: (of: Of, property: string, heard: Heard) => void
  readonly keepNumber: (of: Of, property: string, write: (now: number) => void, changed?: () => void) => void
  readonly listen: (of: Of, property: string, told: () => void) => void
  readonly release: () => void
}

export type Asking = ReturnType<typeof askingFor>
export function askingFor(live: LiveSet, anythingChanged: () => void, noJobIsLeft: () => void) {
  let jobs: (() => void)[] = []
  let next = 0
  let asked = 0
  let isPlannedOrRunning = false
  let took = 0
  let isStopped = false
  const waiting: Record<string, boolean> = {}
  let held: (() => void)[][] = []

  const after = (milliseconds: number, work: () => void) => { live.after(milliseconds, () => { if (!isStopped) work() }) }
  function plan(): void {
    if (isPlannedOrRunning) return
    isPlannedOrRunning = true
    after(Math.max(1, took * restForEachMillisecond), piece)
  }
  function piece(): void {
    asked = 0
    const from = live.now()
    let hasFailed = true
    try {
      for (let job = jobs[next]; job && asked < enoughForOnePiece; job = jobs[next]) {
        next++
        job()
      }
      hasFailed = false
    } finally {
      took = live.now() - from
      isPlannedOrRunning = false
      if (next < jobs.length || hasFailed) plan()
    }
    if (next < jobs.length) return
    jobs = []
    next = 0
    noJobIsLeft()
  }

  const get = (of: Of, property: string) => (asked++, live.get(of, property))
  function later(job: () => void): void {
    jobs.push(job)
    plan()
  }

  function hold(): Hold {
    const stops: (() => void)[] = []
    held.push(stops)
    let isReleased = false
    function watch(of: Of, property: string, told: (now: Values, isFirst: boolean) => void): void {
      if (isReleased) return
      asked++
      let isFirst = true
      stops.push(live.watch(of, property, (now) => {
        const wasFirst = isFirst
        isFirst = false
        if (!isReleased && !isStopped) told(now, wasFirst)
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
        isReleased = true
        const letGo = () => {
          asked++
          stops.shift()?.()
          if (stops.length === 0) held = held.filter((one) => one !== stops)
        }
        stops.forEach(() => { later(letGo) })
      },
    }
  }

  function findTrackOfTool(tracks: () => readonly Of[], found: (track: Of | undefined) => void): void {
    const master = idsIn(get('live_set', 'master_track'))[0]
    const up = (id: Of) => {
      const above = idsIn(get(id, 'canonical_parent'))[0]
      if (above === undefined || above === master || tracks().indexOf(above) >= 0) found(above)
      else later(() => { up(above) })
    }
    up('this_device')
  }

  return {
    get, later, after, hold, findTrackOfTool, now: live.now,
    words: (slider: Of, value: number) => (asked++, live.words(slider, value)),
    once: (name: string, job: () => void) => {
      if (waiting[name]) return
      waiting[name] = true
      later(() => {
        waiting[name] = false
        job()
      })
    },
    isDone: () => jobs.length === 0,
    stop: () => {
      isStopped = true
      for (const stops of held) for (const stop of stops) stop()
    },
  }
}
