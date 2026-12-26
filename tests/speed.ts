// How long the picture takes to work out for a big song: 100 tracks, 100 bars.
// Run with: npx rolldown tests/speed.ts --platform node --file /tmp/speed.mjs && node /tmp/speed.mjs
import { look, type Model } from '../src/core/model'
import { hear, mixerMessage, send } from './song'

// Every row and position holds sound, which is the slowest a song can be.
const dots = Array.from({ length: 60 * 33 }, (_, i) => ({ row: Math.floor(i / 33), step: i % 33, energy: 1 + (i % 7) }))
const bars = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i + 1, [{ dots }]]))
const song = hear(Array.from({ length: 100 }, (_, i) => ({ id: `track ${i}`, now: [{ pan: i / 2 }, { pan: -10 }], bars })))

function time(name: string, model: Model) {
  const start = performance.now()
  look(model)
  console.log(`${name}: ${(performance.now() - start).toFixed(1)} ms`)
  return model
}
const move = (model: Model, pan: number, id = 'track 7') => send(model, [{ kind: 'mixer moved', of: id, mixer: mixerMessage({ pan }) }])

let model = time('all of it, twice so that it runs at full speed', song)
model = time('a slider starts to move', move(model, 1))
for (const pan of [2, 3, 4, 5]) model = time('the same slider moves on', move(model, pan))
time('another slider starts to move', move(model, 1, 'track 8'))
