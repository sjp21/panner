import { energy, gain, rows, songDb, steps } from './make'
import { applyMixers, livePan } from './mixer'
import { rawSound, Total } from './sound'
import type { Bar, GroupEffect, Mixer, Picture, Piece, Source } from './types'

/** A track or a return, with everything heard from it. */
export type Listened = {
  readonly source: Source
  /** As they are now: its own, then its groups', innermost first. */
  readonly mixers: readonly [own: Mixer, ...groups: Mixer[]]
  /** Only the bars it was heard in. */
  readonly bars: ReadonlyMap<Bar, readonly Piece[]>
}

/** The part of the picture that needs nothing but sound. */
export type Mixdown = Pick<Picture, 'at' | 'cannotShow'>

/** For a group that was not heard, so what its effects do is unknown. */
const noEffect: GroupEffect = {
  boost: () => gain(1),
  own: rawSound(rows.flatMap(() => steps.map(() => energy(0)))),
}

/** A slider that automation moves is used as it was when the sound was heard. Any other is used as it is now. */
function inForce(now: Mixer, then: Mixer | undefined): Mixer {
  if (then === undefined) return now
  return {
    ...now,
    fader: now.faderAutomation === 'active' ? then.fader : now.fader,
    pan: now.panAutomation === 'active' ? then.pan : now.pan,
  }
}

function placePiece({ sound, mixers: then }: Piece, [own, ...groups]: Listened['mixers']): Total {
  const around = groups.map((group, i) => ({ effect: noEffect, mixer: inForce(group, then[i + 1]) }))
  return applyMixers(sound, inForce(own, then[0]), around, livePan)
}

/**
 * Adds up everything that reaches the Master and averages it over a section. Each source counts only the bars it was
 * heard in. Zero dB is the loudest spot in any single bar of the whole song, so sections can be compared.
 */
export function mixdown(all: readonly Listened[], from: Bar, to: Bar): Mixdown {
  const average = new Total()
  const wholeBars = new Map<Bar, Total>()
  let anyHeard = false

  for (const { source, mixers, bars } of all) {
    if (source.drawable !== 'yes') continue
    const inSection = (bar: Bar) => bar >= from && bar <= to
    const barsHeard = [...bars.keys()].filter(inSection).length
    anyHeard ||= barsHeard > 0
    for (const [bar, pieces] of bars) {
      const wholeBar = wholeBars.get(bar) ?? new Total()
      wholeBars.set(bar, wholeBar)
      for (const piece of pieces) {
        const placed = placePiece(piece, mixers)
        wholeBar.addAll(placed, 1)
        if (inSection(bar)) average.addAll(placed, 1 / barsHeard)
      }
    }
  }

  const zero = Math.max(...[...wholeBars.values()].map((wholeBar) => wholeBar.loudest()))

  return {
    at: (place, row) => {
      if (!anyHeard) return { state: 'nothing heard yet' }
      const level = average.at(row, place)
      // An average can pass zero dB, when loud sounds that never met in one bar share a spot.
      return level === 0 ? { state: 'silent' } : { state: 'heard', level: songDb(10 * Math.log10(level / zero)) }
    },
    cannotShow: all.flatMap(({ source }) => (source.drawable === 'yes' ? [] : [{ source: source.id, why: source.drawable }])),
  }
}
