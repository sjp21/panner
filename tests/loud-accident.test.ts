// A loud accident must not make a full mix read "open" (found in Live, 2027-01-01: after feedback, nearly all of the picture was dark and called open while everything played).
import { describe, expect, test } from 'vitest'
import { inDb, look, place, row, type Model } from '../src/core'
import { whyNotKnown } from '../src/view/words'
import { clock, edited, inDrums, mixer, newSet, play, playback, playDrums, rowOf, song, soloing } from './messages'
import { looping, send } from './song'

const bars = 8
const tooQuiet = 'too quiet to show'
const changed = 'changed since heard'
const loudestChanged = 'the loudest changed'

/** Beats of a song of 8 bars, in which the click is the loudest, and 20 dB below it everything else. `more` is how much louder the guitar is than that, in dB, and with it its reverb. */
type Beat = { readonly more?: number; readonly wet?: number; readonly on?: boolean; readonly edit?: number; readonly groupEdit?: number; readonly quieter?: number; readonly faderDb?: number }
function session() {
  let [now, pass] = [1000, 0]
  let model = send(newSet(), [song({ end: bars * 4 }), { kind: 'listening', to: ['click', 'guitar', 'drum', 'reverb', 'delay', 'drums'] }, clock(now)])
  const at = (db: number) => 10 * 10 ** (db / 10)
  const beat = (number: number, { more = 0, wet = more, on = true, edit = 0, groupEdit = 0, quieter = 0, faderDb = 0 }: Beat) => {
    const bar = 1 + Math.floor(number / 4)
    const part = { pass, from: number % 4, to: (number % 4) + 1 }
    return [
      clock(now += 500), play('click', bar, at(20 - quieter), part), play('guitar', bar, on ? at(more - quieter) : 0, { ...part, edit, then: [{ on, faderDb }] }),
      play('drum', bar, at(-quieter), { ...part, then: inDrums }), play('reverb', bar, at(on ? wet - quieter : -quieter), part), play('delay', bar, at(-quieter), part), playDrums(bar, { ...part, edit: groupEdit }, at(-quieter)),
    ]
  }
  const shown = () => {
    const { at, dark, use } = look(model)
    const spot = at(place(50), row(rowOf.click))
    return { click: spot.state === 'heard' ? Math.round(inDb(spot.level)) + 0 : spot.state, dark: dark.state === 'open' ? 'open' : dark.why, drum: use(place(50), row(rowOf.drum)).state }
  }
  return {
    shown, model: () => model,
    tell: (...messages: readonly object[]) => { model = send(model, messages) },
    change: (to: (model: Model) => Model) => { model = to(model) },
    /** Plays these bars, and says what the picture showed after every beat. */
    play: (from: number, to: number, how: (bar: number, beat: number) => Beat = () => ({})) => {
      pass++
      model = send(model, [playback(true)])
      const seen = Array.from({ length: (to - from + 1) * 4 }, (_, i) => {
        model = send(model, beat((from - 1) * 4 + i, how(from + Math.floor(i / 4), 1 + (i % 4))))
        return shown()
      })
      model = send(model, [playback(false)])
      return seen
    },
  }
}
const loudIn = (more: number, ...bars: readonly number[]) => (bar: number): Beat => (bars.includes(bar) ? { more } : {})
const all = [1, 2, 3, 4, 5, 6, 7, 8]
const right = { click: 0, dark: 'open', drum: 'used' }
/** How many beats in a row it was wrong from the start of playing. */
const wrongFor = (seen: readonly { readonly click: unknown }[]) => { const first = seen.findIndex(({ click }) => click === 0); return first < 0 ? seen.length : first }

describe('what Live says was changed: the picture does not jump (WALKTHROUGHS.md, 4), and nothing is open because of it', () => {
  test.each<[string, number, string, string, readonly number[], readonly number[] | 'all']>([
    ['a clip of two bars that was 20 dB louder than the mix, which still leaves all in sight', 40, 'open', 'used', [3, 4], [3, 4]],
    ['an effect that was added and taken away', 80, loudestChanged, 'not known', all, 'all'],
  ])('%s: nothing that it hides is open until all of it was heard again, and then it is right', (_, more, dark, drum, loud, bars) => {
    const one = session()
    one.play(1, 8, loudIn(more, ...loud))
    const before = one.shown().click
    expect(before).toBe(20 - more)
    one.tell(edited('guitar', 1, bars))
    expect(one.shown()).toMatchObject({ click: before, dark: changed })
    const again = one.play(1, 8, () => ({ edit: 1 }))
    const wrong = wrongFor(again)
    expect(wrong, 'until the last bar of it was heard').toBe(4 * Math.max(...loud) - 1)
    again.forEach((beat, i) => { expect(beat).toEqual(i < wrong ? { click: before, dark, drum } : right) })
    expect(one.shown()).toEqual(right)
  })
  test('a spot that is dark next to what still holds too is open, and only the ones in between are not known', () => {
    const one = session()
    one.play(1, 8, loudIn(80, 3, 4))
    one.tell(edited('guitar', 1, [3, 4]))
    one.change((model) => looping(model, 6, 7))
    const { use, dark } = look(one.model())
    expect(dark).toEqual({ state: 'not known', why: loudestChanged })
    expect(use(place(50), row(rowOf.drum))).toEqual({ state: 'not known', why: loudestChanged })
    expect(use(place(0), row(59)).state).toBe('open')
    expect(whyNotKnown(loudestChanged, look(one.model()))).toBe('You changed the loudest part since you played it, so something quiet may be hidden here. Play that part again.')
  })
  test('in a loop that leaves it out, while the song is stopped', () => {
    const one = session()
    one.play(1, 8, loudIn(80, 3, 4))
    one.change((model) => looping(model, 6, 7))
    const { click } = one.shown()
    one.tell(edited('guitar', 1, [3, 4]))
    expect(one.shown()).toEqual({ click, dark: loudestChanged, drum: 'not known' })
  })
  test('the reverb of it rings on in the next bar: that one does not hold either, also when only the clip was replayed', () => {
    const one = session()
    one.play(1, 8, (bar) => (bar === 4 ? { more: 80 } : bar === 5 ? { wet: 80 } : {}))
    one.tell(edited('guitar', 1, [4]))
    for (const beat of [...one.play(4, 4, () => ({ edit: 1 })), ...one.play(1, 2, () => ({ edit: 1 }))]) expect(beat).toEqual({ click: -60, dark: loudestChanged, drum: 'not known' })
  })
  test('the effects of its group', () => {
    const one = session()
    const loudGroup = (number: number) => [play('drum', number, 40, { pass: 0, then: inDrums }), playDrums(number, { pass: 0 }, 1e9)]
    one.tell(...all.flatMap((bar) => [play('click', bar, 4000, { pass: 0 }), play('guitar', bar, 40, { pass: 0 }), play('reverb', bar, 40, { pass: 0 }), play('delay', bar, 40, { pass: 0 }), ...loudGroup(bar)]))
    one.tell(edited('drums', 1))
    for (const beat of one.play(1, 2, () => ({ groupEdit: 1 }))) expect(beat.dark).toBe(loudestChanged)
  })
  test('a fader that was pushed up and put back: the reverb that it left hides nothing that is called open', () => {
    const one = session()
    one.play(1, 8, () => ({ more: 80, wet: 86, faderDb: 6 }))
    one.tell(mixer('guitar', { faderDb: -70 }), clock(1e6))
    for (const beat of one.play(1, 1, () => ({ more: 80, wet: 10, faderDb: -70 }))) expect(beat).toMatchObject({ dark: loudestChanged, drum: 'not known' })
  })
  test('a solo stays on the scale of the mix, and is not open where that hides something', () => {
    const one = session()
    const inSolo = all.flatMap((bar) => [
      play('drum', bar, 10, { pass: 2, soloed: ['drum'], then: inDrums }), playDrums(bar, { pass: 2, soloed: ['drum'] }), play('reverb', bar, 10, { pass: 2, soloed: ['drum'] }), play('delay', bar, 10, { pass: 2, soloed: ['drum'] }),
    ])
    one.play(1, 8, loudIn(80, 3, 4))
    one.tell(soloing('drum'), ...inSolo)
    const drum = () => look(one.model()).at(place(50), row(rowOf.drum))
    const before = drum()
    expect(one.shown().drum).toBe('open')
    one.tell(edited('guitar', 1, [3, 4]))
    expect(drum()).toEqual(before)
    expect(one.shown()).toMatchObject({ dark: loudestChanged, drum: 'not known' })
  })
  // Found by a reviewer on 2027-01-02, when such bars had stopped setting zero dB.
  test('a verse 18 dB below the chorus, and the loudest track is edited: no beat of the next play is brighter than without the edit', () => {
    const played = (isEdited: boolean) => {
      const one = session()
      const verse = (bar: number): Beat => ({ edit: isEdited ? 1 : 0, ...(bar <= 4 ? { quieter: 18 } : { more: 30 }) })
      one.play(1, 8, (bar) => ({ ...verse(bar), edit: 0 }))
      if (isEdited) one.tell(edited('guitar', 1))
      return one.play(1, 8, verse)
    }
    const [plain, edited_] = [played(false), played(true)]
    expect(edited_.map(({ click }) => click)).toEqual(plain.map(({ click }) => click))
    expect(new Set(plain.map(({ click }) => click)).size, 'the verse and the chorus differ').toBeGreaterThan(1)
    expect(edited_.at(-1)?.dark).toBe('open')
  })
})

describe('an accident that nothing explains', () => {
  test('feedback: it is open for no beat, also where it was not replayed, and right once all of it was', () => {
    const one = session()
    one.play(1, 8, loudIn(90, 3, 4))
    expect(one.shown()).toMatchObject({ click: -70, dark: 'open' })
    for (const beat of one.play(5, 8)) expect(beat).toMatchObject({ click: -70, dark: tooQuiet })
    const again = one.play(1, 8)
    expect(wrongFor(again), 'until the end of bar 4').toBe(15)
    for (const beat of again) expect([tooQuiet, 'open']).toContain(beat.dark)
    for (const beat of again) expect(beat.dark === 'open').toBe(beat.click === 0)
    expect(one.shown()).toEqual(right)
  })
  test('stopped, in a loop of which nothing can be seen', () => {
    const one = session()
    one.play(1, 8, loudIn(90, 3, 4))
    one.change((model) => looping(model, 6, 7))
    expect(one.shown()).toMatchObject({ click: -70, dark: tooQuiet })
  })
  test('a loud accident that leaves something in sight still sets zero, until its bar was heard again', () => {
    const one = session()
    one.play(1, 8, (bar, beat) => (bar === 3 && beat === 2 ? { more: 50 } : {}))
    expect(one.shown().click).toBe(-24)
    expect(wrongFor(one.play(1, 8))).toBe(11)
  })
})

describe('nothing of this in a normal song', () => {
  test.each([6, 20, 40])('an intro that is %d dB quieter than the chorus is open, before the chorus was heard and after it', (quieter) => {
    const one = session()
    const intro = (bar: number): Beat => (bar <= 4 ? { quieter } : {})
    for (const beat of [...one.play(1, 8, intro), ...one.play(1, 8, intro)]) expect(beat.dark).toBe('open')
    one.change((model) => looping(model, 1, 4))
    expect(one.shown().dark).toBe('open')
  })
  test('a rest in the whole mix is open, however long', () => {
    const one = session()
    for (const beat of one.play(1, 8, (bar) => (bar >= 3 ? { quieter: Infinity } : {}))) expect(beat.dark).toBe('open')
    one.change((model) => looping(model, 4, 8))
    expect(one.shown().dark).toBe('only silence')
  })
  test('a quiet track that is soloed is open around it, as in the mix', () => {
    const one = session()
    const quiet = { guitar: 1e-4 }
    one.tell(...all.flatMap((bar) => [play('click', bar, 1000), play('guitar', bar, quiet.guitar), play('drum', bar, 10, { then: inDrums }), play('reverb', bar, 0), play('delay', bar, 0), playDrums(bar)]), soloing('guitar'),
      ...all.flatMap((bar) => [play('guitar', bar, quiet.guitar, { pass: 2, soloed: ['guitar'] }), play('reverb', bar, 0, { pass: 2, soloed: ['guitar'] }), play('delay', bar, 0, { pass: 2, soloed: ['guitar'] })]))
    expect(one.shown().dark).toBe('open')
  })
})
