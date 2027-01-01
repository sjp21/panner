// How long the picture takes to work out for a big song: 100 tracks, 100 bars.
// Run with: npx rolldown tests/speed.ts --platform node --file /tmp/speed.mjs && node /tmp/speed.mjs
import { choose, look, place, places, row, rows, type Model, type Picture } from '../src/core'
import { sourceId } from '../src/core/units'
import { hear, listed, looping, measuredMessage, mixerMessage, send } from './song'

// Every row and position holds sound, which is the slowest a song can be.
const dots = Array.from({ length: 60 * 33 }, (_, i) => ({ row: Math.floor(i / 33), step: i % 33, energy: 1 + (i % 7) }))
const bars = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i + 1, [{ dots }]]))
const ids = Array.from({ length: 100 }, (_, i) => `track ${i}`)
const songOf = (bars: Parameters<typeof hear>[0][number]['bars']) => hear(ids.map((id, i) => ({ id, now: [{ pan: i / 2 }, { pan: -10 }], bars })))
const song = songOf(bars)

const drawTotal = (shown: Picture) => { for (const row of rows) for (const place of places) shown.at(place, row) }
const drawEach = (shown: Picture) => { for (const { at } of shown.sounds) for (const row of rows) for (const place of places) at(place, row) }
function time(name: string, model: Model, draw = drawTotal) {
  const start = performance.now()
  draw(look(model))
  console.log(`${name}: ${(performance.now() - start).toFixed(1)} ms`)
  return model
}
const drawEverywhere = (shown: Picture) => { if (shown.everywhere === 'nothing heard yet') throw new Error('nothing heard yet') }
const move = (model: Model, pan: number, id = 'track 7') => send(model, [{ kind: 'mixer moved', of: id, mixer: mixerMessage({ pan }) }])

let model = time('all of it', send(song, [{ kind: 'clock', now: 1e6 }]))
model = time('a slider starts to move', move(model, 1))
for (const pan of [2, 3, 4]) model = time('the same slider moves on', move(model, pan))
model = time('another slider starts to move', move(model, 1, 'track 8'))
model = time('a group starts to move, with one track in it', move(model, 1, 'track 9: group 1'))
model = time('let go, so zero dB is worked out again', send(model, [{ kind: 'clock', now: 2e6 }]))
model = time('a fader moves', send(model, [{ kind: 'mixer moved', of: 'track 7', mixer: mixerMessage({ pan: 4, faderDb: -1 }) }]))
model = time('the same fader moves on', send(model, [{ kind: 'mixer moved', of: 'track 7', mixer: mixerMessage({ pan: 4, faderDb: -2 }) }]))
model = time('let go of it', send(model, [{ kind: 'clock', now: 3e6 }]))
time('nothing changed', model)
time('nothing changed, every sound drawn on its own', model, drawEach)
time('the selected track', model, (shown) => { const found = shown.track(sourceId('track 7')); if (found !== 'not heard') found.outline.at(place(50), row(0)) })

// Every track sits at one place in every row, and is wide around it, which is the most work to take apart.
const both = Object.fromEntries(Object.keys(bars).map((bar) => [bar, [{ dots: dots.map((dot) => (dot.step === 16 ? { ...dot, energy: 100 } : dot)) }]]))
let apart = time('what is everywhere, for the first time', send(songOf(both), [{ kind: 'clock', now: 1e6 }]), drawEverywhere)
apart = time('everywhere, when a pan starts to move', move(apart, 1), drawEverywhere)
apart = time('everywhere, when the same pan moves on', move(apart, 2), drawEverywhere)
apart = time('everywhere, when it is let go', send(apart, [{ kind: 'clock', now: 2e6 }]), drawEverywhere)
apart = time('everywhere, when a fader moves', send(apart, [{ kind: 'mixer moved', of: 'track 7', mixer: mixerMessage({ pan: 2, faderDb: -1 }) }]), drawEverywhere)
apart = time('everywhere, when it is let go', send(apart, [{ kind: 'clock', now: 3e6 }]), drawEverywhere)
apart = time('everywhere, when nothing changed', apart, drawEverywhere)
apart = time('everywhere, when only the loop is shown', looping(apart, 1, 8), drawEverywhere)
apart = time('everywhere, in the whole song again', choose(apart, { kind: 'whole song' }), drawEverywhere)
time('every sound drawn on its own, after that', apart, drawEach)

// 20 of the tracks are swept by automation, from 20L to 20R and back, in 16 stretches in every bar. The others stay where they are.
const dotsIn16 = dots.map((dot) => ({ ...dot, energy: (dot.step === 16 ? 100 : dot.energy) / 16 }))
const auto = (pan: number) => [{ pan, panAutomation: 'active' as const }, { pan: -10 }]
const sweptAt = (bar: number, i: number) => auto(20 - Math.abs(((bar * 16 + i) % 80) - 40))
const inStretches = (bar: number) => Array.from({ length: 16 }, (_, i) => ({ dots: dotsIn16, then: sweptAt(bar, i + 0.37) }))
let sweeping = send(hear(ids.map((id, i) => (i >= 20 ? { id, now: [{ pan: i / 2 }, { pan: -10 }], bars: both }
  : { id, now: auto(0), bars: Object.fromEntries(Object.keys(bars).map((bar) => [bar, inStretches(Number(bar))])) }))), [{ kind: 'clock', now: 1e6 }])
sweeping = time('20 tracks are swept: all of it', sweeping)
sweeping = time('20 tracks are swept: what is everywhere, for the first time', sweeping, drawEverywhere)
time('20 tracks are swept: everywhere, when only the loop is shown', looping(sweeping, 1, 8), drawEverywhere)
sweeping = send(sweeping, [{ kind: 'playback', playing: true, at: 0 }])
for (const i of [0, 1, 2, 3, 4, 5]) {
  sweeping = send(sweeping, ids.flatMap((id, n) => {
    const then = n >= 20 ? [{ pan: n / 2 }, { pan: -10 }] : sweptAt(1, i + 0.37)
    const heard = { ...measuredMessage(id, 1, { dots: dotsIn16, then: then.map((knobs, k) => (k === 0 ? knobs : { ...knobs, group: `${id}: group 1` })) }), pass: 2, from: i / 4, to: (i + 1) / 4 }
    return n >= 20 ? [heard] : [{ kind: 'mixer moved', of: id, mixer: mixerMessage(then[0]) }, heard]
  }))
  sweeping = time('20 tracks are swept: everywhere in the moving picture', sweeping, drawEverywhere)
}

// Everything is heard in pieces of the same length, tracks first. A group is heard too, and that is what costs the most.
const stretch = (id: string, groups: readonly string[], from: number, to: number) =>
  ({ ...measuredMessage(id, 1 + Math.floor(from / 4), { dots, then: [{}, ...groups.map((group) => ({ group }))] }), pass: 2, from, to })
const ofGroup = (id: string, around: readonly string[], from: number, to: number) => ({ ...stretch(id, around, from, to), kind: 'group measured', group: id })
model = send(model, [{ kind: 'playback', playing: true, at: 0 }])
const [first, second] = [0, 2].map((from) => [
  ...ids.map((id) => stretch(id, [`${id}: group 1`], from, from + 2)), ...ids.map((id) => ofGroup(`${id}: group 1`, [], from, from + 2)),
])
let start = performance.now()
model = send(model, first ?? [])
console.log(`taking in one more stretch of every track and its group: ${(performance.now() - start).toFixed(1)} ms`)
model = time('the moving picture', model)
time('everywhere in the moving picture', model, drawEverywhere)
time('the moving picture, every sound drawn on its own', model, drawEach)
start = performance.now()
model = send(model, second ?? [])
console.log(`taking in the last stretch of a bar of every track and its group: ${(performance.now() - start).toFixed(1)} ms`)
time('the moving picture, just after that bar', model)
time('everywhere, just after that bar', model, drawEverywhere)
time('everywhere in the moving picture, when nothing changed', model, drawEverywhere)
model = time('the loudest bars again, after a stop', send(model, [{ kind: 'playback', playing: false, at: 0 }]))
time('everywhere, after a stop', model, drawEverywhere)

// 60 groups, four deep: the most work there is while the song plays. The number of stretches a second should make no difference.
const tracks = ids.map((id, i) => ({ id, home: [32, 16, 8, 4].map((count) => `group ${i % count} of ${count}`) }))
const groups = [...new Map(tracks.flatMap(({ home }) => home.map((id, i) => [id, home.slice(i + 1)] as const)))]
for (const eachSecond of [2, 8, 20]) {
  const beats = 2 / eachSecond
  let live = send(song, [
    { kind: 'sources', list: tracks.map(({ id, home }) => listed(id, { groups: home })), groups: groups.map(([id]) => ({ id, label: id, color: 0 })) },
    ...groups.map(([of]) => ({ kind: 'mixer moved', of, mixer: mixerMessage() })), { kind: 'playback', playing: true, at: 0 },
  ])
  let [taking, drawing] = [0, 0]
  // Two seconds to fill it, and then one that counts.
  for (let i = 0; i < 3 * eachSecond; i++) {
    const [from, to] = [i * beats, (i + 1) * beats]
    const messages = [...tracks.map(({ id, home }) => stretch(id, home, from, to)), ...groups.map(([id, around]) => ofGroup(id, around, from, to))]
    const began = performance.now()
    live = send(live, messages)
    const taken = performance.now()
    drawTotal(look(live))
    if (i >= 2 * eachSecond) [taking, drawing] = [taking + taken - began, drawing + performance.now() - taken]
  }
  console.log(`60 groups, ${eachSecond} stretches a second: ${(taking / eachSecond).toFixed(1)} ms to take one in, ${(drawing / eachSecond).toFixed(1)} ms to draw it, and it lasts ${1000 / eachSecond} ms`)
}
