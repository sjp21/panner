import { inDb, type Picture, type Place, type Row, type SongDb, type Use } from '../core'
import { openWords, whyNotKnown } from './words'

export type Card = {
  readonly place: Place
  readonly row: Row
  readonly sounds: readonly { readonly name: string; readonly isReturn: boolean; readonly level: string }[]
  readonly words: string
  /** Why it says "Not known", or what to do. Empty for anything else. */
  readonly why: string
}

const most = { tracks: 3, returns: 2 }
function inWords(level: SongDb): string {
  const whole = Math.round(inDb(level))
  return `${whole < 0 ? '\u2212' : ''}${Math.abs(whole)} dB`
}

/** It must always give an answer. So a new state of `Use` without words of its own does not compile. */
function saying(use: Use, picture: Picture): Omit<Card, 'place' | 'row'> {
  switch (use.state) {
    case 'open': return { sounds: [], ...openWords(use, picture) }
    case 'not known': return { sounds: [], words: 'Not known', why: whyNotKnown(use.why, picture) }
    case 'used': {
      const [tracks, returns] = [use.loudest.filter(({ isReturn }) => !isReturn), use.loudest.filter(({ isReturn }) => isReturn)]
      const named = [...tracks.slice(0, most.tracks), ...returns.slice(0, most.returns)]
      const others = use.loudest.length - named.length
      const words = use.loudest.length === 0 ? 'Faint sounds only'
        : `${tracks.length === 0 ? 'Only reverb here. ' : ''}All together ${inWords(use.level)}${others > 0 ? `, with ${others} more` : ''}`
      return { sounds: named.map(({ source, isReturn, level }) => ({ name: picture.label(source), isReturn, level: inWords(level) })), words, why: '' }
    }
  }
}

/** What is known of one spot, the loudest sound first. */
export function cardFor(picture: Picture, place: Place, row: Row): Card | undefined {
  return picture.everywhere === 'nothing heard yet' ? undefined : { place, row, ...saying(picture.use(place, row), picture) }
}
