import type { SongDb, Spot } from './types'

/** What the page makes of a spot. Each of the three needs an answer, so that a section nobody has played cannot pass for silence. */
export type Answers<T extends NonNullable<unknown>> = { readonly heard: (level: SongDb) => T; readonly silent: T; readonly 'nothing heard yet': T }

export const answerFor = <T extends NonNullable<unknown>>(spot: Spot, answers: Answers<T>): T => (spot.state === 'heard' ? answers.heard(spot.level) : answers[spot.state])
