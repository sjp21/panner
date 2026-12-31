import { isPanned, panned } from './drag'
import { effectsIn } from './effects'
import {
  barsOf, drawn, drawnGroups, isIn, isShown, secondsPerBar, sounding, type Bars, type DrawnGroup, type Id, type Known,
} from './known'
import { loudness, weighed } from './loudness'
import { isOffByHand, songDb } from './make'
import { average, isOutOfDate, loudestIn, piecesIn, Remembered, slidersInUse, stillHolds, type Listened } from './mixdown'
import { lander, livePan } from './mixer'
import { lately, throughMixers } from './moment'
import { outlineOf, spreadOf } from './outline'
import { choices } from './sections'
import { heardOn } from './solo'
import { Total } from './sound'
import type { Bar, GroupId, Outline, Picture, Sound, SourceId, Spot, TrackDetails } from './types'

/** What was worked out for the last picture and may still hold for the next one. */
export type Memory = {
  readonly averages: Remembered<Total>
  readonly moments: Remembered<Total>
  readonly totals: Remembered<Total>
  readonly loudest: Remembered<number>
}
export const emptyMemory = (): Memory => ({ averages: new Remembered(), moments: new Remembered(), totals: new Remembered(), loudest: new Remembered() })

const added = (sounds: readonly Total[]): Total => {
  const total = new Total()
  for (const sound of sounds) total.addAll(sound)
  return total
}

/** What a sound is on average in the section. */
function averageOf(m: Known, memory: Memory, name: string, one: Listened): Total {
  const { from, to } = barsOf(m)
  const effects = one.mixers.groups.map(({ id }) => m.ofGroups.bars.get(id))
  return memory.averages.get(name, [one.bars, slidersInUse(one), ...effects, from, to], () => average(one, effectsIn(m), from, to))
}

/** The loudest spot in any single bar of the whole song, so that sections can be compared. 0 if nothing was heard, or only silence. */
function zeroDb(m: Known, memory: Memory): number {
  const { from, to, songEnd } = barsOf(m)
  // This also has every group that something here goes through, so a new effect is noticed too.
  const all = sounding(m).map((one) => ({ ...one, inUse: slidersInUse(one) }))
  const effectOf = effectsIn(m)
  return memory.loudest.get('any bar', [from, to, songEnd, ...all.flatMap(({ bars, inUse }) => [bars, inUse])], () => {
    const land = lander(livePan)
    // A bar after the end is left over from when the song was longer. It can no longer be replayed, so it counts only if the section shows it.
    const numbers = new Set(all.flatMap(({ bars }) => [...bars.keys()]).filter((bar) => bar <= songEnd || (bar >= from && bar <= to)))
    return Math.max(0, ...[...numbers].map((bar) => {
      const inBar = all.filter(({ bars }) => bars.has(bar))
      const madeFrom = inBar.flatMap(({ bars, inUse }) => [bars.get(bar)?.bar, inUse])
      return memory.loudest.get(`bar ${bar}`, madeFrom, () => loudestIn(bar, inBar, effectOf, land))
    }))
  })
}

type Part = { readonly id: Id; readonly groups: readonly GroupId[]; readonly sound: () => Total }
/** Everything that is heard right now, smoothed, with the sliders where they are now. */
const rightNow = (m: Known, memory: Memory): readonly Part[] => sounding(m).flatMap(({ id, groups, mixers }) => {
  const recent = m.recent.get(id)
  if (!recent) return []
  const { sound, bar, filled } = recent
  const share = (m.song ? secondsPerBar(m.song) : 1) / filled
  return [{ id, groups, sound: () => memory.moments.get(id, [sound, JSON.stringify(mixers), share, bar, ...m.groups.map((group) => m.ofGroups.bars.get(group.id))], () => {
    const total = new Total()
    for (const one of throughMixers(m, id, sound, mixers, bar, lander(livePan))) one.addTo(total, share)
    return total
  }) }]
})

const add = (numbers: readonly number[]) => numbers.reduce((sum, one) => sum + one, 0)
const heardIn = (bars: Bars<unknown>, from: Bar, to: Bar) => [...bars].filter(([bar]) => bar >= from && bar <= to)

/** The outline, the spread and the loudness of a track or a return, or of everything in a group. */
function trackDetails(m: Known, memory: Memory, id: Id, isNow: boolean): TrackDetails | 'not heard' {
  const { from, to } = barsOf(m)
  const heard = sounding(m).filter((one) => isIn(one, id) && heardIn(one.bars, from, to).length > 0)
  if (heard.length === 0) return 'not heard'
  const on = heard.filter(({ mixers }) => isShown(mixers))
  const alone = on.map((one) => averageOf(m, memory, one.id, one))

  const learned: Total[] = []
  const missing = new Set<SourceId>()
  for (const { source, mixers } of on.flatMap((one) => ('source' in one ? [one] : []))) {
    for (const onReturn of heardOn(m, source)) {
      const back = drawn(m).find((one) => one.id === onReturn)
      if (isOffByHand(m.mixers.get(onReturn))) continue
      const bars = m.reverbs.learned.get(source.id)?.get(onReturn)
      const inSection = [...bars ?? []].filter(([bar]) => bar >= from && bar <= to)
      if (back && bars && inSection.length > 0 && inSection.every(([, { bar }]) => stillHolds(bar, m.mixers))) {
        learned.push(averageOf(m, memory, `${source.id} on ${onReturn}`, { mixers: back.mixers, bars, track: mixers.own }))
      } else missing.add(onReturn)
    }
  }
  const all = added([...alone, ...learned])
  const eachSecond = isNow
    ? add(sounding(m).filter((one) => isIn(one, id) && isShown(one.mixers)).map((one) => { const recent = m.recent.get(one.id); return recent ? lately(recent) : 0 }))
    : add(on.map(({ bars }, i) => {
      const lasted = heardIn(bars, from, to).map(([, { seconds }]) => seconds)
      return (weighed(alone[i]?.addedUp('row') ?? []) * lasted.length) / add(lasted)
    }))
  const outline: Outline = { at: outlineOf(all), reverbMissing: m.sources.map((source) => source.id).filter((id) => missing.has(id)) }
  return { outline, spread: spreadOf(all), loudness: loudness(eachSecond) }
}

/** The three lines about what is out of date, and how much of the section was heard. */
function linesOf(m: Known) {
  const { from, to } = barsOf(m)
  const inSection = <B>(bars: Bars<B>) => heardIn(bars, from, to)
  const sources = drawn(m)
  const heardBars = [...new Set(sources.flatMap(({ bars }) => inSection(bars).map(([bar]) => bar)))]
  const on = sources.filter(({ mixers }) => isShown(mixers))
  const groupsOn = drawnGroups(m).filter(({ mixers }) => isShown(mixers))

  const isChanged = ({ bars }: { readonly bars: Bars<unknown> }) => heardBars.some((bar) => bars.get(bar)?.state !== 'heard')
  /** What was heard with its sliders, or its switch, in a way that no longer holds. The sliders of a group are also saved with what is in it. */
  const heldThen = new Set<Id>()
  for (const { id, mixers: { own, groups }, bars } of [...on, ...groupsOn]) {
    for (const number of heardBars) {
      const heard = bars.get(number)
      if (heard) for (const { mixers: then } of piecesIn(heard.bar)) {
        if (isOutOfDate(own, then.own)) heldThen.add(id)
        for (const group of groups) if (isOutOfDate(group.mixer, then.groups.find((one) => one.id === group.id)?.mixer)) heldThen.add(group.id)
      }
    }
  }
  /** Whether something in the group was heard anew, but the group was not heard with it. */
  const isBehind = ({ id, bars }: DrawnGroup) => [...on, ...groupsOn].some((one) =>
    one.groups.includes(id) && inSection(bars).some(([bar, { pass }]) => (one.bars.get(bar)?.newIn ?? 0) > pass))
  const oldest = (among: readonly { readonly bars: Bars<unknown> }[]) => among.flatMap(({ bars }) => inSection(bars).map(([, { at }]) => at)).sort((a, b) => a - b)[0]
  return {
    barsHeard: heardBars.length,
    changed: [...on.filter((one) => isChanged(one) || heldThen.has(one.id)), ...groupsOn.filter((group) => isChanged(group) || isBehind(group) || heldThen.has(group.id))].map(({ id }) => id),
    reverbBehind: on.some(({ id, bars }) => {
      const feeding = m.sources.filter((source) => heardOn(m, source).has(id))
        .flatMap((source): readonly (Bars<unknown> | undefined)[] => [m.ofSources.bars.get(source.id), ...source.groups.map((group) => m.ofGroups.bars.get(group))])
      return inSection(bars).some(([bar, { changes, pass }]) =>
        // Something new was heard from what feeds it, but not from the return, because the return was off.
        changes !== (m.changes.get(id) ?? 0) || feeding.some((bars) => (bars?.get(bar)?.newIn ?? 0) > pass))
    }),
    // With everything off the picture is silent, but it was still heard.
    oldest: oldest(sounding(m).filter(({ mixers }) => isShown(mixers))) ?? oldest(sources) ?? 'nothing heard yet' as const,
  }
}

/** Gives the same answer again without working it out twice. */
function once<T>(work: () => T): () => T {
  let done: { readonly answer: T } | undefined
  return () => (done ??= { answer: work() }).answer
}

/**
 * The energy of zero dB. While the user moves a slider, it holds still. If nothing was heard in full before the move, what was
 * heard since counts, with the sliders as they were. 0 if nothing was heard in full at all.
 */
export function zeroOf(m: Known, memory: Memory): number {
  const still = m.drag === 'none' ? m : m.drag.before
  return zeroDb(still, memory) || zeroDb({ ...m, mixers: still.mixers }, memory)
}

/** `ofMix` gives zero dB of the full mix, for a picture of a solo. A solo is shown on the same scale, unless it is louder. */
export function pictureOf(m: Known, memory: Memory, ofMix = () => 0): Picture {
  const all = choices(m.section, m.song, m.brace)
  const { from, to } = all.chosen
  const { barsHeard, ...lines } = linesOf(m)
  const now = rightNow(m, memory)
  const isNow = now.length > 0
  const inSection = sounding(m).filter(({ bars }) => heardIn(bars, from, to).length > 0)
  const heard: readonly Part[] = isNow ? now : inSection.map((one) => ({ ...one, sound: () => averageOf(m, memory, one.id, one) }))
  const shown = heard.filter((one) => !isPanned(m, one))

  const total = once(() => {
    const sounds = shown.map(({ sound }) => sound())
    return memory.totals.get('all', sounds, () => added(sounds))
  })
  // Before anything was heard in full at all, the loudest spot has to do.
  const zero = once(() => Math.log10(Math.max(zeroOf(m, memory), ofMix()) || total().loudest()))
  const spotIn = (sound: Total): Sound['at'] => (place, row) => {
    const energy = sound.at(row, place)
    return energy === 0 ? { state: 'silent' } : { state: 'heard', level: songDb(10 * (Math.log10(energy) - zero())) }
  }
  const at = (...[place, row]: Parameters<Picture['at']>): Spot => (heard.length === 0 ? { state: 'nothing heard yet' } : spotIn(total())(place, row))
  const sounds = once(() => shown.filter(({ sound }) => sound().loudest() > 0).map(({ id, sound }) => ({ id, at: spotIn(sound()) })))
  const known = (id: Id) => {
    const found = [...m.sources, ...m.groups].find((one) => one.id === id)
    if (!found) throw new Error(`${id} is not in the set`)
    return found
  }

  return {
    choices: all, ...lines, at,
    shows: isNow ? { kind: 'right now' } : { kind: 'average', of: all.chosen, barsHeard, barsTotal: to - from + 1 },
    get sounds() { return sounds() },
    details: (place, row) => ({
      spot: at(place, row),
      loudest: heard.length === 0 ? 'nothing heard yet' : shown.map(({ id, sound }) => ({ id, energy: sound().at(row, place) })).filter(({ energy }) => energy > 0)
        .sort((one, other) => other.energy - one.energy).slice(0, 3)
        .map(({ id, energy }) => ({ source: id, level: songDb(10 * (Math.log10(energy) - zero())) })),
    }),
    selected: [...m.sources, ...m.groups].some(({ id }) => id === m.selected) ? m.selected : 'none',
    soloed: m.soloed,
    moving: panned(m),
    track: (id) => trackDetails(m, memory, id, isNow),
    cannotShow: m.sources.flatMap(({ id, drawable }) => (drawable === 'yes' ? [] : [{ source: id, why: drawable }])),
    label: (id) => known(id).label,
    color: (id) => known(id).color,
    pan: (id) => m.mixers.get(known(id).id)?.pan ?? 'not known yet',
  }
}
