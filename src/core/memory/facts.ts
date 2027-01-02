import type { Bar, LiveColor, Moment, PanSetting, SourceId } from '../units'
import type { Source } from '../shapes'
import { noEffect, type Stretch } from '../mixer'
import { isOffByHand } from './bars'
import { doubtOf, isReverbBehindNow, listeningOf, sitsOn } from './doubt'
import { isPanned, panned } from './drag'
import { oldOf } from './fed'
import { drawn, isIn, isShown, secondsPerBar, sounding, soloedNow, type Id, type Known } from './known'
import { heardIn, linesOf } from './lines'
import { barsWithOld } from './listeners'
import { lately, settled } from './now'
import { choices } from './sections'
import { inForceIn, slidersInUse, stillHolds, type Listened } from './sliders'
import { heardOn } from './solo'
import { staleBarsOf } from './stale'
import type { Choices, Doubt, Listening, SessionClips } from './types'

/** Something that was heard, bar by bar, ready to be mixed. */
export type Part = {
  readonly name: string
  /** How long each bar lasted that was heard. */
  readonly bars: ReadonlyMap<Bar, { readonly seconds: number }>
  readonly play: (bar: Bar) => readonly Stretch[]
  /** As long as all of these are the very same, so is everything it plays, or what it plays in that bar. */
  readonly madeFrom: () => { readonly inAll: readonly unknown[]; readonly inBar: (bar: Bar) => readonly unknown[] }
}
type Who = { readonly id: Id; readonly isReturn: boolean; readonly isOn: boolean; readonly isPanned: boolean; readonly isIn: (id: Id) => boolean }
type Playing = Who & { readonly play: () => { readonly stretch: Stretch; readonly share: number }; readonly madeFrom: readonly unknown[]; readonly weight: () => number }
/** `whatHolds` is what was heard without the bars that are out of date, and the very same list if there are none. */
export type ZeroFrom = { readonly choices: Choices; readonly heard: readonly Part[]; readonly whatHolds: () => readonly Part[] }
export type Facts = {
  readonly choices: Choices
  readonly outOfDate: { readonly barsHeard: number; readonly changed: readonly Id[]; readonly takesInChanged: readonly SourceId[]; readonly reverbBehind: boolean; readonly oldest: Moment | 'nothing heard yet' }
  /** Why the picture cannot say that dark is open, or that it can. */
  readonly doubt: () => Doubt | 'none'
  /** Whether reverb may be missing from what is heard at this moment. */
  readonly isReverbBehindNow: () => boolean
  readonly listening: Listening
  readonly sitsOn: Id | 'none'
  readonly isPlaying: boolean
  readonly help: string
  readonly sessionClips: SessionClips
  readonly heard: readonly (Part & Who & {
    /** Its bars with sound in them of a group that is off now, and of something else. Or of what a track took in before that changed. */
    readonly mixedWithOld: ReadonlySet<Bar>
  })[]
  /** Empty unless the song plays. */
  readonly playing: readonly Playing[]
  /** What to take zero dB from: the first of these with any sound in it. */
  readonly zeroFrom: () => Iterable<ZeroFrom>
  /** What is soloed. Then everything here is about what was heard in that solo. */
  readonly soloed: readonly Id[]
  readonly soloElsewhere: boolean
  /** The same as `zeroFrom` for the full mix, because a solo is shown on that scale, unless it is louder. Empty when nothing is soloed. */
  readonly zeroOfMix: () => Iterable<ZeroFrom>
  /** What solos taught about the reverb of a track, or of all that is in a group. */
  readonly reverbOf: (id: Id) => { readonly learned: readonly Part[]; readonly missing: readonly SourceId[] }
  readonly selected: Id | 'none'
  readonly moving: readonly Id[]
  readonly cannotShow: readonly { readonly source: Id; readonly why: Exclude<Source['drawable'], 'yes'> }[]
  readonly about: (id: Id) => { readonly label: string; readonly color: LiveColor; readonly pan: PanSetting | 'not known yet' }
}

/** In the bars that are `gone` it is silent now. */
function partOf(m: Known, name: string, one: Listened, bars: Part['bars'], gone: ReadonlySet<Bar> = new Set()): Part {
  return {
    name, bars, play: (bar) => (gone.has(bar) ? [] : inForceIn(one, bar, (group) => m.ofGroups.bars.get(group)?.get(bar)?.bar ?? noEffect)),
    madeFrom: () => {
      const inUse = slidersInUse(one)
      return { inAll: [one.bars, inUse, [...gone].join(), ...one.mixers.groups.map(({ id }) => m.ofGroups.bars.get(id))], inBar: (bar) => [one.bars.get(bar)?.bar, inUse, gone.has(bar), ...one.mixers.groups.map(({ id }) => m.ofGroups.bars.get(id)?.get(bar)?.bar)] }
    },
  }
}
const whoIs = (m: Known, one: ReturnType<typeof sounding>[number]): Who =>
  ({ id: one.id, isReturn: 'source' in one && one.source.kind === 'return', isOn: isShown(one.mixers), isPanned: isPanned(m, one), isIn: (id) => isIn(one, id) })
function heardOf(m: Known): Facts['heard'] {
  const all = sounding(m)
  const old = oldOf(m, all)
  const withOld = barsWithOld(m)
  return all.map((one) => {
    const [was, taken] = [old.get(one.id), withOld(one.bars)]
    return { ...whoIs(m, one), ...partOf(m, one.id, one, one.bars, was?.gone), mixedWithOld: was && taken.size > 0 ? new Set([...was.mixed, ...taken]) : was?.mixed ?? taken }
  })
}

const playingNow = (m: Known): readonly Playing[] => sounding(m).flatMap((one) => {
  const recent = m.recent.get(one.id)
  if (!recent) return []
  const seconds = m.song ? secondsPerBar(m.song) : 1
  return [{
    ...whoIs(m, one), madeFrom: [recent, JSON.stringify(one.mixers), seconds], weight: () => lately(settled(m, one.id, recent)),
    // With the sliders where they are now. What the effects of its groups did is in the sound already.
    play: () => {
      const { sound, filled } = settled(m, one.id, recent)
      return { stretch: { sound, own: one.mixers.own, groups: one.mixers.groups.map(({ mixer }) => ({ effect: noEffect, mixer })) }, share: seconds / filled }
    },
  }]
})

function reverbOf(m: Known, id: Id): ReturnType<Facts['reverbOf']> {
  const { from, to } = choices(m.section, m.song, m.brace).chosen
  const learned: Part[] = []
  const missing = new Set<SourceId>()
  for (const { source, mixers, bars } of drawn(m)) {
    if (!isIn(source, id) || !isShown(mixers) || heardIn(bars, from, to).length === 0) continue
    for (const onReturn of heardOn(m, source)) {
      if (isOffByHand(m.mixers.get(onReturn))) continue
      const back = drawn(m).find((one) => one.id === onReturn)
      const bars = m.reverbs.learned.get(source.id)?.get(onReturn)
      const inSection = heardIn(bars ?? new Map<Bar, never>(), from, to)
      if (back && bars && inSection.length > 0 && inSection.every(([, { bar }]) => stillHolds(bar, m.mixers))) {
        learned.push(partOf(m, `${source.id} on ${onReturn}`, { mixers: back.mixers, bars, track: mixers.own }, new Map([...bars.keys()].map((bar) => [bar, { seconds: 0 }]))))
      } else missing.add(onReturn)
    }
  }
  return { learned, missing: m.sources.map((source) => source.id).filter((id) => missing.has(id)) }
}

/** What was heard, without the bars that are out of date. */
function holdingIn(m: Known, heard: readonly Part[]): readonly Part[] {
  const all = sounding(m)
  const holding = heard.map((part) => {
    const source = all.find(({ id }) => id === part.name)
    const stale = source ? staleBarsOf(m, source) : new Set<Bar>()
    return stale.size === 0 ? part : { ...part, bars: new Map([...part.bars].filter(([bar]) => !stale.has(bar))) }
  })
  return holding.every((part, i) => part === heard[i]) ? heard : holding
}
/** While the user moves a slider, zero dB holds still. If nothing was heard in full before the move, what was heard since counts, with the sliders as they were. */
function* zeroFrom(m: Known, heard: Facts['heard']): Iterable<ZeroFrom> {
  const still = m.drag === 'none' ? m : m.drag.before
  for (const one of [still, { ...m, mixers: still.mixers }]) {
    const parts = one === m ? heard : heardOf(one)
    yield { choices: choices(one.section, one.song, one.brace), heard: parts, whatHolds: () => holdingIn(one, parts) }
  }
}

/** `mix` is the full mix, if this is a solo. */
export function factsOf(m: Known, mix?: Known): Facts {
  const known = (id: Id) => {
    const found = [...m.sources, ...m.groups].find((one) => one.id === id)
    if (!found) throw new Error(`${id} is not in the set`)
    return found
  }
  const [{ isGroupIncomplete, sessionBars, ...outOfDate }, playing, heard] = [linesOf(m), playingNow(m), heardOf(m)]
  return {
    choices: choices(m.section, m.song, m.brace), outOfDate, heard, playing,
    doubt: () => doubtOf(m, { isChanged: outOfDate.changed.length > 0 || isGroupIncomplete(), isTakenInChanged: outOfDate.takesInChanged.length > 0, isNow: playing.length > 0 }),
    isReverbBehindNow: () => isReverbBehindNow(m), listening: listeningOf(m), sitsOn: sitsOn(m), isPlaying: m.playing, help: m.help, sessionClips: { arePlaying: m.doSessionClipsPlay, in: sessionBars, isArrangementEmpty: m.song?.end === 0 },
    zeroFrom: () => zeroFrom(m, heard), zeroOfMix: () => (mix ? zeroFrom(mix, heardOf(mix)) : []),
    soloed: soloedNow(m), soloElsewhere: m.soloElsewhere,
    reverbOf: (id) => reverbOf(m, id),
    selected: [...m.sources, ...m.groups].some(({ id }) => id === m.selected) ? m.selected : 'none',
    moving: panned(m),
    cannotShow: m.sources.flatMap(({ id, drawable }) => (drawable === 'yes' ? [] : [{ source: id, why: drawable }])),
    about: (id) => ({ label: known(id).label, color: known(id).color, pan: m.mixers.get(known(id).id)?.pan ?? 'not known yet' }),
  }
}
