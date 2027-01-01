declare const unit: unique symbol
type Unit<T, Name extends string> = T & { readonly [unit]: Name }
// Not a number, so that decibels cannot be added at all. inDb gives the number, for showing.
type Level<Name extends string> = { readonly [unit]: Name }
// Not one of the special types yet. The makers take only these, so that one kind cannot be passed off as another.
export type Plain<T> = T & { readonly [unit]?: never }

// Amounts
export type Energy = Unit<number, 'energy'>          // adds up; never below 0
export type Gain = Unit<number, 'gain'>              // multiplies energy; is not energy
export type SongDb = Level<'song dB'>                // 0 is the song's loudest spot; never added
export type Lufs = Level<'LUFS'>
export type ShownLevel = Unit<number, 'shown level'> // the plain number of either, for showing; lint refuses adding it

// Positions
export type PanSetting = Unit<number, 'pan setting'> // the slider's exact value, -50 to 50, fractions included
export type PanStep = Unit<number, 'pan step'>       // 0 to 32, from 50L to 50R, before pan is applied
export type Place = Unit<number, 'place'>            // 0 to 100, from 50L to 50R, where it is heard
export type Row = Unit<number, 'row'>                // 0 to 59, lowest frequency first
export type Bar = Unit<number, 'bar'>                // from 1, as Live shows it
export type Beat = Unit<number, 'beat'>              // 0 is the start of the song

// Names. Labels are for showing only.
export type SourceId = Unit<string, 'source'>        // a track or a return
export type GroupId = Unit<string, 'group'>          // heard only to learn its effects
export type Edit = Unit<number, 'edit'>              // goes up each time a source is edited
export type Moment = Unit<number, 'moment'>          // milliseconds since 1970, for "played 20 min ago"
export type Pass = Unit<number, 'pass'>              // goes up each time playback starts or jumps
export type LiveColor = Unit<number, 'Live color'>   // the user's own color in Live, 0xRRGGBB. A fact, not a look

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

/** Silence in a list of levels: no energy at all, in decibels. Where a level is asked for on its own, silence has a name instead. */
export const silence = -Infinity as ShownLevel

/** In dB. What is quieter than this is open: the picture is dark there, and the outline ends there. DESIGN.md, "The look". */
export const openBelow = -45

/** Decibels to energy, so -10 dB is a tenth. */
export const fromDb = (db: number): Gain => gain(10 ** (db / 10))
