import type { SongDb } from '../units'
import type { Spot } from './types'

type Answer = NonNullable<unknown>
/** What the page makes of a spot. Each of the three needs an answer, so that a section nobody has played cannot pass for silence. */
export type Answers<Heard extends Answer, Silent extends Answer = Heard, Unheard extends Answer = Heard> = { readonly heard: (level: SongDb) => Heard; readonly silent: Silent; readonly 'nothing heard yet': Unheard }

export const answerFor = <Heard extends Answer, Silent extends Answer = Heard, Unheard extends Answer = Heard>(spot: Spot, answers: Answers<Heard, Silent, Unheard>): Heard | Silent | Unheard =>
  (spot.state === 'heard' ? answers.heard(spot.level) : answers[spot.state])
