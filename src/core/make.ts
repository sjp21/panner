// The only file that makes the special types, so the only one where a cast is allowed. Each maker checks the
// range first. Bad data from outside and a slip in the math are both stopped here, before they reach the picture.
import type { Bar, Beat, Edit, Energy, Gain, GroupId, LiveColor, Moment, PanSetting, PanStep, Pass, Place, Plain, Row, SongDb, SourceId } from './types'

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
export const inDb = (level: SongDb) => level as unknown as number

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
