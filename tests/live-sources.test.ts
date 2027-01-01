import { describe, expect, test } from 'vitest'
import { sourceId } from '../src/core/units'
import { edits, entry, kinds, listIn, listOf, manners, mixerIn, only, open, raws, sendOf } from './following'
import type { Device, PretendLive, Track } from './pretend-live'
import { mixerMessage } from './song'

const small = (live: PretendLive) => {
  const [guitar, kick, snare, vocal] = [live.addTrack({ name: 'Guitar' }), live.addTrack({ name: 'Kick' }), live.addTrack({ name: 'Snare' }), live.addTrack({ name: 'Vocal' })]
  const drums = live.makeGroup('Drums', [kick, snare])
  const band = live.makeGroup('Band', [drums])
  return { guitar, kick, snare, vocal, drums, band, reverb: live.addReturn('Reverb'), delay: live.addReturn('Delay') }
}
type Small = ReturnType<typeof small>
type More = Parameters<typeof entry>[1]
const list = ({ guitar, kick, snare, vocal, drums, band, reverb, delay }: Small, more: { readonly [Name in 'guitar' | 'kick' | 'snare' | 'vocal' | 'reverb' | 'delay']?: More } = {}) => listOf([
  entry(guitar, more.guitar), entry(kick, { groups: [drums, band], ...more.kick }), entry(snare, { groups: [drums, band], ...more.snare }), entry(vocal, more.vocal), entry(reverb, more.reverb), entry(delay, more.delay),
], [drums, band])

describe.each(manners)('first reports $first', (how) => {
  describe('the list', () => {
    test('a new name, with spaces or without, comes without quotes', () => {
      const { live, after, ...set } = open(how, small)
      const renamed = after(() => live.rename(set.vocal, 'Lead vox'))
      expect(kinds(renamed)).toEqual(['sources'])
      expect(renamed).toHaveLength(1)
      expect(listIn(renamed)).toMatchObject({ list: [{}, {}, {}, { id: set.vocal.id, label: 'Lead vox' }, {}, {}] })
      expect(listIn(after(() => live.rename(set.band, 'The band')))).toEqual({ ...list(set), groups: listOf([], [{ ...set.band, name: 'The band' }, set.drums]).groups })
      expect(listIn(after(() => live.rename(set.vocal, 'Vox')))).toMatchObject({ list: [{}, {}, {}, { label: 'Vox' }, {}, {}] })
    })
    test('a new name that is the same number written differently', () => {
      const { live, after, ...set } = open(how, small)
      after(() => live.rename(set.vocal, '1'))
      expect(listIn(after(() => live.rename(set.vocal, '01')))).toMatchObject({ list: [{}, {}, {}, { label: '01' }, {}, {}] })
    })
    test('a new color', () => {
      const { live, after, ...set } = open(how, small)
      const got = after(() => live.recolor(set.reverb, 0x00ff7f))
      expect(kinds(got)).toEqual(['sources'])
      expect(listIn(got)).toMatchObject({ list: [{}, {}, {}, {}, { id: set.reverb.id, color: 0x00ff7f }, {}] })
    })
    test('a new track, and its sliders', () => {
      const { live, after, ...set } = open(how, small)
      let bass: Track | undefined
      const got = after(() => {
        bass = live.addTrack({ name: 'Bass' })
        live.turn(bass.pan, 0.5)
      })
      if (!bass) throw new Error('the bass was made')
      expect(kinds(got)).toEqual(['mixer moved', 'sources'])
      const { list: all, groups } = list(set)
      expect(listIn(got)).toEqual({ list: [...all.slice(0, 4), entry(bass), ...all.slice(4)], groups })
      expect(mixerIn(got, bass)).toEqual(mixerMessage({ pan: 25 }))
      const { id, pan } = bass
      expect(raws(after(() => live.turn(pan, 0)))).toEqual([{ kind: 'mixer moved', of: id, mixer: mixerMessage() }])
    })
    test('a deleted track is left out, and nothing more is said about it', () => {
      const { live, after, ...set } = open(how, small)
      live.addClip(set.vocal, 0, 8)
      live.wait(1000)
      const got = after(() => live.remove(set.vocal))
      expect(kinds(got)).toEqual(['song', 'sources'])
      const { list: all, groups } = list(set)
      expect(listIn(got)).toEqual({ list: [...all.slice(0, 3), ...all.slice(4)], groups })
    })
    test('a deleted return: the second send becomes the first, and stays with its return', () => {
      const { live, after, ...set } = open(how, (live) => {
        const set = small(live)
        live.turn(sendOf(set.guitar, 0), 0.5)
        live.turn(sendOf(set.vocal, 1), 0.5)
        return set
      })
      const got = after(() => live.remove(set.reverb))
      expect(kinds(got)).toEqual(['sources'])
      const { list: all, groups } = list(set, { vocal: { feeds: [set.delay] } })
      expect(listIn(got)).toEqual({ list: [...all.slice(0, 4), entry(set.delay)], groups })
      const changed = after(() => live.turn(sendOf(set.guitar, 0), 0.3))
      expect(raws(only(changed, 'send changed'))).toEqual([{ kind: 'send changed', from: set.guitar.id, to: set.delay.id, automation: 'none' }])
      expect(listIn(changed)).toMatchObject({ list: [{ feeds: [set.delay.id] }, {}, {}, {}, {}] })
    })
    test('a new return', () => {
      const { live, after, ...set } = open(how, small)
      let hall: Track | undefined
      const got = after(() => { hall = live.addReturn('Hall') })
      if (!hall) throw new Error('the return was made')
      const { id } = hall
      expect(kinds(got)).toEqual(['mixer moved', 'sources'])
      expect(listIn(got)).toEqual({ ...list(set), list: [...list(set).list, entry(hall)] })
      expect(raws(only(got, 'mixer moved'))).toEqual([{ kind: 'mixer moved', of: id, mixer: mixerMessage() }])
      expect(listIn(after(() => live.turn(sendOf(set.guitar, 2), 0.5)))).toMatchObject({ list: [{ feeds: [id] }, {}, {}, {}, {}, {}, {}] })
    })
  })

  describe('groups', () => {
    test('into the group right above it, and out again, while the order of the tracks stays the same', () => {
      const { live, after, ...set } = open(how, small)
      const into = after(() => live.moveToGroup(set.vocal, set.band))
      expect(kinds(into)).toEqual(['sources'])
      expect(listIn(into)).toEqual(list(set, { vocal: { groups: [set.band] } }))
      const out = after(() => live.moveToGroup(set.vocal, undefined))
      expect(kinds(out)).toEqual(['sources'])
      expect(listIn(out)).toEqual(list(set))
    })
    test('out of the inner group only, and a whole group out of the other', () => {
      const { live, after, ...set } = open(how, small)
      expect(listIn(after(() => live.moveToGroup(set.snare, set.band)))).toEqual(list(set, { snare: { groups: [set.band] } }))
      expect(listIn(after(() => live.moveToGroup(set.drums, undefined)))).toMatchObject({
        list: [{}, { id: set.snare.id, groups: [set.band.id] }, { id: set.kick.id, groups: [set.drums.id] }, { id: set.vocal.id, groups: [] }, {}, {}],
      })
    })
    test('a new group, and its sliders', () => {
      const { live, after, ...set } = open(how, small)
      let all: Track | undefined
      const got = after(() => { all = live.makeGroup('All', [set.band, set.vocal]) })
      if (!all) throw new Error('the group was made')
      const outside = [all]
      expect(kinds(got)).toEqual(['mixer moved', 'sources'])
      expect(only(got, 'mixer moved')).toHaveLength(1)
      expect(mixerIn(got, all)).toEqual(mixerMessage())
      expect(listIn(got)).toEqual({
        ...list(set, { kick: { groups: [set.drums, set.band, ...outside] }, snare: { groups: [set.drums, set.band, ...outside] }, vocal: { groups: outside } }), groups: listOf([], [set.drums, set.band, ...outside]).groups,
      })
    })
    test('ungrouping the outer or the inner one', () => {
      const outer = open(how, small)
      const flat = outer.after(() => outer.live.ungroup(outer.band))
      expect(kinds(flat)).toEqual(['sources'])
      expect(listIn(flat)).toEqual({ ...list(outer, { kick: { groups: [outer.drums] }, snare: { groups: [outer.drums] } }), groups: listOf([], [outer.drums]).groups })
      const inner = open(how, small)
      expect(listIn(inner.after(() => inner.live.ungroup(inner.drums)))).toEqual({ ...list(inner, { kick: { groups: [inner.band] }, snare: { groups: [inner.band] } }), groups: listOf([], [inner.band]).groups })
    })
    test('an empty group is listed too', () => {
      const { live, after, ...set } = open(how, small)
      live.remove(set.kick)
      expect(listIn(after(() => live.remove(set.snare)))).toMatchObject({ groups: listOf([], [set.drums, set.band]).groups })
    })
  })

  describe('what cannot be drawn', () => {
    const [split, elsewhere] = [{ drawable: 'split pan' }, { drawable: 'goes to another track' }] as const
    test('Split Stereo Pan, on a track, a group and a return', () => {
      const { live, after, ...set } = open(how, small)
      const one = after(() => live.setSplitPan(set.guitar, true))
      expect(kinds(one)).toEqual(['sources'])
      expect(listIn(one)).toEqual(list(set, { guitar: split }))
      expect(listIn(after(() => live.setSplitPan(set.band, true)))).toEqual(list(set, { guitar: split, kick: split, snare: split }))
      expect(listIn(after(() => live.setSplitPan(set.delay, true)))).toEqual(list(set, { guitar: split, kick: split, snare: split, delay: split }))
      expect(listIn(after(() => live.setSplitPan(set.band, false)))).toEqual(list(set, { guitar: split, delay: split }))
    })
    test('sent to another track, also because its group is', () => {
      const { live, after, ...set } = open(how, small)
      const one = after(() => live.sendOutputTo(set.guitar, 'Vocal'))
      expect(kinds(one)).toEqual(['sources'])
      expect(listIn(one)).toEqual(list(set, { guitar: elsewhere }))
      expect(listIn(after(() => live.sendOutputTo(set.guitar, 'Master')))).toEqual(list(set))
      expect(listIn(after(() => live.sendOutputTo(set.band, 'Sends Only')))).toEqual(list(set, { kick: elsewhere, snare: elsewhere }))
    })
    test('a group is known by its name, with a number in front of it or not', () => {
      for (const namesGroups of ['plainly', 'with a number'] as const) {
        const { live, after, ...set } = open({ ...how, namesGroups }, small)
        expect(listIn(after(() => live.recolor(set.kick, 7)))).toEqual(list({ ...set, kick: { ...set.kick, color: 7 } }))
        expect(listIn(after(() => live.rename(set.drums, '2 bars')))).toMatchObject({ list: [{}, { drawable: 'yes' }, { drawable: 'yes' }, {}, {}, {}] })
        expect(listIn(after(() => live.sendOutputTo(set.kick, 'Band')))).toMatchObject({ list: [{}, { drawable: 'goes to another track' }, { drawable: 'yes' }, {}, {}, {}] })
      }
    })
    test('a group whose name starts with a number is known without it too', () => {
      const { live, after, ...set } = open(how, small)
      after(() => live.rename(set.drums, '2 bars'))
      after(() => live.sendOutputTo(set.kick, 'Bass'))
      expect(listIn(after(() => live.sendOutputTo(set.kick, 'bars')))).toMatchObject({ list: [{}, { drawable: 'yes' }, { drawable: 'yes' }, {}, {}, {}] })
    })
    test('straight to the Master, past its group and the pan and effects of that', () => {
      const { live, after, ...set } = open(how, small)
      expect(listIn(after(() => live.sendOutputTo(set.kick, 'Master')))).toEqual(list(set, { kick: elsewhere }))
      expect(listIn(after(() => live.sendOutputTo(set.kick, 'Group')))).toEqual(list(set))
      expect(listIn(after(() => live.sendOutputTo(set.drums, 'Master')))).toEqual(list(set, { kick: elsewhere, snare: elsewhere }))
    })
    test('into a group, and then by hand straight to the Master again', () => {
      const { live, after, ...set } = open(how, small)
      after(() => live.moveToGroup(set.vocal, set.band))
      expect(listIn(after(() => live.sendOutputTo(set.vocal, 'Master')))).toEqual(list(set, { vocal: { groups: [set.band], ...elsewhere } }))
    })
    test('both at once is named for its pan', () => {
      const { live, after, ...set } = open(how, small)
      live.sendOutputTo(set.drums, 'Vocal')
      expect(listIn(after(() => live.setSplitPan(set.kick, true)))).toEqual(list(set, { kick: split, snare: elsewhere }))
    })
  })

  describe('a MIDI track', () => {
    test('is left out until it has an instrument, and again when that is gone', () => {
      const { live, after, news, keys } = open(how, (live) => ({ keys: live.addTrack({ name: 'Keys', midi: true }) }))
      const arpeggiator = () => { live.addDevice(keys) }
      expect(raws(after(arpeggiator))).toEqual([])
      news()
      const synth = live.addDevice(keys, { instrument: true })
      live.wait(2000)
      const added = news()
      expect(listIn(added)).toEqual(listOf([entry(keys)]))
      expect(mixerIn(added, keys)).toEqual(mixerMessage())
      expect(listIn(after(() => live.removeDevice(keys, synth)))).toEqual(listOf([]))
    })
    test('its sliders and the sends held by hand are sent again when it is back, because core forgot them', () => {
      const { live, after, keys, reverb } = open(how, (live) => {
        const [keys, reverb] = [live.addTrack({ name: 'Keys', midi: true }), live.addReturn()]
        live.turn(keys.pan, 0.5)
        live.automate(sendOf(keys, 0), () => 0.5)
        live.turn(sendOf(keys, 0), 0.2)
        return { keys, reverb }
      })
      for (let time = 0; time < 2; time += 1) {
        let synth: Device | undefined
        const added = after(() => { synth = live.addDevice(keys, { instrument: true }) })
        expect(mixerIn(added, keys)).toEqual(mixerMessage({ pan: 25 }))
        expect(raws(only(added, 'send changed'))).toEqual([{ kind: 'send changed', from: keys.id, to: reverb.id, automation: 'overridden' }])
        if (synth) live.removeDevice(keys, synth)
        live.wait(1000)
      }
    })
    test('the tool is dragged to another track: that one is left out, and the one it was on is listed', () => {
      const { live, after, vocal, guitar } = open(how, (live) => ({ vocal: live.addTrack({ name: 'Vocal' }), guitar: live.addTrack({ name: 'Guitar' }) }))
      const [device] = live.toolTrack.devices
      expect(listIn(after(() => { if (device) live.moveDevice(device, live.toolTrack, vocal, 0) }))).toEqual(listOf([entry(live.toolTrack), entry(guitar)]))
    })
  })

  describe('what is selected', () => {
    const select = (one: Track) => [{ kind: 'selected', source: one.id }]
    test('a track, a group and a return, but not the Master or the tool', () => {
      const { live, after, atStart, ...set } = open(how, (live) => {
        const set = small(live)
        live.select(live.toolTrack)
        return set
      })
      expect(raws(only(atStart, 'selected'))).toEqual([{ kind: 'selected', source: 'none' }])
      expect(raws(after(() => live.select(live.master)))).toEqual([])
      for (const one of [set.guitar, set.band, set.delay]) expect(raws(after(() => live.select(one)))).toEqual(select(one))
      expect(raws(after(() => live.select(live.toolTrack)))).toEqual([])
      expect(raws(after(() => live.select(live.master)))).toEqual([])
      expect(raws(after(() => live.select(set.delay))), 'it was selected all along').toEqual([])
      expect(raws(after(() => live.select(set.kick)))).toEqual(select(set.kick))
    })
  })

  describe('what is soloed', () => {
    test('tracks, groups and returns in the list, and core is told', () => {
      const { live, after, following, news, ...set } = open(how, (live) => {
        const set = small(live)
        live.setSolo(set.kick, true)
        return { ...set, silent: live.addTrack({ midi: true }) }
      })
      const now = () => [...following.soloed()].sort()
      const idsOf = (...tracks: readonly Track[]) => tracks.map(({ id }) => id).sort()
      expect(now()).toEqual(idsOf(set.kick))
      expect(raws(after(() => {
        for (const one of [set.band, set.reverb, set.silent, live.toolTrack]) live.setSolo(one, true)
      }))).toEqual([{ kind: 'solo', soloed: following.soloed() }])
      expect(now()).toEqual(idsOf(set.kick, set.band, set.reverb))
      expect(raws(after(() => live.setSolo(set.kick, false)))).toEqual([{ kind: 'solo', soloed: following.soloed() }])
      expect(now()).toEqual(idsOf(set.band, set.reverb))
      live.remove(set.band)
      live.wait(1000)
      news()
      expect(now()).toEqual(idsOf(set.reverb))
    })
  })

  describe('deleted, and brought back by an undo', () => {
    const withPanAndSendSetByHand = (live: PretendLive) => {
      const set = small(live)
      live.turn(set.vocal.pan, -0.5)
      live.automate(sendOf(set.vocal, 1), () => 0.5)
      live.turn(sendOf(set.vocal, 1), 0.2)
      live.addClip(set.vocal, 8, 16)
      return set
    }
    test('a track is new again: its sliders and the sends held by hand are sent, and it is followed', () => {
      const { live, after, news, ...set } = open(how, withPanAndSendSetByHand)
      live.remove(set.vocal)
      live.wait(1000)
      news()
      const back = after(() => live.undo())
      expect(kinds(back)).toEqual(['mixer moved', 'send changed', 'song', 'sources'])
      expect(listIn(back)).toEqual(list(set, { vocal: { feeds: [set.delay] } }))
      expect(only(back, 'mixer moved')).toHaveLength(1)
      expect(mixerIn(back, set.vocal)).toEqual(mixerMessage({ pan: -25 }))
      expect(raws(only(back, 'send changed'))).toEqual([{ kind: 'send changed', from: set.vocal.id, to: set.delay.id, automation: 'overridden' }])
      expect(raws(after(() => live.turn(set.vocal.pan, 0)))).toEqual([{ kind: 'mixer moved', of: set.vocal.id, mixer: mixerMessage() }])
      expect(edits(after(() => { live.addClip(set.vocal, 0, 4) }))).toEqual({ [set.vocal.id]: [1] })
    })
    test('a track that is back before anyone looked is still followed', () => {
      const { live, sent, after, ...set } = open({ ...how, questionTakes: 5 }, withPanAndSendSetByHand)
      live.remove(set.vocal)
      live.undo()
      for (let i = 1; i <= 40; i += 1) {
        live.turn(set.guitar.pan, i / 50)
        live.wait(20)
      }
      live.turn(set.guitar.pan, 0)
      live.wait(1500)
      const pans = sent.flatMap(({ message }) => (message.kind === 'mixer moved' && message.of === sourceId(set.vocal.id) ? [message.mixer.pan] : []))
      expect([...new Set(pans)], 'never the pan of a track that is still being read').toEqual([-25])
      expect(listIn(sent)).toEqual(list(set, { vocal: { feeds: [set.delay] } }))
      expect(mixerIn(sent, set.vocal)).toEqual(mixerMessage({ pan: -25 }))
      expect(mixerIn(after(() => live.turn(set.vocal.pan, 1)), set.vocal)).toEqual(mixerMessage({ pan: 50 }))
      expect(edits(after(() => { live.addClip(set.vocal, 0, 4) }))).toEqual({ [set.vocal.id]: [1] })
    })
    test('a group with everything in it', () => {
      const { live, after, news, ...set } = open(how, (live) => {
        const set = withPanAndSendSetByHand(live)
        live.turn(set.drums.pan, 1)
        return set
      })
      live.remove(set.band)
      live.wait(1000)
      news()
      const back = after(() => live.undo())
      expect(listIn(back)).toEqual(list(set, { vocal: { feeds: [set.delay] } }))
      expect([set.band, set.drums, set.kick, set.snare].map((one) => mixerIn(back, one))).toEqual([mixerMessage(), mixerMessage({ pan: 50 }), mixerMessage(), mixerMessage()])
      expect(only(back, 'mixer moved')).toHaveLength(4)
      expect(mixerIn(after(() => live.turn(set.snare.pan, 1)), set.snare)).toEqual(mixerMessage({ pan: 50 }))
    })
    test('a return, and the sends to it that were held by hand', () => {
      const { live, after, news, ...set } = open(how, (live) => {
        const set = withPanAndSendSetByHand(live)
        live.turn(set.delay.fader, 1)
        return set
      })
      live.remove(set.delay)
      live.wait(1000)
      news()
      const back = after(() => live.undo())
      expect(kinds(back)).toEqual(['mixer moved', 'send changed', 'sources'])
      expect(listIn(back)).toEqual(list(set, { vocal: { feeds: [set.delay] } }))
      expect(only(back, 'mixer moved')).toHaveLength(1)
      const six: unknown = expect.closeTo(6, 6)
      expect(mixerIn(back, set.delay)).toEqual({ ...mixerMessage(), faderDb: six })
      expect(raws(only(back, 'send changed'))).toEqual([{ kind: 'send changed', from: set.vocal.id, to: set.delay.id, automation: 'overridden' }])
    })
    test('a return that is back before anyone looked: the sends to it are still followed', () => {
      const { live, after, ...set } = open(how, small)
      live.remove(set.delay)
      live.undo()
      live.wait(1500)
      expect(listIn(after(() => live.turn(sendOf(set.vocal, 1), 0.5)))).toEqual(list(set, { vocal: { feeds: [set.delay] } }))
    })
    test('something that was selected can be selected again, after only the track of the tool was left', () => {
      const { live, after, news, vocal } = open(how, (live) => {
        const vocal = live.addTrack({ name: 'Vocal' })
        live.select(vocal)
        return { vocal }
      })
      live.remove(vocal)
      live.wait(1000)
      live.undo()
      live.wait(1000)
      news()
      expect(raws(after(() => live.select(vocal)))).toEqual([{ kind: 'selected', source: vocal.id }])
    })
  })
})
