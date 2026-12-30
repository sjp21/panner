// The first look at a set, and how gently `live` treats Live: HANDOFF.md, "What it sends", 1 to 3.
import { describe, expect, test } from 'vitest'
import { about20, edits, entry, listIn, listOf, kinds, manners, mixerIn, only, open, raws } from './following'
import { follow } from '../src/live/follow'
import { pretendLive, type PretendLive } from './pretend-live'
import { mixerMessage } from './song'

/** Groups in groups, two returns, a MIDI track without an instrument, and something held by hand on each level. */
const everything = (live: PretendLive) => {
  const guitar = live.addTrack({ name: 'Rhythm guitar' })
  const kick = live.addTrack({ name: 'Kick' })
  const snare = live.addTrack({ name: 'Snare' })
  const keys = live.addTrack({ name: 'Keys', midi: true })
  const silent = live.addTrack({ name: 'Silent MIDI', midi: true })
  const drums = live.makeGroup('Drums', [kick, snare])
  const band = live.makeGroup('Band', [drums])
  const reverb = live.addReturn('A Reverb')
  const delay = live.addReturn('B Delay')
  const [guitarToReverb, guitarToDelay, bandToReverb, reverbToDelay] = [guitar.sends[0], guitar.sends[1], band.sends[0], reverb.sends[1]]
  if (!guitarToReverb || !guitarToDelay || !bandToReverb || !reverbToDelay) throw new Error('a send for each return')
  live.addDevice(keys, { instrument: true })
  live.recolor(guitar, 0xff9900)
  live.turn(guitar.pan, 0.5)
  live.turn(drums.fader, 0.7)
  live.turn(snare.switch, 0)
  live.automate(kick.fader, () => 0.85)
  live.turn(guitarToReverb, 0.6)
  live.automate(guitarToDelay, () => 0.4)
  live.turn(guitarToDelay, 0)
  live.automate(bandToReverb, () => 0)
  live.switchSend(reverbToDelay, true)
  live.turn(reverbToDelay, 0.3)
  live.addClip(guitar, 8, 24)
  live.addClip(kick, 0, 21)
  live.addClip(silent, 30, 33.5)
  live.setLoop(16, 48)
  live.setTempo(92.5)
  live.select(snare)
  live.clickAt(12)
  return { guitar, kick, snare, keys, silent, drums, band, reverb, delay }
}

describe.each(manners)('first reports $first', (how) => {
  test('everything is sent once, in the right order', () => {
    const { atStart, guitar, kick, snare, keys, drums, band, reverb, delay } = open(how, everything)
    expect(atStart[0]?.message.kind).toBe('clock')
    // More clocks in between do no harm.
    const order = atStart.map(({ message }) => message.kind).filter((kind) => kind !== 'clock').filter((kind, i, all) => kind !== all[i - 1])
    expect(order).toEqual([ 'song', 'loop brace', 'sources', 'mixer moved', 'send changed', 'selected', 'playback'])

    expect(raws(only(atStart, 'song'))).toEqual([{ kind: 'song', end: 33.5, beatsPerBar: 4, tempo: 92.5 }])
    expect(raws(only(atStart, 'loop brace'))).toEqual([{ kind: 'loop brace', from: 16, to: 48 }])
    expect(only(atStart, 'sources')).toHaveLength(1)
    // The band's send is moved by automation, so what is in the band feeds the reverb.
    expect(listIn(atStart)).toEqual(listOf([
      { ...entry(guitar, { feeds: [reverb] }), label: 'Rhythm guitar', color: 0xff9900 },
      entry(kick, { groups: [drums, band], feeds: [reverb] }), entry(snare, { groups: [drums, band], feeds: [reverb] }), entry(keys),
      entry(reverb, { feeds: [delay] }), entry(delay),
    ], [band, drums]))

    const minusSix: unknown = expect.closeTo(-6, 5)
    const mixers = { guitar: { pan: 25 }, kick: { faderAutomation: 'active' }, snare: { on: false }, keys: {}, drums: { faderDb: minusSix }, band: {}, reverb: {}, delay: {} }
    const tracks = { guitar, kick, snare, keys, drums, band, reverb, delay }
    expect(only(atStart, 'mixer moved')).toHaveLength(8)
    expect(Object.fromEntries(Object.entries(tracks).map(([name, track]) => [name, mixerIn(atStart, track)])))
      .toEqual(Object.fromEntries(Object.entries(mixers).map(([name, knobs]) => [name, { ...mixerMessage(), ...knobs }])))

    expect(raws(only(atStart, 'send changed'))).toEqual([{ kind: 'send changed', from: guitar.id, to: delay.id, automation: 'overridden' }])
    expect(raws(only(atStart, 'selected'))).toEqual([{ kind: 'selected', source: snare.id }])
    expect(raws(only(atStart, 'playback'))).toEqual([{ kind: 'playback', playing: false, at: 12 }])
  })
  test('a send that is held by hand is sent for a group and for a return too', () => {
    const { atStart, drums, reverb, delay } = open(how, (live) => {
      const drums = live.makeGroup('Drums', [live.addTrack()])
      const [reverb, delay] = [live.addReturn(), live.addReturn('Delay')]
      for (const send of [drums.sends[0], reverb.sends[1]]) {
        if (!send) throw new Error('a send for each return')
        live.automate(send, () => 0.5)
        live.turn(send, 0.2)
      }
      return { drums, reverb, delay }
    })
    expect(raws(only(atStart, 'send changed'))).toHaveLength(2)
    expect(raws(only(atStart, 'send changed'))).toEqual(expect.arrayContaining([
      { kind: 'send changed', from: drums.id, to: reverb.id, automation: 'overridden' }, { kind: 'send changed', from: reverb.id, to: delay.id, automation: 'overridden' },
    ]))
  })
  test('a set with only the tool in it', () => {
    const { atStart } = open(how, () => ({}))
    expect(raws(atStart.filter(({ message }) => message.kind !== 'clock'))).toEqual([
      { kind: 'song', end: 0, beatsPerBar: 4, tempo: 120 }, { kind: 'loop brace', from: 0, to: 16 }, { kind: 'sources', list: [], groups: [] },
      { kind: 'selected', source: 'none' }, { kind: 'playback', playing: false, at: 0 },
    ])
  })
  test('a song that already plays', () => {
    const { atStart } = open(how, (live) => {
      live.play()
      return { guitar: live.addTrack() }
    })
    expect(only(atStart, 'playback').map(({ message }) => message.kind === 'playback' && message.playing)).toEqual([true])
  })
  test('what changes during the first look is not lost', () => {
    const { live, sent, guitar, bass, reverb, late, others } = open(how, (live) => {
      const [guitar, bass, gone] = [live.addTrack({ name: 'Guitar' }), live.addTrack({ name: 'Bass' }), live.addTrack({ name: 'Gone' })]
      const others = Array.from({ length: 30 }, () => live.addTrack())
      const late: { track?: ReturnType<typeof live.addTrack> } = {}
      return { guitar, bass, gone, reverb: live.addReturn(), others, late }
    }, (live, { guitar, bass, gone, late }) => {
      live.wait(4)
      live.turn(guitar.pan, -0.5)
      live.remove(gone)
      live.wait(11)
      live.turn(bass.switch, 0)
      late.track = live.addTrack({ name: 'Late' })
      live.wait(14)
      live.rename(bass, 'Sub bass')
      live.setTempo(130)
      live.turn(late.track.pan, 1)
    })
    live.wait(1000)
    if (!late.track) throw new Error('the late track was made')
    expect(listIn(sent)).toEqual(listOf([entry(guitar), { ...entry(bass), label: 'Sub bass' }, ...others.map((track) => entry(track)), entry(late.track), entry(reverb)]))
    expect(mixerIn(sent, guitar)).toEqual(mixerMessage({ pan: -25 }))
    expect(mixerIn(sent, bass)).toEqual(mixerMessage({ on: false }))
    expect(mixerIn(sent, late.track)).toEqual(mixerMessage({ pan: 50 }))
    expect(raws(only(sent, 'song')).at(-1)).toEqual({ kind: 'song', end: 0, beatsPerBar: 4, tempo: 130 })
  })
})

test('a set of 100 tracks with 50 clips each and 3 returns is looked at and followed in small pieces', () => {
  const { live, atStart, askedBeforeSending, tracks, news, after } = open({}, (live) => {
    const tracks = Array.from({ length: 100 }, (_, i) => live.addTrack({ name: `Track ${i + 1}` }))
    for (const track of tracks) for (let i = 0; i < 50; i += 1) live.addClip(track, i * 8, i * 8 + 4)
    live.makeGroup('First ten', tracks.slice(0, 10))
    return { tracks, returns: [live.addReturn('A'), live.addReturn('B'), live.addReturn('C')] }
  })
  const [one, other] = [tracks[70], tracks[71]]
  const clip = one?.clips[20]
  if (!one || !other || !clip) throw new Error('two tracks with clips')
  expect(only(atStart, 'mixer moved')).toHaveLength(104)
  // At least where each of the 5000 clips ends had to be read first.
  expect(askedBeforeSending).toBeGreaterThan(5000)
  expect(live.busiest()).toBeLessThanOrEqual(about20)
  expect(live.watching().filter((what) => what.startsWith('clip'))).toEqual([])

  const moved = after(() => live.turn(one.pan, 0.2))
  expect(kinds(moved)).toEqual(['mixer moved'])
  // Reading all clip lists again takes a while here, so this has more time.
  live.trim(clip, { end: 163 })
  live.wait(2000)
  expect(edits(news())).toEqual({ [one.id]: [41] })
  // From beat 160 to 163, and to 400 on the other track.
  live.moveClip(clip, 400, other)
  live.wait(2000)
  expect(edits(news())).toEqual({ [one.id]: [41], [other.id]: [101] })
  expect(live.busiest()).toBeLessThanOrEqual(about20)
})

describe('time', () => {
  test('a clock at least once a second, also when nothing happens', () => {
    const { live, sent } = open({}, () => ({}))
    const before = sent.length
    live.wait(10_000)
    const clocks = sent.slice(before)
    expect(clocks.length).toBeGreaterThanOrEqual(9)
    expect(clocks.every(({ at, message }) => message.kind === 'clock' && message.now === at)).toBe(true)
  })
})

describe('when the device is taken out', () => {
  test('nothing is watched and nothing is sent any more', () => {
    const { live, sent, following, guitar, clip, leave } = open({}, (live) => {
      const guitar = live.addTrack()
      return { guitar, reverb: live.addReturn(), clip: live.addClip(guitar, 0, 8) }
    })
    live.click(clip)
    live.wait(1000)
    expect(live.watching()).not.toEqual([])
    const before = sent.length
    following.stop()
    leave()
    expect(live.watching()).toEqual([])
    live.turn(guitar.pan, 1)
    live.addTrack()
    live.wait(5000)
    expect({ sent: sent.length, watching: live.watching(), problems: live.problems }).toEqual({ sent: before, watching: [], problems: [] })
  })
  test.each(manners)('nor when that happens during the first look, first reports $first', (how) => {
    const live = pretendLive(how)
    for (let i = 0; i < 30; i += 1) live.addTrack()
    const sent: object[] = []
    const { stop } = follow(live.door, (message) => { sent.push(message) })
    live.wait(10)
    expect(sent).toEqual([])
    stop()
    live.wait(5000)
    expect({ sent, watching: live.watching(), problems: live.problems }).toEqual({ sent: [], watching: [], problems: [] })
  })
})
