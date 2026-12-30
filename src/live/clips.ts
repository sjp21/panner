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
  readonly isAudio: boolean
}

const tiny = 1e-4
const isSame = (a: number, b: number) => Math.abs(a - b) < tiny || (isNaN(a) && isNaN(b))

export function movedEdges(before: Stretch, now: Stretch): Stretch[] {
  const isStart = !isSame(before.from, now.from)
  const isEnd = !isSame(before.to, now.to)
  if (isStart && isEnd) return [before, now]
  if (isStart) return [{ from: Math.min(before.from, now.from), to: Math.max(before.from, now.from) }]
  return isEnd ? [{ from: Math.min(before.to, now.to), to: Math.max(before.to, now.to) }] : []
}

function restPlaysTheSame(before: Clip, now: Clip, tempo: number): boolean {
  if ((['looping', 'warping', 'muted', 'gain', 'pitch'] as const).some((what) => !isSame(before[what], now[what]))) return false
  const isInSeconds = now.warping === 0
  const movedWith = (moved: number, edge: number) => isSame(moved, edge) || (isInSeconds && isSame(moved, (edge * 60) / tempo))
  const stayedOrMovedWith = (moved: number, edge: number) => isSame(moved, 0) || movedWith(moved, edge)
  const [start, end, moved] = [now.from - before.from, now.to - before.to, now.startMarker - before.startMarker]
  if (now.looping === 1) {
    if (!isSame(before.loopStart, now.loopStart) || !isSame(before.loopEnd, now.loopEnd)) return false
    const rounds = (moved - start) / (now.loopEnd - now.loopStart)
    return isSame(rounds, Math.round(rounds))
  }
  return movedWith(moved, start) && stayedOrMovedWith(now.loopStart - before.loopStart, start) &&
    stayedOrMovedWith(now.endMarker - before.endMarker, end) && stayedOrMovedWith(now.loopEnd - before.loopEnd, end)
}

export const changedIn = (before: Clip, now: Clip, tempo: number): Stretch[] =>
  restPlaysTheSame(before, now, tempo) ? movedEdges(before, now) : [before, now]

export function barsOf(stretches: readonly Stretch[], beatsPerBar: number): number[] {
  const bars: number[] = []
  for (const { from, to } of stretches) {
    const last = Math.ceil(to / beatsPerBar - 1e-6)
    for (let bar = Math.max(1, Math.floor(from / beatsPerBar + 1e-6) + 1); bar <= last; bar++) {
      if (bars.indexOf(bar) < 0) bars.push(bar)
    }
  }
  return bars.sort((a, b) => a - b)
}
