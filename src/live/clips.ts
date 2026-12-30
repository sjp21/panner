// Which part of the song changes when a clip does. Times are in beats.

export type Stretch = { readonly from: number; readonly to: number }
/** Everything about the clicked clip that changes how it sounds, as numbers. What a clip does not have is NaN. */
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

const isSame = (a: number, b: number) => Math.abs(a - b) < 1e-4 || (isNaN(a) && isNaN(b))

/** Only the edges that moved: what lies between the old one and the new one. When both moved, all of it did. */
export function movedEdges(before: Stretch, now: Stretch): Stretch[] {
  const isStart = !isSame(before.from, now.from)
  const isEnd = !isSame(before.to, now.to)
  if (isStart && isEnd) return [before, now]
  if (isStart) return [{ from: Math.min(before.from, now.from), to: Math.max(before.from, now.from) }]
  return isEnd ? [{ from: Math.min(before.to, now.to), to: Math.max(before.to, now.to) }] : []
}

/** Whether what is left of the clip still plays the same as before, at the same time. */
function playsTheSame(before: Clip, now: Clip, tempo: number): boolean {
  if (!isSame(before.looping, now.looping) || !isSame(before.warping, now.warping) || !isSame(before.muted, now.muted)) return false
  if (!isSame(before.gain, now.gain) || !isSame(before.pitch, now.pitch)) return false
  // Without Warp some markers are in seconds, and the documentation does not say so for all of them.
  const perBeat = now.isAudio && now.warping === 0 ? 60 / tempo : 1
  const by = (moved: number, edge: number) => isSame(moved, edge) || isSame(moved, edge * perBeat)
  const [start, end, moved] = [now.from - before.from, now.to - before.to, now.startMarker - before.startMarker]
  if (now.looping === 1) {
    if (!isSame(before.loopStart, now.loopStart) || !isSame(before.loopEnd, now.loopEnd)) return false
    const rounds = (moved - start) / (now.loopEnd - now.loopStart)
    return isSame(rounds, Math.round(rounds))
  }
  // Without a loop, the loop's edges are the clip's own markers, and Live may or may not move them along.
  const follows = (change: number, edge: number) => isSame(change, 0) || by(change, edge)
  return by(moved, start) && follows(now.loopStart - before.loopStart, start) &&
    follows(now.endMarker - before.endMarker, end) && follows(now.loopEnd - before.loopEnd, end)
}

const isEqual = (before: Clip, now: Clip) => movedEdges(before, now).length === 0 && isSame(before.startMarker, now.startMarker) &&
  isSame(before.endMarker, now.endMarker) && isSame(before.loopStart, now.loopStart) && isSame(before.loopEnd, now.loopEnd)

/** The stretches of the song in which the clip now sounds different. None if nothing really changed. */
export function changedIn(before: Clip, now: Clip, tempo: number): Stretch[] {
  if (!playsTheSame(before, now, tempo)) return [before, now]
  return isEqual(before, now) ? [] : movedEdges(before, now)
}

/** Every bar that these stretches touch, lowest first. One that ends on a bar line does not touch the next bar. */
export function barsOf(stretches: readonly Stretch[], beatsPerBar: number): number[] {
  const isIn: Record<string, boolean> = {}
  const bars: number[] = []
  for (const { from, to } of stretches) {
    const last = Math.ceil(to / beatsPerBar - 1e-6)
    for (let bar = Math.max(1, Math.floor(from / beatsPerBar + 1e-6) + 1); bar <= last; bar++) {
      if (!isIn[bar]) bars.push(bar)
      isIn[bar] = true
    }
  }
  return bars.sort((a, b) => a - b)
}
