import type { Facts, Part, ZeroFrom } from '../memory'
import { atPans, beforePans, lander, loudness, mix, mixEach, pansOf, Seating, Split, Spots, together, type AtPan, type Mix, type Seats, type Stretch } from '../mixer'
import { inDb, openBelow, places, rows, silence, songDb, type Bar, type SongDb } from '../units'
import { AddedUp } from './added-up'
import { everywhereFrom } from './everywhere'
import { Remembered } from './remembered'
import type { Everywhere, Picture, Sound, Spot, TrackDetails } from './types'

type Heard = Facts['heard'][number]
/** About the root of how many sounds a big song has, so that there are as many crowds as sounds in one. */
const crowdSize = 12
/** A song is added up in parts of 10 bars, so that when one bar was just heard, only its part has to be added up again. */
const partOf = (bar: Bar) => Math.floor(bar / 10)
/** What the picture is made of: everything together in each bar, and every sound on its own. */
type Sounding = {
  readonly bars: () => readonly Mix[]; readonly all: () => Spots
  readonly each: readonly { readonly id: Heard['id']; readonly isReturn: boolean; readonly split: () => Split }[]
}
type Range = { readonly from: Bar; readonly to: Bar }
const barsIn = ({ bars }: Pick<Part, 'bars'>, { from, to }: Range) => [...bars].filter(([bar]) => bar >= from && bar <= to)
const isIn = ({ from, to }: Range) => (bar: Bar) => bar >= from && bar <= to
/** A bar after the end of the song can no longer be replayed, so it counts only if the section shows it. */
const isCounted = ({ chosen, wholeSong }: Facts['choices']) => (bar: Bar) => bar <= wholeSong.to || isIn(chosen)(bar)
/** The bars that say where a sound sits: all that were heard, so that it is the same in every section. */
const barsToJudgeBy = (part: Part, choices: Facts['choices']): readonly Bar[] => [...part.bars.keys()].filter(isCounted(choices))
/** All of a return is a return, wherever it is. */
const nowhere = (): Seats => []
const nothingHeard = new Seating([], () => together([]))
const isInSight = (energy: number, levelOf: (energy: number) => SongDb) => energy > 0 && inDb(levelOf(energy)) >= openBelow
const loudestIn = (mixes: readonly Mix[]) => Math.max(0, ...mixes.map((one) => one.loudest()))
const add = (numbers: readonly number[]) => numbers.reduce((sum, one) => sum + one, 0)

function once<T>(work: () => T): () => T {
  let done: { readonly answer: T } | undefined
  return () => (done ??= { answer: work() }).answer
}

/** Draws one picture after another, and works out again only what is different from the last one. */
function onePainter() {
  const averages = new Remembered<Mix>()
  const moments = new Remembered<AtPan>()
  const inBars = new Map<string, AddedUp>()
  const crowds = new Map<string, number>()
  const totals = new Remembered<Mix>()
  const spots = new Remembered<Spots>()
  const loudest = new Remembered<number>()
  const partly = new Remembered<Mix>()
  const unpanned = new Remembered<readonly Stretch[]>()
  const seatings = new Remembered<Seating>()
  const splits = new Remembered<Split>()
  const lists = new Remembered<Everywhere>()

  const averageOf = (part: Part, { from, to }: Range): Mix => averages.get(part.name, [...part.madeFrom().inAll, from, to], () => {
    const bars = barsIn(part, { from, to })
    return mix(bars.map(([bar]) => part.play(bar)), 1 / bars.length)
  })

  /** Sounds are added up in crowds, and then the crowds, so that after a move only one crowd has to be mixed again. */
  const crowdOf = ({ name }: Part) => {
    const crowd = crowds.get(name) ?? Math.floor(crowds.size / crowdSize)
    crowds.set(name, crowd)
    return crowd
  }
  const inCrowds = (parts: readonly Part[]) => {
    const found = new Map<number, Part[]>()
    for (const part of parts) found.set(crowdOf(part), [...found.get(crowdOf(part)) ?? [], part])
    return [...found]
  }
  /** Everything in each of these bars, for the bars in which any of it was heard. */
  function eachBar(heard: readonly Part[], isCounted: (bar: Bar) => boolean) {
    const parts = heard.map((part) => ({ ...part, madeFrom: once(part.madeFrom) }))
    const numbers = new Set(parts.flatMap(({ bars }) => [...bars.keys()]).filter(isCounted))
    return [...numbers].map((bar) => {
      const inBar = parts.filter(({ bars }) => bars.has(bar))
      return {
        bar, inBar, madeFrom: inBar.flatMap((part) => part.madeFrom().inBar(bar)),
        sound: () => together(inCrowds(inBar).map(([crowd, some]) => {
          const name = `${crowd} in bar ${bar}`
          const addedUp = inBars.get(name) ?? new AddedUp()
          inBars.set(name, addedUp)
          return addedUp.mixOf(some.map((part) => ({ name: part.name, madeFrom: part.madeFrom().inBar(bar), play: () => part.play(bar) })))
        })),
      }
    })
  }
  /** The loudest spot in any single bar of the whole song, so that sections can be compared. */
  function zeroOf({ choices, heard }: ZeroFrom): number {
    return Math.max(0, ...eachBar(heard, isCounted(choices))
      .map(({ bar, madeFrom, sound }) => loudest.get(`bar ${bar}`, madeFrom, () => sound().loudest())))
  }

  function trackOf(facts: Facts, id: Heard['id'], levelOf: (energy: number) => SongDb): TrackDetails | 'not heard' {
    const { chosen } = facts.choices
    const heard = facts.heard.filter((one) => one.isIn(id) && barsIn(one, chosen).length > 0)
    if (heard.length === 0) return 'not heard'
    const on = heard.filter(({ isOn }) => isOn).map((one) => ({ one, alone: averageOf(one, chosen) }))
    const { learned, missing } = facts.reverbOf(id)
    const parts = [...on.map(({ one }) => one), ...learned]
    const loudestBars = once(() => spots.get(`outline of ${id}`, [chosen.from, chosen.to, ...parts.flatMap((part) => part.madeFrom().inAll)], () => new Spots(
      eachBar(parts, isIn(chosen)).map(({ bar, inBar }) => mix(inBar.map((part) => part.play(bar)))))))
    const outline = (...[place, row]: Parameters<Picture['at']>) => {
      return isInSight(loudestBars().at(row, place), levelOf) ? 'inside' : 'outside'
    }
    const eachSecond = facts.playing.length > 0
      ? add(facts.playing.filter((one) => one.isIn(id) && one.isOn).map(({ weight }) => weight()))
      : add(on.map(({ one, alone }) => {
        const lasted = barsIn(one, chosen).map(([, { seconds }]) => seconds)
        return (alone.weight() * lasted.length) / add(lasted)
      }))
    return { outline: { at: outline, reverbMissing: missing }, spread: together([...on.map(({ alone }) => alone), ...learned.map((part) => averageOf(part, chosen))]).spread(), loudness: loudness(eachSecond) }
  }

  /** The energy of zero dB. 0 if nothing was heard in full at all. */
  function zeroIn(all: Iterable<ZeroFrom>): number {
    for (const from of all) {
      const found = zeroOf(from)
      if (found > 0) return found
    }
    return 0
  }

  /** Where a sound sits, whatever its pans are. */
  function seatingOf(part: Part, choices: Facts['choices']): Seating {
    const bars = barsToJudgeBy(part, choices)
    const madeFrom = part.madeFrom()
    return seatings.get(part.name, [...madeFrom.inAll, bars.join()], () => {
      const land = lander()
      const heardAt = [...bars].sort((bar, other) => bar - other).flatMap((bar) => part.play(bar).map((piece) => land(pansOf(piece))))
      const inBar = (bar: Bar) => unpanned.get(`${part.name} in bar ${bar}`, madeFrom.inBar(bar), () => beforePans(part.play(bar)))
      return new Seating(heardAt, ({ pans }) => together([...new Set(bars.map(partOf))].map((number) => {
        const some = bars.filter((bar) => partOf(bar) === number)
        return partly.get(`${part.name}, part ${number}`, [pans.join(), ...some.flatMap((bar) => [bar, ...madeFrom.inBar(bar)])], () => mix(some.map((bar) => atPans(inBar(bar), pans))))
      })))
    })
  }

  /** What is heard now. The current moment counts as the only bar there is. */
  function thisMoment(playing: Facts['playing'], { heard, choices }: Facts): Sounding {
    const splitNow = (id: Heard['id'], isReturn: boolean, sound: AtPan) => {
      const part = heard.find((one) => one.id === id)
      const known = part && !isReturn ? seatingOf(part, choices) : nothingHeard
      return splits.get(`${id}, now`, [sound, known], () => new Split([[sound]], isReturn ? nowhere : (landing) => known.seatsNow(sound.mix, landing)))
    }
    const each = playing.map(({ id, isReturn, madeFrom, play }) => ({
      id, isReturn, sound: () => moments.get(id, madeFrom, () => {
        const { stretch, share } = play()
        return { landing: lander()(pansOf(stretch)), mix: mix([[stretch]], share) }
      }),
    }))
    const bars = () => { const sounds = each.map(({ sound }) => sound().mix); return [totals.get('now', sounds, () => together(sounds))] }
    return {
      bars, all: () => spots.get('everything now', bars(), () => new Spots(bars())),
      each: each.map(({ id, isReturn, sound }) => ({ id, isReturn, split: once(() => splitNow(id, isReturn, sound())) })),
    }
  }
  const inSection = (heard: Facts['heard'], choices: Facts['choices']): Sounding => {
    const section = choices.chosen
    const bars = () => eachBar(heard, isIn(section)).map(({ sound }) => sound())
    const made = (from: readonly Part[]) => [section.from, section.to, ...from.flatMap((part) => part.madeFrom().inAll)]
    return {
      bars, all: () => spots.get('everything', made(heard), () => new Spots(bars())),
      each: heard.map((one) => ({
        id: one.id, isReturn: one.isReturn, split: once(() => {
          const seating = one.isReturn ? nothingHeard : seatingOf(one, choices)
          const inOrder = () => barsIn(one, section).sort(([bar], [other]) => bar - other).map(([bar]) => one.play(bar))
          return splits.get(one.name, [...made([one]), seating], () => new Split(mixEach(inOrder()), one.isReturn ? nowhere : (landing) => seating.seatsAt(landing)))
        }),
      })),
    }
  }

  const paint = (facts: Facts, zeroOfMix = () => 0): Picture => {
    const { chosen } = facts.choices
    const { barsHeard, ...lines } = facts.outOfDate
    const isNow = facts.playing.length > 0
    const inChosen = facts.heard.filter((one) => barsIn(one, chosen).length > 0)
    const isHeard = isNow || inChosen.length > 0
    const isShown = ({ isPanned }: { readonly isPanned: boolean }) => !isPanned
    const { bars, all: everything, each } = isNow ? thisMoment(facts.playing.filter(isShown), facts) : inSection(inChosen.filter(isShown), facts.choices)

    const all = once(everything)
    // Before anything was heard in full at all, the loudest spot has to do.
    const zero = once(() => Math.log10(Math.max(zeroIn(facts.zeroFrom()), zeroOfMix()) || loudestIn(bars())))
    const levelOf = (energy: number) => songDb(10 * (Math.log10(energy) - zero()))
    const spotIn = (sound: Pick<Spots | Split, 'at'>): Sound['at'] => (place, row) => {
      const energy = sound.at(row, place)
      return energy === 0 ? { state: 'silent' } : { state: 'heard', level: levelOf(energy) }
    }
    const at = (...[place, row]: Parameters<Picture['at']>): Spot => (isHeard ? spotIn(all())(place, row) : { state: 'nothing heard yet' })
    const sounds = once(() => each.filter(({ split }) => !split().isSilent()).map(({ id, isReturn, split }) => ({ id, isReturn, at: spotIn(split()) })))
    const everywhere = once(() => {
      if (!isHeard) return 'nothing heard yet'
      const together = all()
      const made = each.map(({ isReturn, split }) => ({ isReturn, split: split() }))
      return lists.get('everywhere', [together, zero(), ...made.map(({ split }) => split)], () => {
        const shown = (energy: number) => (energy === 0 ? silence : inDb(levelOf(energy)))
        return everywhereFrom(rows.flatMap((row) => places.map((place) => shown(together.at(row, place)))), made, { shown, isInSight: (energy) => isInSight(energy, levelOf) })
      })
    })
    return {
      choices: facts.choices, ...lines, at,
      shows: isNow ? { kind: 'right now' } : { kind: 'loudest bar', of: chosen, barsHeard, barsTotal: chosen.to - chosen.from + 1 },
      get sounds() { return sounds() },
      get everywhere() { return everywhere() },
      details: (place, row) => ({
        spot: at(place, row),
        loudest: !isHeard ? 'nothing heard yet' : each.map(({ id, split }) => ({ id, energy: split().at(row, place) })).filter(({ energy }) => energy > 0)
          .sort((one, other) => other.energy - one.energy).slice(0, 3)
          .map(({ id, energy }) => ({ source: id, level: levelOf(energy) })),
      }),
      selected: facts.selected, soloed: facts.soloed, moving: facts.moving, cannotShow: facts.cannotShow,
      track: (id) => trackOf(facts, id, levelOf),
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
