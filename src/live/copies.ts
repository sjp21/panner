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
  readonly say: {
    readonly here: (name: string, sampleRate: number, isInCharge: number, ...places: readonly number[]) => void
  }
}

export function copiesFor({ name, now, after, places, hears, say }: Around) {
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
  }
}
