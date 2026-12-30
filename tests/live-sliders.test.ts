// Pans, faders, switches, sends and playback, followed in the pretend Live: HANDOFF.md, "What it sends".
import { describe, expect, test } from 'vitest'
import { entry, listIn, listOf, kinds, manners, mixerIn, only, open, raws } from './following'
import type { PretendLive, Slider, Track } from './pretend-live'
import { mixerMessage } from './song'

const aNumber: unknown = expect.any(Number)
const near = (number: number): unknown => expect.closeTo(number, 6)
const sendOf = ({ sends }: Track, number: number): Slider => {
  const send = sends[number]
  if (!send) throw new Error(`there is no send ${number}`)
  return send
}
/** A guitar, a kick in the drums, and two returns. */
const small = (live: PretendLive) => {
  const [guitar, kick] = [live.addTrack({ name: 'Guitar' }), live.addTrack({ name: 'Kick' })]
  const drums = live.makeGroup('Drums', [kick])
  return { guitar, kick, drums, reverb: live.addReturn('Reverb'), delay: live.addReturn('Delay') }
}
const everyone = ['guitar', 'kick', 'drums', 'reverb'] as const

describe.each(manners)('first reports $first', (how) => {
  describe('the mixer', () => {
    test.each([
      { fader: 1, faderDb: 6 }, { fader: 0.7, faderDb: -6 }, { fader: 0.55, faderDb: -12 }, { fader: 0.4, faderDb: -18 }, { fader: 0.3024, faderDb: -24 }, { fader: 0.157, faderDb: -40 },
    ])('a fader at $fader is $faderDb dB', ({ fader, faderDb }) => {
      const { live, after, guitar } = open(how, small)
      const got = after(() => live.turn(guitar.fader, fader))
      expect(kinds(got)).toEqual(['mixer moved'])
      expect(mixerIn(got, guitar)).toEqual({ ...mixerMessage(), faderDb: near(faderDb) })
    })
    test('a fader all the way down', () => {
      const { live, after, guitar } = open(how, small)
      expect(mixerIn(after(() => live.turn(guitar.fader, 0)), guitar)).toEqual(mixerMessage({ faderDb: '-inf' }))
    })
    test.each([{ slider: 1, pan: 50 }, { slider: -1, pan: -50 }, { slider: 0.62, pan: 31 }, { slider: -0.165, pan: -8.25 }])('a pan at $slider is exactly $pan', ({ slider, pan }) => {
      const { live, after, guitar } = open(how, small)
      const got = after(() => live.turn(guitar.pan, slider))
      expect(only(got, 'mixer moved')).toHaveLength(1)
      expect(mixerIn(got, guitar)).toEqual({ ...mixerMessage(), pan: near(pan) })
    })
    test.each(everyone)('the pan and the switch of the %s are followed', (who) => {
      const { live, after, ...set } = open(how, small)
      expect(raws(after(() => live.turn(set[who].pan, -0.5)))).toEqual([{ kind: 'mixer moved', of: set[who].id, mixer: mixerMessage({ pan: -25 }) }])
      expect(raws(after(() => live.turn(set[who].switch, 0)))).toEqual([{ kind: 'mixer moved', of: set[who].id, mixer: mixerMessage({ pan: -25, on: false }) }])
      expect(raws(after(() => live.turn(set[who].switch, 1)))).toEqual([{ kind: 'mixer moved', of: set[who].id, mixer: mixerMessage({ pan: -25 }) }])
    })
    test('two pans moved together both arrive', () => {
      const { live, after, guitar, kick } = open(how, small)
      const got = after(() => {
        live.turn(guitar.pan, 0.25)
        live.turn(kick.pan, 0.5)
      })
      expect([mixerIn(got, guitar), mixerIn(got, kick)]).toEqual([mixerMessage({ pan: 12.5 }), mixerMessage({ pan: 25 })])
      expect(got).toHaveLength(2)
    })
    test('a slow drag is followed on the way, and ends in the right place', () => {
      const { live, guitar, news } = open(how, small)
      for (let i = 1; i <= 200; i += 1) {
        live.turn(guitar.pan, i / 200)
        live.wait(10)
        // Every quarter of a second something has to have come. The rest of the checks see that it was not too often.
        if (i % 30 === 0) expect(only(news(), 'mixer moved').length).toBeGreaterThan(0)
      }
      live.wait(300)
      expect(mixerIn(news(), guitar)).toEqual(mixerMessage({ pan: 50 }))
    })
    test('a move and back at once ends where it began', () => {
      const { live, sent, guitar } = open(how, small)
      live.turn(guitar.pan, 0.5)
      live.wait(20)
      live.turn(guitar.pan, 0)
      live.wait(300)
      expect(mixerIn(sent, guitar)).toEqual(mixerMessage())
    })
  })

  describe('silence', () => {
    test('everything that is said again', () => {
      const { live, after } = open(how, (live) => {
        const set = small(live)
        live.turn(set.guitar.pan, 0.3)
        live.turn(set.kick.fader, 0.2)
        live.automate(sendOf(set.guitar, 0), () => 0.4)
        live.turn(sendOf(set.guitar, 0), 0.7)
        live.addClip(set.guitar, 0, 8)
        return set
      })
      expect(raws(after(() => live.repeatEverything()))).toEqual([])
    })
    test('the tool, its own track, and a MIDI track without an instrument', () => {
      const { live, after, silent } = open(how, (live) => ({ ...small(live), silent: live.addTrack({ midi: true }) }))
      expect(raws(after(() => {
        for (const track of [live.toolTrack, silent]) {
          live.turn(track.pan, 0.5)
          live.turn(track.switch, 0)
          live.turn(sendOf(track, 0), 0.5)
          live.rename(track, 'Another name')
          live.setSolo(track, true)
        }
      }))).toEqual([])
    })
  })

  describe('automation', () => {
    const ramp = (beat: number) => Math.min(1, beat / 16)
    test('a pan that moves by itself while playing', () => {
      const { live, guitar, news } = open(how, (live) => {
        const set = small(live)
        live.automate(set.guitar.pan, ramp)
        return set
      })
      live.play()
      live.wait(4000)
      // 8 beats at 120 beats a minute, so it is halfway. A report can be a quarter of a second old, which is half a beat.
      const got = news()
      const pans = only(got, 'mixer moved').flatMap(({ message }) => (message.kind === 'mixer moved' ? [message.mixer.pan] : []))
      expect(pans.length).toBeGreaterThan(12)
      expect(pans.at(-1)).toBeGreaterThan(23)
      expect(pans.at(-1)).toBeLessThanOrEqual(25.01)
      expect(mixerIn(got, guitar)).toMatchObject({ panAutomation: 'active', faderAutomation: 'none', onAutomation: 'none' })
      live.stop()
      live.wait(300)
      expect(mixerIn(news(), guitar)).toMatchObject({ pan: near(guitar.pan.value * 50) })
    })
    test('clicking around in a stopped song moves it too, and says that automation did it', () => {
      const { live, after, guitar } = open(how, (live) => {
        const set = small(live)
        live.automate(set.guitar.pan, ramp)
        return set
      })
      expect(raws(after(() => live.clickAt(4)))).toEqual([{ kind: 'mixer moved', of: guitar.id, mixer: mixerMessage({ pan: 12.5, panAutomation: 'active' }) }])
    })
    test.each([
      { what: 'pan', name: 'panAutomation', held: { pan: -25 }, to: -0.5 },
      { what: 'fader', name: 'faderAutomation', held: { faderDb: 6 }, to: 1 },
      { what: 'switch', name: 'onAutomation', held: { on: false }, to: 0 },
    ] as const)('taking over the $what by hand, and giving it back', ({ what, name, held, to }) => {
      const { live, after, guitar } = open(how, small)
      const atRest = guitar[what].value
      expect(mixerIn(after(() => live.automate(guitar[what], () => atRest)), guitar)).toEqual(mixerMessage({ [name]: 'active' }))
      const knobs = 'faderDb' in held ? { faderDb: near(6) } : held
      expect(mixerIn(after(() => live.turn(guitar[what], to)), guitar)).toEqual({ ...mixerMessage({ [name]: 'overridden' }), ...knobs })
      expect(mixerIn(after(() => live.backToArrangement()), guitar)).toEqual(mixerMessage({ [name]: 'active' }))
    })
  })

  describe('sends', () => {
    const list = ({ guitar, kick, drums, reverb, delay }: ReturnType<typeof small>, feeds: { readonly guitar?: readonly Track[]; readonly kick?: readonly Track[]; readonly reverb?: readonly Track[] }) =>
      listOf([entry(guitar, { feeds: feeds.guitar }), entry(kick, { groups: [drums], feeds: feeds.kick }), entry(reverb, { feeds: feeds.reverb }), entry(delay)], [drums])

    test('up from the bottom, further up, and down again', () => {
      const { live, after, ...set } = open(how, small)
      const { guitar, delay } = set
      const changed = { kind: 'send changed', from: guitar.id, to: delay.id, automation: 'none' }
      const up = after(() => live.turn(sendOf(guitar, 1), 0.4))
      expect({ kinds: kinds(up), list: listIn(up), sends: raws(only(up, 'send changed')) }).toEqual({ kinds: ['send changed', 'sources'], list: list(set, { guitar: [delay] }), sends: [changed] })
      expect(raws(after(() => live.turn(sendOf(guitar, 1), 0.7)))).toEqual([changed])
      const down = after(() => live.turn(sendOf(guitar, 1), 0))
      expect({ kinds: kinds(down), list: listIn(down), sends: raws(only(down, 'send changed')) }).toEqual({ kinds: ['send changed', 'sources'], list: list(set, {}), sends: [changed] })
    })
    test('switched off and on', () => {
      const { live, after, ...set } = open(how, (live) => {
        const set = small(live)
        live.turn(sendOf(set.guitar, 0), 0.5)
        return set
      })
      const changed = { kind: 'send changed', from: set.guitar.id, to: set.reverb.id, automation: 'none' }
      const off = after(() => live.switchSend(sendOf(set.guitar, 0), false))
      expect({ list: listIn(off), sends: raws(only(off, 'send changed')) }).toEqual({ list: list(set, {}), sends: [changed] })
      const on = after(() => live.switchSend(sendOf(set.guitar, 0), true))
      expect({ list: listIn(on), sends: raws(only(on, 'send changed')) }).toEqual({ list: list(set, { guitar: [set.reverb] }), sends: [changed] })
    })
    test("a group's send feeds the return for what is in the group", () => {
      const { live, after, ...set } = open(how, small)
      const got = after(() => live.turn(sendOf(set.drums, 0), 0.5))
      expect(listIn(got)).toEqual(list(set, { kick: [set.reverb] }))
      expect(raws(only(got, 'send changed'))).toEqual([{ kind: 'send changed', from: set.drums.id, to: set.reverb.id, automation: 'none' }])
    })
    test('a return that feeds another one', () => {
      const { live, after, ...set } = open(how, small)
      const got = after(() => {
        live.switchSend(sendOf(set.reverb, 1), true)
        live.turn(sendOf(set.reverb, 1), 0.5)
      })
      expect(listIn(got)).toEqual(list(set, { reverb: [set.delay] }))
    })
    test('automation: moving, taken over by hand at the bottom, and given back', () => {
      const { live, after, ...set } = open(how, small)
      const { guitar, reverb } = set
      const send = sendOf(guitar, 0)
      const sent = (automation: string) => ({ kind: 'send changed', from: guitar.id, to: reverb.id, automation })
      // At 0 now, but its automation can bring it up.
      const automated = after(() => live.automate(send, (beat) => (beat < 4 ? 0 : 0.5)))
      expect({ list: listIn(automated), last: raws(only(automated, 'send changed')).at(-1) }).toEqual({ list: list(set, { guitar: [reverb] }), last: sent('active') })
      expect(raws(after(() => live.clickAt(8)))).toEqual([sent('active')])
      const held = after(() => live.turn(send, 0))
      expect({ list: listIn(held), last: raws(only(held, 'send changed')).at(-1) }).toEqual({ list: list(set, {}), last: sent('overridden') })
      const back = after(() => live.backToArrangement())
      expect({ list: listIn(back), last: raws(only(back, 'send changed')).at(-1) }).toEqual({ list: list(set, { guitar: [reverb] }), last: sent('active') })
    })
    test('a send with automation that is switched off feeds nothing', () => {
      const { atStart, ...set } = open(how, (live) => {
        const set = small(live)
        live.automate(sendOf(set.guitar, 0), () => 0.5)
        live.switchSend(sendOf(set.guitar, 0), false)
        return set
      })
      expect(listIn(atStart)).toEqual(list(set, {}))
    })
  })

  describe('playback', () => {
    test('starts and stops', () => {
      const { live, news } = open(how, small)
      live.clickAt(32)
      live.play()
      live.wait(300)
      const started = news()
      expect(kinds(started)).toEqual(['playback'])
      expect(raws(started)).toEqual([{ kind: 'playback', playing: true, at: aNumber }])
      const at = started.map(({ message }) => (message.kind === 'playback' ? message.at : -1))
      expect(at[0]).toBeGreaterThanOrEqual(32)
      expect(at[0]).toBeLessThanOrEqual(32.6)
      live.wait(5000)
      // Where it is while it plays is no news.
      expect(raws(news())).toEqual([])
      live.stop()
      const stopped = live.song().position
      live.wait(300)
      expect(raws(news())).toEqual([{ kind: 'playback', playing: false, at: near(stopped) }])
    })
  })
})
