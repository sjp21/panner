// The only file that makes the special types, so the only one where a cast is allowed. Each maker checks the
// range first. Bad data from outside and a slip in the math are both stopped here, before they reach the picture.
import type {
  Bar, BarSpan, Beat, Edit, Energy, FromLive, Gain, GroupId, LiveColor, Lufs, Mixer, Moment, OnTheWay, PanSetting, PanStep, Pass, Piece, Place, Plain, RawSound, Row, ShownLevel, SongDb,
  SoloReverb, SourceId, WholeBar, WholeGroupBar,
} from './types'

export class OutOfRange extends Error {}

const number = <T extends number>(range: string, fits: (n: number) => boolean) =>
  // A list read past its end gives undefined. That is refused too, not taken as silence.
  (n: Plain<number> | undefined): T => {
    if (n === undefined || !fits(n)) throw new OutOfRange(`should be ${range}, not ${n}`)
    return n as T
  }
const zeroOrMore = <T extends number>() => number<T>('0 or more', (n) => n >= 0 && n < Infinity)
const whole = <T extends number>(from: number) => number<T>(`a whole number from ${from}`, (n) => Number.isInteger(n) && n >= from)
const upTo = <T extends number>(last: number) =>
  number<T>(`a whole number from 0 to ${last}`, (n) => Number.isInteger(n) && n >= 0 && n <= last)

const name = <T extends string>() => (text: Plain<string>): T => {
  // Live's ids are numbers, so no real one is lost: "none" is what the "selected" message says when nothing is.
  if (text === '' || text === 'none') throw new OutOfRange('should be a name')
  return text as T
}

export const energy = zeroOrMore<Energy>()
export const gain = zeroOrMore<Gain>()
const level = number('a level', Number.isFinite)
export const songDb = (n: Plain<number> | undefined) => level(n) as unknown as SongDb
/** The plain number, for showing a level or placing it on a scale. Never add two of them. */
export const inDb = (level: SongDb) => level as unknown as ShownLevel
export const lufs = (n: Plain<number> | undefined) => level(n) as unknown as Lufs
/** The plain number, for showing it. */
export const inLufs = (loudness: Lufs) => loudness as unknown as ShownLevel

export const panSetting = number<PanSetting>('from -50 to 50', (n) => n >= -50 && n <= 50)
export const place = upTo<Place>(100)
export const row = upTo<Row>(59)
const panStep = upTo<PanStep>(32)
export const bar = whole<Bar>(1)
export const beat = zeroOrMore<Beat>()

export const edit = whole<Edit>(0)
export const pass = whole<Pass>(0)
export const moment = zeroOrMore<Moment>()
export const liveColor = upTo<LiveColor>(0xffffff)
export const sourceId = name<SourceId>()
export const groupId = name<GroupId>()

export const rows: readonly Row[] = Array.from({ length: 60 }, (_, i) => row(i))
export const steps: readonly PanStep[] = Array.from({ length: 33 }, (_, i) => panStep(i))
export const places: readonly Place[] = Array.from({ length: 101 }, (_, i) => place(i))

type Measured = Extract<FromLive, { kind: 'measured' }>
type GroupMeasured = Extract<FromLive, { kind: 'group measured' }>

/** Off, and not because of its automation. What automation turns off is silent, and that counts as heard. */
export const isOffByHand = (mixer: Mixer | undefined) => mixer !== undefined && !mixer.on && mixer.onAutomation !== 'active'
/** Whether the user turned it on or off. When its automation does, that is part of what plays. */
export const isSwitchedByHand = (before: Mixer, after: Mixer) => before.on !== after.on && (before.onAutomation !== 'active' || after.onAutomation !== 'active')
/** Whether these stretches go from the start of the bar to its end in one go, with the source not off by hand: DESIGN.md, "What counts as heard". */
const isWholeBar = (parts: readonly (Measured | GroupMeasured)[], bar: BarSpan) =>
  parts[0]?.from === bar.from && parts[parts.length - 1]?.to === bar.to && parts.every((part, i) => {
    const before = parts[i - 1]
    const goesOn = before === undefined || (part.from === before.to && part.pass === before.pass && part.edit === before.edit)
    return goesOn && !isOffByHand(part.mixers.own) && !part.mixers.groups.some(({ mixer }) => isOffByHand(mixer))
  })
const isGoodTake = (parts: readonly (Measured | GroupMeasured)[], bar: BarSpan) => isWholeBar(parts, bar) && parts.every((part) => part.soloed.length === 0)
const piecesOf = (parts: readonly Piece[]): { readonly pieces: readonly Piece[] } => ({ pieces: parts.map(({ sound, mixers }) => ({ sound, mixers })) })

export const finishBar = (parts: readonly Measured[], bar: BarSpan): WholeBar | 'incomplete' =>
  isGoodTake(parts, bar) ? piecesOf(parts) as WholeBar : 'incomplete'
export const finishGroupBar = (parts: readonly GroupMeasured[], bar: BarSpan): WholeGroupBar | 'incomplete' =>
  isGoodTake(parts, bar) ? piecesOf(parts) as WholeGroupBar : 'incomplete'
/** 100 dB down. From there on, a fader counts as all the way down, so that nothing is ever divided by almost nothing. */
const allTheWayDown = 1e-10
/** What a return played while only this track was soloed, with its fader up and nothing on the way off by hand. */
export function finishSoloBar(track: SourceId, onReturn: SourceId, parts: readonly (Measured & { readonly through?: OnTheWay })[], bar: BarSpan): SoloReverb | 'incomplete' {
  const isUp = (through: OnTheWay) => through.some(({ id, mixer }) => id === track && mixer.fader > allTheWayDown) && !through.some(({ mixer }) => isOffByHand(mixer))
  const pieces: SoloReverb['pieces'] = parts.flatMap(({ sound, mixers, soloed, through }) =>
    soloed.length === 1 && soloed[0] === track && through && isUp(through) ? [{ sound, mixers, through }] : [])
  return isWholeBar(parts, bar) && pieces.length === parts.length ? { track, onReturn, pieces } as SoloReverb : 'incomplete'
}
/** The same whole bar with only some of its sound. */
export const soundOfGroup = (heard: WholeGroupBar, some: (sound: RawSound) => RawSound): WholeGroupBar =>
  piecesOf(heard.pieces.map(({ sound, mixers }) => ({ sound: some(sound), mixers }))) as WholeGroupBar
