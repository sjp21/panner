import { expect, test } from 'vitest'
import { openSet, quarters, takesOf, tone } from './listening-set'
import { everyWayToBeOff, isSilenced, wayOut } from './off-and-solo'

const beatsPerWay = 2
const end = everyWayToBeOff.length * beatsPerWay
const offAt = (beat: number) => everyWayToBeOff[Math.floor(beat / beatsPerWay)] ?? []

const ways = [[], ['Lead'], ['Inner'], ['Outer']].flatMap((soloed) => [{ how: 'by hand', soloed }, { how: 'by automation', soloed }])

test.each(ways)('every way to have a track and the groups around it off $how, with $soloed soloed: only what Live keeps silent is silent', ({ how, soloed }) => {
  const isByHand = how === 'by hand'
  const { live, all, setUp, play } = openSet((live) => {
    const [lead, beside, outside] = [live.addTrack({ name: 'Lead' }), live.addTrack({ name: 'Beside' }), live.addTrack({ name: 'Outside' })]
    const inner = live.makeGroup('Inner', [lead])
    const all = [lead, beside, outside, inner, live.makeGroup('Outer', [inner, beside])]
    if (!isByHand) for (const { name, switch: on } of all) live.automate(on, (beat) => (offAt(beat).includes(name) ? 0 : 1))
    for (const track of all) live.setSolo(track, soloed.includes(track.name))
    return { all }
  })
  setUp()
  const messages = play([{ from: 0, to: end }], new Map(all.map((track) => [track, tone(1000)])), { meanwhile: (beat) => {
    if (!isByHand || beat % beatsPerWay < 0.3) return
    for (const { name, switch: on } of all) {
      const wanted = offAt(beat).includes(name) ? 0 : 1
      if (on.value !== wanted) live.turn(on, wanted)
    }
  } })
  const isWithoutASwitch = (from: number) => !isByHand || from % beatsPerWay === 1
  for (const track of all) {
    const way = Object.entries(wayOut).flatMap(([name, way]) => (name === track.name ? way : []))
    const heard = takesOf(messages, track).map(({ from, sound }) => [from, sound.flat().some((energy) => energy > 0) ? 'sounds' : 'silent'] as const)
    const expected = quarters(0, end).map(([from = 0]) => [from, isSilenced(way, offAt(from), soloed) ? 'silent' : 'sounds'] as const)
    expect(heard.filter(([from]) => isWithoutASwitch(from)), track.name).toEqual(expected.filter(([from]) => isWithoutASwitch(from)))
  }
})
