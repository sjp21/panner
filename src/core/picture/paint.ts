import type { Facts, Part, ZeroFrom } from '../memory'
import { lander, loudness, mix, together, type Mix, type Stretch } from '../mixer'
import { songDb, type Bar } from '../units'
import { Remembered } from './remembered'
import type { Picture, Sound, Spot, TrackDetails } from './types'

type Heard = Facts['heard'][number]
type Range = { readonly from: Bar; readonly to: Bar }
const barsIn = ({ bars }: Pick<Part, 'bars'>, { from, to }: Range) => [...bars].filter(([bar]) => bar >= from && bar <= to)
const add = (numbers: readonly number[]) => numbers.reduce((sum, one) => sum + one, 0)

function once<T>(work: () => T): () => T {
  let done: { readonly answer: T } | undefined
  return () => (done ??= { answer: work() }).answer
}

/** Draws one picture after another, and works out again only what is different from the last one. */
function onePainter() {
  const averages = new Remembered<Mix>()
  const moments = new Remembered<Mix>()
  const totals = new Remembered<Mix>()
  const loudest = new Remembered<number>()

  const averageOf = (part: Part, { from, to }: Range): Mix => averages.get(part.name, [...part.madeFrom().inAll, from, to], () => {
    const bars = barsIn(part, { from, to })
    const played = function* (): Iterable<readonly Stretch[]> { for (const [bar] of bars) yield part.play(bar) }
    return mix(played(), 1 / bars.length)
  })

  /** The loudest spot in any single bar of the whole song, so that sections can be compared. */
  function zeroOf({ choices: { chosen, wholeSong }, heard }: ZeroFrom): number {
    const parts = heard.map((part) => ({ ...part, madeFrom: part.madeFrom() }))
    return loudest.get('any bar', [chosen.from, chosen.to, wholeSong.to, ...parts.flatMap(({ madeFrom }) => madeFrom.inAll)], () => {
      // A bar after the end can no longer be replayed, so it counts only if the section shows it.
      const numbers = new Set(parts.flatMap(({ bars }) => [...bars.keys()]).filter((bar) => bar <= wholeSong.to || (bar >= chosen.from && bar <= chosen.to)))
      const land = lander()
      return Math.max(0, ...[...numbers].map((bar) => {
        const inBar = parts.filter(({ bars }) => bars.has(bar))
        return loudest.get(`bar ${bar}`, inBar.flatMap((part) => part.madeFrom.inBar(bar)), () => mix(inBar.map((part) => part.play(bar)), 1, land).loudest())
      }))
    })
  }

  function trackOf(facts: Facts, id: Heard['id']): TrackDetails | 'not heard' {
    const { chosen } = facts.choices
    const heard = facts.heard.filter((one) => one.isIn(id) && barsIn(one, chosen).length > 0)
    if (heard.length === 0) return 'not heard'
    const on = heard.filter(({ isOn }) => isOn).map((one) => ({ one, alone: averageOf(one, chosen) }))
    const { learned, missing } = facts.reverbOf(id)
    const all = together([...on.map(({ alone }) => alone), ...learned.map((part) => averageOf(part, chosen))])
    const eachSecond = facts.playing.length > 0
      ? add(facts.playing.filter((one) => one.isIn(id) && one.isOn).map(({ weight }) => weight()))
      : add(on.map(({ one, alone }) => {
        const lasted = barsIn(one, chosen).map(([, { seconds }]) => seconds)
        return (alone.weight() * lasted.length) / add(lasted)
      }))
    return { outline: { at: all.outline(), reverbMissing: missing }, spread: all.spread(), loudness: loudness(eachSecond) }
  }

  /** The energy of zero dB. 0 if nothing was heard in full at all. */
  function zeroIn(all: Iterable<ZeroFrom>): number {
    for (const from of all) {
      const found = zeroOf(from)
      if (found > 0) return found
    }
    return 0
  }

  const paint = (facts: Facts, zeroOfMix = () => 0): Picture => {
    const { chosen } = facts.choices
    const { barsHeard, ...lines } = facts.outOfDate
    const isNow = facts.playing.length > 0
    const heard = isNow
      ? facts.playing.map((one) => ({ ...one, sound: () => moments.get(one.id, one.madeFrom, () => { const { stretch, share } = one.play(); return mix([[stretch]], share) }) }))
      : facts.heard.filter((one) => barsIn(one, chosen).length > 0).map((one) => ({ ...one, sound: () => averageOf(one, chosen) }))
    const shown = heard.filter(({ isPanned }) => !isPanned)

    const total = once(() => {
      const sounds = shown.map(({ sound }) => sound())
      return totals.get('all', sounds, () => together(sounds))
    })
    // Before anything was heard in full at all, the loudest spot has to do.
    const zero = once(() => Math.log10(Math.max(zeroIn(facts.zeroFrom()), zeroOfMix()) || total().loudest()))
    const levelOf = (energy: number) => songDb(10 * (Math.log10(energy) - zero()))
    const spotIn = (sound: Mix): Sound['at'] => (place, row) => {
      const energy = sound.at(row, place)
      return energy === 0 ? { state: 'silent' } : { state: 'heard', level: levelOf(energy) }
    }
    const at = (...[place, row]: Parameters<Picture['at']>): Spot => (heard.length === 0 ? { state: 'nothing heard yet' } : spotIn(total())(place, row))
    const sounds = once(() => shown.filter(({ sound }) => sound().loudest() > 0).map(({ id, sound }) => ({ id, at: spotIn(sound()) })))
    return {
      choices: facts.choices, ...lines, at,
      shows: isNow ? { kind: 'right now' } : { kind: 'average', of: chosen, barsHeard, barsTotal: chosen.to - chosen.from + 1 },
      get sounds() { return sounds() },
      details: (place, row) => ({
        spot: at(place, row),
        loudest: heard.length === 0 ? 'nothing heard yet' : shown.map(({ id, sound }) => ({ id, energy: sound().at(row, place) })).filter(({ energy }) => energy > 0)
          .sort((one, other) => other.energy - one.energy).slice(0, 3)
          .map(({ id, energy }) => ({ source: id, level: levelOf(energy) })),
      }),
      selected: facts.selected, soloed: facts.soloed, moving: facts.moving, cannotShow: facts.cannotShow,
      track: (id) => trackOf(facts, id),
      label: (id) => facts.about(id).label,
      color: (id) => facts.about(id).color,
      pan: (id) => facts.about(id).pan,
    }
  }

  return { paint, zeroIn }
}

/** Remembers the full mix and the last solo apart, so that going from one to the other is quick. What was worked out for another solo is let go. */
export function painter(): (facts: Facts) => Picture {
  const mix = onePainter()
  let solo = { of: '', ...onePainter() }
  return (facts) => {
    if (facts.soloed.length === 0) return mix.paint(facts)
    const of = JSON.stringify([...facts.soloed].sort())
    if (of !== solo.of) solo = { of, ...onePainter() }
    return solo.paint(facts, () => mix.zeroIn(facts.zeroOfMix()))
  }
}
