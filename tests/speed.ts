// How long the picture takes to work out for a big song: 100 tracks, 100 bars.
// Run with: npx rolldown tests/speed.ts --platform node --file /tmp/speed.mjs && node /tmp/speed.mjs
import { bar } from '../src/core/make'
import { mixdown, type Listened } from '../src/core/mixdown'
import { listen } from './song'

// Every row and position holds sound, which is the slowest a song can be.
const dots = Array.from({ length: 60 * 33 }, (_, i) => ({ row: Math.floor(i / 33), step: i % 33, energy: 1 + (i % 7) }))
const bars = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i + 1, [{ dots }]]))
const heard = listen({ id: 'track', now: [{ pan: 20 }, { pan: -10 }], bars })
const song = Array.from({ length: 100 }, () => heard)

function typical(name: string, runs: number, tracks: readonly Listened[]) {
  const times = Array.from({ length: runs }, () => {
    const start = performance.now()
    mixdown(tracks, bar(1), bar(100))
    return performance.now() - start
  }).sort((a, b) => a - b)
  console.log(`${name}: ${(times[Math.floor(runs / 2)] ?? NaN).toFixed(1)} ms`)
}

// core cannot yet work out one track and keep the rest. That is for step 2: GAPS.md, "Open for step 2 of core".
typical('one track on its own', 9, song.slice(0, 1))
typical('all 100 tracks', 1, song)
