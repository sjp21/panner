import { describe, expect, test } from 'vitest'
import { about20, edits, entry, listIn, listOf, kinds, manners, mixerIn, only, open, raws, sendOf } from './following'
import { follow } from '../src/live/without-max'
import { pretendLive, type PretendLive } from './pretend-live'
import { mixerMessage } from './song'

type Sent = Parameters<Parameters<typeof follow>[1]>[0]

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
  const [guitarToReverb, guitarToDelay, bandToReverb, reverbToDelay] = [sendOf(guitar, 0), sendOf(guitar, 1), sendOf(band, 0), sendOf(reverb, 1)]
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
  test('everything is sent once, in the right order, and what is in a group with an automated send feeds that return', () => {
    const { atStart, guitar, kick, snare, keys, drums, band, reverb, delay } = open(how, everything)
    expect(atStart[0]?.message.kind).toBe('clock')
    const order = atStart.map(({ message }) => message.kind).filter((kind) => kind !== 'clock').filter((kind, i, all) => kind !== all[i - 1])
    expect(order).toEqual([ 'song', 'loop brace', 'sources', 'mixer moved', 'send changed', 'selected', 'playback', 'listening'])

    expect(raws(only(atStart, 'song'))).toEqual([{ kind: 'song', end: 33.5, beatsPerBar: 4, tempo: 92.5 }])
    expect(raws(only(atStart, 'loop brace'))).toEqual([{ kind: 'loop brace', from: 16, to: 48 }])
    expect(only(atStart, 'sources')).toHaveLength(1)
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
      for (const send of [sendOf(drums, 0), sendOf(reverb, 1)]) {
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
      { kind: 'selected', source: 'none' }, { kind: 'playback', playing: false, at: 0 }, { kind: 'listening', to: [] },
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
  const clipsWhoseEndHadToBeRead = 5000
  expect(askedBeforeSending).toBeGreaterThan(clipsWhoseEndHadToBeRead)
  expect(live.busiest()).toBeLessThanOrEqual(about20)
  expect(live.watching().filter((what) => what.startsWith('clip'))).toEqual([])

  const moved = after(() => live.turn(one.pan, 0.2))
  expect(kinds(moved)).toEqual(['mixer moved'])
  const readingAllClipListsAgainTakes = 2000
  live.trim(clip, { end: 163 })
  live.wait(readingAllClipListsAgainTakes)
  const barOfBeat160 = 41
  expect(edits(news())).toEqual({ [one.id]: [barOfBeat160] })
  live.moveClip(clip, 400, other)
  live.wait(readingAllClipListsAgainTakes)
  const barOfBeat400 = 101
  expect(edits(news())).toEqual({ [one.id]: [barOfBeat160], [other.id]: [barOfBeat400] })
  expect(live.busiest()).toBeLessThanOrEqual(about20)
})

test('during the first look Live gets a third of the time, however slow it is', () => {
  const live = pretendLive({ questionTakes: 2 })
  for (let i = 0; i < 40; i += 1) live.addTrack()
  const start = live.now()
  const share: number[] = []
  follow(live.door, () => { share.push((live.asked() * 2) / (live.now() - start)) })
  live.wait(10_000)
  const [shareOfTimeItStoodStill] = share
  expect(shareOfTimeItStoodStill).toBeGreaterThan(0.5)
  expect(shareOfTimeItStoodStill).toBeLessThan(0.7)
})

test('after each piece of work Live gets at least half as long as that piece took', () => {
  const live = pretendLive({ questionTakes: 1 })
  for (let i = 0; i < 84; i += 1) live.addTrack()
  const pieces: { readonly from: number; readonly to: number }[] = []
  const after: typeof live.door.after = (milliseconds, work) => {
    live.door.after(milliseconds, () => {
      const from = live.now()
      work()
      if (live.now() > from) pieces.push({ from, to: live.now() })
    })
  }
  follow({ ...live.door, after }, () => undefined)
  live.wait(15_000)
  expect(pieces.length).toBeGreaterThan(100)
  const rests = pieces.map(({ from, to }, i) => ({ took: to - from, rest: (pieces[i + 1]?.from ?? Infinity) - to }))
  expect(rests.filter(({ took, rest }) => rest < took / 2)).toEqual([])
})

test('a value that Live only gives in its first report', () => {
  const live = pretendLive()
  live.setTempo(92.5)
  const vocal = live.addTrack()
  const clip = live.addClip(vocal, 8, 16)
  live.click(clip)
  const notThere = ['tempo', 'tracks', 'detail_clip']
  const get: typeof live.door.get = (of, property) => {
    const at = notThere.indexOf(property)
    if (at < 0) return live.door.get(of, property)
    notThere.splice(at, 1)
    return []
  }
  const sent: Sent[] = []
  follow({ ...live.door, get }, (message) => { sent.push(message) })
  live.wait(2000)
  live.changeClip(clip, { gain: 0.9 })
  live.wait(300)
  expect(sent.filter(({ kind }) => kind === 'song')).toEqual([{ kind: 'song', end: 16, beatsPerBar: 4, tempo: 92.5 }])
  expect(sent.filter(({ kind }) => kind === 'edited')).toEqual([{ kind: 'edited', source: vocal.id, edit: 1, bars: [3, 4] }])
})

test('a position in the song that Live does not give is not made up', () => {
  const live = pretendLive()
  live.addTrack()
  let isAsked = false
  const get: typeof live.door.get = (of, property) => {
    if (property !== 'current_song_time') return live.door.get(of, property)
    isAsked = true
    return []
  }
  const positions: number[] = []
  follow({ ...live.door, get }, (message) => { if (message.kind === 'playback') positions.push(message.at) })
  live.wait(2000)
  expect({ isAsked, positions }).toEqual({ isAsked: true, positions: [0] })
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
  test('nor when something was deleted right before', () => {
    for (let milliseconds = 0; milliseconds < 30; milliseconds += 1) {
      const { live, following, guitar, leave } = open({}, (live) => ({ guitar: live.addTrack() }))
      live.remove(guitar)
      live.wait(milliseconds)
      following.stop()
      leave()
      expect(live.watching(), `${milliseconds} ms after`).toEqual([])
    }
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
