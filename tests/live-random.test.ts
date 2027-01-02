import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { sourceId } from '../src/core/units'
import { entry, listIn, listOf, mixerIn, only, open } from './following'
import type { PretendLive, Slider, Track } from './pretend-live'

const number = fc.nat({ max: 1000 })
const does = [
  'pan', 'fader', 'switch', 'send', 'switch send', 'automate', 'back', 'click around', 'play', 'stop', 'rename', 'color', 'solo', 'split pan', 'output', 'add track', 'add midi', 'add return', 'remove', 'undo', 'remove by mistake',
  'group', 'into group', 'out of group', 'ungroup', 'add device', 'remove device', 'add clip', 'move clip', 'trim', 'remove clip', 'click clip', 'gain', 'fade', 'tempo', 'signature', 'loop', 'select', 'repeat', 'record', 'take in', 'arm', 'monitor',
] as const
const step = fc.record({ do: fc.constantFrom(...does), a: number, b: number, c: number, pause: fc.constantFrom(0, 0, 5, 30, 120, 400, 1500) })
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never

const pick = <T>(from: readonly T[], number: number): T | undefined => from[number % Math.max(1, from.length)]

function act(live: PretendLive, { do: what, a, b, c }: Step) {
  const own = live.tracks().filter((track) => track !== live.toolTrack)
  const [everyone, plain, groups] = [[...own, ...live.returns()], own.filter(({ kind }) => kind === 'track'), own.filter(({ kind }) => kind === 'group')]
  const [one, track, group] = [pick(everyone, a), pick(plain, a), pick(groups, b)]
  const send = one && pick(one.sends, b)
  const clips = plain.flatMap((track) => track.clips)
  const clip = pick(clips, a)
  const part = (c % 101) / 100
  const slider: Slider | undefined = one && pick([one.pan, one.fader, one.switch, ...one.sends], b)
  switch (what) {
    case 'pan': return one && live.turn(one.pan, part * 2 - 1)
    case 'fader': return one && live.turn(one.fader, part)
    case 'switch': return one && live.turn(one.switch, c % 2)
    case 'send': return send && live.turn(send, c % 3 === 0 ? 0 : part)
    case 'switch send': return send && live.switchSend(send, c % 2 === 0)
    case 'automate': return slider && live.automate(slider, slider.what === 'switch' ? (beat) => (beat % 8 < 4 ? 1 : 0) : (beat) => Math.abs(Math.sin(beat / 7 + c)))
    case 'back': return live.backToArrangement()
    case 'click around': return live.song().playing ? undefined : live.clickAt(c % 64)
    case 'play': return live.play()
    case 'stop': return live.stop()
    case 'rename': return one && live.rename(one, `Name ${c}`)
    case 'color': return one && live.recolor(one, c)
    case 'solo': return one && live.setSolo(one, c % 2 === 0)
    case 'split pan': return one && live.setSplitPan(one, c % 2 === 0)
    case 'output': return one && live.sendOutputTo(one, pick(['Master', 'Vocal', one.group ? 'Group' : 'Master'], c) ?? 'Master')
    case 'add track': return void live.addTrack({ name: `New ${c}`, inside: c % 2 === 0 ? group : undefined })
    case 'add midi': return void live.addTrack({ name: `MIDI${c}`, midi: true })
    case 'add return': return void (live.returns().length < 4 && live.addReturn(`Return ${c}`))
    case 'remove': return one && live.remove(one)
    case 'undo': return live.undo()
    case 'remove by mistake':
      if (one) live.remove(one)
      live.wait(b % 2 === 0 ? 400 : b % 60)
      return live.undo()
    case 'group': return one && one.kind !== 'return' && void live.makeGroup(`Group ${c}`, [one])
    case 'into group': return track && group && live.moveToGroup(track, group)
    case 'out of group': return one?.group && live.moveToGroup(one, undefined)
    case 'ungroup': return group && live.ungroup(group)
    case 'add device': return one && void live.addDevice(one, { instrument: one.midi && c % 2 === 0, at: 0 })
    case 'remove device': {
      const device = one && pick(one.devices, b)
      return device && live.removeDevice(one, device)
    }
    case 'add clip': return track && void live.addClip(track, b % 60, (b % 60) + 1 + (c % 20))
    case 'move clip': return clip && void live.moveClip(clip, c % 60, b % 2 === 0 ? clip.track : pick(plain.filter(({ midi }) => midi === clip.track.midi), b))
    case 'trim': return clip && live.trim(clip, { end: clip.start + 1 + (c % 20) })
    case 'remove clip': return clip && live.removeClip(clip)
    case 'click clip': return live.click(c % 5 === 0 ? undefined : clip)
    case 'gain': {
      const id = live.clicked()
      return id && live.changeClip(id, { gain: part })
    }
    case 'fade': {
      const id = live.clicked()
      return id && live.fade(id)
    }
    case 'tempo': return live.setTempo(60 + (c % 100))
    case 'signature': return live.setSignature(1 + (b % 12), c % 2 === 0 ? 4 : 8)
    case 'loop': return live.setLoop(b % 100, (b % 100) + 1 + (c % 32))
    case 'select': return one && live.select(c % 5 === 0 ? live.master : one)
    case 'repeat': return live.repeatEverything()
    case 'take in':
      if (track && c % 2 === 0) live.monitor(track, 'In')
      return track && !track.midi && live.takeIn(track, pick<Parameters<typeof live.takeIn>[1]>([live.master, 'Ext. In', 'Resampling', 'No Input', ...everyone.filter((other) => other !== track && makesSound(other))], b) ?? live.master)
    case 'arm': return track && live.arm(track, c % 2 === 0)
    case 'monitor': return track && live.monitor(track, pick(['In', 'Auto', 'Off'] as const, c) ?? 'In')
    case 'record': return track && !track.midi && !live.song().playing && live.record(track)
  }
}

const automationOf = ({ automation }: Slider) => (['none', 'active', 'overridden'] as const)[automation]
const around = ({ group }: Track): readonly Track[] => (group ? [group, ...around(group)] : [])
const makesSound = (track: Track) => !track.midi || track.devices.some(({ instrument }) => instrument)
const isUp = (send: Slider | undefined) => send !== undefined && send.state === 0 && (send.value > 0 || send.automation === 1)

/** Only what Live mixes in again: GAPS.md, "Tracks that take in others". */
function listensNow({ tracks, returns, toolTrack, master }: PretendLive, track: Track): string | undefined {
  const { takesIn, armed, monitor } = track
  if (typeof takesIn === 'string' || monitor === 2 || (monitor === 1 && !armed)) return undefined
  const named = [...tracks(), ...returns()].filter((one) => one !== track && one !== toolTrack && (one.kind === 'group' || makesSound(one)) && one.name === takesIn.name)
  return takesIn !== master && named.length === 1 && named[0] ? named[0].id : 'everything'
}
function listNow(live: PretendLive) {
  const listed = [...live.tracks().filter((track) => track !== live.toolTrack && track.kind === 'track' && makesSound(track)), ...live.returns()]
  return listOf(listed.map((track) => {
    const chain = [track, ...around(track)]
    const goesOn = chain.every(({ output, group }) => output === (group ? 'Group' : 'Master'))
    const drawable = chain.some(({ split }) => split) ? 'split pan' as const : goesOn ? undefined : 'goes to another track' as const
    return entry(track, { groups: around(track), feeds: live.returns().filter((_, i) => chain.some(({ sends }) => isUp(sends[i]))), listensTo: listensNow(live, track), drawable })
  }), live.tracks().filter(({ kind }) => kind === 'group'))
}
function mixerNow({ door }: PretendLive, { pan, fader, switch: on }: Track) {
  const closeToPan: unknown = expect.closeTo(pan.value * 50, 6)
  const asLiveShowsIt = () => parseFloat(door.words(fader.id, fader.value))
  const byFormula: unknown = expect.closeTo((fader.value - 0.85) * 40, 6)
  const faderDb = fader.value === 0 ? '-inf' : fader.value < 0.4 ? asLiveShowsIt() : byFormula
  return { on: on.value === 1, pan: closeToPan, faderDb, onAutomation: automationOf(on), faderAutomation: automationOf(fader), panAutomation: automationOf(pan) }
}

const how = fc.record({
  first: fc.constantFrom('at once', 'later'), undone: fc.constantFrom('same number', 'new number'), trimsTellTheTrack: fc.boolean(), namesGroups: fc.constantFrom('plainly', 'with a number'), tool: fc.constantFrom('on its track', 'in racks'), questionTakes: fc.constantFrom(0, 1, 2),
})
test('whatever the user does, the last thing sent about everything is how it is in Live', async () => {
  await fc.assert(fc.property(how, fc.array(step, { minLength: 1, maxLength: 25 }), (how, steps) => {
    const world = open(how, (live) => {
      const [guitar, kick, vocal] = [live.addTrack({ name: 'Guitar' }), live.addTrack({ name: 'Kick' }), live.addTrack({ name: 'Lead vox' })]
      live.addTrack({ name: 'Keys', midi: true })
      live.makeGroup('Band', [live.makeGroup('Drums', [kick])])
      live.addReturn('Reverb')
      live.addReturn('Delay')
      for (const track of [guitar, kick, vocal]) live.addClip(track, 0, 16)
      return {}
    })
    const { live, sent } = world
    for (const one of steps) {
      act(live, one)
      live.wait(one.pause)
    }
    live.stop()
    live.wait(3000 * (1 + how.questionTakes))
    const everyInputIsReadAgain = 600 * live.tracks().length
    live.wait(everyInputIsReadAgain)

    expect(listIn(sent)).toEqual(listNow(live))
    const listed = [...live.tracks(), ...live.returns()].filter((track) => track !== live.toolTrack && (track.kind === 'group' || makesSound(track)))
    const lastSolo = only(sent, 'solo').at(-1)?.message
    expect(lastSolo?.kind === 'solo' ? [...lastSolo.soloed].sort() : []).toEqual(listed.filter(({ solo }) => solo).map(({ id }) => id).sort())
    for (const track of listed) expect(mixerIn(sent, track)).toEqual(mixerNow(live, track))

    const { tempo, numerator, denominator, loopStart, loopLength } = live.song()
    const end = Math.max(0, ...live.tracks().flatMap(({ clips }) => clips.map((clip) => clip.end)))
    expect(only(sent, 'song').at(-1)?.message).toMatchObject({ end, tempo, beatsPerBar: (numerator * 4) / denominator })
    expect(only(sent, 'loop brace').at(-1)?.message).toMatchObject({ from: loopStart, to: loopStart + loopLength })
    expect(only(sent, 'playback').at(-1)?.message).toMatchObject({ playing: false })

    for (const from of listed) {
      live.returns().forEach((to, i) => {
        const lastTimeOneWasNotListed = sent.reduce((last, { message }, i) => (message.kind === 'sources' && [from, to].some(({ id }) => ![...message.list, ...message.groups].some((one) => one.id === id)) ? i : last), 0)
        const last = sent.slice(lastTimeOneWasNotListed).map(({ message }) => message).filter((message) => message.kind === 'send changed' && message.from === from.id && message.to === to.id).at(-1)
        const automation = from.sends[i] && automationOf(from.sends[i])
        if (last?.kind === 'send changed') expect(last.automation).toBe(automation)
        else expect(automation, 'a send that is held by hand was said to be').not.toBe('overridden')
      })
    }

    for (const track of listed) live.setSolo(track, false)
    live.wait(1000)
    const picture = world.picture()
    for (const track of listed) expect(picture.pan(sourceId(track.id)), 'what came back came with its sliders').toBeCloseTo(track.pan.value * 50, 6)
    world.close()
  }))
})
