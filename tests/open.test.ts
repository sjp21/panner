// Never a wrong "open" (the user, 2027-01-01). A dark spot is open only when everything that could sound there was heard in the bars that are shown.
import { describe, expect, test } from 'vitest'
import { inDb, look, place, row, type Dark, type Model } from '../src/core'
import { click, click_, clock, delay, drum, edited, everything, everythingWith, guitar, inDrums, mixer, newSet, play, playback, playDrums, playSound, reverb, rowOf, sendChanged, soloing, song, sources } from './messages'
import { listed, looping, send } from './song'

const all = ['click', 'guitar', 'drum', 'reverb', 'delay', 'drums']
const listening = (...to: readonly string[]) => ({ kind: 'listening', to })
type Open = Extract<Dark, { state: 'open' }>
const open: Open = { state: 'open', in: { kind: 'every bar' }, isSolo: false, isReverbBehind: false }
const openIn = (heard: number, of = 4): Open => ({ ...open, in: { kind: 'bars heard', heard, of } })
const openNow: Open = { ...open, in: { kind: 'right now' } }
/** What every dark spot is, or why that is not known. */
const dark = (model: Model) => {
  const { dark } = look(model)
  return dark.state === 'open' ? dark : dark.why
}
const spot = (model: Model, inRow: number) => look(model).use(place(50), row(inRow))
/** Nothing in these tests ever plays there. */
const empty = 55
/** The song is played again from the start. */
const replayed = (messages: readonly object[]) => [playback(true), ...messages, playback(false)]
const pass = (pass: number, messages: readonly object[]) => messages.map((message) => ({ ...message, pass }))

describe('what is known of a dark spot', () => {
  test('everything has an input and was heard: open, and a sound is still a sound', () => {
    const model = send(newSet(), [listening(...all), ...everything(1, 2)])
    expect(look(model).listening).toEqual({ heard: 6, of: 6 })
    expect(dark(model)).toEqual(openIn(2))
    expect(spot(model, empty)).toEqual(openIn(2))
    expect(dark(send(model, everything(3, 4)))).toEqual(open)
    expect(spot(model, rowOf.guitar).state).toBe('used')
  })
  test('before Live has said what is heard, nothing is open', () => {
    const model = send(newSet(), everything(1))
    expect(look(model).listening).toBe('not known yet')
    expect(dark(model)).toBe('not told what is heard')
    expect(spot(model, empty)).toEqual({ state: 'not known', why: 'not told what is heard' })
    expect(spot(model, rowOf.guitar).state).toBe('used')
  })
  test('while the tracks are read again after a stop, what was heard is not open yet', () => {
    const model = send(newSet(), [listening(...all), ...everything(1, 2)])
    const reading = send(model, [{ kind: 'checking', isDone: false }])
    expect(dark(reading)).toBe('still checking')
    expect(spot(reading, empty)).toEqual({ state: 'not known', why: 'still checking' })
    expect(spot(reading, rowOf.guitar).state).toBe('used')
    expect(dark(send(reading, [{ kind: 'checking', isDone: true }]))).toEqual(openIn(2))
  })
  test('what sounds right now is heard itself, whatever is still read', () => {
    expect(dark(send(newSet(), [listening(...all), { kind: 'checking', isDone: false }, playback(true), ...everything(1)]))).toEqual(openNow)
  })
  test('before anything was played, nothing is open', () => {
    const model = send(newSet(), [listening(...all)])
    expect(dark(model)).toBe('nothing heard yet')
    expect(spot(model, empty)).toEqual({ state: 'not known', why: 'nothing heard yet' })
  })
  test.each(all)('without an input for %s, no spot is open', (without) => {
    const model = send(newSet(), [listening(...all.filter((id) => id !== without)), ...everything(1)])
    expect(look(model).listening).toEqual({ heard: 5, of: 6 })
    expect(spot(model, empty)).toEqual({ state: 'not known', why: 'not all heard' })
    expect(spot(model, without === 'click' ? rowOf.guitar : rowOf.click).state, 'what is heard is still there').toBe('used')
  })
})

describe('only the Arrangement is the song', () => {
  const withSessionClips = (messages: readonly object[]) => messages.map((message) => ({ ...message, withSessionClips: true }))
  test('with no clip in the Arrangement, nothing is open, but what sounds now still is', () => {
    const model = send(newSet(), [listening(...all), song({ end: 0 }), ...everything(1)])
    expect(dark(model)).toBe('the Arrangement is empty')
    const playing = send(newSet(), [listening(...all), song({ end: 0 }), playback(true), ...everything(1)])
    expect(dark(playing)).toEqual(openNow)
    expect(dark(send(playing, [playback(false)]))).toBe('the Arrangement is empty')
  })
  test('a bar is played again with Session clips: only that one is not known, until it is played again without', () => {
    const jam = send(newSet(), [listening(...all), ...everything(1, 2), ...withSessionClips(pass(2, everything(2)))])
    expect(dark(jam)).toBe('Session clips played')
    expect(spot(jam, rowOf.guitar).state).toBe('used')
    expect([1, 2].map((bar) => dark(looping(jam, bar)))).toEqual([open, 'Session clips played'])
    expect(dark(send(jam, pass(2, everything(3)))), 'what is heard after it does not count for it').toBe('Session clips played')
    expect(dark(send(jam, pass(3, everything(2))))).toEqual(openIn(2))
  })
  test.each([[0, 1], [1, 2], [3, 4]])('one that played only from beat %i to %i of a bar: that bar is not known', (from, to) => {
    const beats = [0, 1, 2, 3].flatMap((beat): readonly object[] => {
      const messages = everythingWith(1, {}, { from: beat, to: beat + 1 })
      return beat >= from && beat < to ? withSessionClips(messages) : messages
    })
    const model = send(newSet(), [listening(...all), ...beats, ...everything(2)])
    expect([1, 2].map((bar) => dark(looping(model, bar)))).toEqual(['Session clips played', open])
  })
  test('while they play, what sounds now is known', () => {
    expect(dark(send(newSet(), [listening(...all), playback(true), ...withSessionClips(everything(1))]))).toEqual(openNow)
  })
})

describe('heard too late', () => {
  const late = ['guitar', 'delay']
  const inBar = (bar: number) => everything(bar).filter(({ kind, source }) => kind !== 'measured' || !late.includes(source))
  const partly = () => send(newSet(), [listening(...all.filter((id) => !late.includes(id))), ...inBar(1), ...inBar(2)])
  test('tracks that get an input after the song was played stay unknown until every bar that is shown was played again', () => {
    const connected = send(partly(), [listening(...all)])
    expect(look(connected).listening).toEqual({ heard: 6, of: 6 })
    expect(dark(connected)).toBe('heard too late')
    const oneBar = send(connected, pass(2, everything(1)))
    expect(dark(oneBar)).toBe('heard too late')
    expect(dark(looping(oneBar, 1))).toEqual(open)
    expect(dark(looping(oneBar, 2))).toBe('heard too late')
    expect(dark(send(oneBar, pass(3, everything(2))))).toEqual(openIn(2))
  })
  test('a new track is unknown as soon as the list names it', () => {
    const list = [click_, guitar, drum, reverb, delay, listed('synth')]
    const added = send(newSet(), [listening(...all), ...everything(1), sources(list)])
    expect(look(added).listening).toEqual({ heard: 6, of: 7 })
    expect(dark(added)).toBe('not all heard')
    const connected = send(added, [mixer('synth'), listening(...all, 'synth')])
    expect(dark(connected)).toBe('heard too late')
    expect(dark(send(connected, [...pass(2, everything(1)), play('synth', 1, 0, { pass: 2 })]))).toEqual(openIn(1))
  })
  test('a track of which the sliders are not known yet is not in the picture, so nothing is open', () => {
    const list = [click_, guitar, drum, reverb, delay, listed('synth')]
    expect(dark(send(newSet(), [listening(...all, 'synth'), sources(list), ...everything(1)]))).toBe('heard too late')
  })
  test('a track that is off holds nothing up. Once it is on, it does until it was played', () => {
    const off = send(newSet(), [listening(...all), mixer('guitar', { on: false }), ...replayed(everythingWith(1, { guitar: { on: false } }))])
    expect(dark(off)).toEqual(openIn(1))
    const on = send(off, [mixer('guitar')])
    expect(dark(on)).toBe('heard too late')
    expect(dark(send(on, replayed(pass(2, everything(1)))))).toEqual(openIn(1))
  })
  test('a silent track holds nothing up', () => {
    const silent = everything(1).map((message) => (message.kind === 'measured' && message.source === 'guitar' ? play('guitar', 1, 0) : message))
    expect(dark(send(newSet(), [listening(...all), ...silent]))).toEqual(openIn(1))
  })
})

describe('changed, moved, or left out', () => {
  const heard = () => send(newSet(), [listening(...all), ...everything(1, 2)])
  test('a track that was edited, until it was played again', () => {
    const model = send(heard(), [edited('guitar', 1, [2])])
    expect(dark(model)).toBe('changed since heard')
    expect(dark(looping(model, 1))).toEqual(open)
    expect(dark(send(model, everything(2).map((message) => ({ ...message, pass: 2, edit: message.kind === 'measured' && message.source === 'guitar' ? 1 : 0 }))))).toEqual(openIn(2))
  })
  test('an input that was lost and came back: nobody knows since when it heard nothing, so it has to be played again', () => {
    const back = send(heard(), [listening(...all.filter((id) => id !== 'guitar' && id !== 'drums')), listening(...all)])
    expect(dark(back)).toBe('changed since heard')
    expect(look(back).changed).toEqual(['guitar', 'drums'])
    expect(dark(send(back, pass(2, everything(1, 2))))).toEqual(openIn(2))
  })
  test('a track whose pan is being moved, until it is let go', () => {
    const moving = send(heard(), [mixer('guitar', { pan: 20 })])
    expect(dark(moving)).toBe('being moved')
    expect(spot(moving, rowOf.guitar)).toEqual({ state: 'not known', why: 'being moved' })
    expect(dark(send(moving, [clock(1200)]))).toEqual({ ...openIn(2), isReverbBehind: true })
  })
  const withPlayer = (energy: number, knobs = {}) => send(newSet(), [
    sources([click_, guitar, drum, reverb, delay, listed('player', { drawable: 'split pan' })]), mixer('player', knobs), listening(...all, 'player'),
    ...everything(1), { ...play('click', 1, energy, { then: [knobs] }), source: 'player' },
  ])
  test('a track that cannot be shown, if it sounds', () => {
    expect(dark(withPlayer(10))).toBe('cannot be shown')
    expect(dark(withPlayer(0))).toEqual(openIn(1))
    expect(dark(withPlayer(0, { on: false }))).toEqual(openIn(1))
    expect(dark(send(withPlayer(0), [edited('player', 1)]))).toBe('cannot be shown')
    expect(dark(send(withPlayer(0), everything(2)))).toBe('cannot be shown')
  })
})

describe('while the song plays', () => {
  const playing = (...messages: readonly object[]) => send(newSet(), [listening(...all), playback(true), ...messages])
  const begun = everything(1).map((message) => ({ ...message, to: 1 }))
  test('open once everything was heard from the start of it', () => {
    expect(dark(playing(...begun.slice(0, 3)))).toBe('heard too late')
    expect(dark(playing(...begun))).toEqual(openNow)
  })
  test('what is turned on is unknown until its first sound has come', () => {
    const silent = everythingWith(1, { guitar: { on: false } }).map((message) => ({ ...message, to: 1 }))
    const off = send(newSet(), [listening(...all), mixer('guitar', { on: false }), playback(true), ...silent])
    expect(dark(off)).toEqual(openNow)
    const on = send(off, [mixer('guitar')])
    expect(dark(on)).toBe('heard too late')
    const after = (model: Model, from: number, beganBeforeChange = false) => send(model, everything(1).map((message) => ({ ...message, from, to: from + 1, beganBeforeChange })))
    expect(dark(after(on, 1, true)), 'the return may still play from before').toEqual({ ...openNow, isReverbBehind: true })
    expect(dark(after(after(on, 1, true), 2))).toEqual(openNow)
  })
  test('a track in a group was panned and let go: the group may add something at the new place, so its sound has to come first', () => {
    const moved = send(playing(clock(0), ...begun), [mixer('drum', { pan: -40 })])
    expect(dark(moved)).toBe('being moved')
    const letGo = send(moved, [clock(1000)])
    expect(dark(letGo)).toBe('being moved')
    const next = everythingWith(1, { drum: { pan: -40 } }).map((message) => ({ ...message, from: 1, to: 2, beganBeforeChange: true }))
    expect(dark(send(letGo, next)), 'the return may still play from before').toEqual({ ...openNow, isReverbBehind: true })
    expect(dark(send(playing(clock(0), ...begun), [mixer('guitar', { pan: -40 }), clock(1000)])), 'not in a group').toMatchObject({ in: { kind: 'right now' } })
  })
  test('a track that cannot be shown, if it sounds now', () => {
    const list = sources([click_, guitar, drum, reverb, delay, listed('player', { drawable: 'split pan' })])
    const withPlayer = (energy: number) => send(newSet(), [list, mixer('player'), listening(...all, 'player'), playback(true), ...begun, { ...play('click', 1, energy, { to: 1 }), source: 'player' }])
    expect(dark(withPlayer(10))).toBe('cannot be shown')
    expect(dark(withPlayer(0))).toEqual(openNow)
  })
  test('a send that was just turned up: its reverb is missing until the return was heard again, in a stretch that began after the move', () => {
    const list = [click_, { ...guitar, feeds: [] }, drum, reverb, delay]
    const dry = send(newSet(), [sources(list), listening(...all), playback(true), ...begun])
    expect(dark(dry)).toEqual(openNow)
    const after = (model: Model, from: number, beganBeforeChange = false) => send(model, everything(1).map((message) => ({ ...message, from, to: from + 1, beganBeforeChange })))
    const wet = send(dry, [sources(), sendChanged('guitar', 'reverb')])
    expect(dark(wet)).toEqual({ ...openNow, isReverbBehind: true })
    const late = [1, 2].map((count) => [1, 2].slice(0, count).reduce((model, from) => after(model, from, true), wet))
    for (const model of late) expect(dark(model), 'one or two that were on their way').toEqual({ ...openNow, isReverbBehind: true })
    expect(late.map((model) => dark(after(model, 3)))).toEqual([openNow, openNow])
  })
  test('a track whose input was lost and filled again is not known until something new was heard of it', () => {
    const lost = send(playing(...begun), [listening(...all.filter((id) => id !== 'guitar')), listening(...all)])
    expect(dark(lost)).toBe('heard too late')
    expect(dark(send(lost, everything(1).map((message) => ({ ...message, from: 1, to: 2 }))))).toEqual(openNow)
  })
  test('what was measured before a loss but comes in after it does not count', () => {
    const late = send(send(newSet(), [listening(...all), ...everything(1)]), [listening(...all.filter((id) => id !== 'guitar')), play('guitar', 1, 0, { pass: 2 }), listening(...all)])
    expect(dark(late)).toBe('changed since heard')
  })
})

describe('only silence came in, so nobody knows if Panner hears the song', () => {
  const quiet = (...bars: readonly number[]) => bars.flatMap((bar) => ['click', 'guitar', 'reverb', 'delay'].map((id) => ({ ...play('click', bar, 0), source: id }))
    .concat([play('drum', bar, 0, { then: inDrums })]).map((message): object => message).concat([playDrums(bar, {}, 0)]))
  const beats = (pass: number, messages: readonly object[], from: number) => messages.map((message) => ({ ...message, pass, from, to: from + 1 }))
  const heard = (...messages: readonly object[]) => send(newSet(), [listening(...all), ...messages])
  test('in every bar that is shown: not known, until something sounded in one of them', () => {
    const silent = heard(...quiet(1, 2))
    expect(dark(silent)).toBe('only silence')
    expect(spot(silent, empty)).toEqual({ state: 'not known', why: 'only silence' })
    const sung = send(silent, pass(2, everything(2)))
    expect(dark(sung)).toEqual(openIn(2))
    expect(dark(looping(sung, 1)), 'the silent bar alone').toBe('only silence')
    expect(dark(looping(sung, 2))).toEqual(open)
  })
  test.each<[string, (bar: readonly object[]) => readonly object[]]>([
    ['a track that cannot be shown', ([first = {}, ...rest]) => [{ ...first, sound: play('click', 1, 10).sound }, ...rest]],
    ['only a group', (bar) => [...bar.slice(0, -1), playDrums(1)]],
  ])('%s is a sound too', (_, change) => {
    expect(dark(heard(...change(quiet(1))))).not.toBe('only silence')
  })
  test('what matters more is said first', () => {
    expect(dark(send(newSet(), [listening('click'), ...quiet(1)]))).toBe('not all heard')
    expect(dark(heard())).toBe('nothing heard yet')
  })
  test('while the song plays: until the first sound since play began, and a rest after it is open', () => {
    const rest = heard(playback(true), ...beats(1, quiet(1), 0))
    expect(dark(rest)).toBe('only silence')
    const sung = send(rest, beats(1, everything(1), 1))
    expect(dark(sung)).toEqual(openNow)
    const restsAgain = send(sung, [...beats(1, quiet(1), 2), ...beats(1, quiet(1), 3)])
    expect(dark(restsAgain)).toEqual(openNow)
    expect(dark(send(restsAgain, beats(2, quiet(1), 0))), 'the loop starts again').toEqual(openNow)
    expect(dark(send(restsAgain, [playback(false), playback(true), ...beats(2, quiet(1), 0)]))).toBe('only silence')
  })
  test('in a solo, what was heard of the rest since play began shows that Panner hears the song', () => {
    const alone = (bar: number) => ['guitar', 'reverb', 'delay'].map((id) => ({ ...play('click', bar, 0, { soloed: ['guitar'] }), source: id, from: 0, to: 1 }))
    const solo = heard(playback(true), ...beats(1, everything(1), 0), soloing('guitar'), ...alone(1))
    expect(look(solo).soloed).toEqual(['guitar'])
    expect(dark(solo)).not.toBe('only silence')
  })
})

// A second review found "Open right now" 11 seconds after the last beat had come, while a track sang there.
describe('while the song plays and nothing new comes in', () => {
  const ids = all.filter((id) => id !== 'drums')
  /** One piece of everything, in which the guitar rests. */
  const piece = (from: number, beats = 1, without = 'nothing') => bar(1 + Math.floor(from / 4), 1, rests)
    .map((message) => ({ ...message, from, to: from + beats }))
    .filter((message) => message.kind !== 'measured' || message.source !== without)
  const begun = (beats = 1) => send(newSet(), [listening(...all), playback(true), clock(10_000), ...piece(0, beats)])
  const later = (model: Model, milliseconds: number, ...messages: readonly object[]) => send(model, [clock(10_000 + milliseconds), ...messages])
  test.each([
    ['a quarter of a bar', 1, 1500], ['an eighth of a bar', 0.5, 1500], ['half a bar', 2, 2500], ['a whole bar', 4, 2500],
  ])('in pieces of %s the next one is not late yet after the time that it can take', (_, beats, limit) => {
    expect(dark(begun(beats))).toEqual(openNow)
    expect(dark(later(begun(beats), limit - 50))).toEqual(openNow)
    const late = later(begun(beats), limit + 50)
    expect(dark(late)).toBe('beats are missing')
    expect(spot(late, rowOf.guitar)).toEqual({ state: 'not known', why: 'beats are missing' })
  })
  test('it clears as soon as beats come in again, and after the stop it is about the bars', () => {
    const late = later(begun(), 9000)
    expect(dark(later(late, 9000, ...piece(17)))).toEqual(openNow)
    expect(dark(send(late, [playback(false)]))).not.toBe('beats are missing')
  })
  test.each(ids)('only %s is missing, for 3 bars, and nothing says what time it is', (id) => {
    const beats = (to: number) => Array.from({ length: to }, (_, i) => piece(1 + i, 1, id)).flat()
    expect(dark(send(begun(), beats(1)))).toEqual(openNow)
    const late = send(begun(), beats(12))
    expect(dark(late)).toBe('beats are missing')
    expect(dark(send(late, [...piece(13), ...piece(14)]))).toEqual(openNow)
  })
})

test('in a solo it is about what can be heard in the solo', () => {
  const inSolo = { soloed: ['guitar'] }
  const solo = send(newSet(), [listening('click', 'guitar', 'reverb', 'delay'), ...click(1), soloing('guitar')])
  expect(look(solo).listening).toEqual({ heard: 3, of: 3 })
  expect(dark(solo)).toBe('nothing heard yet')
  const played = send(solo, [play('guitar', 1, 10, inSolo), play('reverb', 1, 10, inSolo), play('delay', 1, 10, inSolo)])
  expect(dark(played)).toEqual({ ...openIn(1), isSolo: true })
  expect(dark(looping(played, 1))).toEqual({ ...open, isSolo: true })
  expect(dark(send(played, [listening('click', 'guitar', 'reverb')]))).toBe('not all heard')
  expect(dark(send(played, [soloing()]))).toBe('not all heard')
  const inGroup = send(newSet(), [listening('drum', 'reverb', 'delay'), soloing('drum')])
  expect(look(inGroup).listening).toEqual({ heard: 3, of: 4 })
})

test('used goes down to 45 dB below the loudest spot, and names what is as loud on its own, the loudest first', () => {
  const at = (db: number) => 1000 * 10 ** (db / 10)
  const model = send(newSet(), [
    listening(...all), ...click(1), play('guitar', 1, at(-30)), { ...play('guitar', 1, at(-20)), source: 'delay' }, { ...play('guitar', 1, at(-50)), source: 'reverb' }, play('drum', 1, 0, { then: inDrums }), playDrums(1, {}, 0),
  ])
  const found = spot(model, rowOf.guitar)
  if (found.state !== 'used') throw new Error(found.state)
  expect(Math.round(inDb(found.level))).toBe(-20)
  expect(found.loudest.map(({ source, isReturn, level }) => [source, isReturn, Math.round(inDb(level))])).toEqual([['delay', true, -20], ['guitar', false, -30]])

  const faint = (one: number, other: number) => spot(send(newSet(), [
    listening(...all), ...click(1), play('guitar', 1, at(one)), { ...play('guitar', 1, at(other)), source: 'delay' }, play('reverb', 1, 0), play('drum', 1, 0, { then: inDrums }), playDrums(1, {}, 0),
  ]), rowOf.guitar)
  expect(faint(-46, -80)).toEqual(openIn(1))
  expect(faint(-44, -80)).toMatchObject({ state: 'used', loudest: [{ source: 'guitar' }] })
  expect(faint(-47, -47)).toMatchObject({ state: 'used', loudest: [] })
})

/** One bar: the guitar, and the reverb that it causes. */
const bar = (number: number, pass: number, energy: { readonly guitar: number; readonly reverb: number }, knobs = {}) => [
  play('click', number, 1000, { pass }), play('guitar', number, energy.guitar, { pass, then: [knobs] }), play('drum', number, 10, { pass, then: inDrums }),
  play('reverb', number, energy.reverb, { pass }), play('delay', number, 0, { pass }), playDrums(number, { pass }),
]
const [rests, sings] = [{ guitar: 0, reverb: 0 }, { guitar: 100, reverb: 50 }]

describe('open says in which bars', () => {
  test('a guitar that comes in at bar 2 of 4, when only bar 1 was played', () => {
    const one = send(newSet(), [listening(...all), playback(true), ...bar(1, 1, rests), playback(false)])
    expect(spot(one, rowOf.guitar)).toEqual(openIn(1))
    const two = send(one, [playback(true), ...bar(2, 2, sings), playback(false)])
    expect(spot(two, rowOf.guitar).state).toBe('used')
    expect(dark(two)).toEqual(openIn(2))
  })
  test.each<[string, Open, (model: Model) => Model]>([
    ['a clip is recorded into bar 3, which was not played', openIn(1), (model) => send(model, [edited('guitar', 1, [3])])],
    ['the loop is made longer', openIn(1, 3), (model) => looping(looping(model, 1), 1, 3)],
    ['the song is made longer', openIn(1, 8), (model) => send(model, [song({ end: 32 })])],
    ['the loop holds only the bar that was played', open, (model) => looping(model, 1)],
  ])('%s', (_, expected, change) => {
    expect(dark(change(send(newSet(), [listening(...all), ...bar(1, 1, rests)])))).toEqual(expected)
  })
})

describe('open says that reverb is missing', () => {
  /** A song of one bar, so that bars nobody played have no part in this. */
  const short = (...messages: readonly object[]) => send(newSet(), [song({ end: 4 }), listening(...all), ...messages])
  const off = { on: false }
  const dry = { ...guitar, feeds: [] }
  test.each<[string, Model]>([
    ['a track was off in the replay, and is on again', short(...bar(1, 1, sings), mixer('guitar', off), ...bar(1, 2, rests, off), mixer('guitar'))],
    ['a fader was all the way down', short(mixer('guitar', { faderDb: '-inf' }), ...bar(1, 1, { guitar: 100, reverb: 0 }, { faderDb: '-inf' }), mixer('guitar'), clock(5000))],
    ['a send was all the way down', short(sources([click_, dry, drum, reverb, delay]), ...bar(1, 1, { guitar: 100, reverb: 0 }), sources(), sendChanged('guitar', 'reverb'))],
  ])('%s', (_, model) => {
    expect(spot(model, rowOf.reverb)).toEqual({ ...open, isReverbBehind: true })
    const again = send(model, replayed(bar(1, 3, sings)))
    expect(spot(again, rowOf.reverb).state).toBe('used')
    expect(dark(again)).toEqual(open)
  })
  test('both limits at once', () => {
    const model = send(newSet(), [listening(...all), mixer('guitar', { pan: 10 }), ...bar(1, 1, sings, { pan: 10 }), mixer('guitar'), clock(5000)])
    expect(dark(model)).toEqual({ ...openIn(1), isReverbBehind: true })
  })
})

describe('what was off when the rest was played', () => {
  test('the extra sound that a track makes in the effects of its group', () => {
    const list = sources([click_, { ...guitar, groups: ['drums'], feeds: [] }, drum, reverb, delay])
    const extra = 40
    const at = (row: number, energy: number) => ({ row, step: 16, energy })
    const played = (pass: number, isOn: boolean) => [
      ...bar(1, pass, rests).filter((message) => message.kind === 'measured' && message.source !== 'guitar'),
      play('guitar', 1, isOn ? 100 : 0, { pass, then: [{ on: isOn }, { group: 'drums' }] }),
      { ...playSound('drum', 1, isOn ? [at(rowOf.drum, 10), at(rowOf.guitar, 100), at(extra, 50)] : [at(rowOf.drum, 10)], { pass }), kind: 'group measured', group: 'drums' },
    ]
    const first = send(newSet(), [song({ end: 4 }), list, listening(...all), ...played(1, true)])
    expect(spot(first, extra).state).toBe('used')
    const withoutIt = send(first, [mixer('guitar', { on: false }), ...played(2, false)])
    expect(spot(withoutIt, extra)).toEqual(open)
    const on = send(withoutIt, [mixer('guitar')])
    expect(spot(on, rowOf.guitar).state, 'the track itself is back at once').toBe('used')
    expect(spot(on, extra)).toEqual({ state: 'not known', why: 'changed since heard' })
    expect(dark(send(on, played(3, true)))).toEqual(open)
  })
  test.each(['split pan', 'goes to another track'] as const)('a track that cannot be shown (%s) was off by its automation, and is turned on by hand', (drawable) => {
    const automated = { on: false, onAutomation: 'active' } as const
    const player = (pass: number, knobs: object) => ({ ...play('click', 1, 0, { pass, then: [knobs] }), source: 'player' })
    const list = sources([click_, guitar, drum, reverb, delay, listed('player', { drawable })])
    const heard = send(newSet(), [song({ end: 4 }), list, mixer('player', automated), listening(...all, 'player'), ...bar(1, 1, rests), player(1, automated)])
    expect(dark(heard)).toEqual(open)
    const on = send(heard, [mixer('player', { onAutomation: 'overridden' })])
    expect(dark(on)).toBe('cannot be shown')
    expect(dark(send(on, [...bar(1, 2, rests), player(2, { onAutomation: 'overridden' })]))).toEqual(open)
  })
})

describe('Panner sits on something that sounds', () => {
  test.each(['guitar', 'reverb', 'drums'])('on %s: it can never be heard, and core says who it is', (id) => {
    const others = all.filter((one) => one !== id)
    const model = send(newSet(), [{ ...listening(...others), sitsOn: id }, ...everything(1, 2, 3, 4)])
    expect(dark(model)).toBe('Panner sits on it')
    expect(look(model)).toMatchObject({ sitsOn: id, listening: { heard: 5, of: 6 } })
    const moved = send(model, [listening(...all), ...pass(2, everything(1, 2, 3, 4))])
    expect(dark(moved)).toEqual(open)
    expect(look(moved).sitsOn).toBe('none')
  })
  test('a solo in which it is not heard is not about it', () => {
    const played = send(newSet(), [{ ...listening('click', 'guitar', 'drum', 'drums', 'reverb'), sitsOn: 'delay' }, soloing('click'), play('click', 1, 1000, { soloed: ['click'] })])
    expect(dark(played)).toEqual({ ...openIn(1), isSolo: true })
  })
})
