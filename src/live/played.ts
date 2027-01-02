const beatsThatSayAJump = 0.5

/** Which beats of the song were played when, and where it is now. */
export type Played = ReturnType<typeof playedFor>
export function playedFor() {
  const lastAt: Record<number, number | undefined> = {}
  let last = { at: 0, beat: 0, beatsPerMillisecond: 0 }
  let jumps = 0

  const positionAt = (now: number) => last.beat + (now - last.at) * last.beatsPerMillisecond
  function mark(from: number, to: number, now: number): void {
    for (let beat = Math.max(0, Math.floor(from)); beat < to; beat++) lastAt[beat] = now
  }
  return {
    positionAt,
    /** How often it started somewhere else than it was. */
    jumps: () => jumps,
    note: (at: number, { beat, tempo, isPlaying }: { readonly beat: number; readonly tempo: number; readonly isPlaying: boolean }) => {
      const expected = positionAt(at)
      if (last.beatsPerMillisecond > 0) mark(last.beat, expected, at)
      const beatsPerMillisecond = isPlaying ? tempo / 60_000 : 0
      const isJump = Math.abs(beat - expected) > beatsThatSayAJump
      if (isJump) jumps++
      // It has played there since the last look at most.
      if (isPlaying) mark(isJump ? beat - (at - last.at) * beatsPerMillisecond : last.beat, beat, at)
      last = { at, beat, beatsPerMillisecond }
    },
    /** What was played of a stretch of the song since then, in beats. */
    since: ({ from, to }: { readonly from: number; readonly to: number }, then: number, now: number) => {
      if (last.beatsPerMillisecond > 0) mark(last.beat, positionAt(now), now)
      const found: { readonly from: number; readonly to: number }[] = []
      for (let beat = Math.max(0, Math.floor(from)); beat < to; beat++) if ((lastAt[beat] ?? -Infinity) >= then) found.push({ from: Math.max(from, beat), to: Math.min(to, beat + 1) })
      return found
    },
  }
}
