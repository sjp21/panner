import { describe, expect, test } from 'vitest'
import { place, row } from '../src/core/make'
import { start } from '../src/core/model'
import { everyWayToBeOff, isPlayed, isSilenced, wayOut } from './off-and-solo'
import { listed, loop, measuredMessage, mixerMessage, send, type Dot } from './song'

const tracks = [{ name: 'Lead', row: 10 }, { name: 'Beside', row: 25 }, { name: 'Outside', row: 40 }] as const
const groups = ['Inner', 'Outer'] as const
const soundOf = ({ row }: { readonly row: number }): Dot => ({ row, step: 16, energy: 10 })

describe.each([[], ['Lead'], ['Inner'], ['Outer'], ['Beside'], ['Outside'], ['Lead', 'Outer']].map((soloed) => ({ soloed })))('with $soloed soloed', ({ soloed }) => {
  test.each(everyWayToBeOff.flatMap((off) => (['after the bar was heard', 'by automation in the bar'] as const).map((when) => ({ off, when }))))('and $off off $when: the picture shows what Live plays', ({ off, when }) => {
    const offInTheBar = when === 'by automation in the bar' ? off : []
    const now = (name: string) => (off.includes(name) ? { on: false, onAutomation: offInTheBar.length > 0 ? 'active' : 'none' } as const : {})
    const then = (name: string) => (offInTheBar.includes(name) ? now(name) : {})
    const heard = (name: keyof typeof wayOut, dots: readonly Dot[]) => {
      const way = wayOut[name]
      const sliders = way.map((one, i) => (i === 0 ? then(one) : { group: one, ...then(one) }))
      return { ...measuredMessage(name, 1, { dots: isSilenced(way, offInTheBar, soloed) ? [] : dots, then: sliders }), soloed }
    }
    const playedWith = (off: readonly string[]) => tracks.filter(({ name }) => isPlayed(wayOut[name], off, soloed))
    const switches = (sliders: typeof now) => [...tracks.map(({ name }) => name), ...groups].map((of) => ({ kind: 'mixer moved', of, mixer: mixerMessage(sliders(of)) }))
    const model = send(start(), [
      { kind: 'clock', now: 0 }, { kind: 'song', end: 4, beatsPerBar: 4, tempo: 120 },
      { kind: 'sources', groups: groups.map((id) => ({ id, label: id, color: 0 })), list: tracks.map(({ name }) => listed(name, { groups: wayOut[name].slice(1) })) },
      ...switches(then),
      { kind: 'solo', soloed }, { kind: 'playback', playing: true, at: 0 },
      ...tracks.map((track) => heard(track.name, [soundOf(track)])),
      ...groups.map((id) => {
        const { source, ...rest } = heard(id, playedWith(offInTheBar).filter(({ name }) => wayOut[name].includes(id)).map(soundOf))
        return { ...rest, kind: 'group measured', group: source }
      }),
      { kind: 'playback', playing: false, at: 4 }, ...switches(now),
    ])
    const shown = loop(model, 1)
    expect(tracks.filter((track) => shown.at(place(50), row(track.row)).state === 'heard').map(({ name }) => name)).toEqual(playedWith(off).map(({ name }) => name))
  })
})
