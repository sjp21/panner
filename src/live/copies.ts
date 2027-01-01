import { inputPassedOn } from './inputs'
import type { Of } from './port'

const saysItIsHereEvery = 1000
const roundsUntilGone = 3
const everyoneHasSpokenAfter = 1500
const none = -1

type Heard = readonly (Of | undefined)[]
export type Seen = { readonly name: string; readonly sampleRate: number; readonly isInCharge: boolean; readonly hears: Heard }

type Around = {
  readonly name: string
  readonly now: () => number
  readonly after: (milliseconds: number, work: () => void) => void
  readonly places: () => readonly Of[]
  readonly hears: () => Heard
  readonly fill: (wanted: Heard) => void
  readonly say: {
    readonly here: (name: string, sampleRate: number, isInCharge: number, ...places: readonly number[]) => void
    readonly fill: (name: string, ...places: readonly number[]) => void
  }
}

function planFor(sources: readonly Of[], copies: readonly Heard[]): { readonly wanted: readonly Heard[]; readonly doNotFit: number } {
  const isKept: Record<Of, boolean> = {}
  const wanted = copies.map((hears) => hears.map((id, i) => {
    if (i === inputPassedOn || id === undefined || isKept[id] || sources.indexOf(id) < 0) return undefined
    isKept[id] = true
    return id
  }))
  const missing = sources.filter((id) => !isKept[id])
  for (const inputs of wanted) inputs.forEach((id, i) => { if (id === undefined && i !== inputPassedOn) inputs[i] = missing.shift() })
  return { wanted, doNotFit: missing.length }
}

export function copiesFor({ name, now, after, places, hears, fill, say }: Around) {
  let seen: (Seen & { roundsSilent: number })[] = []
  let sampleRate = 0
  let isInCharge = false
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
  const sayHere = () => { say.here(name, sampleRate, isInCharge ? 1 : 0, ...placesOf(hears())) }
  function keepSayingHere(): void {
    after(saysItIsHereEvery, keepSayingHere)
    decideWhoIsInCharge()
    sayHere()
  }
  keepSayingHere()

  return {
    sayHere,
    isInCharge: () => isInCharge,
    all: (): readonly Seen[] => seen,
    setSampleRate: (rate: number) => { sampleRate = rate },
    here: (from: string, rate: number, charge: number, ...numbers: readonly number[]) => {
      const itsInputs = () => (from === name ? hears() : idsAt(numbers))
      seen = seen.filter((one) => one.name !== from).concat({ name: from, sampleRate: rate, isInCharge: charge === 1, hears: isInCharge ? itsInputs() : [], roundsSilent: 0 })
      seen.sort((one, other) => (one.name < other.name ? -1 : 1))
    },
    fill: (to: string, ...numbers: readonly number[]) => { if (to === name) fill(idsAt(numbers)) },
    setUp: (sources: readonly Of[]) => {
      const { wanted, doNotFit } = planFor(sources, seen.map((one) => one.hears))
      seen.forEach((one, i) => { say.fill(one.name, ...placesOf(wanted[i] ?? [])) })
      return doNotFit
    },
  }
}
