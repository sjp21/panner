import type { Of, Values } from './port'
import { numberIn } from './values'

export type Stretch = { readonly from: number; readonly to: number }
export type Clip = Stretch & {
  readonly startMarker: number
  readonly endMarker: number
  readonly loopStart: number
  readonly loopEnd: number
  readonly looping: number
  readonly warping: number
  readonly muted: number
  readonly gain: number
  readonly pitch: number
  readonly detune: number
  readonly warpMode: number
  readonly isAudio: boolean
}
/** Of a clip that was not read yet, only its place is known, and since when. */
export type Found = Clip | (Stretch & { readonly isAudio?: undefined; readonly foundAt: number })

export function readClip(get: (of: Of, property: string) => Values, id: Of, isAudio: boolean): Clip | undefined {
  const number = (property: string) => numberIn(get(id, property))
  const ofSound = (property: string) => (isAudio ? number(property) : NaN)
  const clip = {
    from: number('start_time'), to: number('end_time'), startMarker: number('start_marker'), endMarker: number('end_marker'),
    loopStart: number('loop_start'), loopEnd: number('loop_end'), looping: number('looping'), muted: number('muted'),
    warping: ofSound('warping'), warpMode: ofSound('warp_mode'), gain: ofSound('gain'), pitch: ofSound('pitch_coarse'), detune: ofSound('pitch_fine'), isAudio,
  }
  return isNaN(clip.from) || isNaN(clip.to) ? undefined : clip
}

const tooSmallToHear = 1e-4
const isSamePlace = (a: number, b: number) => Math.abs(a - b) < tooSmallToHear || (isNaN(a) && isNaN(b))

export function movedEdges(before: Stretch, now: Stretch): Stretch[] {
  const isStart = !isSamePlace(before.from, now.from)
  const isEnd = !isSamePlace(before.to, now.to)
  if (isStart && isEnd) return [before, now]
  if (isStart) return [{ from: Math.min(before.from, now.from), to: Math.max(before.from, now.from) }]
  return isEnd ? [{ from: Math.min(before.to, now.to), to: Math.max(before.to, now.to) }] : []
}

function restPlaysTheSame(before: Clip, now: Clip, tempo: number): boolean {
  if ((['looping', 'warping', 'warpMode', 'muted', 'gain', 'pitch', 'detune'] as const).some((what) => !isSamePlace(before[what], now[what]))) return false
  const isInSeconds = now.warping === 0
  const movedWith = (moved: number, edge: number) => isSamePlace(moved, edge) || (isInSeconds && isSamePlace(moved, (edge * 60) / tempo))
  const stayedOrMovedWith = (moved: number, edge: number) => isSamePlace(moved, 0) || movedWith(moved, edge)
  const [start, end, moved] = [now.from - before.from, now.to - before.to, now.startMarker - before.startMarker]
  if (now.looping === 1) {
    if (!isSamePlace(before.loopStart, now.loopStart) || !isSamePlace(before.loopEnd, now.loopEnd)) return false
    const rounds = (moved - start) / (now.loopEnd - now.loopStart)
    return isSamePlace(rounds, Math.round(rounds))
  }
  return movedWith(moved, start) && stayedOrMovedWith(now.loopStart - before.loopStart, start) &&
    stayedOrMovedWith(now.endMarker - before.endMarker, end) && stayedOrMovedWith(now.loopEnd - before.loopEnd, end)
}

export const changedIn = (before: Clip, now: Clip, tempo: number): Stretch[] =>
  restPlaysTheSame(before, now, tempo) ? movedEdges(before, now) : [before, now]

const onABarLine = 1e-6
export function barsOf(stretches: readonly Stretch[], beatsPerBar: number): number[] {
  const bars: number[] = []
  for (const { from, to } of stretches) {
    const last = Math.ceil(to / beatsPerBar - onABarLine)
    for (let bar = Math.max(1, Math.floor(from / beatsPerBar + onABarLine) + 1); bar <= last; bar++) {
      if (bars.indexOf(bar) < 0) bars.push(bar)
    }
  }
  return bars.sort((a, b) => a - b)
}
