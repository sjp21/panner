import { mix, together, type Mix, type Stretch } from '../mixer'

/** As long as its name and all that it is made from are the very same, so is what it plays. */
type Played = { readonly name: string; readonly madeFrom: readonly unknown[]; readonly play: () => readonly Stretch[] }
type Sum = { readonly of: ReadonlyMap<string, Played['madeFrom']>; readonly mix: Mix }

const addUp = (all: readonly Played[]): Sum => ({ of: new Map(all.map(({ name, madeFrom }) => [name, madeFrom])), mix: mix(all.map(({ play }) => play())) })
const isIn = ({ of }: Sum) => ({ name, madeFrom }: Played) => {
  const before = of.get(name)
  return before?.length === madeFrom.length && madeFrom.every((one, i) => one === before[i])
}
const isSumOf = (sum: Sum, all: readonly Played[]) => sum.of.size === all.length && all.every(isIn(sum))

/** Sounds added up. Once some of them change, the others are kept added up apart, so that following a slider mixes only what goes through it. */
export class AddedUp {
  #last = addUp([])
  #others = this.#last

  mixOf(all: readonly Played[]): Mix {
    if (isSumOf(this.#last, all)) return this.#last.mix
    const same = all.filter(isIn(this.#last))
    if (!isSumOf(this.#others, same)) this.#others = addUp(same)
    const changed = addUp(all.filter((one) => !same.includes(one)))
    this.#last = { of: new Map([...this.#others.of, ...changed.of]), mix: same.length === 0 ? changed.mix : together([this.#others.mix, changed.mix]) }
    return this.#last.mix
  }
}
