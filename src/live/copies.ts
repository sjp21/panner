import { inputPassedOn } from './inputs'
import type { Of } from './port'

const saysItIsHereEvery = 1000
const roundsUntilGone = 3
const everyoneHasSpokenAfter = 1500
const none = -1

type Heard = readonly (Of | undefined)[]
export type Seen = { readonly name: string; readonly sampleRate: number; readonly isInCharge: boolean; readonly hears: Heard; /** The track that it is on, once it has said so. */ readonly on: Of | undefined }

type Around = {
  readonly name: string
  readonly now: () => number
  readonly after: (milliseconds: number, work: () => void) => void
  readonly places: () => readonly Of[]
  readonly hears: () => Heard
  readonly isOn: () => Of | undefined
  readonly fill: (wanted: Heard) => void
  readonly say: {
    readonly here: (name: string, sampleRate: number, isInCharge: number, ...places: readonly number[]) => void
    /** Apart from `here`, because a device of an older version in the same set would take it for an input. */
    readonly on: (name: string, place: number) => void
    readonly fill: (name: string, ...places: readonly number[]) => void
  }
}

/** Live offers no copy the track that it is on, so that one goes to another copy. What is heard already stays where it is, unless that is the only way to hear everything. */
function planFor(sources: readonly Of[], copies: readonly Pick<Seen, 'hears' | 'on'>[]): { readonly wanted: readonly Heard[]; readonly doNotFit: number } {
  const isKept: Record<Of, boolean> = {}
  const places: { readonly hears: (Of | undefined)[]; readonly on: Of | undefined; readonly i: number }[] = []
  const wanted = copies.map(({ hears, on }) => {
    const now = hears.map((id, i) => {
      if (i === inputPassedOn || id === undefined || id === on || isKept[id] || sources.indexOf(id) < 0) return undefined
      isKept[id] = true
      return id
    })
    now.forEach((_, i) => { if (i !== inputPassedOn) places.push({ hears: now, on, i }) })
    return now
  })
  const isOwn = (id: Of) => copies.some(({ on }) => on === id)
  const missing = sources.filter((id) => !isKept[id])
  const doNotFit = missing.filter(isOwn).concat(missing.filter((id) => !isOwn(id))).filter((id) => {
    const empty = places.filter(({ hears, i }) => hears[i] === undefined)
    const [fits] = empty.filter(({ on }) => on !== id)
    if (fits) {
      fits.hears[fits.i] = id
      return false
    }
    const [room] = empty
    const [other] = places.filter(({ hears, i, on }) => on !== id && hears[i] !== room?.on)
    if (!room || !other) return true
    room.hears[room.i] = other.hears[other.i]
    other.hears[other.i] = id
    return false
  })
  return { wanted, doNotFit: doNotFit.length }
}

export function copiesFor({ name, now, after, places, hears, isOn, fill, say }: Around) {
  let seen: (Seen & { roundsSilent: number })[] = []
  const areOn: Record<string, number | undefined> = {}
  let sampleRate = 0
  let isInCharge = false
  let anotherLedAt = -Infinity
  const startedAt = now()

  const placesOf = (ids: Heard) => {
    const all = places()
    return ids.map((id) => (id === undefined ? none : all.indexOf(id)))
  }
  const idsAt = (numbers: readonly number[]): Heard => {
    const all = places()
    return numbers.map((place) => all[place])
  }
  function decideWhoIsInCharge(): void {
    seen = seen.filter((one) => one.roundsSilent++ < roundsUntilGone)
    const inCharge = seen.filter((one) => one.isInCharge).map((one) => one.name)
    const [first] = (inCharge.length > 0 ? inCharge : seen.map((one) => one.name)).sort()
    isInCharge = first === name && (isInCharge || now() - startedAt >= everyoneHasSpokenAfter)
  }
  function tell(): void {
    const [on = none, ...numbers] = placesOf([isOn(), ...hears()])
    say.on(name, on)
    say.here(name, sampleRate, isInCharge ? 1 : 0, ...numbers)
  }
  function sayHere(): void {
    after(saysItIsHereEvery, sayHere)
    decideWhoIsInCharge()
    tell()
  }
  sayHere()

  return {
    isInCharge: () => isInCharge,
    /** Takes charge without waiting for the others. All of them know it at once. */
    takeCharge: () => {
      isInCharge = true
      tell()
    },
    /** When another one last said that it is in charge. It may be gone since. */
    anotherLedAt: () => anotherLedAt,
    all: (): readonly Seen[] => seen,
    setSampleRate: (rate: number) => { sampleRate = rate },
    here: (from: string, rate: number, charge: number, ...numbers: readonly number[]) => {
      if (charge === 1 && from !== name) anotherLedAt = now()
      if (isInCharge && seen.every((one) => one.name !== from)) after(0, tell)
      const [on, ...hears] = isInCharge ? idsAt([areOn[from] ?? none, ...numbers]) : []
      seen = seen.filter((one) => one.name !== from).concat({ name: from, sampleRate: rate, isInCharge: charge === 1, hears, on, roundsSilent: 0 })
      seen.sort((one, other) => (one.name < other.name ? -1 : 1))
    },
    /** Comes before `here`, which looks up both at once. */
    on: (from: string, place: number) => { areOn[from] = place },
    fill: (to: string, ...numbers: readonly number[]) => { if (to === name) fill(idsAt(numbers)) },
    /** This copy knows by itself where it is, and sooner than it says so. */
    setUp: (sources: readonly Of[], isOnNow: Of | undefined) => {
      const { wanted, doNotFit } = planFor(sources, seen.map((one) => (one.name === name ? { ...one, on: isOnNow } : one)))
      seen.forEach((one, i) => { say.fill(one.name, ...placesOf(wanted[i] ?? [])) })
      return doNotFit
    },
  }
}
