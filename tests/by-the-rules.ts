// Picture.everywhere worked out again, the slow and simple way. It shares nothing with core. The rules: DESIGN.md, "The look".
import { places, rows, type Everywhere } from '../src/core'
import type { Dot } from './song'

/** What plays with the pans staying where they are: its own, then those of its groups. */
export type Part = { readonly dots: readonly Dot[]; readonly pans: readonly number[] }
export type Made = { readonly isReturn: boolean; readonly bars: readonly (readonly Part[])[] }
type Row = readonly number[]

export const db = (energy: number) => 10 * Math.log10(energy)
const sum = (list: readonly number[]) => list.reduce((total, one) => total + one, 0)
const inReach = (list: readonly number[], place: number, reach: number) => list.slice(Math.max(0, place - reach), place + reach + 1)
const addedUp = (lists: readonly Row[]): number[] => places.map((place) => sum(lists.map((list) => list[place] ?? NaN)))

/** Where each of the 33 positions is heard at these pans, and how much louder. A pan turns the angle between left and right: DESIGN.md, decision 1. */
function heardAt(pans: readonly number[]) {
  const angle = (share: number) => share * (Math.PI / 2)
  const right = pans.reduce((gain, pan) => gain * (pan === -50 ? 0 : 2 * Math.sin(angle((50 + pan) / 100)) ** 2), 1)
  const left = pans.reduce((gain, pan) => gain * (pan === 50 ? 0 : 2 * Math.cos(angle((50 + pan) / 100)) ** 2), 1)
  return Array.from({ length: 33 }, (_, step) => {
    const [onLeft, onRight] = [step === 32 ? 0 : left * Math.cos(angle(step / 32)) ** 2, right * Math.sin(angle(step / 32)) ** 2]
    const fromC = onLeft + onRight === 0 ? -50 : (200 / Math.PI) * Math.asin(Math.sqrt(onRight / (onLeft + onRight))) - 50
    return { place: 50 + Math.sign(fromC) * Math.round(Math.abs(fromC) + 1e-7), gain: onLeft + onRight }
  })
}

/** DESIGN.md, decisions 24 and 29: what two neighbors share is spread evenly over the gap between them. */
function placed({ dots, pans }: Part, row: number): number[] {
  const where = heardAt(pans)
  const amounts = where.map(({ gain }, step) => gain * sum(dots.filter((dot) => dot.row === row && dot.step === step).map(({ energy }) => Math.fround(energy))))
  const isOuter = (step: number) => step === 0 || step === 32
  const on = Array.from({ length: 101 }, () => 0)
  const put = (place: number | undefined, energy: number) => { if (place !== undefined) on[place] = (on[place] ?? 0) + energy }
  amounts.forEach((energy, step) => { put(where[step]?.place, energy) })
  for (let step = 1; step < 33; step++) {
    const [left = 0, right = 0] = [step - 1, step].map((one) => (amounts[one] ?? 0) * (isOuter(one) ? 1.5 : 1))
    const shared = Math.min(left, right)
    const [from = 0, to = 0] = [where[step - 1]?.place, where[step]?.place]
    const given = [step - 1, step].map((one) => shared * (isOuter(one) ? 2 / 3 : 1 / 2))
    put(from, -(given[0] ?? 0))
    put(to, -(given[1] ?? 0))
    if (from === to) { put(from, sum(given)); continue }
    // A place where two gaps meet gets half of what the places between have, from each of them.
    const parts = Array.from({ length: to - from + 1 }, (_, i) => ((i === 0 && step !== 1) || (i === to - from && step !== 32) ? 0.5 : 1))
    parts.forEach((part, i) => { put(from + i, (sum(given) * part) / sum(parts)) })
  }
  // Taking away and adding leaves traces that are not there.
  return on.map((energy) => (energy < 1e-15 ? 0 : energy))
}
const evenOf = (list: Row) => {
  const lows = list.map((_, place) => Math.min(...inReach(list, place, 8)))
  return lows.map((_, place) => Math.max(...inReach(lows, place, 8)))
}

/** At these pans C is heard at the same place, and both or neither of them silence what is at one end. */
const isNearly = (one: readonly number[], other: readonly number[]) => {
  const [a, b] = [heardAt(one), heardAt(other)]
  return a[16]?.place === b[16]?.place && [0, 32].every((end) => (a[end]?.gain === 0) === (b[end]?.gain === 0))
}
/** For each place at these pans, the places where the same part of the sound is heard at the other pans. */
function samePart(at: readonly number[], other: readonly number[]): number[][] {
  const [here, there] = [heardAt(at).map(({ place }) => place), heardAt(other).map(({ place }) => place)]
  return places.map((place) => {
    const on = here.flatMap((one, step) => (one === place ? [there[step] ?? NaN] : []))
    if (on.length > 0) return on
    const right = here.findIndex((one) => one > place)
    const [from = NaN, to = NaN, left = NaN, next = NaN] = [here[right - 1], here[right], there[right - 1], there[right]]
    return [Math.round(left + ((next - left) * (place - from)) / (to - from))]
  })
}

/** By row, and then the 101 places. Everything that is not in one of these rows is silent. Shown are these bars, or what each sound plays at this moment. */
export function expected(made: readonly Made[], among: readonly number[], what: { readonly from: number; readonly to: number } | { readonly now: readonly Part[] }) {
  const sounds = made.map(({ isReturn, bars }, i) => {
    /** The share of each place, added up over the rows around it, and whether it sticks out. */
    const judge = (sound: readonly Row[]) => {
      const shares = sound.map((list) => list.map((energy) => (sum(list) === 0 ? 0 : energy / sum(list))))
      return among.map((row) => {
        const u = places.map((place) => sum(among.map((other, r) => Math.max(0, 1 - Math.abs(other - row) / 4) * (shares[r]?.[place] ?? NaN))))
        const even = evenOf(u)
        return u.map((share, place) => ({ share, sits: !isReturn && share > (even[place] ?? NaN) * 10 ** 0.6 }))
      })
    }
    /** All that was heard, as if the pans had been here in every bar. */
    const known = new Map<string, ReturnType<typeof judge>>()
    const judgedAt = (pans: readonly number[]) => {
      const judged = known.get(pans.join()) ?? judge(among.map((row) => addedUp(bars.map((bar) => placed({ dots: bar.flatMap(({ dots }) => dots), pans }, row)))))
      known.set(pans.join(), judged)
      return judged
    }
    const narrowIn = (part: Part, isNow: boolean) => {
      const sound = among.map((row) => placed(part, row))
      const standsFor = bars.flat().find(({ pans }) => isNearly(pans, part.pans))?.pans ?? part.pans
      const [byHeard, same, byMoment] = [judgedAt(standsFor), samePart(part.pans, standsFor), judge(sound)]
      return sound.map((list, r) => {
        const even = evenOf(list)
        return list.map((energy, place) => {
          const heard = (same[place] ?? []).flatMap((there) => byHeard[r]?.[there] ?? [])
          const sits = isNow && heard.every(({ share }) => share === 0) ? byMoment[r]?.[place]?.sits : heard.some((one) => one.sits)
          return sits === true ? energy - (even[place] ?? NaN) : 0
        })
      })
    }
    /** What was heard at the same pans goes together, and the rest is taken apart on its own. */
    const atEachPan = (bar: readonly Part[]) => [...new Set(bar.map(({ pans }) => pans.join()))].map((pans) => {
      const some = bar.filter((part) => part.pans.join() === pans)
      return { pans: some[0]?.pans ?? [], dots: some.flatMap(({ dots }) => dots) }
    })
    const soundOf = (bar: readonly Part[]) => among.map((row) => addedUp([places.map(() => 0), ...atEachPan(bar).map((part) => placed(part, row))]))
    const isNow = 'now' in what
    const shown = (isNow ? what.now.slice(i, i + 1).map((part) => [part]) : bars.slice(what.from - 1, what.to)).map((bar) => atEachPan(bar))
    return {
      isReturn, inBars: shown.map(soundOf), heard: bars.map(soundOf),
      narrow: shown.map((bar) => { const each = bar.map((part) => narrowIn(part, isNow)); return among.map((_, r) => addedUp([places.map(() => 0), ...each.map((one) => one[r] ?? [])])) }),
    }
  })
  const allBars = made[0]?.bars ?? []
  const zero = Math.max(...allBars.flatMap((_, bar) => among.flatMap((_, r) => places.map((place) => sum(sounds.map(({ heard }) => heard[bar]?.[r]?.[place] ?? 0))))))
  const near = (list: Row | undefined, place: number) => sum(inReach(list ?? [], place, 4))
  return among.map((_, r) => places.map((place) => {
    const each = sounds.map(({ isReturn, inBars, narrow }) => {
      const loudness = inBars.map((bar) => near(bar[r], place))
      const bar = loudness.indexOf(Math.max(...loudness))
      const all = loudness[bar] ?? NaN
      return { isReturn, all, wide: all - near(narrow[bar]?.[r], place), narrow: Math.max(...narrow.map((one) => near(one[r], place))), crest: Math.max(...narrow.map((one) => one[r]?.[place] ?? NaN)) }
    })
    const bars = sounds[0]?.inBars ?? []
    const total = sum(each.map(({ all }) => all))
    const loudest = Math.max(...each.map(({ narrow }) => narrow))
    return {
      all: db(Math.max(...bars.map((_, bar) => sum(sounds.map(({ inBars }) => near(inBars[bar]?.[r], place))))) / zero),
      wide: total === 0 ? 0 : sum(each.map(({ wide }) => wide)) / total,
      returns: total === 0 ? 0 : sum(each.filter(({ isReturn }) => isReturn).map(({ all }) => all)) / total,
      crest: db(Math.max(...each.map(({ crest }) => crest)) / zero),
      tracks: each.filter(({ narrow }) => narrow > 0 && db(narrow / zero) >= -45 && narrow >= loudest / 10).length,
    }
  }))
}

/** Where a picture is not what the rules say. */
export const mistakes = (shown: Everywhere, want: ReturnType<typeof expected>, among: readonly number[], rounding = 1e-7) => (['all', 'wide', 'returns', 'crest', 'tracks'] as const).flatMap((list) => rows.flatMap((row) => places.flatMap((place) => {
  const [is = NaN, should = NaN] = [shown[list][row * 101 + place], want[among.indexOf(row)]?.[place]?.[list] ?? (list === 'all' || list === 'crest' ? -Infinity : 0)]
  // Rounding can leave a trace of a narrow part where there is none.
  return is === should || Math.abs(is - should) < rounding || (list === 'crest' && Math.max(is, should) < -120) ? [] : [`${list}, row ${row}, place ${place}: ${is}, not ${should}`]
})))
