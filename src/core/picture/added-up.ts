import { mix, together, type Mix, type Stretch } from '../mixer'

/** As long as its name and all that it is made from are the very same, so is what it plays. */
type Played = { readonly name: string; readonly madeFrom: readonly unknown[]; readonly play: () => readonly Stretch[] }
type Sum = { readonly of: ReadonlyMap<string, Played['madeFrom']>; readonly mix: Mix }

const addUp = (all: readonly Played[]): Sum => ({ of: new Map(all.map(({ name, madeFrom }) => [name, madeFrom])), mix: mix(all.map(({ play }) => play())) })
const isIn = (sum: Sum | undefined) => ({ name, madeFrom }: Played) => {
  const before = sum?.of.get(name)
  return before?.length === madeFrom.length && madeFrom.every((one, i) => one === before[i])
}
const isSumOf = (sum: Sum | undefined, all: readonly Played[]) => sum?.of.size === all.length && all.every(isIn(sum))

/** Sounds added up. Once some of them change, the others are kept added up apart, so that following a slider mixes only what goes through it. */
export class AddedUp {
  #last: Sum | undefined
  #others: Sum | undefined

  mixOf(all: readonly Played[]): Mix {
    if (this.#last && isSumOf(this.#last, all)) return this.#last.mix
    const same = all.filter(isIn(this.#last))
    const changed = addUp(all.filter((one) => !same.includes(one)))
    if (same.length === 0) this.#others = undefined
    else if (!isSumOf(this.#others, same)) this.#others = addUp(same)
    this.#last = this.#others ? { of: new Map([...this.#others.of, ...changed.of]), mix: together([this.#others.mix, changed.mix]) } : changed
    return this.#last.mix
  }
}
