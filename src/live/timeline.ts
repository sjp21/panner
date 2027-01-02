const keptFor = 60_000
const oldestPositionTold = 60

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

export function positionOverTime() {
  let past: { readonly at: number; readonly beat: number; readonly millisecondsPerBeat: number; until: number }[] = []
  let looks: readonly number[] = []
  return {
    note: (at: number, song: { readonly beat: number; readonly tempo: number; readonly isPlaying: boolean }) => {
      const last = past[past.length - 1]
      if (last && last.until === last.at) {
        const notCovered = last.at + (song.beat - last.beat) * last.millisecondsPerBeat - at
        last.until = at + (notCovered > 0 && notCovered <= oldestPositionTold ? notCovered : 0)
      }
      past = past.filter((one) => one.at > at - keptFor)
      looks = looks.filter((one) => one > at - keptFor).concat(at)
      if (song.isPlaying) past.push({ at, beat: song.beat, millisecondsPerBeat: 60_000 / song.tempo, until: at })
    },
    whenReached: (beat: number, after: number): number | undefined => {
      for (const { at, beat: from, millisecondsPerBeat, until } of past) {
        const when = at + (beat - from) * millisecondsPerBeat
        if (when > after && when >= at && when <= until) return when
      }
      return undefined
    },
    longestTimeNotLooked: (from: number, to: number): number => {
      return looks.reduce((longest, at, i) => {
        const before = looks[i - 1] ?? at
        return at > from && before < to ? Math.max(longest, at - before) : longest
      }, 0)
    },
  }
}
