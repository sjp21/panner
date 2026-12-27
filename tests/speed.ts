// How long the picture takes to work out for a big song: 100 tracks, 100 bars.
// Run with: npx rolldown tests/speed.ts --platform node --file /tmp/speed.mjs && node /tmp/speed.mjs
import { places, rows, sourceId } from '../src/core/make'
import { look, type Model } from '../src/core/model'
import type { Picture } from '../src/core/types'
import { hear, measuredMessage, mixerMessage, send } from './song'

// Every row and position holds sound, which is the slowest a song can be.
const dots = Array.from({ length: 60 * 33 }, (_, i) => ({ row: Math.floor(i / 33), step: i % 33, energy: 1 + (i % 7) }))
const bars = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i + 1, [{ dots }]]))
const ids = Array.from({ length: 100 }, (_, i) => `track ${i}`)
const song = hear(ids.map((id, i) => ({ id, now: [{ pan: i / 2 }, { pan: -10 }], bars })))

const drawTotal = (shown: Picture) => { for (const row of rows) for (const place of places) shown.at(place, row) }
const drawEach = (shown: Picture) => { for (const { at } of shown.sounds) for (const row of rows) for (const place of places) at(place, row) }
function time(name: string, model: Model, draw = drawTotal) {
  const start = performance.now()
  draw(look(model))
  console.log(`${name}: ${(performance.now() - start).toFixed(1)} ms`)
  return model
}
const move = (model: Model, pan: number, id = 'track 7') => send(model, [{ kind: 'mixer moved', of: id, mixer: mixerMessage({ pan }) }])

let model = time('all of it', send(song, [{ kind: 'clock', now: 1e6 }]))
model = time('a slider starts to move', move(model, 1))
for (const pan of [2, 3, 4]) model = time('the same slider moves on', move(model, pan))
model = time('another slider starts to move', move(model, 1, 'track 8'))
model = time('a group starts to move, with one track in it', move(model, 1, 'track 9: group 1'))
model = time('let go, so zero dB is worked out again', send(model, [{ kind: 'clock', now: 2e6 }]))
time('nothing changed', model)
time('nothing changed, every sound drawn on its own', model, drawEach)
time('the selected track', model, (shown) => { shown.track(sourceId('track 7')) })

const stretch = (id: string, half: number) => ({
  ...measuredMessage(id, 1, { dots, then: [{}, { group: `${id}: group 1` }] }), pass: 2, from: half * 2, to: half * 2 + 2,
})
model = send(model, [{ kind: 'playback', playing: true, at: 0 }])
const [first, second] = [0, 1].map((half) => ids.map((id) => stretch(id, half)))
let start = performance.now()
model = send(model, first ?? [])
console.log(`taking in one more stretch of every track: ${(performance.now() - start).toFixed(1)} ms`)
model = time('the moving picture', model)
time('the moving picture, every sound drawn on its own', model, drawEach)
start = performance.now()
model = send(model, second ?? [])
console.log(`taking in the last stretch of a bar of every track: ${(performance.now() - start).toFixed(1)} ms`)
time('the moving picture, just after that bar', model)
time('the average again, after a stop', send(model, [{ kind: 'playback', playing: false, at: 0 }]))
