import { bar } from '../units'
import type { Bar, Beat } from '../units'
import type { BarSpan } from './bars'

// Which bars to show. Always whole bars, and at least one.
export type Section =
  | { readonly kind: 'whole song' }
  | { readonly kind: 'loop' }
export type Choice = { readonly section: Section; readonly label: string; readonly from: Bar; readonly to: Bar }
export type Choices = {
  readonly chosen: Choice
  readonly wholeSong: Choice; readonly loop: Choice
}



export type Song = { readonly end: Beat; readonly beatsPerBar: number; readonly tempo: number }

/** Snaps each edge to the nearest bar line. The bar that the middle falls in always counts, so something is left. */
function wholeBars({ from, to }: BarSpan, beatsPerBar: number): { readonly from: Bar; readonly to: Bar } {
  const first = Math.round(from / beatsPerBar) + 1
  const last = Math.round(to / beatsPerBar)
  const middle = Math.floor((from + to) / 2 / beatsPerBar) + 1
  return { from: bar(Math.min(first, middle)), to: bar(Math.max(last, middle)) }
}

/** The two sections on offer. Until Live has said where the bars are, each is only the first bar. */
export function choices(chosen: Section, song: Song | undefined, brace: BarSpan | undefined): Choices {
  const oneBar = { from: bar(1), to: bar(1) }
  const wholeSong: Choice = {
    section: { kind: 'whole song' }, label: 'Whole song',
    from: oneBar.from, to: song ? bar(Math.max(1, Math.round(song.end / song.beatsPerBar))) : oneBar.to,
  }
  const loop: Choice = {
    section: { kind: 'loop' }, label: 'Loop', ...(song && brace ? wholeBars(brace, song.beatsPerBar) : oneBar),
  }
  return { chosen: chosen.kind === 'loop' ? loop : wholeSong, wholeSong, loop }
}
