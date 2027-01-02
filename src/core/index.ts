import * as memory from './memory'
import { painter, type Picture } from './picture'
import type { FromLive } from './shapes'

export { parse } from './doorman'
export type { Choice, Doubt, Listening } from './memory'
export { answerFor } from './picture'
export type { Dark, Details, Everywhere, Picture, Sound, Spot, TrackDetails, Use } from './picture'
export type { FromLive } from './shapes'
/** Only for drawing the scale of colors. Whether a spot is open is for Picture.use and Picture.dark to say. */
export { openBelow as drawnDarkBelow } from './units'
export { inDb, inLufs, place, places, row, rows } from './units'
export type { GroupId, Lufs, PanSetting, Place, Row, ShownLevel, SongDb, SourceId } from './units'

const inside: unique symbol = Symbol('inside')
/** What is known so far. Only look() can see into it. */
export type Model = { readonly [inside]: { readonly memory: memory.Memory; readonly paint: (facts: memory.Facts) => Picture } }

export const start = (): Model => ({ [inside]: { memory: memory.start(), paint: painter() } })
export const receive = ({ [inside]: { memory: known, paint } }: Model, message: FromLive): Model => ({ [inside]: { memory: memory.receive(known, message), paint } })
export const choose = ({ [inside]: { memory: known, paint } }: Model, section: memory.Section): Model => ({ [inside]: { memory: memory.choose(known, section), paint } })
export const look = ({ [inside]: { memory: known, paint } }: Model): Picture => paint(memory.recall(known))
