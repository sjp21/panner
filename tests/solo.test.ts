// A track's reverb, learned by solo: WALKTHROUGHS.md 5, and the second table in DESIGN.md, "What counts as heard".
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { inLufs, places, rows, type Model, type Picture } from '../src/core'
import {
  click, click_, delay, drum, drums, edited, everything, everythingWith, guitar, inDrums, level, mixer, named, play, playback, playSound, reverb, rowOf, sendChanged, set, soloing, song, sources, type Part,
} from './messages'
import { around, differences, listed, lit, loop, send, type Dot, type Knobs } from './song'

const at = (row: number, energy: number, step = 16): Dot => ({ row, step, energy })
const outline = (shown: Picture, id = 'guitar') => {
  const found = shown.track(named(id))
  if (found === 'not heard') throw new Error(`${id} was not heard`)
  const inside = rows.flatMap((row) => places.filter((place) => found.outline.at(place, row) === 'inside').map((place) => `row ${row}, place ${place}`))
  return { inside, missing: found.outline.reverbMissing }
}
/** The guitar feeds the reverb, and the reverb feeds the delay. All of them are 10 in every normal bar. */
const heard = send(set, [playback(true), ...everything(1, 2), playback(false)])
const own = around(`row ${rowOf.guitar}, place 50`)
const inReverb = around(`row ${rowOf.reverb}, place 50`)
const inDelay = around(`row ${rowOf.delay}, place 50`)

/** One bar with something soloed. The returns then play only its reverb: 5 and 3, unless said otherwise. */
const solo = (bar: number, who: string | readonly string[] = 'guitar', { reverb = 5, delay = 3, ...part }: Part & { readonly reverb?: number; readonly delay?: number } = {}) => {
  const all = { pass: 2, soloed: typeof who === 'string' ? [who] : who, ...part }
  return [play('guitar', bar, 10, all), play('reverb', bar, reverb, all), play('delay', bar, delay, all)]
}
/** Bar 1 with the guitar soloed, and its reverb only at 50L and 50R, this much at each. */
const onSides = (energy: number) => playSound('reverb', 1, [at(rowOf.reverb, energy, 0), at(rowOf.reverb, energy, 32)], { pass: 2, soloed: ['guitar'] })
const spreadOf = (shown: Picture) => {
  const found = shown.track(named('guitar'))
  return found === 'not heard' ? found : found.spread
}
const soloed = (...messages: readonly object[]) => send(heard, [playback(true), ...messages, playback(false)])
const bothMissing = { inside: own, missing: ['reverb', 'delay'] }
const bothLearned = { inside: [...inDelay, ...inReverb, ...own], missing: [] }

test('walkthrough 5: seeing one track with its reverb', () => {
  const before = loop(heard, 1)
  expect(outline(before)).toEqual(bothMissing)
  const during = send(heard, [soloing('guitar'), playback(true), ...solo(1)])
  expect(outline(loop(during, 1))).toEqual(bothLearned)
  for (const shown of [loop(send(during, [soloing()]), 1), loop(soloed(...solo(1)), 1)]) {
    expect(outline(shown)).toEqual(bothLearned)
    // The normal picture still has everyone's reverb.
    expect(level(shown, 'reverb')).toBe(-20)
    expect(differences(lit(shown), lit(before))).toEqual([])
    expect([shown.changed, shown.reverbBehind]).toEqual([[], false])
  }
})

describe('what the outline does with it', () => {
  test('a return that was silent in the solo is learned too', () => {
    expect(outline(loop(soloed(...solo(1, 'guitar', { delay: 0 })), 1))).toEqual({ inside: [...inReverb, ...own], missing: [] })
  })
  test('one return can be learned without the other', () => {
    const [, onReverb] = solo(1)
    expect(onReverb && outline(loop(soloed(onReverb), 1))).toEqual({ inside: [...inReverb, ...own], missing: ['delay'] })
  })
  test('it goes by its loudest bar', () => {
    // 44.9 dB below the click in bar 1, and silent in bar 2. On average it would be outside.
    const once = solo(1, 'guitar', { reverb: 1000 * 10 ** -4.49, delay: 0 })
    const model = soloed(...once)
    expect(outline(loop(model, 1)).inside).toEqual([...inReverb, ...own])
    expect(outline(loop(model, 1, 2)).inside).toEqual([...inReverb, ...own])
    expect(outline(loop(soloed(...once, ...solo(2, 'guitar', { reverb: 0, delay: 0 })), 1, 2)).inside).toEqual([...inReverb, ...own])
    expect(outline(loop(model, 2))).toEqual(bothMissing)
  })
  test('the spread has the average of the bars it was learned in', () => {
    // 1.3 on each side of the guitar's 10 is 10.3%. Half of that, with a silent bar, is 5.8%. The middle 80% counts.
    const once = [onSides(1.3)]
    const silent = solo(2, 'guitar', { reverb: 0, delay: 0 })
    expect(spreadOf(loop(soloed(...once), 1))).toEqual({ from: 0, to: 100 })
    expect(spreadOf(loop(soloed(...once), 1, 2))).toEqual({ from: 0, to: 100 })
    expect(spreadOf(loop(soloed(...once, ...silent), 1, 2))).toEqual({ from: 50, to: 50 })
  })
  test('the pan and fader of the return count', () => {
    const model = soloed(...solo(1))
    expect(outline(loop(send(model, [mixer('reverb', { pan: 20 })]), 1)).inside).toEqual([...inDelay, ...around(`row ${rowOf.reverb}, place 70`), ...own])
    // It is 23 dB below the click, so this takes it to just inside and just outside 45.
    expect(outline(loop(send(model, [mixer('reverb', { faderDb: -21.9 })]), 1)).inside).toEqual([...inDelay, ...inReverb, ...own])
    expect(outline(loop(send(model, [mixer('reverb', { faderDb: -22.1 })]), 1)).inside).toEqual([...inDelay, ...own])
    // An automated one is used as it was when the reverb was heard, in every stretch.
    const automated = mixer('reverb', { panAutomation: 'active' })
    const stretches = [-20, 20].flatMap((pan, i) => solo(1, 'guitar', { from: 2 * i, to: 2 * i + 2, then: [{ pan }] }).slice(1, 2))
    expect(outline(loop(send(soloed(...stretches), [automated]), 1)).inside).toEqual([...around(`row ${rowOf.reverb}, place 30`, `row ${rowOf.reverb}, place 70`), ...own])
  })
  test('a return that is off adds nothing, and nothing is missing', () => {
    expect(outline(loop(send(soloed(...solo(1)), [mixer('reverb', { on: false })]), 1))).toEqual({ inside: [...inDelay, ...own], missing: [] })
    expect(outline(loop(send(heard, [mixer('reverb', { on: false })]), 1))).toEqual({ inside: own, missing: ['delay'] })
  })
  test('a track that is off has none, and nothing is missing', () => {
    expect(outline(loop(send(soloed(...solo(1)), [mixer('guitar', { on: false })]), 1))).toEqual({ inside: [], missing: [] })
    expect(outline(loop(send(heard, [mixer('guitar', { on: false })]), 1))).toEqual({ inside: [], missing: [] })
  })
  test('the spread has it, and LUFS does not', () => {
    const wide = { ...play('reverb', 1, 0, { pass: 2, soloed: ['guitar'] }), sound: playSound('reverb', 1, [at(10, 5, 0), at(10, 5, 32)]).sound }
    const [before, after] = [loop(heard, 1), loop(soloed(wide), 1)].map((shown) => shown.track(named('guitar')))
    if (!before || !after || before === 'not heard' || after === 'not heard' || before.loudness === 'silent' || after.loudness === 'silent') throw new Error('nothing to test')
    expect([before.spread, after.spread]).toEqual([{ from: 50, to: 50 }, { from: 0, to: 100 }])
    expect(inLufs(after.loudness)).toBe(inLufs(before.loudness))
  })
  test('a group has the reverb of each track in it', () => {
    expect(outline(loop(heard, 1), 'drums').missing).toEqual(['reverb', 'delay'])
    const drumSolo = { pass: 2, soloed: ['drum'] }
    const model = soloed(play('drum', 1, 10, { ...drumSolo, then: inDrums }), play('reverb', 1, 5, drumSolo), play('delay', 1, 3, drumSolo))
    expect(outline(loop(model, 1), 'drums')).toEqual({ inside: [...inDelay, ...inReverb, ...around(`row ${rowOf.drum}, place 50`)], missing: [] })
    expect(outline(loop(model, 1))).toEqual(bothMissing)
    // With a second track in the group, its reverb is still missing, but only where that track was heard.
    const hat = { ...play('drum', 1, 10, { then: inDrums }), source: 'hat' }
    const quiet = send(model, [sources([click_, guitar, drum, listed('hat', { groups: ['drums'], feeds: ['reverb'] }), reverb, delay]), mixer('hat'), { ...hat, bar: 2, from: 4, to: 8 }])
    expect(outline(loop(quiet, 1), 'drums').missing).toEqual([])
    const two = send(quiet, [hat])
    expect(outline(loop(two, 1), 'drums')).toEqual({ inside: [...inDelay, ...inReverb, ...around(`row ${rowOf.drum}, place 50`)], missing: ['reverb', 'delay'] })
  })
  test('a return has its own on the return after it', () => {
    expect(outline(loop(heard, 1), 'reverb')).toEqual({ inside: inReverb, missing: ['delay'] })
    expect(outline(loop(heard, 1), 'delay')).toEqual({ inside: inDelay, missing: [] })
    // The solo moves partway, to a track that goes through the reverb. So what the delay plays then is not only the reverb's.
    const moved = soloed(...solo(1, 'reverb', { to: 2 }), ...solo(1, 'guitar', { from: 2 }))
    expect(outline(loop(moved, 1), 'reverb').missing).toEqual(['delay'])
  })
})

describe('a learned reverb goes up and down with the fader of its track', () => {
  // The click is 0 dB, so the guitar is at -20 with its fader at 0, and the outline ends 25 dB below that. The returns play this far
  // below the guitar: 0.1 dB less than `gap` at place 25, and 0.1 dB more at place 75. Where the guitar is `gap` above the end of
  // the outline, only the first is inside, unless the reverb is off by more than 0.1 dB.
  const gapAt = (faderDb: number) => 25 + faderDb
  /** What is inside with the guitar's fader here. */
  const edge = (gap = gapAt(0), faderDb = 0) => {
    const inReturn = [{ place: 25, below: gap - 0.1 }, { place: 75, below: gap + 0.1 }].filter(({ below }) => below <= gapAt(faderDb)).map(({ place }) => place)
    const returns = [rowOf.delay, rowOf.reverb].flatMap((row) => inReturn.flatMap((place) => around(`row ${row}, place ${place}`)))
    return { inside: [...returns, ...(gapAt(faderDb) >= 0 ? own : [])], missing: [] }
  }
  /** One bar of solo with the fader of the guitar here. `share` is how much of a bar's sound it has. */
  const soloAt = (faderDb: number, knobs: Knobs = {}, { share = 1, gap = gapAt(0), ...part }: Part & { readonly share?: number; readonly gap?: number } = {}) => {
    const all = { pass: 2, soloed: ['guitar'], ...part }
    const below = (db: number) => share * 10 * 10 ** ((faderDb - db) / 10)
    const returns = (['reverb', 'delay'] as const).map((id) => playSound(id, 1, [at(rowOf[id], below(gap - 0.1), 8), at(rowOf[id], below(gap + 0.1), 24)], all))
    return [mixer('guitar', { ...knobs, faderDb }), play('guitar', 1, 10 * share, { ...all, then: [{ ...knobs, faderDb }] }), ...returns]
  }
  test.each([
    { from: 0, to: 0 }, { from: 0, to: -20 }, { from: 0, to: 6 }, { from: -10, to: -10 }, { from: -10, to: -30 }, { from: -20, to: 0 },
  ])('soloed at $from dB, and now at $to dB', ({ from, to }) => {
    const gap = gapAt(to)
    expect(outline(loop(send(soloed(...soloAt(from, {}, { gap })), [mixer('guitar', { faderDb: to })]), 1))).toEqual(edge(gap, to))
  })
  test('the spread stays the same', () => {
    const wide = playSound('reverb', 1, [0, 8, 16, 24, 32].map((step) => at(rowOf.reverb, 0.1, step)), { pass: 2, soloed: ['guitar'] })
    expect(spreadOf(loop(soloed(wide), 1))).toEqual({ from: 50, to: 50 })
    expect(spreadOf(loop(send(soloed(wide), [mixer('guitar', { faderDb: -20 })]), 1))).toEqual({ from: 50, to: 50 })
  })
  test('by hand, partway through the solo: each part by its own amount', () => {
    const model = soloed(...soloAt(0, {}, { to: 2, share: 0.5 }), ...soloAt(-20, {}, { from: 2, share: 0.5 }), mixer('guitar'))
    expect(outline(loop(model, 1))).toEqual(edge())
  })
  test('an automated fader is in the reverb already, so where it is now changes nothing', () => {
    const active = { faderAutomation: 'active' } as const
    const automated = (gap: number) => send(set, [
      playback(true), ...click(1), play('guitar', 1, 10, { then: [{ ...active, faderDb: -10 }] }), playback(false), playback(true), ...soloAt(-10, active, { gap }), playback(false),
    ])
    for (const faderDb of [-10, -30, 0]) {
      expect(outline(loop(send(automated(gapAt(-10)), [mixer('guitar', { ...active, faderDb })]), 1))).toEqual(edge(gapAt(-10), -10))
      // Once it is taken over by hand, both go by where it is now.
      const gap = gapAt(faderDb)
      expect(outline(loop(send(automated(gap), [mixer('guitar', { faderAutomation: 'overridden', faderDb })]), 1))).toEqual(edge(gap, faderDb))
    }
  })
  test('an automated fader that moves during the solo: each part keeps the level it was heard at', () => {
    const active = { faderAutomation: 'active' } as const
    // Half at 0 dB and half at -20 is 0.505 of it, which is 2.97 dB less.
    const level = 10 * Math.log10(0.505)
    const gap = gapAt(level)
    const halves = [...soloAt(0, active, { to: 2, share: 0.5, gap }), ...soloAt(-20, active, { from: 2, share: 0.5, gap })]
    const normal = [{ to: 2, faderDb: 0 }, { from: 2, faderDb: -20 }].map(({ faderDb, ...part }) => play('guitar', 1, 5, { ...part, then: [{ ...active, faderDb }] }))
    const model = send(set, [playback(true), ...click(1), ...normal, playback(false), playback(true), ...halves, playback(false)])
    for (const faderDb of [0, -20, -60]) expect(outline(loop(send(model, [mixer('guitar', { ...active, faderDb })]), 1))).toEqual(edge(gap, level))
  })
  // One gap is at the end of the outline with the fader at 0, and the other at -20.
  test.each([{ gap: gapAt(0) }, { gap: gapAt(-20) }])('a fader that moves after the outline was seen, with the reverb $gap dB down', ({ gap }) => {
    const seen = soloed(...soloAt(0, {}, { gap }))
    expect(outline(loop(seen, 1))).toEqual(edge(gap))
    const down = send(seen, [mixer('guitar', { faderDb: -20 })])
    expect(outline(loop(down, 1))).toEqual(edge(gap, -20))
    // Its automation is turned on. Each bar then keeps what was heard, which was at 0 dB, and 20 dB louder than where the fader is now.
    const active = send(down, [mixer('guitar', { faderDb: -20, faderAutomation: 'active' })])
    expect(outline(loop(active, 1))).toEqual(edge(gap))
  })
  const holding = { faderAutomation: 'overridden', faderDb: 0 } as const
  const givenBack = { faderAutomation: 'active', faderDb: -10 } as const
  test.each([
    { name: 'all through the solo', messages: soloAt(0, holding) },
    { name: 'for the first part of the solo', messages: [...soloAt(0, holding, { to: 2, share: 0.5 }), ...soloAt(-10, givenBack, { from: 2, share: 0.5 })] },
    { name: 'for the last part of the solo', messages: [...soloAt(-10, givenBack, { to: 2, share: 0.5 }), ...soloAt(0, holding, { from: 2, share: 0.5 })] },
  ])('held by hand $name, and its automation is turned back on: it has to be learned again', ({ messages }) => {
    const back = send(soloed(...messages), [mixer('guitar', givenBack)])
    expect(outline(loop(back, 1))).toEqual(bothMissing)
    const again = send(back, [playback(true), ...soloAt(-10, givenBack, { pass: 3 }), playback(false)])
    expect(outline(loop(again, 1)).missing).toEqual([])
  })
  test('held by hand in only one of the bars: a section with that bar has to be learned again', () => {
    const inBar2 = solo(2, 'guitar').map((message) => ({ ...message, pass: 3 }))
    const model = soloed(...soloAt(0, holding), mixer('guitar', givenBack), ...inBar2)
    expect([loop(model, 1), loop(model, 2), loop(model, 1, 2)].map((shown) => outline(shown).missing)).toEqual([['reverb', 'delay'], [], ['reverb', 'delay']])
  })
  test('a return held by hand during the solo, and its automation is turned back on: it has to be learned again, and so does the one after it', () => {
    const held = { then: [{ faderAutomation: 'overridden' }] } as const
    const [, onReverb, onDelay] = solo(1, 'guitar', held)
    const [, , plainDelay] = solo(1)
    const model = onReverb && onDelay && plainDelay && soloed(mixer('reverb', { faderAutomation: 'overridden' }), onReverb, plainDelay)
    expect(model && outline(loop(model, 1))).toEqual(bothLearned)
    expect(model && outline(loop(send(model, [mixer('reverb', { faderAutomation: 'active', faderDb: -10 })]), 1))).toEqual(bothMissing)
  })
  test('all the way down and up again', () => {
    const down = send(soloed(...soloAt(0)), [mixer('guitar', { faderDb: '-inf' })])
    expect(outline(loop(down, 1))).toEqual({ inside: [], missing: [] })
    expect(outline(loop(send(down, [mixer('guitar')]), 1))).toEqual(edge())
  })
  // Live's fader goes from about -70 dB straight to -inf.
  test.each([{ faderDb: '-inf', want: bothMissing }, { faderDb: -100, want: bothMissing }, { faderDb: -99, want: { inside: own, missing: [] } }] as const)('a solo with the fader at $faderDb', ({ faderDb, want }) => {
    const model = send(heard, [mixer('guitar', { faderDb }), playback(true), ...solo(1, 'guitar', { reverb: 0, delay: 0 }), playback(false)])
    expect(outline(loop(send(model, [mixer('guitar')]), 1))).toEqual(want)
  })
  test.each(['none', 'active'] as const)('nor does a solo where it is all the way down for a part: automation %s', (faderAutomation) => {
    const knobs = { faderAutomation }
    const [, , ...silent] = solo(1, 'guitar', { from: 2, reverb: 0, delay: 0 })
    const model = soloed(...soloAt(0, knobs, { to: 2, share: 0.5 }), mixer('guitar', { ...knobs, faderDb: '-inf' }), ...silent, mixer('guitar'))
    expect(outline(loop(model, 1))).toEqual(bothMissing)
  })
  test('the fader of another track does nothing to it', () => {
    expect(outline(loop(send(soloed(...soloAt(0)), [mixer('drum', { faderDb: -20 }), mixer('drums', { faderDb: -20 })]), 1))).toEqual(edge())
  })
  test('in the main picture, only the track itself goes down', () => {
    const shown = loop(send(soloed(...soloAt(0)), [mixer('guitar', { faderDb: -20 })]), 1)
    expect([level(shown, 'guitar'), level(shown, 'reverb'), level(shown, 'delay')]).toEqual([-40, -20, -20])
  })
})

describe('automated switches during the solo', () => {
  const isOn = { onAutomation: 'active' } as const
  const isOff = { onAutomation: 'active', on: false } as const
  const held = { onAutomation: 'overridden' } as const
  type Who = 'guitar' | 'reverb' | 'drums'
  /** One bar in which this has these sliders: played, and with only one track soloed. What is off sends nothing, and the delay only hears the reverb. The guitar is soloed itself, so it sounds all the same: LIVE_CHECKLIST.md, "What is off, and a solo". */
  const inBar = (who: Who, bar: number, knobs: Knobs, pass: number, track = who === 'drums' ? 'drum' : 'guitar') => {
    const isSilent = knobs.on === false && who !== 'guitar'
    const [, ...returns] = solo(bar, track, { pass, ...(isSilent && { reverb: 0, delay: 0 }) })
    const switched = returns.map((message) => (message.source === who ? { ...message, mixers: play('reverb', bar, 0, { then: [knobs] }).mixers } : message))
    return { played: [mixer(who, knobs), ...everythingWith(bar, { [who]: knobs }, { pass })], soloed: [mixer(who, knobs), ...switched] }
  }
  /** These bars played in one go, and then soloed in one go. */
  const learn = (model: Model, pass: number, ...bars: readonly ReturnType<typeof inBar>[]) => send(model, [
    playback(true), ...bars.flatMap(({ played }) => played), playback(false), playback(true), ...bars.flatMap(({ soloed }) => soloed.map((message) => ('pass' in message ? { ...message, pass: pass + 1 } : message))), playback(false),
  ])

  test.each([{ who: 'guitar', whereOff: [] }, { who: 'reverb', whereOff: own }] as const)('automation has the $who off in one bar: that bar teaches silence, and the next one the reverb', ({ who, whereOff }) => {
    const model = learn(set, 1, inBar(who, 1, isOff, 1), inBar(who, 2, isOn, 1))
    // Also with the song stopped where it is off.
    for (const now of [model, send(model, [mixer(who, isOff)])]) {
      expect(outline(loop(now, 1))).toEqual({ inside: whereOff, missing: [] })
      expect(outline(loop(now, 2))).toEqual(bothLearned)
    }
  })
  test('off partway through the bar, it is learned with what played before', () => {
    const [, ...first] = solo(1, 'guitar', { to: 2 })
    const [, ...second] = solo(1, 'guitar', { from: 2, reverb: 0, delay: 0 })
    const model = send(learn(set, 1, inBar('guitar', 1, isOn, 1)), [edited('guitar', 0), playback(true), mixer('guitar', isOn), ...first, mixer('guitar', isOff), ...second, playback(false)])
    expect(outline(loop(model, 1))).toEqual(bothLearned)
  })
  const row = (id: 'reverb' | 'delay') => rowOf[id]
  describe('over a section where it is off in one bar', () => {
    /** In bar 1 it is on, with this reverb. In bar 2 it is off. */
    const offInBar2 = (...reverbs: readonly ReturnType<typeof playSound>[]) => {
      const model = learn(set, 1, { ...inBar('guitar', 1, isOn, 1), soloed: [mixer('guitar', isOn), ...reverbs] }, inBar('guitar', 2, isOff, 1))
      return [loop(model, 1), loop(model, 1, 2)]
    }
    test('the outline is the same as where it is on', () => {
      // 44.9 and 45.1 dB below the click.
      const quiet = (['reverb', 'delay'] as const).map((id) => playSound(id, 1, [at(row(id), 1000 * 10 ** -4.49, 8), at(row(id), 1000 * 10 ** -4.51, 24)], { pass: 2, soloed: ['guitar'] }))
      const edge = { inside: [...around(`row ${rowOf.delay}, place 25`), ...around(`row ${rowOf.reverb}, place 25`), ...own], missing: [] }
      expect(offInBar2(...quiet).map((shown) => outline(shown))).toEqual([edge, edge])
    })
    // Against the guitar's 10 that is 10.3% and 9.7% on each side, also when both are halved. The middle 80% counts.
    test.each([{ side: 1.3, want: { from: 0, to: 100 } }, { side: 1.2, want: { from: 50, to: 50 } }])('and so is the spread, because the reverb is as loud against the track: $side on each side', ({ side, want }) => {
      expect(offInBar2(onSides(side)).map(spreadOf)).toEqual([want, want])
    })
  })
  test('turned on by hand where automation had it off, the reverb has to be learned again', () => {
    const model = learn(set, 1, inBar('guitar', 1, isOff, 1), inBar('guitar', 2, isOn, 1))
    const byHand = send(model, [mixer('guitar', held)])
    expect(outline(loop(byHand, 1)).missing).toEqual(['reverb', 'delay'])
    expect(outline(loop(byHand, 2))).toEqual(bothLearned)
  })
  test('a return turned on by hand where automation had it off: the return after it has to be learned again too', () => {
    const model = learn(set, 1, inBar('reverb', 1, isOff, 1), inBar('reverb', 2, isOn, 1))
    const byHand = send(model, [mixer('reverb', held)])
    expect(outline(loop(byHand, 1))).toEqual(bothMissing)
    expect(outline(loop(byHand, 2))).toEqual(bothLearned)
  })
  test.each(['guitar', 'reverb', 'drums'] as const)('off by hand for a part of the bar, and then off by its automation, the %s teaches nothing, and what was learned stays', (who) => {
    const track = who === 'drums' ? 'drum' : 'guitar'
    const learned = learn(set, 1, inBar(who, 1, isOn, 1))
    const before = outline(loop(learned, 1), track)
    expect(before.missing).toEqual([])
    const off = { onAutomation: 'overridden', on: false } as const
    // The delay is the last return, and hears nothing.
    const silent = (part: Part) => play('delay', 1, 0, { pass: 3, soloed: [track], ...part })
    const again = send(learned, [mixer(who, off), playback(true), silent({ to: 2 }), mixer(who, isOff), silent({ from: 2 }), playback(false), mixer(who, isOn)])
    expect(outline(loop(again, 1), track)).toEqual(before)
  })
  test('the switch of an outer group was held by hand in the solo', () => {
    const around = [...inDrums, { group: 'band' }]
    const model = send(set, [
      sources([click_, { ...drum, groups: ['drums', 'band'] }, reverb, delay], [drums, { ...drums, id: 'band' }]), mixer('band', held), playback(true), play('drum', 1, 10, { then: around }), playback(false),
      playback(true), ...solo(1, 'drum').slice(1), playback(false),
    ])
    expect(outline(loop(model, 1), 'drum').missing).toEqual([])
    expect(outline(loop(send(model, [mixer('band', isOff)]), 1), 'drum').missing).toEqual(['reverb', 'delay'])
  })
  test.each([
    { who: 'guitar', slider: 'switch', byHand: held, automated: isOff }, { who: 'drums', slider: 'switch', byHand: held, automated: isOff }, { who: 'reverb', slider: 'switch', byHand: held, automated: isOn },
    { who: 'guitar', slider: 'pan', byHand: { panAutomation: 'overridden' }, automated: { panAutomation: 'active' } }, { who: 'reverb', slider: 'pan', byHand: { panAutomation: 'overridden' }, automated: { panAutomation: 'active' } },
  ] as const)('the $slider of the $who was held by hand in the solo: it has to be learned again when its automation is turned back on', ({ who, byHand, automated }) => {
    const id = who === 'drums' ? 'drum' : 'guitar'
    const missing = (model: Model) => outline(loop(model, 1), id).missing
    const model = learn(set, 1, inBar(who, 1, byHand, 1))
    expect(missing(model)).toEqual([])
    const back = send(model, [mixer(who, automated)])
    expect(missing(back)).toEqual(['reverb', 'delay'])
    expect(missing(learn(back, 3, inBar(who, 1, automated, 3)))).toEqual([])
  })
})

describe('what is not learned', () => {
  const [half, rest, late] = [{ to: 2 }, { from: 2 }, { beganBeforeChange: true }]
  const onTheWay = { ...rest, ...late }
  test.each([
    { name: 'something else is soloed too', messages: solo(1, ['guitar', 'drum']) },
    { name: 'a group is soloed', messages: solo(1, 'drums') },
    { name: 'another track is soloed', messages: solo(1, 'drum') },
    { name: 'nothing is soloed', messages: solo(1, []) },
    { name: 'the solo starts partway', messages: [...solo(1, [], half), ...solo(1, 'guitar', rest)] },
    { name: 'the solo ends partway', messages: [...solo(1, 'guitar', half), ...solo(1, [], rest)] },
    { name: 'the solo moves to another track partway', messages: [...solo(1, 'guitar', half), ...solo(1, 'drum', rest)] },
    { name: 'only part of the bar plays', messages: solo(1, 'guitar', rest) },
    { name: 'playback jumps', messages: [...solo(1, 'guitar', half), ...solo(1, 'guitar', { ...rest, pass: 3 })] },
    { name: 'playback stops', messages: [...solo(1, 'guitar', half), playback(false), playback(true), ...solo(1, 'guitar', rest)] },
    { name: 'the returns are off', messages: solo(1, 'guitar', { then: [{ on: false }] }) },
    { name: 'the track is edited partway', messages: [...solo(1, 'guitar', half), edited('guitar', 1, [1]), ...solo(1, 'guitar', onTheWay)] },
    { name: 'its send changes partway', messages: [...solo(1, 'guitar', half), sendChanged('guitar', 'reverb'), ...solo(1, 'guitar', onTheWay)] },
    { name: 'it goes into a group partway', messages: [...solo(1, 'guitar', half), sources([click_, { ...guitar, groups: ['drums'] }, drum, reverb, delay]), ...solo(1, 'guitar', onTheWay)] },
    { name: 'it is turned on partway', messages: [mixer('guitar', { on: false }), ...solo(1, 'guitar', half), mixer('guitar'), ...solo(1, 'guitar', onTheWay)] },
    { name: 'it is turned on partway, and the first half comes in late', messages: [mixer('guitar', { on: false }), mixer('guitar'), ...solo(1, 'guitar', { ...half, ...late }), ...solo(1, 'guitar', rest)] },
    { name: 'the track is edited partway, and the first half comes in late', messages: [edited('guitar', 1, [1]), ...solo(1, 'guitar', { ...half, ...late }), ...solo(1, 'guitar', rest)] },
  ])('$name', ({ messages }) => {
    expect(outline(loop(soloed(...messages), 1))).toEqual(bothMissing)
  })
  test('a send to one return that changes partway leaves the other', () => {
    const change = sendChanged('guitar', 'delay')
    expect(outline(loop(soloed(...solo(1, 'guitar', half), change, ...solo(1, 'guitar', onTheWay)), 1))).toEqual({ inside: [...inReverb, ...own], missing: ['delay'] })
  })
  test('a track that is off teaches nothing', () => {
    expect(outline(loop(send(heard, [mixer('guitar', { on: false }), playback(true), ...solo(1), playback(false), mixer('guitar')]), 1))).toEqual(bothMissing)
  })
  test('what comes through a return that is off', () => {
    const off = mixer('reverb', { on: false })
    // The delay is on, but silent, because it only hears the reverb.
    const [, , silent] = solo(1, 'guitar', { delay: 0 })
    expect(silent && outline(loop(send(heard, [off, playback(true), silent, playback(false), mixer('reverb')]), 1))).toEqual(bothMissing)
    // A return after it that is off takes nothing away from the reverb itself.
    const [, onReverb] = solo(1)
    expect(onReverb && outline(loop(send(heard, [mixer('delay', { on: false }), playback(true), onReverb, playback(false), mixer('delay')]), 1))).toEqual({ inside: [...inReverb, ...own], missing: ['delay'] })
    // On again partway through the bar.
    const [, , delayHalf] = solo(1, 'guitar', { ...half, delay: 0 })
    const [, , delayRest] = solo(1, 'guitar', onTheWay)
    expect(delayHalf && delayRest && outline(loop(soloed(off, delayHalf, mixer('reverb'), delayRest), 1))).toEqual(bothMissing)
  })
  test('but a fader that moves partway changes nothing', () => {
    expect(outline(loop(soloed(...solo(1, 'guitar', half), mixer('guitar', { faderDb: -1 }), ...solo(1, 'guitar', onTheWay)), 1))).toEqual(bothLearned)
  })
  test('nor does a send that its automation moves partway', () => {
    expect(outline(loop(soloed(...solo(1, 'guitar', half), sendChanged('guitar', 'reverb', 'active'), ...solo(1, 'guitar', onTheWay)), 1))).toEqual(bothLearned)
  })
  test('the bar after an edit is learned again', () => {
    const spoiled = [edited('guitar', 1, [1]), ...solo(1, 'guitar', { ...half, ...late }), ...solo(1, 'guitar', rest)]
    expect(outline(loop(soloed(...spoiled, ...solo(1, 'guitar', { pass: 3 })), 1))).toEqual(bothLearned)
    // An edit while the song stands still spoils nothing.
    expect(outline(loop(send(heard, [edited('guitar', 1, [2]), playback(true), ...solo(1)]), 1))).toEqual(bothLearned)
    // Nor does one that was made before the solo, while the song played.
    expect(outline(loop(soloed(edited('guitar', 1, [2]), ...solo(2, []), ...solo(1)), 1))).toEqual(bothLearned)
  })
})

describe('what makes it unlearned, or leaves it', () => {
  const model = soloed(...solo(1))
  const relisted = (more: object) => sources([click_, { ...guitar, ...more }, drum, reverb, delay])
  const onlyReverb = { inside: [...inReverb, ...own], missing: ['delay'] }
  test.each([
    { name: 'the track is edited', messages: [edited('guitar', 1)], want: bothMissing },
    { name: 'the track is edited in this bar', messages: [edited('guitar', 1, [1])], want: bothMissing },
    { name: 'the track is edited in another bar', messages: [edited('guitar', 1, [2])], want: bothLearned },
    { name: 'another track is edited', messages: [edited('drum', 1), edited('drums', 1)], want: bothLearned },
    { name: 'its send changes', messages: [sendChanged('guitar', 'reverb')], want: bothMissing },
    { name: 'its send is moved by its automation', messages: [sendChanged('guitar', 'reverb', 'active')], want: bothLearned },
    { name: 'its send is taken over from its automation', messages: [sendChanged('guitar', 'reverb', 'active'), sendChanged('guitar', 'reverb', 'overridden')], want: bothMissing },
    {
      name: 'the automation of its send is turned back on, after a solo without it',
      messages: [sendChanged('guitar', 'reverb', 'overridden'), playback(true), ...solo(1, 'guitar', { pass: 3 }), playback(false), sendChanged('guitar', 'reverb', 'active')], want: bothMissing,
    },
    { name: 'its send to the second return changes', messages: [sendChanged('guitar', 'delay')], want: onlyReverb },
    { name: 'the send of the first return to the second changes', messages: [sendChanged('reverb', 'delay')], want: onlyReverb },
    { name: 'the send of another track changes', messages: [sendChanged('drum', 'reverb')], want: bothLearned },
    { name: 'a device is added to the second return', messages: [edited('delay', 1)], want: onlyReverb },
    // The second return hears it through the first.
    { name: 'a device is added to the first return', messages: [edited('reverb', 1)], want: bothMissing },
    { name: 'the tempo changes', messages: [song({ tempo: 90 })], want: bothMissing },
    { name: 'its pan and fader move', messages: [mixer('guitar', { pan: 1, faderDb: -1 }), mixer('guitar')], want: bothLearned },
    { name: 'it is turned off and on', messages: [mixer('guitar', { on: false }), mixer('guitar')], want: bothLearned },
    { name: 'it is renamed', messages: [relisted({ label: 'Lead' })], want: bothLearned },
    { name: 'it goes into a group', messages: [relisted({ groups: ['drums'] })], want: bothMissing },
    { name: 'it no longer feeds the return', messages: [relisted({ feeds: [] })], want: { inside: own, missing: [] } },
    { name: 'it feeds the return again', messages: [relisted({ feeds: [] }), relisted({})], want: bothMissing },
    { name: 'the bar is played without a solo', messages: [playback(true), play('reverb', 1, 7, { pass: 3 }), play('delay', 1, 7, { pass: 3 })], want: bothLearned },
    { name: 'it is soloed again', messages: [playback(true), ...solo(1, 'guitar', { reverb: 0, pass: 3 })], want: { inside: [...inDelay, ...own], missing: [] } },
    { name: 'another track is soloed', messages: [playback(true), ...solo(1, 'drum', { reverb: 0, delay: 0, pass: 3 })], want: bothLearned },
    { name: 'the second return is deleted', messages: [sources([click_, guitar, drum, { ...reverb, feeds: [] }])], want: { inside: [...inReverb, ...own], missing: [] } },
    { name: 'the return in between is deleted', messages: [sources([click_, { ...guitar, feeds: ['delay'] }, { ...drum, feeds: [] }, delay])], want: { inside: own, missing: ['delay'] } },
    { name: 'it also feeds the second return directly', messages: [relisted({ feeds: ['reverb', 'delay'] })], want: onlyReverb },
    { name: 'the second return comes back', messages: [sources([click_, guitar, drum, { ...reverb, feeds: [] }]), sources(), mixer('delay')], want: onlyReverb },
    { name: 'it is deleted and comes back', messages: [sources([click_, drum, reverb, delay]), sources(), mixer('guitar'), playback(true), play('guitar', 1, 10, { pass: 3 })], want: bothMissing },
  ])('$name', ({ messages, want }) => {
    expect(outline(loop(model, 1))).toEqual(bothLearned)
    expect(outline(loop(send(model, messages), 1))).toEqual(want)
  })
  test('a return in between is deleted, and the track still feeds the next one directly', () => {
    const both = { ...guitar, feeds: ['reverb', 'delay'] }
    const learned = send(heard, [sources([click_, both, drum, reverb, delay]), playback(true), ...solo(1), playback(false)])
    expect(outline(loop(learned, 1))).toEqual(bothLearned)
    expect(outline(loop(send(learned, [sources([click_, { ...guitar, feeds: ['delay'] }, { ...drum, feeds: [] }, delay])]), 1))).toEqual({ inside: own, missing: ['delay'] })
  })
  test('two sends of a track that are held by hand: each counts when its automation is turned back on', () => {
    const hold = (to: string) => sendChanged('guitar', to, 'overridden')
    const held = soloed(sources([click_, { ...guitar, feeds: ['reverb', 'delay'] }, drum, { ...reverb, feeds: [] }, delay]), hold('reverb'), hold('delay'), ...solo(2, []), ...solo(1))
    expect(outline(loop(held, 1))).toEqual(bothLearned)
    const reverbBack = send(held, [sendChanged('guitar', 'reverb', 'active')])
    expect(outline(loop(reverbBack, 1))).toEqual({ inside: [...inDelay, ...own], missing: ['reverb'] })
    expect(outline(loop(send(reverbBack, [sendChanged('guitar', 'delay', 'active')]), 1))).toEqual(bothMissing)
    const delayBack = send(held, [sendChanged('guitar', 'delay', 'active')])
    expect(outline(loop(send(delayBack, [sendChanged('guitar', 'reverb', 'active')]), 1))).toEqual(bothMissing)
  })
  test('a device or a send on the group a track sits in', () => {
    const drumSolo = { pass: 2, soloed: ['drum'] }
    const learned = soloed(play('reverb', 1, 5, drumSolo), play('delay', 1, 3, drumSolo))
    const drumAt = around(`row ${rowOf.drum}, place 50`)
    expect(outline(loop(learned, 1), 'drum')).toEqual({ inside: [...inDelay, ...inReverb, ...drumAt], missing: [] })
    for (const message of [edited('drums', 1), sendChanged('drums', 'reverb')]) {
      expect(outline(loop(send(learned, [message]), 1), 'drum')).toEqual({ inside: drumAt, missing: ['reverb', 'delay'] })
    }
  })
})

test('random orders of soloing, editing and moving give what the table says', async () => {
  const tracks = ['guitar', 'drum'] as const
  const returns = ['reverb', 'delay'] as const
  const track = fc.constantFrom(...tracks)
  const onReturn = fc.constantFrom(...returns)
  const bar = fc.constantFrom(1, 2)
  // Only this spot of the return sounds, so the outline tells which solo it comes from.
  const place = fc.constantFrom(0, 8, 16, 24, 32)
  const step = fc.oneof(
    { weight: 6, arbitrary: fc.record({ do: fc.constant('solo'), who: track, bar, place, how: fc.constantFrom('whole', 'whole', 'whole', 'halves', 'with another', 'starts late', 'ends early') }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('edit track'), who: track, bars: fc.oneof(fc.constant('all' as const), fc.uniqueArray(bar)) }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('edit return'), onReturn }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('send'), who: track, onReturn }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant('move'), who: track, pan: fc.integer({ min: -50, max: 50 }) }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('play') , bar }) },
  )
  const twoTracks = send(heard, [sources([click_, guitar, { ...listed('drum', { feeds: ['delay', 'reverb'] }) }, { ...reverb, feeds: [] }, delay]), mixer('drum'), play('drum', 1, 10), play('drum', 2, 10)])
  const feeds = { guitar: ['reverb'], drum: ['reverb', 'delay'] }
  await fc.assert(fc.property(fc.array(step, { minLength: 1, maxLength: 20 }), (steps) => {
    const learned = new Map<string, number>()
    const forget = (who: string, back: string, bars: readonly number[]) => { for (const bar of bars) learned.delete(`${who} ${back} ${bar}`) }
    let [pass, edit] = [10, 0]
    // A known one first, so that there is always something to find.
    const known = { do: 'solo', who: 'drum', bar: 1, place: 8, how: 'whole' } as const
    const messages = [known, ...steps].flatMap((step): object[] => {
      pass++
      switch (step.do) {
        case 'solo': {
          const { who, bar, place, how } = step
          const parts: Part[] = how === 'whole' ? [{ soloed: [who] }]
            : how === 'halves' ? [{ to: 2, soloed: [who] }, { from: 2, soloed: [who] }]
            : how === 'with another' ? [{ soloed: [...tracks] }]
            : how === 'starts late' ? [{ to: 2 }, { from: 2, soloed: [who] }]
            : [{ to: 2, soloed: [who] }, { from: 2 }]
          if (how === 'whole' || how === 'halves') for (const back of feeds[who]) learned.set(`${who} ${back} ${bar}`, place)
          return [playback(true), ...parts.flatMap((part) => returns.map((back) => ({ ...playSound(back, bar, [at(rowOf[back], 5, place)], { ...part, edit, pass }) }))), playback(false)]
        }
        case 'edit track':
          for (const back of returns) forget(step.who, back, step.bars === 'all' ? [1, 2] : step.bars)
          return [edited(step.who, ++edit, step.bars)]
        case 'edit return':
          for (const who of tracks) forget(who, step.onReturn, [1, 2])
          return [edited(step.onReturn, ++edit)]
        case 'send':
          forget(step.who, step.onReturn, [1, 2])
          return [sendChanged(step.who, step.onReturn)]
        case 'move':
          return [mixer(step.who, { pan: step.pan })]
        case 'play':
          return [playback(true), ...returns.map((back) => play(back, step.bar, 9, { pass, edit })), playback(false)]
      }
    })
    const model: Model = send(twoTracks, messages)
    for (const bar of [1, 2]) {
      const shown = loop(model, bar)
      for (const who of tracks) {
        const { inside, missing } = outline(shown, who)
        const backs = feeds[who].map((back) => ({ back, place: learned.get(`${who} ${back} ${bar}`) }))
        const want = backs.flatMap(({ back, place }) => (place === undefined ? [] : around(`row ${back === 'reverb' ? rowOf.reverb : rowOf.delay}, place ${Math.round((place * 100) / 32)}`)))
        expect(new Set(inside.filter((spot) => !spot.startsWith(`row ${rowOf[who]},`)))).toEqual(new Set(want))
        expect(new Set(missing)).toEqual(new Set(backs.filter(({ place }) => place === undefined).map(({ back }) => back)))
      }
    }
  }))
})
