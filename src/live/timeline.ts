const keptFor = 60_000

export type Timeline<T> = ReturnType<typeof timelineOf<T>>
export function timelineOf<T>(textOf: (value: T) => string) {
  let past: { readonly from: number; readonly value: T; readonly text: string }[] = []
  const lastBefore = (when: number) => past.filter(({ from }) => from <= when).pop()
  return {
    note: (now: number, value: T) => {
      const text = textOf(value)
      if (past.length > 0 && past[past.length - 1]?.text === text) return
      past = past.filter((_, i) => (past[i + 1]?.from ?? Infinity) > now - keptFor)
      past.push({ from: now, value, text })
    },
    at: (when: number): T | undefined => lastBefore(when)?.value,
    during: (from: number, to: number): readonly T[] => {
      const first = lastBefore(from)
      return past.filter((one) => one === first || (one.from > from && one.from <= to)).map(({ value }) => value)
    },
  }
}

const jumpsFrom = 150

export function positionOverTime() {
  let past: { readonly at: number; readonly beat: number; readonly millisecondsPerBeat: number; goesOnUntil: number }[] = []
  return {
    note: (at: number, song: { readonly beat: number; readonly tempo: number; readonly isPlaying: boolean }) => {
      const last = past[past.length - 1]
      if (last) {
        const expected = last.beat + (at - last.at) / last.millisecondsPerBeat
        const wentOn = song.isPlaying && Math.abs(song.beat - expected) * last.millisecondsPerBeat < jumpsFrom
        last.goesOnUntil = wentOn ? at : Math.min(at, last.at + jumpsFrom)
      }
      past = past.filter((one) => one.at > at - keptFor)
      if (song.isPlaying) past.push({ at, beat: song.beat, millisecondsPerBeat: 60_000 / song.tempo, goesOnUntil: Infinity })
    },
    whenReached: (beat: number, after: number): number | undefined => {
      for (const { at, beat: from, millisecondsPerBeat, goesOnUntil } of past) {
        const when = at + (beat - from) * millisecondsPerBeat
        if (when > after && when >= at && when <= goesOnUntil) return when
      }
      return undefined
    },
  }
}
