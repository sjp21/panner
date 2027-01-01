import { expect, test } from 'vitest'
import { place, row, start } from '../src/core'
import { openSet, tone } from './listening-set'
import { silence, type Sound } from './pretend-audio'
import { loop, send } from './song'

const rowOf = (hertz: number) => row(Math.floor(6 * Math.log2(hertz / 20)))

test('what was heard of a track, a group and a return, with a slider that moves and a solo, is in the picture of its bars', () => {
  const { bass, drums, hall, live, setUp, play } = openSet((live) => {
    const bass = live.addTrack({ name: 'Bass' })
    live.automate(bass.pan, (beat) => (beat < 4 ? -1 : 1))
    return { bass, drums: live.makeGroup('Drums', [live.addTrack({ name: 'Kick' })]), hall: live.addReturn('Hall') }
  })
  setUp()
  const messages = play([{ from: 0, to: 16 }], new Map([[bass, tone(100)], [drums, tone(1000)], [hall, tone(5000)]]), { meanwhile: (beat) => {
    if (bass.solo !== (beat >= 9 && beat < 11)) live.setSolo(bass, beat >= 9 && beat < 11)
  } })
  const heard = send(start(), messages)
  const stateIn = (bar: number, at: number, hertz: number) => loop(heard, bar).at(place(at), rowOf(hertz)).state
  expect([0, 100].map((at) => stateIn(1, at, 100))).toEqual(['heard', 'silent'])
  expect([0, 100].map((at) => stateIn(2, at, 100))).toEqual(['silent', 'heard'])
  for (const bar of [1, 2, 4]) expect([1000, 5000].map((hertz) => stateIn(bar, 50, hertz))).toEqual(['heard', 'heard'])
})
test('a drum in a group that is turned off in the first quarter of a bar is not in the picture of that bar', () => {
  const { drum, synth, group, live, setUp, play } = openSet((live) => {
    const [drum, synth] = [live.addTrack({ name: 'Drum' }), live.addTrack({ name: 'Synth' })]
    return { drum, synth, group: live.makeGroup('Group', [drum, synth]) }
  })
  setUp()
  const [low, high] = [tone(1000), tone(4000)]
  const both: Sound = (beat) => {
    const [[left, right], [highLeft, highRight]] = [drum.switch.value ? low(beat) : silence(beat), high(beat)]
    return [left + highLeft, right + highRight]
  }
  const messages = play([{ from: 0, to: 20 }], new Map([[drum, low], [synth, high], [group, both]]), { meanwhile: (beat) => {
    if (beat >= 8.3 && drum.switch.value) live.turn(drum.switch, 0)
  } })
  const picture = loop(send(start(), messages), 3)
  const stateAt = (hertz: number) => picture.at(place(50), rowOf(hertz)).state
  expect([stateAt(1000), stateAt(4000)]).toEqual(['silent', 'heard'])
})
