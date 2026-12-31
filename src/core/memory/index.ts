import type { FromLive } from '../shapes'
import type { Facts } from './facts'
import type { Section } from './sections'
import { bothEmpty, chooseInBoth, factsShown, tellBoth, type Sides } from './sides'

export type { Facts, Part, ZeroFrom } from './facts'
export type { Choice, Choices, Section } from './sections'

const inside: unique symbol = Symbol('inside')
/** Everything that is known so far. */
export type Memory = { readonly [inside]: Sides }

export const start = (): Memory => ({ [inside]: bothEmpty })
export const receive = ({ [inside]: sides }: Memory, message: FromLive): Memory => ({ [inside]: tellBoth(sides, message) })
export const choose = ({ [inside]: sides }: Memory, section: Section): Memory => ({ [inside]: chooseInBoth(sides, section) })
export const recall = ({ [inside]: sides }: Memory): Facts => factsShown(sides)
