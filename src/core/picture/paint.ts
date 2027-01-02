import type { Facts, Part, ZeroFrom } from '../memory'
import { Bars, loudness, mix, seatsOf, Split, Spots, together, type Mix, type Seats } from '../mixer'
import { inDb, openBelow, places, rows, silence, songDb, type Bar, type SongDb } from '../units'
import { AddedUp } from './added-up'
import { everywhereFrom } from './everywhere'
import { Remembered } from './remembered'
import type { Dark, Everywhere, Picture, Sound, Spot, TrackDetails, Use } from './types'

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
const isCounted = ({ chosen, wholeSong }: Pick<Facts['choices'], 'chosen' | 'wholeSong'>) => (bar: Bar) => bar <= wholeSong.to || isIn(chosen)(bar)
/** All of a return is a return, wherever it is. */
const nowhere: Seats = []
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
  const moments = new Remembered<Mix>()
  const inBars = new Map<string, AddedUp>()
  const crowds = new Map<string, number>()
  const totals = new Remembered<Mix>()
  const spots = new Remembered<Spots>()
  const loudest = new Remembered<number>()
  const seats = new Remembered<readonly Seats[]>()
  const splitParts = new Remembered<Split>()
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
  function eachBar(heard: readonly Part[], isCounted: (bar: Bar) => boolean, rememberedAs = '') {
    const parts = heard.map((part) => ({ ...part, madeFrom: once(part.madeFrom) }))
    const numbers = new Set(parts.flatMap(({ bars }) => [...bars.keys()]).filter(isCounted))
    return [...numbers].map((bar) => {
      const inBar = parts.filter(({ bars }) => bars.has(bar))
      return {
        bar, inBar, madeFrom: inBar.flatMap((part) => part.madeFrom().inBar(bar)),
        sound: () => together(inCrowds(inBar).map(([crowd, some]) => {
          const name = `${rememberedAs}${crowd} in bar ${bar}`
          const addedUp = inBars.get(name) ?? new AddedUp()
          inBars.set(name, addedUp)
          return addedUp.mixOf(some.map((part) => ({ name: part.name, madeFrom: part.madeFrom().inBar(bar), play: () => part.play(bar) })))
        })),
      }
    })
  }
  /** The loudest spot in any single bar of the whole song, so that sections can be compared. */
  function zeroOf({ choices, heard, whatHolds }: ZeroFrom, of: 'heard' | 'whatHolds'): number {
    const parts = of === 'heard' ? heard : whatHolds()
    const rememberedAs = parts === heard ? '' : 'what holds, '
    return Math.max(0, ...eachBar(parts, isCounted(choices), rememberedAs)
      .map(({ bar, madeFrom, sound }) => loudest.get(`${rememberedAs}bar ${bar}`, madeFrom, () => sound().loudest())))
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
  function zeroIn(all: Iterable<ZeroFrom>, of: 'heard' | 'whatHolds'): number {
    for (const from of all) {
      const found = zeroOf(from, of)
      if (found > 0) return found
    }
    return 0
  }

  /**
   * One sound taken apart, in these bars. Where it sits in a bar is judged by that bar with the ones before and after it in the
   * song, shown or not, so that it is the same in every section. After a bar was heard, only its part of the song is done again.
   */
  function splitIn(part: Part & Pick<Heard, 'isReturn'>, { chosen, wholeSong }: Facts['choices']): Split {
    return splits.get(part.name, [...part.madeFrom().inAll, chosen.from, chosen.to, wholeSong.to], () => {
      const madeFrom = part.madeFrom()
      const heard = [...part.bars.keys()].filter(isCounted({ chosen, wholeSong })).sort((bar, other) => bar - other)
      const shown = heard.filter(isIn(chosen)).map((bar) => {
        const judgedBy = heard.filter((other) => Math.abs(other - bar) <= 1)
        return { bar, judgedBy, madeFrom: judgedBy.flatMap((one) => [one, ...madeFrom.inBar(one)]) }
      })
      return Split.together([...new Set(shown.map(({ bar }) => partOf(bar)))].map((number) => {
        const inPart = shown.filter(({ bar }) => partOf(bar) === number)
        return splitParts.get(`${part.name}, part ${number}`, inPart.flatMap(({ bar, madeFrom }) => [bar, ...madeFrom]), () => {
          const bars = new Bars(part.play, new Set(inPart.flatMap(({ judgedBy }) => judgedBy)))
          return new Split(inPart.map(({ bar, judgedBy, madeFrom }) => {
            const sits = part.isReturn ? [] : seats.get(`${part.name}, bar ${bar}`, madeFrom, () => bars.seatsIn(bar, judgedBy))
            return bars.heardIn(bar).map((heard, i) => ({ heard, seats: sits[i] ?? nowhere }))
          }))
        })
      }))
    })
  }

  /** What is heard now. The current moment counts as the only bar there is, and it alone says where a sound sits. */
  function thisMoment(playing: Facts['playing']): Sounding {
    const splitNow = (id: Heard['id'], isReturn: boolean, heard: Mix) => splits.get(`${id}, now`, [heard], () => new Split([[{ heard, seats: isReturn ? nowhere : seatsOf([heard]) }]]))
    const each = playing.map(({ id, isReturn, madeFrom, play }) => ({ id, isReturn, sound: () => moments.get(id, madeFrom, () => { const { stretch, share } = play(); return mix([[stretch]], share) }) }))
    const bars = () => { const sounds = each.map(({ sound }) => sound()); return [totals.get('now', sounds, () => together(sounds))] }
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
      each: heard.map((one) => ({ id: one.id, isReturn: one.isReturn, split: once(() => splitIn(one, choices)) })),
    }
  }

  const paint = (facts: Facts, zeroOfMix: (of: 'heard' | 'whatHolds') => number = () => 0): Picture => {
    const { chosen } = facts.choices
    const { barsHeard, ...lines } = facts.outOfDate
    const isNow = facts.playing.length > 0
    const inChosen = facts.heard.filter((one) => barsIn(one, chosen).length > 0)
    const isHeard = isNow || inChosen.length > 0
    const isShown = ({ isPanned }: { readonly isPanned: boolean }) => !isPanned
    const { bars, all: everything, each } = isNow ? thisMoment(facts.playing.filter(isShown)) : inSection(inChosen.filter(isShown), facts.choices)

    const all = once(everything)
    // Before anything was heard in full at all, the loudest spot has to do.
    const zeroBy = (of: 'heard' | 'whatHolds') => Math.log10(Math.max(zeroIn(facts.zeroFrom(), of), zeroOfMix(of)) || loudestIn(bars()))
    const zero = once(() => zeroBy('heard'))
    const levelOf = (energy: number) => songDb(10 * (Math.log10(energy) - zero()))
    /** The same without the bars that are out of date. Whatever those are like once they are played again, zero dB will not be lower than this. */
    const lowestZero = once(() => zeroBy('whatHolds'))
    /** Dark in the picture, but maybe only because of a bar that is out of date. */
    const isInSightAtLowest = (energy: number) => isInSight(energy, (energy) => songDb(10 * (Math.log10(energy) - lowestZero())))
    const isHidden = (energy: number) => lowestZero() < zero() && !isInSight(energy, levelOf) && isInSightAtLowest(energy)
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
    const barsTotal = chosen.to - chosen.from + 1
    /** Something sounds, but nothing of it is to be seen. A moment fades for long after the last sound, so while the song plays it has to be a sound of the last seconds. A solo may be that quiet: it is on the scale of the mix. */
    const isAllOutOfSight = () => {
      if (facts.soloed.length > 0 || (isNow && !facts.playing.some(({ isOn, weight }) => isOn && weight() > 0))) return false
      const loudest = all().loudest()
      return loudest > 0 && !isInSightAtLowest(loudest)
    }
    const isAnythingHidden = once(() => lowestZero() < zero() && rows.some((row) => places.some((place) => isHidden(all().at(row, place)))))
    /** What dark is where nothing is hidden, or where it may be. */
    const darkIf = (isHidden: () => boolean): Dark => {
      const why = facts.doubt()
      if (why !== 'none') return { state: 'not known', why }
      if (isHidden()) return { state: 'not known', why: 'the loudest changed' }
      if (isAllOutOfSight()) return { state: 'not known', why: 'too quiet to show' }
      return {
        state: 'open', isSolo: facts.soloed.length > 0, isReverbBehind: isNow ? facts.isReverbBehindNow() : lines.reverbBehind,
        in: isNow ? { kind: 'right now' } : barsHeard < barsTotal ? { kind: 'bars heard', heard: barsHeard, of: barsTotal } : { kind: 'every bar' },
      }
    }
    const dark = once(() => darkIf(isAnythingHidden))
    /** Without what may be gone: reverb, or the sound of a group's effects, with something in it of a group that is off now. */
    const allThatHolds = once(() => {
      const old = isNow ? [] : inChosen.filter(isShown).flatMap((part) => ([...part.mixedWithOld].some(isIn(chosen)) ? [{ part, inBars: part.mixedWithOld }] : []))
      if (old.length === 0) return all()
      const heard = inChosen.filter(isShown)
      const madeFrom = [chosen.from, chosen.to, ...old.map(({ part, inBars }) => [part.name, ...inBars].join()), ...heard.flatMap((part) => part.madeFrom().inAll)]
      return spots.get('everything that holds', madeFrom, () => new Spots(eachBar(heard, isIn(chosen)).map(({ bar, sound }) =>
        sound().without(old.filter(({ inBars }) => inBars.has(bar)).map(({ part }) => mix([part.play(bar)]))))))
    })
    const use = (...[place, row]: Parameters<Picture['at']>): Use => {
      const energy = isHeard ? all().at(row, place) : 0
      if (!isInSight(energy, levelOf)) return darkIf(() => isHidden(energy))
      if (!isInSight(allThatHolds().at(row, place), levelOf)) { const why = facts.doubt(); return { state: 'not known', why: why === 'none' ? 'changed since heard' : why } }
      const loudest = each.map(({ id, isReturn, split }) => ({ source: id, isReturn, energy: split().at(row, place) })).filter(({ energy }) => isInSight(energy, levelOf)).sort((one, other) => other.energy - one.energy)
      return { state: 'used', level: levelOf(energy), loudest: loudest.map(({ source, isReturn, energy }) => ({ source, isReturn, level: levelOf(energy) })) }
    }
    return {
      choices: facts.choices, ...lines, at, use, listening: facts.listening, sitsOn: facts.sitsOn, isPlaying: facts.isPlaying, help: facts.help, sessionClips: facts.sessionClips,
      get dark() { return dark() },
      shows: isNow ? { kind: 'right now' } : { kind: 'loudest bar', of: chosen, barsHeard, barsTotal },
      get sounds() { return sounds() },
      get everywhere() { return everywhere() },
      details: (place, row) => ({
        spot: at(place, row),
        loudest: !isHeard ? 'nothing heard yet' : each.map(({ id, split }) => ({ id, energy: split().at(row, place) })).filter(({ energy }) => energy > 0)
          .sort((one, other) => other.energy - one.energy).slice(0, 3)
          .map(({ id, energy }) => ({ source: id, level: levelOf(energy) })),
      }),
      selected: facts.selected, soloed: facts.soloed, soloElsewhere: facts.soloElsewhere, moving: facts.moving, cannotShow: facts.cannotShow,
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
    return solo.paint(facts, (of) => mix.zeroIn(facts.zeroOfMix(), of))
  }
}
