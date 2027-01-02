import type { LiveSet, Of, Values } from './port'
import { idsIn, isSame, numberIn } from './values'

const enoughForOnePiece = 10

/** What an announcement holds is never handed on, because Live announces some things in another form than it answers them: HANDOFF.md, "What `live` can count on". Only a number is taken from it. */
export type Hold = {
  /** `read` gets what Live answers when asked: now, and again after each announcement. */
  readonly keep: (of: Of, property: string, heard: { readonly read?: (answer: Values) => void; readonly changed?: () => void }) => void
  readonly keepNumber: (of: Of, property: string, write: (now: number) => void, changed?: () => void, repeated?: () => void) => void
  readonly listen: (of: Of, property: string, told: () => void) => void
  /** Also says which of the `known` ids an announced list does not hold. One that is back before the list is read was deleted and undone. An announcement that is no list of ids says nothing about them. */
  readonly listenToIds: (of: Of, property: string, told: () => void, known: () => readonly Of[], isMissing: (id: Of) => void) => void
  readonly release: () => void
}

export type Asking = ReturnType<typeof askingFor>
export function askingFor(live: LiveSet, anythingChanged: () => void, noJobIsLeft: () => void) {
  let jobs: { readonly work: () => void; readonly isLong: boolean }[] = []
  let next = 0
  let asked = 0
  let isPlannedOrRunning = false
  let mayHaveChanged = false
  let isStopped = false
  const waiting: Record<string, boolean> = {}
  let held: (() => void)[][] = []

  const after = (milliseconds: number, work: () => void) => { live.after(milliseconds, () => { if (!isStopped) work() }) }
  function plan(): void {
    if (isPlannedOrRunning) return
    isPlannedOrRunning = true
    after(0, piece)
  }
  function piece(): void {
    asked = 0
    let hasFailed = true
    try {
      for (let job = jobs[next]; job && asked < (job.isLong ? 1 : enoughForOnePiece); job = jobs[next]) {
        next++
        job.work()
      }
      hasFailed = false
    } finally {
      isPlannedOrRunning = false
      if (next < jobs.length || hasFailed) plan()
    }
    if (next < jobs.length) return
    jobs = []
    next = 0
    if (!mayHaveChanged) return
    mayHaveChanged = false
    noJobIsLeft()
  }

  const get = (of: Of, property: string) => (asked++, live.get(of, property))
  function add(work: () => void, isLong: boolean): void {
    jobs.push({ work, isLong })
    plan()
  }
  const lookLater = (job: () => void) => { add(job, false) }
  function later(job: () => void): void {
    mayHaveChanged = true
    lookLater(job)
  }

  function hold(): Hold {
    const stops: (() => void)[] = []
    held.push(stops)
    let isReleased = false
    function watch(of: Of, property: string, told: (announced: Values, isFirst: boolean) => void): void {
      if (isReleased) return
      asked++
      let isFirst = true
      stops.push(live.watch(of, property, (announced) => {
        const wasFirst = isFirst
        isFirst = false
        if (!isReleased && !isStopped) told(announced, wasFirst)
      }))
    }
    /** Nothing can be read from inside an announcement. */
    function readAgainSoon(of: Of, property: string, read: (answer: Values) => void): () => void {
      let isWaiting = false
      return () => {
        if (isWaiting) return
        isWaiting = true
        later(() => {
          isWaiting = false
          if (!isReleased) read(get(of, property))
        })
      }
    }
    return {
      keep: (of, property, { read, changed = anythingChanged }) => {
        let last = get(of, property)
        read?.(last)
        const readAgain = readAgainSoon(of, property, (answer) => {
          if (isSame(last, answer)) return
          last = answer
          read?.(answer)
          changed()
        })
        const isEmpty = last.length === 0
        watch(of, property, (_, isFirst) => { if (!isFirst || isEmpty) readAgain() })
      },
      keepNumber: (of, property, write, changed = anythingChanged, repeated) => {
        let last = numberIn(get(of, property))
        const isNew = (now: number) => !isNaN(now) && !isSame([last], [now])
        const take = (now: number) => {
          last = now
          write(now)
        }
        if (!isNaN(last)) write(last)
        const readAgain = readAgainSoon(of, property, (answer) => {
          if (!isNew(numberIn(answer))) return
          take(numberIn(answer))
          changed()
        })
        watch(of, property, ([announced], isFirst) => {
          if (typeof announced !== 'number') {
            if (!isFirst || isNaN(last)) readAgain()
          } else if (isNew(announced)) {
            take(announced)
            changed()
          } else if (!isFirst) repeated?.()
        })
      },
      listen: (of, property, told) => { watch(of, property, (_, isFirst) => { if (!isFirst) told() }) },
      listenToIds: (of, property, told, known, isMissing) => {
        const isEmpty = get(of, property).length === 0
        watch(of, property, (announced, isFirst) => {
          // What Live did not answer yet can come with the first report.
          if (isFirst && !isEmpty) return
          const isListOfIds = announced.length % 2 === 0 && announced.every((word, i) => (i % 2 === 0 ? word === 'id' : !isNaN(Number(word))))
          const there = idsIn(announced)
          if (isListOfIds) for (const id of known()) if (there.indexOf(id) < 0) isMissing(id)
          told()
        })
      },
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
    get, later, after, /** For a look that mostly finds nothing. Nothing is sent because of it, unless it calls for more. */ lookLater, /** The same for one that asks more than ten things, so that it starts a piece of its own. */ lookLongLater: (job: () => void) => { add(job, true) }, hold, findTrackOfTool, now: live.now,
    words: (slider: Of, value: number) => (asked++, live.words(slider, value)),
    once: (name: string, job: () => void) => {
      if (waiting[name]) return
      waiting[name] = true
      later(() => {
        waiting[name] = false
        job()
      })
    },
    isDone: () => !mayHaveChanged,
    stop: () => {
      isStopped = true
      for (const stops of held) for (const stop of stops) stop()
    },
  }
}
