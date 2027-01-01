// While something is soloed, the picture shows only what is soloed: WALKTHROUGHS.md 12, INVARIANTS.md rule 16.
// Every answer is worked out from the energies that are sent. The click of the full mix is 1000, and that is 0 dB.
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { look, place, row, type Model, type Picture } from '../src/core'
import { click_, clock, delay, drum, drums, edited, everything, guitar, inDrums, mixer, named, play, playback, playDrums, playSound, reverb, rowOf, sendChanged, set, soloing, song, sources, type Part } from './messages'
import { atRest, differences, dryAt, listed, lit, loop, looping, measuredMessage, nearby, send, type Dot, type Knobs } from './song'

/** What is lit, by row, for a picture in which everything sits at C. Anything that is lit for another reason fails here. */
const byRow = (shown: Pick<Picture, 'at'>) => {
  const spots = lit(shown)
  const atC = new Map([...spots].filter(([spot]) => spot.endsWith('place 50')))
  expect(differences(spots, nearby(atC))).toEqual([])
  return Object.fromEntries([...atC].map(([spot, db]) => [spot.replace('row ', '').replace(', place 50', ''), Math.round(db * 100) / 100 + 0]))
}
const { guitar: guitarRow, reverb: reverbRow, delay: delayRow, drum: drumRow, click: clickRow, synth: hatRow } = rowOf

/** The full mix was heard in bars 1 and 2: everything at 10, which is -20 dB, and the click at 0 dB. */
const heard = send(set, [playback(true), ...everything(1, 2), playback(false)])
const fullMix = { [clickRow]: 0, [guitarRow]: -20, [drumRow]: -20, [reverbRow]: -20, [delayRow]: -20 }
/** One bar of a solo. The tool hears each track before Live silences it, so all of them are sent. The returns play only what is soloed. */
const solo = (bar: number, who: readonly string[], { reverb = 1, delay = 0.1, group = 10, ...part }: Part & { readonly reverb?: number; readonly delay?: number; readonly group?: number } = {}) => {
  const all = { pass: 2, soloed: who, ...part }
  return [
    play('click', bar, 1000, all), play('guitar', bar, 10, all), play('drum', bar, 10, { ...all, then: inDrums }), playDrums(bar, all, group),
    play('reverb', bar, reverb, all), play('delay', bar, delay, all),
  ]
}
const guitarAlone = { [guitarRow]: -20, [reverbRow]: -30, [delayRow]: -40 }
const seen = (model: Model) => byRow(loop(model, 1))

test('walkthrough 12: soloing a track, playing a bar, and going back', () => {
  const during = send(heard, [soloing('guitar'), playback(true), ...solo(1, ['guitar'])])
  expect(look(during).shows).toEqual({ kind: 'right now' })
  expect(byRow(look(during))).toEqual(guitarAlone)
  const stopped = send(during, [playback(false)])
  expect(look(stopped).shows).toMatchObject({ kind: 'loudest bar', barsHeard: 1 })
  expect(seen(stopped)).toEqual(guitarAlone)
  expect(look(stopped).sounds.map(({ id }) => id)).toEqual(['guitar', 'reverb', 'delay'])
  expect(look(stopped).soloed).toEqual(['guitar'])
  const back = look(looping(send(stopped, [soloing()]), 1))
  expect(byRow(back)).toEqual(fullMix)
  const before = loop(heard, 1)
  expect([back.changed, back.reverbBehind, back.oldest, back.soloed]).toEqual([before.changed, before.reverbBehind, before.oldest, []])
})

describe('before anything was played in the solo', () => {
  test('the picture says that nothing was heard, which is not silence', () => {
    const shown = loop(send(heard, [soloing('guitar')]), 1)
    expect(shown.at(place(50), row(guitarRow))).toEqual({ state: 'nothing heard yet' })
    expect(shown).toMatchObject({ oldest: 'nothing heard yet', changed: [], soloed: ['guitar'], shows: { barsHeard: 0 } })
  })
  test('and the full mix is back without playing', () => {
    expect(seen(send(heard, [soloing('guitar'), soloing()]))).toEqual(fullMix)
  })
  test('a solo in a set where the full mix was never heard', () => {
    // Nothing else was heard, so its own loudest spot is 0 dB.
    const model = send(set, [soloing('guitar'), playback(true), ...solo(1, ['guitar']), playback(false)])
    expect(seen(model)).toEqual({ [guitarRow]: 0, [reverbRow]: -10, [delayRow]: -20 })
    expect(loop(send(model, [soloing()]), 1).oldest).toBe('nothing heard yet')
  })
})

describe('what counts as soloed', () => {
  /** Two tracks in a group, one of them also in a group inside it, and a second return that only the drum feeds. */
  const hat = listed('synth', { groups: ['drums'], feeds: ['delay'] })
  const band = send(heard, [
    sources([click_, guitar, drum, hat, { ...reverb, feeds: [] }, delay]), mixer('synth'),
    playback(true), ...everything(1), play('synth', 1, 20, { then: inDrums }), playback(false),
  ])
  const played = (who: readonly string[], group: readonly Dot[], returns: { readonly reverb: number; readonly delay: number }) => {
    const all = { pass: 5, soloed: who }
    return byRow(look(looping(send(band, [
      soloing(...who), playback(true), ...solo(1, who, { ...returns, pass: 5 }).filter((message) => message.kind !== 'group measured'),
      play('synth', 1, 20, { ...all, then: inDrums }), { ...playDrums(1, all), sound: playSound('drum', 1, group).sound }, playback(false),
    ]), 1)))
  }
  const at = (row: number, energy: number): Dot => ({ row, step: 16, energy })
  test('a group: every track in it', () => {
    // Its effects halve the drum and leave the hat, and add something at row 40.
    expect(played(['drums'], [at(drumRow, 5), at(hatRow, 20), at(40, 1)], { reverb: 1, delay: 2 }))
      .toEqual({ [drumRow]: -23.01, [hatRow]: -16.99, 40: -30, [reverbRow]: -30, [delayRow]: -26.99 })
  })
  test('one track in a group: as loud as the group plays it, whatever the effects did to the full mix', () => {
    // A compressor lets twice as much through now that the hat is not there.
    expect(played(['drum'], [at(drumRow, 20)], { reverb: 1, delay: 0 })).toEqual({ [drumRow]: -16.99, [reverbRow]: -30 })
  })
  test('two tracks, of which one is in the group', () => {
    expect(played(['guitar', 'synth'], [at(hatRow, 10)], { reverb: 1, delay: 1 })).toEqual({ [guitarRow]: -20, [hatRow]: -20, [reverbRow]: -30, [delayRow]: -30 })
  })
  test('a return: only what it plays, although the other return is still measured', () => {
    expect(played(['reverb'], [], { reverb: 10, delay: 10 })).toEqual({ [reverbRow]: -20 })
  })
  test('a return that feeds another one: only the soloed one, because Live then silences the other (LIVE_CHECKLIST.md, "What is heard in a solo", row 5)', () => {
    const model = send(heard, [soloing('reverb'), playback(true), ...solo(1, ['reverb'], { reverb: 10, delay: 1 }), playback(false)])
    expect(seen(model)).toEqual({ [reverbRow]: -20 })
    expect(look(model).sounds.map(({ id }) => id)).toEqual(['reverb'])
    // With a track soloed too, that track is heard through both.
    const withTrack = send(heard, [soloing('reverb', 'guitar'), playback(true), ...solo(1, ['reverb', 'guitar'], { reverb: 10, delay: 1 }), playback(false)])
    expect(seen(withTrack)).toEqual({ [guitarRow]: -20, [reverbRow]: -20, [delayRow]: -30 })
  })
})

describe('the scale', () => {
  test('stays that of the full mix, also when a bar of the mix is louder than anything in the solo', () => {
    const louder = send(heard, [playback(true), play('click', 2, 10_000, { pass: 2 }), playback(false), soloing('guitar'), playback(true), ...solo(1, ['guitar'], { pass: 3 }), playback(false)])
    expect(seen(louder)).toEqual({ [guitarRow]: -30, [reverbRow]: -40, [delayRow]: -50 })
  })
  test('goes by the solo if that is louder, so nothing passes 0 dB while stopped', () => {
    const model = send(heard, [soloing('guitar'), playback(true), ...solo(1, ['guitar'], { reverb: 10_000 }), playback(false)])
    expect(seen(model)).toEqual({ [guitarRow]: -30, [reverbRow]: 0, [delayRow]: -50 })
    expect(seen(send(model, [soloing()]))).toEqual(fullMix)
  })
  test('holds still while a fader moves', () => {
    const model = send(heard, [soloing('guitar'), playback(true), ...solo(1, ['guitar'], { reverb: 10_000 }), playback(false), clock(5000)])
    const moving = send(looping(model, 1), [mixer('reverb', { faderDb: -20 })])
    expect(byRow(look(moving))).toEqual({ [guitarRow]: -30, [reverbRow]: -20, [delayRow]: -50 })
    expect(byRow(look(send(moving, [clock(7000)])))).toEqual({ [guitarRow]: -20, [reverbRow]: -10, [delayRow]: -40 })
  })
})

describe('what is remembered of a solo', () => {
  const soloed = send(heard, [soloing('guitar'), playback(true), ...solo(1, ['guitar']), playback(false)])
  test('it is there again when the same thing is soloed again, in any order', () => {
    expect(seen(send(soloed, [soloing(), soloing('guitar')]))).toEqual(guitarAlone)
    const two = send(heard, [soloing('guitar', 'drum'), playback(true), ...solo(1, ['guitar', 'drum']), playback(false)])
    const both = { ...guitarAlone, [drumRow]: -20 }
    expect([seen(two), seen(send(two, [soloing('drum', 'guitar')]))]).toEqual([both, both])
  })
  test('it starts again when something else is soloed', () => {
    const other = send(soloed, [soloing('guitar', 'drum')])
    expect(loop(other, 1).oldest).toBe('nothing heard yet')
    expect(loop(send(other, [soloing('guitar')]), 1).oldest).toBe('nothing heard yet')
  })
  test('only whole bars, also when the solo starts or ends partway', () => {
    const [first, rest] = [{ to: 2 }, { from: 2 }]
    for (const messages of [
      [playback(true), ...everything(1).map((message) => ({ ...message, ...first, to: 2, pass: 2 })), soloing('guitar'), ...solo(1, ['guitar'], rest)],
      [soloing('guitar'), playback(true), ...solo(1, ['guitar'], first), soloing(), soloing('guitar')],
    ]) {
      const model = send(heard, [...messages, playback(false)])
      expect(loop(model, 1).oldest).toBe('nothing heard yet')
      expect(seen(send(model, [soloing()]))).toEqual(fullMix)
    }
  })
  test('a stretch that comes in after the solo has changed is not part of the new one', () => {
    const late = send(heard, [soloing('guitar'), soloing('drum'), playback(true), ...solo(1, ['guitar']), playback(false)])
    const fromMore = send(heard, [soloing('guitar', 'drum'), soloing('guitar'), playback(true), ...solo(1, ['guitar', 'drum']), playback(false)])
    expect([loop(late, 1).oldest, loop(fromMore, 1).oldest]).toEqual(['nothing heard yet', 'nothing heard yet'])
  })
  test('an edit made while it is not soloed still counts', () => {
    const model = send(soloed, [soloing(), edited('guitar', 1, [1]), soloing('guitar')])
    expect(loop(model, 1).changed).toEqual(['guitar'])
  })
})

describe('while the song plays', () => {
  const quarter = (bar: number, who: readonly string[]) => solo(bar, who, { to: 1, reverb: 0.25, delay: 0.025, group: 2.5 })
    .map((message) => ({ ...message, sound: message.kind === 'measured' && !['reverb', 'delay'].includes(message.source) ? message.sound.map((energy) => energy / 4) : message.sound }))
  const playing = send(heard, [playback(true), ...quarter(1, [])])
  test('the others go as soon as it is soloed, and come back as soon as it is not', () => {
    const model = send(playing, [soloing('guitar'), ...quarter(2, ['guitar'])])
    expect(byRow(look(model))).toEqual(guitarAlone)
    const back = send(model, [soloing(), ...quarter(3, [])])
    expect(byRow(look(back))).toEqual({ ...fullMix, [reverbRow]: -30, [delayRow]: -40 })
  })
  test('nothing of an earlier moment is left when it is soloed again', () => {
    const model = send(playing, [soloing('guitar'), ...quarter(2, ['guitar']), soloing(), ...quarter(3, []), soloing('guitar')])
    expect(look(model).shows.kind).toBe('loudest bar')
    // Saying the same thing twice changes nothing.
    const again = send(playing, [soloing('guitar'), ...quarter(2, ['guitar']), soloing('guitar')])
    expect(byRow(look(again))).toEqual(guitarAlone)
  })
})

describe('solo is pressed and released while the song plays, and the reports of what was playing come in late', () => {
  // The kick and the hat sit in a group in a group. The inner one doubles the full mix, and does four times as much with less in it. The outer one halves.
  const groups = ['inner', 'drums']
  const kit = send(set, [
    sources([click_, guitar, { ...drum, groups }, listed('synth', { groups, feeds: ['reverb'] }), reverb, delay], [{ ...drums, id: 'inner' }, drums]), ...['synth', 'inner'].map((id) => mixer(id)),
    playback(true),
  ])
  const inKit = ['drum', 'synth'] as const
  /** Everything that is sent about one beat. */
  const reports = (bar: number, beat: number, who: readonly string[], pass = 1) => {
    const part = { from: beat, to: beat + 1, soloed: who, pass }
    const plays = inKit.filter((id) => who.length === 0 || [id, ...groups].some((one) => who.includes(one)))
    const group = (id: string, energy: number, around: readonly string[]) => ({
      ...playSound('drum', bar, plays.map((one) => ({ row: rowOf[one], step: 16, energy })), { ...part, then: [{}, ...around.map((group) => ({ group }))] }), kind: 'group measured', group: id,
    })
    const inner = who.length === 0 ? 5 : 10
    return [
      play('click', bar, 250, part), play('guitar', bar, 2.5, part), ...inKit.map((id) => play(id, bar, 2.5, { ...part, then: [{}, ...groups.map((group) => ({ group }))] })),
      group('inner', inner, ['drums']), group('drums', inner / 2, []), play('reverb', bar, who.length === 0 ? 2.5 : 0.25, part), play('delay', bar, who.length === 0 ? 2.5 : 0.025, part),
    ]
  }
  const everyone = { [clickRow]: 0, [guitarRow]: -20, [drumRow]: -20, [hatRow]: -20, [reverbRow]: -20, [delayRow]: -20 }
  const returns = { [reverbRow]: -30, [delayRow]: -40 }
  /** The old and the new reports of each sound in their own order, and otherwise in any order at all. */
  const inAnyOrder = (old: readonly object[], fresh: readonly object[], keys: readonly number[]) => {
    const order = [...old, ...old].map((_, i) => ({ who: i % old.length, key: keys[i] ?? 0 })).sort((one, other) => one.key - other.key)
    return order.map(({ who }, i) => (order.findIndex((one) => one.who === who) === i ? old : fresh)[who] ?? {})
  }
  const keys = fc.uniqueArray(fc.nat(1e6), { minLength: 16, maxLength: 16 })
  test.each([
    ['a track in a group in a group', ['drum'], { [drumRow]: -16.99, ...returns }],
    ['a group in a group', ['inner'], { [drumRow]: -16.99, [hatRow]: -16.99, ...returns }],
    ['a group', ['drums'], { [drumRow]: -16.99, [hatRow]: -16.99, ...returns }],
    ['a track outside it', ['guitar'], { [guitarRow]: -20, ...returns }],
  ])('%s', async (_, who, alone) => {
    // The click sets 0 dB, so the full mix has to be heard for a bar first.
    const mix = (pass: number) => [0, 1, 2, 3].flatMap((beat) => reports(1, beat, [], pass))
    const before = send(kit, [...mix(1), playback(false), playback(true), ...mix(2)])
    await fc.assert(fc.property(keys, keys, (pressed, released) => {
      const during = send(before, [soloing(...who), ...inAnyOrder(reports(2, 0, [], 2), reports(2, 1, who, 2), pressed)])
      expect(byRow(look(during))).toEqual(alone)
      const after = send(during, [soloing(), ...inAnyOrder(reports(2, 2, who, 2), reports(2, 3, [], 2), released)])
      expect(look(after).sounds.map(({ id }) => id).sort()).toEqual(['click', 'delay', 'drum', 'guitar', 'reverb', 'synth'])
      expect(byRow(look(after))).toEqual(everyone)
    }))
  })
  test('a track in the group that was turned off before that holds nothing up', () => {
    const synthOff = mixer('synth', { on: false })
    const without = (messages: readonly { readonly kind: string; readonly source: string }[]) => messages.filter(({ kind, source }) => kind !== 'measured' || source !== 'synth')
    const kick = (bar: number, soloed: readonly string[]) => without(reports(bar, 0, ['drum'])).map((message) => ({ ...message, soloed }))
    const mix = send(kit, [0, 1, 2, 3].flatMap((beat) => reports(1, beat, [])))
    // It was off before what is heard now began, so the first beat already tells what the groups do to the kick alone.
    const alone = { [drumRow]: -16.99, ...returns }
    const during = send(mix, [synthOff, soloing('drums'), ...kick(2, ['drums'])])
    expect(byRow(look(during))).toEqual(alone)
    const withBoth = send(mix, [soloing('drums'), ...reports(2, 0, ['drums']), soloing()])
    expect(byRow(look(send(withBoth, [synthOff, soloing('drums'), ...kick(3, ['drums'])])))).toEqual(alone)
    expect(byRow(look(send(withBoth, [soloing('drums'), synthOff, soloing(), ...kick(3, [])])))).toEqual({ ...alone, [clickRow]: 0, [guitarRow]: -20 })
  })
})

describe('the sliders, the list and the lines', () => {
  const soloed = send(heard, [soloing('guitar'), playback(true), ...solo(1, ['guitar']), playback(false)])
  test('a pan and a fader count at once', () => {
    const moved = lit(loop(send(soloed, [mixer('guitar', { pan: 20, faderDb: -10 })]), 1))
    expect(dryAt(moved, guitarRow, 70)).toBeCloseTo(-30, 5)
  })
  test('the reverb line is about the soloed track, and not about the others', () => {
    const behind = (id: string) => { const shown = loop(send(soloed, [mixer(id, { pan: 20 })]), 1); return shown.reverbBehind }
    expect([behind('guitar'), behind('drum')]).toEqual([true, false])
    expect(loop(send(soloed, [mixer('drum', { pan: 20 }), soloing()]), 1).reverbBehind).toBe(true)
  })
  test('a send of a track that is not soloed does not bring up the reverb line', () => {
    const behind = (...change: readonly object[]) => loop(send(soloed, change), 1).reverbBehind
    expect([behind(sendChanged('drum', 'reverb')), behind(sendChanged('drums', 'reverb'))]).toEqual([false, false])
    expect([behind(sendChanged('guitar', 'reverb')), behind(sendChanged('reverb', 'delay'))]).toEqual([true, true])
    expect(behind(sendChanged('drum', 'reverb'), soloing())).toBe(true)
  })
  test('the reverb line goes away once the solo was played again', () => {
    const again = send(soloed, [playback(true), ...solo(1, ['guitar']), mixer('guitar', { pan: 20 }), ...solo(2, ['guitar'])])
    expect(loop(again, 1).reverbBehind).toBe(true)
    expect(loop(send(again, [...solo(1, ['guitar'], { pass: 3 }), playback(false)]), 1).reverbBehind).toBe(false)
  })
  describe('a soloed return says that it is behind, because what feeds it is not in the picture', () => {
    const returnSoloed = (id: 'reverb' | 'delay') => send(heard, [soloing(id), playback(true), ...solo(1, [id], { reverb: 10, delay: 1 }), playback(false)])
    const behind = (id: 'reverb' | 'delay', ...messages: readonly object[]) => loop(send(returnSoloed(id), messages), 1).reverbBehind
    test.each([
      ['a fader', mixer('guitar', { faderDb: -10 })], ['a group', mixer('drums', { faderDb: -10 })], ['a send', sendChanged('guitar', 'reverb')], ['a send that was not used before', sendChanged('click', 'reverb')],
      ['an edit', edited('guitar', 1, [1])], ['an edit of a group', edited('drums', 1)],
      ['a deleted track', sources([click_, drum, reverb, delay])], ['a track that leaves its group', sources([click_, guitar, { ...drum, groups: [] }, reverb, delay])],
    ])('%s', (_, change) => {
      expect([behind('reverb'), behind('reverb', change)]).toEqual([false, true])
      // The second return hears it through the first.
      expect([behind('delay'), behind('delay', change)]).toEqual([false, true])
    })
    test('but not for what does not feed it, or when the list says the same again', () => {
      expect([mixer('click', { faderDb: -10 }), sendChanged('click', 'delay'), edited('click', 1), sources()].map((change) => behind('reverb', change))).toEqual([false, false, false, false])
    })
    test('and what feeds it stays out of the picture and the other line', () => {
      const shown = loop(send(returnSoloed('reverb'), [clock(5000), mixer('guitar', { pan: 20 }), edited('guitar', 1)]), 1)
      expect([shown.changed, shown.moving, byRow(shown)]).toEqual([[], [], { [reverbRow]: -20 }])
    })
    test('and a replay settles it', () => {
      const moved = send(returnSoloed('reverb'), [mixer('guitar', { faderDb: -10 }), playback(true), ...solo(1, ['reverb'], { pass: 3, reverb: 3, delay: 1 }), playback(false)])
      expect(loop(moved, 1).reverbBehind).toBe(false)
    })
  })
  test('the line about changes names only what is soloed', () => {
    const names = (...messages: readonly object[]) => loop(send(soloed, messages), 1).changed
    expect([names(), names(edited('drum', 1)), names(edited('guitar', 1))]).toEqual([[], [], ['guitar']])
  })
  test('Loop and Whole song work as always', () => {
    const more = send(soloed, [playback(true), ...solo(2, ['guitar'], { pass: 3, reverb: 0, delay: 0 }), playback(false)])
    expect([loop(more, 1), loop(more, 2), loop(more, 1, 2), loop(more, 3)].map(({ shows }) => 'barsHeard' in shows && shows.barsHeard)).toEqual([1, 1, 2, 0])
    expect(byRow(loop(more, 2))).toEqual({ [guitarRow]: -20 })
  })
  test('a track leaves the picture with the group that is soloed, and comes back with its sliders as they are', () => {
    const inside = (id: 'guitar' | 'drum', groups: readonly string[]) => sources([click_, id === 'guitar' ? { ...guitar, groups } : guitar, id === 'drum' ? { ...drum, groups } : drum, reverb, delay])
    const model = send(heard, [mixer('drum', { faderDb: -10 }), soloing('drums'), playback(true), ...solo(1, ['drums'], { group: 1 }).map((message) =>
      message.kind === 'measured' && message.source === 'drum' ? play('drum', 1, 10, { pass: 2, soloed: ['drums'], then: [{ faderDb: -10 }, { group: 'drums' }] }) : message), playback(false)])
    expect(seen(model)).toEqual({ [drumRow]: -30, [reverbRow]: -30, [delayRow]: -40 })
    const out = send(model, [inside('drum', [])])
    expect(look(out).sounds.map(({ id }) => id)).toEqual([])
    const again = send(out, [mixer('drum', { faderDb: -20 }), inside('drum', ['drums']), playback(true), play('drum', 1, 10, { pass: 3, soloed: ['drums'], then: inDrums }), playback(false)])
    expect(seen(again)[drumRow]).toBe(-40)
    // Another track comes into the group. It was not heard there yet.
    expect(loop(send(model, [inside('guitar', ['drums'])]), 1).changed).toEqual(['guitar'])
  })
  test('a new tempo and a deleted track', () => {
    expect(loop(send(soloed, [song({ tempo: 90 })]), 1).changed).toEqual(['guitar', 'reverb', 'delay'])
    const two = send(heard, [soloing('guitar', 'drum'), playback(true), ...solo(1, ['guitar', 'drum']), playback(false)])
    expect(look(send(two, [sources([click_, drum, reverb, delay], [drums])])).sounds.map(({ id }) => id)).toEqual(['drum', 'reverb', 'delay'])
  })
  test('the outline has the reverb that this solo taught, during the solo and after', () => {
    for (const model of [soloed, send(soloed, [soloing()])]) {
      const found = loop(model, 1).track(named('guitar'))
      expect(found === 'not heard' ? found : found.outline.reverbMissing).toEqual([])
      expect(loop(model, 1).track(named('drum')) === 'not heard').toBe(model === soloed)
    }
  })
  test('what is not soloed cannot be selected in the picture', () => {
    const selected = (id: string, ...who: readonly string[]) => look(send(heard, [{ kind: 'selected', source: id }, soloing(...who)])).selected
    expect([selected('drum', 'guitar'), selected('drums', 'guitar'), selected('drums', 'drum'), selected('guitar', 'guitar'), selected('drums')])
      .toEqual(['none', 'none', 'drums', 'guitar', 'drums'])
    expect(look(send(soloed, [{ kind: 'selected', source: 'drums' }])).selected).toBe('none')
  })
  test('what was soloed and then deleted is no longer named, before Live says what is soloed now', () => {
    const without = sources([click_, drum, reverb, delay])
    expect(look(send(soloed, [without])).soloed).toEqual([])
    // With nothing left that is soloed, this is the full mix again.
    expect(look(send(soloed, [without])).sounds.map(({ id }) => id)).toEqual(look(send(heard, [without])).sounds.map(({ id }) => id))
    const two = look(send(heard, [soloing('guitar', 'drum'), without]))
    expect([two.soloed, two.oldest, two.soloed.map((id) => two.label(id))]).toEqual([['drum'], 'nothing heard yet', ['drum']])
  })
})

test('rule 16: whatever is soloed, only that is shown, as loud as it was heard, and the full mix comes back as it was', async () => {
  // Two groups, one inside the other, a track outside them, and a return for each kind of track. Each has a row of its own.
  const tracks = { kick: ['inner', 'outer'], snare: ['inner', 'outer'], pad: ['outer'], lead: [] } as const
  const rowOf = { kick: 10, snare: 14, pad: 18, lead: 22, room: 30, echo: 34, click: 50 }
  const feeds = { kick: ['room'], snare: [], pad: ['echo'], lead: ['room', 'echo'] } as const
  type Track = keyof typeof tracks
  const names = ['kick', 'snare', 'pad', 'lead'] as const
  const returns = ['room', 'echo'] as const
  const all = [...names, 'inner', 'outer', ...returns] as const
  const energy = fc.integer({ min: 1, max: 100 })
  const faderDb = fc.constantFrom(0, -3, -6)
  const times = fc.constantFrom(0.5, 1, 2)
  const take = fc.record({ kick: energy, snare: energy, pad: energy, lead: energy, room: energy, echo: energy, inner: times, outer: times })
  const knobs = fc.record({ kick: faderDb, snare: faderDb, pad: faderDb, lead: faderDb, room: faderDb, echo: faderDb, inner: faderDb, outer: faderDb })
  const gain = (db: number) => 10 ** (db / 10)
  const start = send(set, [
    sources([click_, ...names.map((id) => listed(id, { groups: tracks[id], feeds: feeds[id] })), ...returns.map((id) => listed(id, { kind: 'return' }))], ['inner', 'outer'].map((id) => ({ id, label: id, color: 0 }))),
    ...all.map((id) => mixer(id)),
  ])
  type Sliders = Readonly<Record<(typeof all)[number], number>>
  type Take = typeof take extends fc.Arbitrary<infer T> ? T : never
  const isSoloed = (id: Track, soloed: readonly string[]) => [id, ...tracks[id]].some((one) => soloed.includes(one))

  const messages = (soloed: readonly string[], heard: Take, sliders: Sliders, pass: number) => {
    const plays = (id: Track) => soloed.length === 0 || isSoloed(id, soloed)
    const around = (groups: readonly ('inner' | 'outer')[]): Knobs[] => groups.map((group) => ({ group, faderDb: sliders[group] }))
    const one = (id: keyof typeof rowOf, dots: readonly Dot[], then: readonly Knobs[]) => ({ ...measuredMessage(id, 1, { dots, then }), pass, soloed })
    const dot = (id: keyof typeof rowOf, energy: number) => ({ row: rowOf[id], step: 16, energy })
    /** What each track is worth at the output of a group, after its effects. */
    const inner = (id: Track) => (plays(id) ? heard[id] * gain(sliders[id]) * heard.inner : 0)
    const outer = (id: Track) => (id === 'pad' ? (plays(id) ? heard.pad * gain(sliders.pad) : 0) : inner(id) * gain(sliders.inner)) * heard.outer
    return [
      one('click', [dot('click', 10_000)], [{}]),
      ...names.map((id) => one(id, [dot(id, heard[id])], [{ faderDb: sliders[id] }, ...around(tracks[id])])),
      { ...one('kick', [dot('kick', inner('kick')), dot('snare', inner('snare'))], [{ faderDb: sliders.inner }, ...around(['outer'])]), kind: 'group measured', group: 'inner' },
      { ...one('kick', (['kick', 'snare', 'pad'] as const).map((id) => dot(id, outer(id))), [{ faderDb: sliders.outer }]), kind: 'group measured', group: 'outer' },
      ...returns.map((id) => one(id, [dot(id, heard[id])], [{ faderDb: sliders[id] }])),
    ]
  }
  const expected = (soloed: readonly string[], heard: Take, sliders: Sliders) => {
    const shown = names.filter((id) => isSoloed(id, soloed))
    const reached = returns.filter((id) => soloed.includes(id) || shown.some((track) => feeds[track].some((to) => to === id)))
    const level = (id: Track) => tracks[id].reduce((sum: number, group) => sum * heard[group] * gain(sliders[group]), heard[id] * gain(sliders[id]))
    return nearby(new Map([...shown.map((id) => [id, level(id)] as const), ...reached.map((id) => [id, heard[id] * gain(sliders[id])] as const)]
      .map(([id, energy]) => [`row ${rowOf[id]}, place 50`, 10 * Math.log10(energy / 10_000)])))
  }
  const solos = fc.array(fc.record({ soloed: fc.uniqueArray(fc.constantFrom(...all), { minLength: 1, maxLength: 3 }), heard: take }), { minLength: 1, maxLength: 4 })
  await fc.assert(fc.property(take, knobs, solos, fc.boolean(), (mix, sliders, solos, stops) => {
    const played = send(start, [...all.map((id) => mixer(id, { faderDb: sliders[id] })), playback(true), ...messages([], mix, sliders, 1), playback(false), clock(1e6)])
    const before = lit(loop(played, 1))
    // Seven sounds, each over nine places.
    expect(before.size).toBe(7 * 9)
    const after = solos.reduce((model: Model, { soloed, heard }, i) => {
      // The moving picture still has some of the last second in it, unless something else is soloed or the song starts again.
      const isSame = [...solos[i - 1]?.soloed ?? []].sort().join() === [...soloed].sort().join()
      const next = send(model, [soloing(...soloed), ...(isSame ? [playback(false)] : []), playback(true), ...messages(soloed, heard, sliders, i + 2), ...(stops ? [playback(false)] : [])])
      expect(differences(lit(look(next)), expected(soloed, heard, sliders))).toEqual([])
      return next
    }, looping(played, 1))
    expect(differences(lit(loop(atRest(send(after, [soloing()])), 1)), before)).toEqual([])
  }))
})
