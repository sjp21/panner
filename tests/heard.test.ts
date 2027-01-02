// What counts as heard: the state table in DESIGN.md, and what WALKTHROUGHS.md says about replays, solo and the lines.
// Random orders of all of it are in heard-random.test.ts. Everything goes in as messages and is judged by what core shows.
import { describe, expect, test } from 'vitest'
import { choose, look, parse, place, receive, row, start, type Model, type Picture } from '../src/core'
import {
  soloing,
  click, click_, clock, delay, drum, drums, edited, everything, guitar, inDrums, level, mixer, play, playDrums, playback, reverb, rowOf, sendChanged, set, song, sources, type Part,
} from './messages'
import { differences, dryAt, listed, lit, loop, measuredMessage, nearby, send } from './song'

describe('only full bars count', () => {
  const heardGuitar = (messages: readonly unknown[]) => level(loop(send(set, [...click(1, 2), ...messages]), 1), 'guitar')
  test.each([
    { name: 'the whole bar in one go', take: [play('guitar', 1, 10)] },
    { name: 'in three stretches', take: [play('guitar', 1, 5, { to: 1 }), play('guitar', 1, 3, { from: 1, to: 3.5 }), play('guitar', 1, 2, { from: 3.5 })] },
    { name: 'after a false start', take: [play('guitar', 1, 7, { to: 2 }), play('guitar', 1, 10, { pass: 2 })] },
    { name: 'while something else is edited', take: [play('guitar', 1, 5, { to: 2 }), edited('drum', 1), play('guitar', 1, 5, { from: 2 })] },
    { name: 'while the tracks are put in another order', take: [play('guitar', 1, 5, { to: 2 }), sources([delay, reverb, drum, guitar, click_]), play('guitar', 1, 5, { from: 2 })] },
    { name: 'after a bar that was cut short', take: [play('guitar', 2, 7, { to: 2 }), play('guitar', 1, 10)] },
  ])('counts: $name', ({ take }) => {
    expect(heardGuitar(take)).toBe(-20)
  })
  test.each([
    { name: 'the start is missing', take: [play('guitar', 1, 10, { from: 0.01 })] },
    { name: 'the end is missing', take: [play('guitar', 1, 10, { to: 3.99 })] },
    { name: 'it goes on past the end', take: [play('guitar', 1, 10, { to: 4.01 })] },
    { name: 'the middle is missing', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2.5 })] },
    { name: 'a stretch is there twice', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 1.5 })] },
    { name: 'playback jumped halfway', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, pass: 2 })] },
    { name: 'the guitar was edited halfway', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, edit: 1 })] },
    { name: 'something was soloed at first', take: [play('guitar', 1, 5, { to: 2, soloed: ['drum'] }), play('guitar', 1, 5, { from: 2 })] },
    { name: 'the guitar itself was soloed at the end', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, soloed: ['guitar'] })] },
    { name: 'the guitar was off at the end', take: [play('guitar', 1, 5, { to: 2 }), play('guitar', 1, 5, { from: 2, then: [{ on: false }] })] },
  ])('does not count: $name', ({ take }) => {
    expect(heardGuitar(take)).toBe('silent')
    // And it leaves alone what was heard before.
    expect(heardGuitar([play('guitar', 1, 100), ...take.map((part) => ({ ...part, pass: part.pass + 5 }))])).toBe(-10)
  })
  test('does not count: its group was off', () => {
    const heardDrum = (...messages: readonly unknown[]) => level(loop(send(set, [...click(1), ...messages]), 1), 'drum')
    const groupOff = { then: [{}, { group: 'drums', on: false }] }
    expect(heardDrum(play('drum', 1, 100, { then: inDrums }), play('drum', 1, 10, { ...groupOff, pass: 2 }))).toBe(-10)
    expect(heardDrum(play('drum', 1, 100, { then: inDrums }), play('drum', 1, 5, { then: inDrums, to: 2, pass: 2 }), play('drum', 1, 5, { ...groupOff, from: 2, pass: 2 }))).toBe(-10)
  })
  test('a group takes the same care', () => {
    const changed = (take: readonly unknown[]) => loop(send(set, [...everything(1).slice(0, -1), ...take]), 1).changed
    expect(changed([playDrums(1, { to: 2 }), playDrums(1, { from: 2 })])).toEqual([])
    for (const part of [{ from: 1 }, { soloed: ['guitar'] }, { then: [{ on: false }] }]) expect(changed([playDrums(1, part)])).toEqual(['drums'])
  })
  test('the bar lines follow the time signature', () => {
    const waltz = send(set, [song({ beatsPerBar: 3 }), { ...play('click', 2, 1000), from: 3, to: 6 }])
    expect(look(waltz).shows).toMatchObject({ barsHeard: 1, barsTotal: 5 })
    expect(look(send(waltz, [{ ...play('click', 3, 1000), from: 8, to: 12 }])).shows).toMatchObject({ barsHeard: 1 })
  })
  test.each([
    { name: 'no time yet', before: [song(), sources(), mixer('click')] },
    { name: 'no bar lines yet', before: [clock(1), sources(), mixer('click')] },
    { name: 'a source nobody has listed', before: [clock(1), song(), sources([guitar, reverb, delay], [])] },
  ])('waits until it knows enough: $name', ({ before }) => {
    const early = send(start(), [...before, ...click(1)])
    expect(look(send(early, [clock(1), song(), sources(), mixer('click')])).oldest).toBe('nothing heard yet')
  })
  test('a bar cannot go on after a stop, even if the pass has the same number', () => {
    const half = (id: 'guitar' | 'drums', from: number) => id === 'drums' ? playDrums(1, { from, to: from + 2 }) : play(id, 1, 5, { from, to: from + 2 })
    const stopped = send(set, [...everything(1).filter((message) => !('source' in message && message.source === 'guitar')).slice(0, -1),
      playback(true), half('guitar', 0), half('drums', 0), playback(false), playback(true), half('guitar', 2), half('drums', 2)])
    expect(loop(stopped, 1).changed).toEqual(['guitar', 'drums'])
    // The last stretch of a bar may arrive just after the stop.
    expect(heardGuitar([playback(true), play('guitar', 1, 5, { to: 2 }), playback(false), play('guitar', 1, 5, { from: 2 })])).toBe(-20)
  })
  test('a bar that was measured in other groups than it is in now does not count', () => {
    const inside = sources([click_, { ...guitar, groups: ['drums'] }, drum, reverb, delay])
    const heard = send(set, everything(1))
    // It was on its way when the guitar was moved into the group.
    expect(loop(send(heard, [inside, play('guitar', 1, 99, { pass: 2 })]), 1).changed).toEqual(['guitar'])
    // Now it does, but the group was not heard with it yet.
    expect(loop(send(heard, [inside, play('guitar', 1, 99, { pass: 2, then: inDrums })]), 1).changed).toEqual(['drums'])
    // Its group is not mentioned, so nobody knows if that was on.
    expect(level(loop(send(set, [...click(1), play('drum', 1, 10)]), 1), 'drum')).toBe('silent')
    const band = { id: 'band', label: 'Band', color: 0 }
    const nested = send(set, [sources([click_, listed('drum', { groups: ['drums', 'band'] })], [drums, band]), mixer('band'), playback(true), ...click(1)])
    const inBand = [{}, { group: 'band' }]
    const drumToo = play('drum', 1, 10, { then: [...inDrums, { group: 'band' }] })
    expect(loop(send(nested, [drumToo, playDrums(1)]), 1).changed).toEqual(['drums', 'band'])
    expect(loop(send(nested, [drumToo, playDrums(1, { then: inBand })]), 1).changed).toEqual(['band'])
    // The outer group sits in no group itself.
    expect(loop(send(nested, [drumToo, playDrums(1, { then: inBand }), { ...playDrums(1), group: 'band' }]), 1).changed).toEqual([])
  })
  test('a group is not a track, and a track is not a group', () => {
    const mixedUp = send(set, [...click(1), { ...playDrums(1), group: 'guitar' }, { ...play('guitar', 1, 10), source: 'drums' }])
    expect(loop(mixedUp, 1).changed).toEqual(['guitar', 'drum', 'reverb', 'delay', 'drums'])
    expect(differences(lit(loop(mixedUp, 1)), nearby(new Map([[`row ${rowOf.click}, place 50`, 0]])))).toEqual([])
  })
  test('a source is left out until its sliders are known', () => {
    const early = send(start(), [clock(1), song(), sources(), mixer('click'), mixer('drum'), ...click(1), play('drum', 1, 10, { then: inDrums })])
    expect(level(loop(early, 1), 'drum')).toBe('silent')
    expect(level(loop(send(early, [mixer('drums', { faderDb: -10 })]), 1), 'drum')).toBe(-30)
  })
})

describe('edits', () => {
  const heard = send(set, everything(1, 2))
  test('the picture stays, and the line names the source while the section has an edited bar', () => {
    const trimmed = send(heard, [edited('guitar', 1, [2, 3])])
    expect(loop(trimmed, 1).changed).toEqual([])
    expect(loop(trimmed, 2).changed).toEqual(['guitar'])
    expect(loop(trimmed, 1, 4).changed).toEqual(['guitar'])
    expect(level(loop(trimmed, 2), 'guitar')).toBe(-20)
    const replayed = send(trimmed, [play('guitar', 2, 100, { edit: 1, pass: 2 })])
    expect(loop(replayed, 2).changed).toEqual([])
    expect(level(loop(replayed, 2), 'guitar')).toBe(-10)
  })
  test('a device added to a track or a group covers every bar', () => {
    const all = send(heard, [edited('drum', 1), edited('drums', 1)])
    for (const bar of [1, 2]) expect(loop(all, bar).changed).toEqual(['drum', 'drums'])
  })
  test('a take that started before the edit is thrown away', () => {
    const late = send(heard, [edited('guitar', 3, [1]), play('guitar', 1, 100, { edit: 2, pass: 2 })])
    expect(level(loop(late, 1), 'guitar')).toBe(-20)
    expect(loop(late, 1).changed).toEqual(['guitar'])
    // Numbers only go up, so an old one that comes in late changes nothing about that.
    expect(loop(send(late, [edited('guitar', 1, [2]), play('guitar', 1, 100, { edit: 2, pass: 2 })]), 1).changed).toEqual(['guitar'])
    // Even if the number was not raised.
    const halfway = send(heard, [play('guitar', 1, 50, { to: 2, pass: 2 }), edited('guitar', 0, [1]), play('guitar', 1, 50, { from: 2, pass: 2 })])
    expect(loop(halfway, 1).changed).toEqual(['guitar'])
  })
  test('a bar that others were heard in, but this one was not, is named too', () => {
    const recorded = send(heard, [sources([click_, guitar, drum, listed('synth'), reverb, delay]), mixer('synth')])
    expect(loop(recorded, 1).changed).toEqual(['synth'])
    expect(loop(recorded, 3).changed).toEqual([])
    expect(loop(send(recorded, [play('synth', 1, 10)]), 1).changed).toEqual([])
    expect(loop(send(recorded, [play('synth', 1, 10)]), 1, 2).changed).toEqual(['synth'])
  })
  test('a source that is off, or cannot be drawn, is not named', () => {
    const all = send(heard, [edited('guitar', 1), edited('drum', 1), edited('drums', 1)])
    expect(loop(send(all, [mixer('guitar', { on: false })]), 1).changed).toEqual(['drum', 'drums'])
    expect(loop(send(all, [mixer('drums', { on: false })]), 1).changed).toEqual(['guitar'])
    const split = send(all, [sources([click_, guitar, { ...drum, drawable: 'split pan' }, reverb, delay])])
    expect(loop(split, 1)).toMatchObject({ changed: ['guitar'], cannotShow: [{ source: 'drum', why: 'split pan' }] })
  })
  test('a group inside a group that is off is not named either', () => {
    const band = { id: 'band', label: 'Band', color: 0 }
    const nested = send(set, [
      sources([click_, listed('drum', { groups: ['drums', 'band'] })], [drums, band]), mixer('band', { on: false }), ...click(1),
    ])
    expect(loop(nested, 1).changed).toEqual([])
    expect(loop(send(nested, [mixer('band')]), 1).changed).toEqual(['drum', 'drums', 'band'])
    // The outer group can still be heard when only the inner one is off.
    expect(loop(send(nested, [mixer('band'), mixer('drums', { on: false })]), 1).changed).toEqual(['band'])
  })
  test('moving into or out of a group is an edit to that track in every bar, and the group it left still has it', () => {
    const moved = send(heard, [sources([click_, { ...guitar, groups: ['drums'] }, { ...drum, groups: [] }, reverb, delay])])
    for (const bar of [1, 2]) expect(loop(moved, bar).changed).toEqual(['guitar', 'drum', 'drums'])
    const inside = send(heard, [
      play('guitar', 1, 50, { to: 2, pass: 2 }), sources([click_, { ...guitar, groups: ['drums'] }, drum, reverb, delay]), play('guitar', 1, 50, { from: 2, pass: 2 }),
    ])
    expect(loop(inside, 1).changed).toEqual(['guitar'])
    // From one group straight into another.
    const kit = { id: 'kit', label: 'Kit', color: 0 }
    const across = send(heard, [sources([click_, guitar, { ...drum, groups: ['kit'] }, reverb, delay], [kit]), mixer('kit')])
    expect(loop(across, 1).changed).toEqual(['drum', 'kit'])
    expect(loop(send(across, [play('drum', 1, 10, { pass: 2, then: inDrums })]), 1).changed).toEqual(['drum', 'kit'])
  })
  test('something that comes back after it was deleted waits for its sliders, and does not get its old ones', () => {
    const wasOff = send(heard, [mixer('guitar', { on: false }), mixer('drums', { on: false }), sources([click_, reverb, delay], []), sources()])
    expect(loop(wasOff, 1).changed).toEqual([])
    expect(loop(send(wasOff, [mixer('drums')]), 1).changed).toEqual(['drums'])
    expect(loop(send(wasOff, [mixer('guitar'), mixer('drums'), mixer('drum')]), 1).changed).toEqual(['guitar', 'drum', 'drums'])
    const wasQuiet = send(heard, [mixer('guitar', { faderDb: -10 }), sources([click_, drum, reverb, delay]), sources(), play('guitar', 1, 10)])
    expect(level(loop(wasQuiet, 1), 'guitar')).toBe('silent')
    expect(level(loop(send(wasQuiet, [mixer('guitar')]), 1), 'guitar')).toBe(-20)
    // Sliders that come just ahead of the list count.
    const ahead = send(set, [...click(1), mixer('synth', { faderDb: -10 }), sources([click_, listed('synth')], []), play('synth', 1, 10)])
    expect(level(loop(ahead, 1), 'synth')).toBe(-30)
  })
  test('a comma in the name of a group does not hide a move', () => {
    const nested = (...groups: readonly string[]) => sources([click_, listed('drum', { groups })], groups.map((id) => ({ ...drums, id })))
    const inOne = send(set, [nested('a,b'), mixer('a,b'), ...click(1), play('drum', 1, 10, { then: [{}, { group: 'a,b' }] })])
    expect(loop(inOne, 1).changed).toEqual(['a,b'])
    const inTwo = send(inOne, [nested('a', 'b'), mixer('a'), mixer('b')])
    expect(loop(inTwo, 1).changed).toEqual(['drum', 'a', 'b'])
    expect(loop(send(inTwo, [play('drum', 1, 10, { then: [{}, { group: 'a,b' }] })]), 1).changed).toEqual(['drum', 'a', 'b'])
  })
  test('a new name, color or order is not an edit', () => {
    const renamed = send(heard, [sources([reverb, delay, drum, { ...guitar, label: 'Gtr', color: 5 }, click_], [{ ...drums, label: 'Kit' }])])
    expect(loop(renamed, 1, 2).changed).toEqual([])
    expect(differences(lit(loop(renamed, 1, 2)), lit(loop(heard, 1, 2)))).toEqual([])
  })
  test.each([{ tempo: 121 }, { beatsPerBar: 3 }])('a new tempo or time signature is an edit to everything in every bar: $tempo $beatsPerBar', (change) => {
    const all = ['click', 'guitar', 'drum', 'reverb', 'delay', 'drums']
    const other = send(heard, [song(change)])
    expect(look(other).changed).toEqual(all)
    expect(look(send(heard, [song({ end: 12 })])).changed).toEqual([])
    const replayed = send(heard, [song({ tempo: 121 }), ...everything(1)])
    expect([loop(replayed, 1).changed, loop(replayed, 2).changed]).toEqual([[], all])
    const halfway = send(heard, [play('guitar', 1, 50, { to: 2, pass: 2 }), song({ tempo: 121 }), play('guitar', 1, 50, { from: 2, pass: 2 })])
    expect(loop(halfway, 1).changed).toEqual(all)
  })
  test('something deleted is gone, and does not come back by itself', () => {
    const deleted = send(heard, [sources([click_, guitar, reverb, delay], [])])
    expect(level(loop(deleted, 1), 'drum')).toBe('silent')
    expect(loop(deleted, 1).changed).toEqual([])
    const again = send(deleted, [sources(), mixer('drum'), mixer('drums')])
    expect(level(loop(again, 1), 'drum')).toBe('silent')
    expect(loop(again, 1).changed).toEqual(['drum', 'drums'])
    const halfway = send(heard, [
      play('drum', 1, 5, { to: 2, pass: 2, then: inDrums }), sources([click_, guitar, reverb, delay], []), sources(), mixer('drum'), mixer('drums'),
      play('drum', 1, 5, { from: 2, pass: 2, then: inDrums }),
    ])
    expect(level(loop(halfway, 1), 'drum')).toBe('silent')
  })
  test('something that comes back after it was deleted counts its edits from the start', () => {
    const back = send(heard, [edited('guitar', 5), edited('drums', 5), sources([click_, drum, reverb, delay].map((source) => ({ ...source, groups: [] })), []), sources(), mixer('guitar'), mixer('drums')])
    const again = [playback(true), play('guitar', 1, 100, { pass: 2 }), play('drum', 1, 10, { pass: 2, then: inDrums }), playDrums(1, { pass: 2 })]
    expect(loop(send(back, again), 1).changed).toEqual([])
    expect(level(loop(send(back, [play('guitar', 1, 100, { pass: 2 })]), 1), 'guitar')).toBe(-10)
    // Something that was there all along keeps its number.
    expect(loop(send(heard, [edited('guitar', 5), sources(), play('guitar', 1, 100, { pass: 2 })]), 1).changed).toEqual(['guitar'])
  })
})

describe('the reverb line', () => {
  const heard = send(set, everything(1, 2))
  const behind = (messages: readonly unknown[], bar = 1) => loop(send(heard, messages), bar).reverbBehind
  /** Everything in bar 1 again, after a stop. */
  const again = [playback(false), playback(true), ...everything(1).map((message) => ({ ...message, pass: 2 })), playback(false)]
  const without = (id: string) => sources([click_, guitar, drum, reverb, delay].filter((source) => source.id !== id))
  test.each([
    { name: 'nothing changed', messages: [], want: false },
    { name: 'a pan moves', messages: [mixer('guitar', { pan: 35 })], want: true },
    { name: 'a fader moves', messages: [mixer('guitar', { faderDb: -1 })], want: true },
    { name: 'a track is turned off', messages: [mixer('guitar', { on: false })], want: true },
    { name: 'a pan moves on a track that is off either way', messages: [mixer('guitar', { on: false }), ...again, mixer('guitar', { on: false, pan: 9 })], want: false },
    { name: 'the same values again', messages: [mixer('guitar')], want: false },
    { name: 'a track that feeds no return', messages: [mixer('click', { pan: 35 })], want: false },
    { name: 'a group with a track that feeds one', messages: [mixer('drums', { pan: 35 })], want: true },
    { name: 'a send', messages: [sendChanged('guitar', 'reverb')], want: true },
    { name: 'a return that feeds another return', messages: [mixer('reverb', { pan: 35 })], want: true },
    { name: 'a return that feeds nothing', messages: [mixer('delay', { pan: 35 })], want: false },
    { name: 'a track is deleted', messages: [without('guitar')], want: true },
    { name: 'a track that is off is deleted', messages: [mixer('guitar', { on: false }), ...again, without('guitar')], want: false },
    { name: 'an edit, which a replay of the track already covers', messages: [edited('guitar', 1)], want: false },
    { name: 'a pan moved by its automation', messages: [mixer('guitar', { panAutomation: 'active' }), ...again, mixer('guitar', { panAutomation: 'active', pan: 5 })], want: false },
    { name: 'a fader moved by its automation', messages: [mixer('guitar', { faderAutomation: 'active' }), ...again, mixer('guitar', { faderAutomation: 'active', faderDb: -5 })], want: false },
    { name: 'a pan taken over from its automation', messages: [mixer('guitar', { panAutomation: 'active' }), ...again, mixer('guitar', { panAutomation: 'overridden' })], want: true },
    { name: 'a pan by hand, on a track with an automated fader', messages: [mixer('guitar', { faderAutomation: 'active' }), ...again, mixer('guitar', { faderAutomation: 'active', pan: 5 })], want: true },
    { name: 'a send moved by its automation', messages: [sendChanged('guitar', 'reverb', 'active'), ...again, sendChanged('guitar', 'reverb', 'active')], want: false },
    { name: 'a send that its automation moves while the song plays', messages: [playback(true), ...everything(1).flatMap((message) => [sendChanged('guitar', 'reverb', 'active'), { ...message, pass: 2 }])], want: false },
    { name: 'the send of a group moved by its automation', messages: [sendChanged('drums', 'reverb', 'active'), ...again, sendChanged('drums', 'reverb', 'active')], want: false },
    { name: 'the send of a return moved by its automation', messages: [sendChanged('reverb', 'delay', 'active'), ...again, sendChanged('reverb', 'delay', 'active')], want: false },
    { name: 'a send taken over from its automation', messages: [sendChanged('guitar', 'reverb', 'active'), ...again, sendChanged('guitar', 'reverb', 'overridden')], want: true },
    { name: 'a send by hand, while automation moves the send of another track', messages: [sendChanged('guitar', 'reverb', 'active'), ...again, sendChanged('drum', 'reverb')], want: true },
    { name: 'the automation of a send turned back on', messages: [sendChanged('guitar', 'reverb', 'overridden'), ...again, sendChanged('guitar', 'reverb', 'active')], want: true },
    { name: 'the automation of a send turned back on, and then a replay', messages: [sendChanged('guitar', 'reverb', 'overridden'), sendChanged('guitar', 'reverb', 'active'), ...again, sendChanged('guitar', 'reverb', 'active')], want: false },
    { name: 'a send whose automation was deleted while it was held, and drawn again', messages: [sendChanged('guitar', 'reverb', 'overridden'), sendChanged('guitar', 'reverb'), ...again, sendChanged('guitar', 'reverb', 'active')], want: false },
    { name: 'a send that was held when its track was deleted', messages: [sendChanged('guitar', 'reverb', 'overridden'), without('guitar'), sources(), mixer('guitar'), ...again, sendChanged('guitar', 'reverb', 'active')], want: false },
    { name: 'a send that was held when its return was deleted', messages: [sendChanged('guitar', 'reverb', 'overridden'), sources([click_, listed('guitar'), listed('drum', { groups: ['drums'] }), delay]), sources(), mixer('reverb'), ...again, sendChanged('guitar', 'reverb', 'active')], want: false },
    { name: 'a held send, with a new list in between', messages: [sendChanged('guitar', 'reverb', 'overridden'), ...again, sources(), sendChanged('guitar', 'reverb', 'active')], want: true },
    { name: 'the held send of a group, with a new list in between', messages: [sendChanged('drums', 'reverb', 'overridden'), ...again, sources(), sendChanged('drums', 'reverb', 'active')], want: true },
    { name: 'a track is deleted where its automation has it off', messages: [mixer('guitar', { onAutomation: 'active' }), ...again, mixer('guitar', { onAutomation: 'active', on: false }), without('guitar')], want: true },
    { name: 'a track turned off by its automation', messages: [mixer('guitar', { onAutomation: 'active' }), ...again, mixer('guitar', { onAutomation: 'active', on: false })], want: false },
    { name: 'a pan by hand, on a track with an automated on/off switch', messages: [mixer('guitar', { onAutomation: 'active' }), ...again, mixer('guitar', { onAutomation: 'active', pan: 5 })], want: true },
    { name: 'a track turned off by hand, against its automation', messages: [mixer('guitar', { onAutomation: 'active' }), ...again, mixer('guitar', { onAutomation: 'overridden', on: false })], want: true },
    { name: 'the automation of an on/off switch turned back on', messages: [mixer('guitar', { onAutomation: 'overridden' }), ...again, mixer('guitar', { onAutomation: 'active' })], want: true },
    { name: 'the automation of a pan turned back on', messages: [mixer('guitar', { panAutomation: 'overridden' }), ...again, mixer('guitar', { panAutomation: 'active' })], want: true },
    { name: 'the automation of a fader turned back on', messages: [mixer('guitar', { faderAutomation: 'overridden' }), ...again, mixer('guitar', { faderAutomation: 'active' })], want: true },
    { name: 'a track leaves a group', messages: [sources([click_, guitar, { ...drum, groups: [] }, reverb, delay])], want: true },
    { name: 'a track leaves the group whose send it used', messages: [sources([click_, guitar, listed('drum'), reverb, delay])], want: true },
    { name: 'a track joins a group with a send', messages: [sources([{ ...click_, groups: ['drums'], feeds: ['reverb'] }, guitar, drum, reverb, delay])], want: true },
    { name: 'a track that is off leaves a group', messages: [mixer('drum', { on: false }), ...again, sources([click_, guitar, listed('drum'), reverb, delay])], want: false },
    { name: 'a track leaves a group with a send, and is turned off', messages: [sources([click_, guitar, listed('drum'), reverb, delay]), mixer('drum', { on: false })], want: true },
    { name: 'a send goes away', messages: [sources([click_, listed('guitar'), drum, reverb, delay])], want: true },
    { name: 'a new list with nothing new', messages: [sources()], want: false },
    { name: 'something nobody has listed', messages: [mixer('ghost'), mixer('ghost', { pan: 5 })], want: false },
  ])('$name: $want', ({ messages, want }) => {
    expect(behind(messages)).toBe(want)
  })

  test.each([
    { name: 'the reverb', change: sendChanged('guitar', 'reverb'), want: [true, true] },
    { name: 'only the delay', change: sendChanged('guitar', 'delay'), want: [false, true] },
    { name: 'only the delay, by a pan', change: mixer('reverb', { pan: 5 }), want: [false, true] },
  ])('is about the returns that hear the change: $name', ({ change, want }) => {
    // Only the reverb was heard in bar 1, and only the delay in bar 2.
    const model = send(set, [play('reverb', 1, 10), play('delay', 2, 10), change])
    expect([loop(model, 1).reverbBehind, loop(model, 2).reverbBehind]).toEqual(want)
  })

  const moved = mixer('guitar', { pan: 35 })
  const bothReturns = (part: Part = {}) => [play('reverb', 1, 10, { pass: 2, ...part }), play('delay', 1, 10, { pass: 2, ...part })]
  test('goes away once every return in the section has been replayed', () => {
    expect(behind([moved, playback(true), ...bothReturns()])).toBe(false)
    expect(behind([moved, playback(true), ...bothReturns()], 2)).toBe(true)
    // The delay is fed by the reverb, so it is behind too.
    expect(behind([moved, playback(true), play('reverb', 1, 10, { pass: 2 })])).toBe(true)
  })
  test('stays if the move came while the bar was playing', () => {
    const late = { beganBeforeChange: true }
    expect(behind([playback(true), moved, ...bothReturns(late)])).toBe(true)
    expect(behind([playback(true), ...bothReturns({ to: 2 }), moved, ...bothReturns({ ...late, from: 2 })])).toBe(true)
    expect(behind([playback(true), moved, playback(true), ...bothReturns(late)])).toBe(true)
    // Two pieces can have begun before it, and come in after it.
    expect(behind([playback(true), moved, play('reverb', 2, 10, { ...late, pass: 2 }), play('delay', 2, 10, { ...late, pass: 2 }), ...bothReturns(late)])).toBe(true)
    // The next time around it is right.
    expect(behind([playback(true), moved, ...bothReturns(late), ...bothReturns({ pass: 3 })])).toBe(false)
    expect(behind([playback(true), moved, playback(false), playback(true), ...bothReturns()])).toBe(false)
  })
  test('a track that is deleted also counts for the returns after its own', () => {
    // Only the delay is on, and the guitar reaches it through the reverb.
    const onlyDelay = [mixer('reverb', { on: false }), ...again]
    expect(behind(onlyDelay)).toBe(false)
    expect(behind([...onlyDelay, without('guitar')])).toBe(true)
  })
  test('a return that is gone does not make the others look behind', () => {
    // The guitar loses its send to the delay, but the reverb still hears it as before.
    const both = send(set, [sources([click_, { ...guitar, feeds: ['reverb', 'delay'] }, { ...reverb, feeds: [] }, delay], []), playback(true), ...click(1), play('reverb', 1, 10)])
    expect(loop(send(both, [sources([click_, guitar, { ...reverb, feeds: [] }], [])]), 1).reverbBehind).toBe(false)
  })
  test('comes on when something new was heard while the return was off', () => {
    const off = [mixer('reverb', { on: false }), mixer('delay', { on: false })]
    const on = [playback(false), mixer('delay')]
    const heardOnly = (messages: readonly unknown[], bar = 1) => loop(send(send(set, everything(1, 2)), messages), bar).reverbBehind
    const replay = (bar = 1, pass = 2) => play('guitar', bar, 10, { pass, edit: 1 })
    // Turning the reverb back on already counts for the delay, so look at the delay alone, which the guitar reaches through the reverb.
    const edit = edited('guitar', 1)
    const delayOff = mixer('delay', { on: false })
    expect(heardOnly([edit, delayOff, replay(), ...on])).toBe(true)
    expect(heardOnly([edit, delayOff, replay(), ...on], 2)).toBe(false)
    // A repeat of the same sound is nothing new.
    expect(heardOnly([delayOff, play('guitar', 1, 10, { pass: 2 }), ...on])).toBe(false)
    expect(heardOnly([edit, delayOff, replay(), replay(1, 3), ...on])).toBe(true)
    // The returns were heard again since.
    expect(heardOnly([edit, delayOff, replay(), ...on, play('reverb', 1, 10, { pass: 3 }), play('delay', 1, 10, { pass: 3 })])).toBe(false)
    // A new track, heard while the only return it feeds was off.
    const synth = [sources([click_, guitar, drum, listed('synth', { feeds: ['reverb'] }), reverb, delay]), mixer('synth'), play('synth', 1, 10, { pass: 2 })]
    expect(heardOnly([...off, ...synth, mixer('reverb')])).toBe(true)
    expect(heardOnly([...off, ...synth, mixer('reverb')], 2)).toBe(false)
  })
  test('a solo does not make it go away', () => {
    const soloed = [play('reverb', 2, 10, { pass: 2, soloed: ['guitar'] }), play('delay', 2, 10, { pass: 2, soloed: ['guitar'] })]
    expect(behind([playback(true), moved, ...soloed])).toBe(true)
    expect(behind([playback(true), moved, ...soloed, ...bothReturns({ pass: 3 })])).toBe(false)
  })
  test('is only about returns that are in the picture', () => {
    expect(behind([moved, mixer('reverb', { on: false }), mixer('delay', { on: false })])).toBe(false)
    expect(behind([moved], 3)).toBe(false)
    const split = [click_, guitar, drum, { ...reverb, drawable: 'split pan' }, { ...delay, drawable: 'split pan' }]
    expect(behind([moved, sources(split)])).toBe(false)
  })
})

describe('the "played" line', () => {
  test('goes by the oldest bar in the section', () => {
    const heard = send(set, [clock(200), ...click(1), clock(300), ...click(2), play('guitar', 2, 10), clock(400)])
    expect([loop(heard, 1).oldest, loop(heard, 2).oldest, loop(heard, 1, 2).oldest, loop(heard, 3).oldest]).toEqual([200, 300, 200, 'nothing heard yet'])
    const replayed = send(heard, [play('click', 1, 1000, { pass: 2 })])
    expect(loop(replayed, 1, 2).oldest).toBe(300)
    // An edit does not make it any newer.
    expect(loop(send(heard, [clock(500), edited('click', 1)]), 1).oldest).toBe(200)
  })
  test('ignores what is not in the picture, unless everything is off', () => {
    const heard = send(set, [clock(200), ...click(1), clock(300), play('guitar', 1, 10), mixer('click', { on: false })])
    expect(loop(heard, 1).oldest).toBe(300)
    expect(loop(send(heard, [mixer('guitar', { on: false })]), 1).oldest).toBe(200)
    expect(loop(send(heard, [sources([{ ...click_, drawable: 'split pan' }, guitar, reverb, delay], [])]), 1).oldest).toBe(300)
  })
})

describe('sections', () => {
  const shown = (messages: readonly unknown[]) => look(send(start(), messages)).choices
  test('Whole song is chosen until Loop is, and both are always offered', () => {
    const model = send(set, [{ kind: 'loop brace', from: 4, to: 12 }])
    const wholeSong = { section: { kind: 'whole song' }, label: 'Whole song', from: 1, to: 4 }
    const brace = { section: { kind: 'loop' }, label: 'Loop', from: 2, to: 3 }
    expect(look(model).choices).toEqual({ chosen: wholeSong, wholeSong, loop: brace })
    expect(loop(model, 2, 3).choices).toEqual({ chosen: brace, wholeSong, loop: brace })
    expect(loop(model, 2, 3).shows).toEqual({ kind: 'loudest bar', of: brace, barsHeard: 0, barsTotal: 2 })
  })
  test('one bar each before Live has said anything', () => {
    expect(shown([])).toMatchObject({ wholeSong: { from: 1, to: 1 }, loop: { from: 1, to: 1 } })
    expect(shown([{ kind: 'loop brace', from: 4, to: 12 }])).toMatchObject({ loop: { from: 1, to: 1 } })
  })
  test.each([[0, 1], [1.9, 1], [16, 4], [17.9, 4], [18, 5]])('a song of %d beats ends at bar %d', (end, to) => {
    expect(shown([song({ end })]).wholeSong).toMatchObject({ from: 1, to })
  })
  test.each([
    { brace: [0, 4], bars: [1, 1] },
    { brace: [1.9, 9.9], bars: [1, 2] },
    { brace: [2, 10], bars: [2, 3] },
    // Too short to reach from one bar line to the next: the bar its middle is in.
    { brace: [5, 5.5], bars: [2, 2] },
    { brace: [6.5, 7.5], bars: [2, 2] },
    { brace: [7, 9], bars: [3, 3] },
    { brace: [0, 0.1], bars: [1, 1] },
  ])('a loop from beat $brace covers bars $bars', ({ brace: [from, to], bars: [first, last] }) => {
    expect(shown([song(), { kind: 'loop brace', from, to }]).loop).toMatchObject({ from: first, to: last })
  })
  test('Loop follows the brace', () => {
    const model = choose(send(set, [...click(1), play('click', 2, 100), { kind: 'loop brace', from: 0, to: 4 }]), { kind: 'loop' })
    expect(level(look(model), 'click')).toBe(0)
    const second = send(model, [{ kind: 'loop brace', from: 4, to: 8 }])
    expect(level(look(second), 'click')).toBe(-10)
    expect(level(look(choose(second, { kind: 'whole song' })), 'click')).toBe(0)
  })
  test('bars after the end of the song no longer set zero dB', () => {
    // Bar 4 is loud. Then its clips are deleted, so the song ends after bar 2. The guitar is only in bar 1, so it tells where zero dB is.
    const long = send(set, [play('click', 1, 10), play('click', 2, 10), play('click', 4, 1000), play('guitar', 1, 10)])
    const levels = (shown: Picture) => [level(shown, 'click'), level(shown, 'guitar')]
    expect(levels(look(send(long, [song({ end: 12 }), song()])))).toEqual([0, -20])
    const short = send(long, [edited('click', 1, [4]), song({ end: 8 })])
    expect(levels(look(short))).toEqual([0, 0])
    expect(look(short).changed).not.toContain('click')
    // Not for the slider that moved last either.
    expect(levels(look(send(short, [mixer('click')])))).toEqual([0, 0])
    // A loop past the end still shows what is there.
    expect(level(loop(short, 4), 'click')).toBe(0)
    expect(levels(loop(short, 1, 4))).toEqual([0, -20])
    // The last bar of the song itself does count, also while the Loop is elsewhere.
    expect(level(loop(send(long, [play('click', 2, 100), edited('click', 1, [4]), song({ end: 8 })]), 1), 'click')).toBe(-10)
    // A new time signature can leave bars past the end too: 16 beats are two bars of 8.
    expect(levels(look(send(long, [song({ beatsPerBar: 8 })])))).toEqual([0, 0])
  })
  test('counts the bars that anything was heard in', () => {
    const heard = send(set, [...click(1, 2), play('guitar', 2, 10), play('guitar', 4, 10)])
    expect(look(heard).shows).toMatchObject({ kind: 'loudest bar', barsHeard: 3, barsTotal: 4 })
    expect(loop(heard, 3, 4).shows).toMatchObject({ barsHeard: 1, barsTotal: 2 })
    const split = send(heard, [sources([click_, { ...guitar, drawable: 'split pan' }, reverb, delay], [])])
    expect(look(split).shows).toMatchObject({ barsHeard: 2 })
  })
})

test('the biggest numbers that core accepts do not make it fail', () => {
  const guitarAt = (part: Part) => play('guitar', 1, 1e30, { then: [{ faderDb: 6 }], ...part })
  const loud = send(set, [mixer('guitar', { faderDb: 6 }), clock(2000), guitarAt({ to: 2 }), guitarAt({ from: 2 })])
  expect(level(look(loud), 'guitar')).toBe(0)
  const long = look(send(loud, [song({ end: 1e9, beatsPerBar: 0.01 }), { kind: 'loop brace', from: 0, to: 1e9 }]))
  expect([long.choices.wholeSong.to, long.choices.loop.to]).toEqual([1e11, 1e11])
  expect(() => send(set, [song({ beatsPerBar: 1000 }), { ...play('guitar', 1e9, 1), from: 0, to: 1e9 }])).not.toThrow()
})

describe('core does no more work than it has to', () => {
  /** A message, and how many times its sound has been read. */
  function counted(raw: unknown) {
    const message = parse(raw)
    if (!('kind' in message) || message.kind !== 'measured') throw new Error(JSON.stringify(message))
    const { sound } = message
    let reads = 0
    return { reads: () => reads, message: { ...message, sound: { stage: sound.stage, at: (...spot: Parameters<typeof sound.at>) => { reads++; return sound.at(...spot) } } } }
  }
  const receiveAll = (model: Model, sounds: readonly ReturnType<typeof counted>[]) => sounds.reduce((model, { message }) => receive(model, message), model)
  /** How many sounds have to be read again to look at this. */
  const readsFor = (sounds: readonly ReturnType<typeof counted>[], model: Model, ask = (shown: Picture) => { shown.at(place(50), row(0)) }) => {
    const before = sounds.map(({ reads }) => reads())
    // Looking on its own reads nothing. Asking what is at a spot does.
    ask(look(model))
    return sounds.filter(({ reads }, i) => reads() !== before[i]).length
  }
  test('stretches with the same sliders are kept as one', () => {
    // The guitar's fader moved once, so the first three become one sound, and the last stands alone.
    const stretches = [0, 0, 0, -3].map((faderDb, i) => counted(play('guitar', 1, 10, { from: i, to: i + 1, then: [{ faderDb }] })))
    const model = stretches.reduce((model, { message }) => receive(model, message), set)
    expect(readsFor(stretches, model)).toBe(1)
    expect(level(look(send(model, click(1))), 'guitar')).toBeCloseTo(10 * Math.log10(0.04), 2)
  })
  test('once a slider moves, everything else is added up one more time, and then only its own sound is', () => {
    const sounds = [1, 2].flatMap((bar) => [play('guitar', bar, 10), play('reverb', bar, 10), play('delay', bar, 10)]).map(counted)
    const heard = receiveAll(set, sounds)
    const first = send(heard, [mixer('guitar', { faderDb: -1 })])
    expect(readsFor(sounds, first)).toBe(6)
    const second = send(first, [mixer('guitar', { faderDb: -1.5 })])
    expect(readsFor(sounds, second)).toBe(6)
    const same = [mixer('guitar', { faderDb: -2 }), clock(300), play('guitar', 3, 10, { to: 2 }), mixer('guitar', { faderDb: -3 })]
    expect(readsFor(sounds, send(second, same))).toBe(2)
  })
  test('of many sounds, only the few that are added up with the one that moves are needed again', () => {
    const ids = Array.from({ length: 36 }, (_, i) => `track ${i}`)
    const sounds = ids.map((id) => counted(measuredMessage(id, 1, { dots: [{ row: 30, step: 16, energy: 1 }] })))
    const heard = receiveAll(send(set, [sources(ids.map((id) => listed(id))), ...ids.map((id) => mixer(id))]), sounds)
    expect(readsFor(sounds, heard)).toBe(36)
    expect(readsFor(sounds, send(heard, [mixer('track 5', { faderDb: -1 })]))).toBe(12)
  })
  const askAll = (shown: Picture) => {
    shown.at(place(50), row(0))
    for (const sound of shown.sounds) {
      sound.at(place(50), row(0))
      const track = shown.track(sound.id)
      if (track !== 'not heard') track.outline.at(place(50), row(0))
    }
  }
  test('looking again reads nothing, whatever is asked', () => {
    const sounds = [1, 2].flatMap((bar) => [play('guitar', bar, 10), play('reverb', bar, 10), play('delay', bar, 10)]).map(counted)
    const heard = receiveAll(set, sounds)
    expect(readsFor(sounds, heard, askAll)).toBe(6)
    expect(readsFor(sounds, send(heard, [clock(300)]), askAll)).toBe(0)
  })
  test('going from the mix to a solo and back reads nothing again, in whatever order the solo was pressed', () => {
    const soloed = ['guitar', 'synth']
    const mix = ['guitar', 'synth'].map((id) => counted(measuredMessage(id, 1, { dots: [{ row: 30, step: 16, energy: 1 }] })))
    const inSolo = ['guitar', 'synth'].map((id) => counted({ ...measuredMessage(id, 1, { dots: [{ row: 30, step: 16, energy: 1 }] }), pass: 2, soloed }))
    const all = [...mix, ...inSolo]
    let model = receiveAll(send(set, [sources([listed('guitar'), listed('synth')]), mixer('synth')]), mix)
    readsFor(all, model)
    model = receiveAll(send(model, [soloing(...soloed)]), inSolo)
    expect(readsFor(inSolo, model)).toBe(2)
    for (const now of [[], soloed, [], ['synth', 'guitar'], []]) {
      model = send(model, [soloing(...now)])
      expect(readsFor(all, model)).toBe(0)
    }
  })
  test('a slider that its automation moves needs nothing added up again, because every bar has its own', () => {
    const knobs = { panAutomation: 'active', faderAutomation: 'active' } as const
    const heard = [play('guitar', 1, 10, { then: [{ pan: 20, faderDb: -10 }] }), play('delay', 1, 10)].map(counted)
    const model = send(heard.reduce((model, { message }) => receive(model, message), set), [...click(1), mixer('guitar', knobs)])
    expect(readsFor(heard, model)).toBe(2)
    const moved = send(model, [mixer('guitar', { ...knobs, pan: -20 }), mixer('guitar', { ...knobs, pan: -20, faderDb: -3 })])
    expect(readsFor(heard, moved)).toBe(0)
    expect(dryAt(lit(look(moved)), 30, 70)).toBeCloseTo(-30, 5)
  })
})

describe('what core remembers is not used for too long', () => {
  /** The picture after each message, with a look at it after every one. */
  const looks = (model: Model, messages: readonly unknown[]) => messages.map((message) => { model = send(model, [message]); return lit(look(model)) })
  test('zero dB when the effects of a group become known', () => {
    // The drum is the loudest there is. The group is heard after it, and makes it ten times as loud.
    const seen = looks(send(set, click(1)), [play('drum', 1, 10_000, { then: inDrums }), playDrums(1, {}, 100_000)])
    expect(seen.map((spots) => [spots.get('row 50, place 50'), spots.get('row 20, place 50')].map((db) => Math.round(db ?? NaN)))).toEqual([[-10, 0], [-20, 0]])
  })
  test('zero dB of each bar when the effects in only one of them change', () => {
    const heard = send(set, [...click(1, 2), ...[1, 2].flatMap((bar) => [play('drum', bar, 10_000, { then: inDrums }), playDrums(bar, {}, 10_000)])])
    const [first, louder] = looks(heard, [clock(300), playDrums(2, { pass: 2 }, 1)]).map((spots) => Math.round(spots.get('row 50, place 50') ?? NaN))
    expect([first, louder]).toEqual([-10, -10])
    const [, again] = looks(heard, [play('drum', 2, 10_000, { pass: 2, then: inDrums }), playDrums(2, { pass: 2 }, 100_000)]).map((spots) => Math.round(spots.get('row 50, place 50') ?? NaN))
    expect(again).toBe(-20)
  })
  test('the automated slider of a group that the track was not in yet when it was heard', () => {
    // Nothing is saved for that group, so it is used as it is now. The track was in another group for only some of it.
    const knobs = (faderDb: number, pan: number) => mixer('drums', { faderDb, pan, faderAutomation: 'active', panAutomation: 'active' })
    const inBoth = [{}, { group: 'drums' }, { group: 'band' }]
    const drumIn = (...groups: string[]) => sources([click_, listed('drum', { groups })], [drums, { ...drums, id: 'band' }])
    for (const heardIn of [[['band'], ['band']], [['drums', 'band'], ['band']], [['band'], ['drums', 'band']]]) {
      const then = (groups: readonly string[]) => inBoth.filter(({ group }) => group === undefined || groups.includes(group))
      const heard = heardIn.flatMap((groups, i) => [drumIn(...groups), play('drum', i + 1, 10, { then: then(groups) })])
      const seen = looks(send(set, [...click(1, 2), drumIn('band'), mixer('band'), ...heard, drumIn('drums', 'band')]), [knobs(-10, 30), knobs(-20, 30), knobs(-20, 0)])
      const written = (spots: Map<string, number>) => [...spots].filter(([spot]) => spot.startsWith('row 20')).map(([spot, db]) => `${spot}: ${Math.round(db)}`).sort()
      const isSaved = heardIn.some((groups) => groups.includes('drums'))
      // A bar with the slider saved stays at C and -20, which is louder than the other bar when that is at C too.
      const at = (place: number, db: number) => written(nearby(new Map([...(isSaved ? [['row 20, place 50', -20] as const] : []), ...(isSaved && place === 50 ? [] : [[`row 20, place ${place}`, db] as const])])))
      expect(seen.map(written)).toEqual([at(80, -30), at(80, -40), at(50, -40)])
    }
  })
})

test('zero dB counts every stretch of a bar, also where its automated pan was only for a moment', () => {
  const knobs = { panAutomation: 'active' } as const
  const swept = [play('guitar', 1, 10_000, { to: 1, then: [{ pan: -50 }] }), play('guitar', 1, 10, { from: 1, then: [{ pan: 50 }] })]
  expect(lit(look(send(set, [mixer('guitar', knobs), ...click(1), ...swept]))).get('row 30, place 0')).toBeCloseTo(0, 9)
})

test('a bar after the end of the song sets zero dB only if the section shows it', () => {
  const long = send(set, [song({ end: 40 }), ...click(1, 7), play('guitar', 6, 100_000), song({ end: 16 })])
  expect([loop(long, 7), loop(long, 6, 7)].map((shown) => level(shown, 'click'))).toEqual([0, -20])
})
