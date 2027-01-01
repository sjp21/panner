import { describe, expect, test } from 'vitest'
import { loudest, many, openSet, quarters, spans, takesOf, tone } from './listening-set'
import type { Manners, PretendLive, Track } from './pretend-live'

describe('what is told, and when', () => {
  test('each piece is told within half a second after it ended', () => {
    const { lead, tools, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const toldAt: number[] = []
    play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      const told = tools[0]?.playthrough().filter((line) => line.startsWith('{"kind":"measured"')).length ?? 0
      while (toldAt.length < told) toldAt.push(beat)
    } })
    expect(toldAt.length).toBeGreaterThanOrEqual(7)
    toldAt.forEach((beat, i) => { expect(beat - (i + 1)).toBeLessThanOrEqual(1) })
  })
  test.each([[0, 0], [0.1, 1]])('in a fast song with short bars, played from beat %s, every whole piece is still heard', (start, firstWhole) => {
    const { lead, live, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    const [tempo, length] = [200, 0.375]
    live.setSignature(3, 8)
    live.setTempo(tempo)
    const messages = play([{ from: start, to: 16 * length, tempo }], new Map([[lead, tone(1000)]]))
    expect(spans(takesOf(messages, lead))).toEqual(quarters(firstWhole, 16).map((piece) => piece.map((at) => at * length)))
  })
  test('a bar that begins after the time signature changed is counted, and the ones with a hole are not', () => {
    const { lead, live, setUp, play, status } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    play([{ from: 0, to: 18 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 4.7) return
      isDone = true
      live.setSignature(3, 4)
    } })
    expect(status()).toMatch(/ 5 full bars heard\.$/)
  })
  test('an edit while a piece plays leaves that piece with its old number, and the next one gets the new number', () => {
    const { lead, live, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)]]), { meanwhile: (beat) => {
      if (isDone || beat < 5) return
      isDone = true
      live.addDevice(lead)
    } })
    expect(takesOf(messages, lead).map(({ from, edit }) => [from, edit])).toEqual(quarters(0, 12).map(([from = 0]) => [from, from < 6 ? 0 : 1]))
  })
  test('the report says what the work on the sounds took, without the silent ones', () => {
    const { lead, setUp, play, report } = openSet((live) => {
      live.addTrack({ name: 'Silent' })
      const moving = live.addTrack({ name: 'Moving' })
      live.automate(moving.fader, (beat) => (beat < 6 ? 0.85 : 0.6))
      return { moving, lead: live.addTrack({ name: 'Lead' }) }
    }, { readingTakes: 5 })
    setUp()
    play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)]]))
    expect(report()).toContain('Work on what was heard: 60 ms for 12 sounds, one input at most 5 ms')
    const [, average, longest] = /^Sent after its piece of the bar ended: (\d+) ms on average, (\d+) at most$/m.exec(report().join('\n'))?.map(Number) ?? []
    const [theWaitAndHalfOfTheLongWindowAndItsFade, betweenTwoLooks] = [(1024 + 8192 + 4096) / 48, 100]
    expect(average).toBeGreaterThan(theWaitAndHalfOfTheLongWindowAndItsFade - betweenTwoLooks)
    expect(longest).toBeLessThan(500)
    expect(average).toBeLessThanOrEqual(longest ?? 0)
  })
  test('a playthrough survives Live standing still for ten seconds', () => {
    const { lead, live, tools, setUp, play } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { copies: 3 })
    setUp()
    play([{ from: 0, to: 8 }], new Map([[lead, tone(1000)]]))
    const before = tools[0]?.playthrough().length ?? 0
    live.freeze(10_000)
    live.wait(15_000)
    expect(tools[0]?.playthrough().length).toBeGreaterThanOrEqual(before)
    expect(tools.map((tool) => tool.screen().length > 1)).toEqual([true, false, false])
  })
  test('hours in a loop do not fill the memory', () => {
    const { live, tools } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }))
    const [lead] = live.tracks().filter(({ name }) => name === 'Lead')
    if (lead) live.automate(lead.fader, (beat) => 0.6 + 0.2 * Math.sin(beat))
    live.play()
    live.wait(20 * 60_000)
    expect(tools[0]?.playthrough().length).toBeLessThanOrEqual(20_001)
  })
})

describe('a group and everything in it', () => {
  const band = () => openSet((live) => {
    const [moving, plain, silent] = [live.addTrack({ name: 'Moving' }), live.addTrack({ name: 'Plain' }), live.addTrack({ name: 'Silent' })]
    const [off, deep] = [live.addTrack({ name: 'Off' }), live.addTrack({ name: 'Deep' })]
    live.automate(moving.fader, (beat) => (beat % 4 < 1.5 ? 0.85 : 0.6))
    live.turn(off.switch, 0)
    const inner = live.makeGroup('Inner', [deep])
    live.automate(inner.pan, (beat) => (beat % 4 < 3 ? -0.5 : 0.5))
    return { plain, moving, outer: live.makeGroup('Outer', [moving, plain, silent, off, inner]), all: [moving, plain, silent, off, deep, inner] }
  })
  const piecesOf = (messages: readonly unknown[], track: Track) => {
    const pieces = new Map<string, { from: number; to: number; joined: boolean }>()
    for (const { pass, from, to } of takesOf(messages, track)) {
      const quarter = `${pass} ${Math.floor(from)}`
      const before = pieces.get(quarter)
      pieces.set(quarter, before ? { from: before.from, to, joined: before.joined && before.to === from } : { from, to, joined: true })
    }
    return Object.fromEntries(pieces)
  }
  const expected = (pass: number, from: number, to: number) => Object.fromEntries(quarters(from, to).map(([from = 0, to]) => [`${pass} ${from}`, { from, to, joined: true }]))
  test('all are heard from the same beat to the same beat in every quarter of a bar and every round, silent and off ones too', () => {
    const { all, outer, moving, plain, setUp, play } = band()
    setUp()
    const messages = play([{ from: 0, to: 12 }, { from: 4, to: 12 }], new Map([[moving, tone(1000)], [plain, tone(200)], [outer, tone(1000)]]))
    expect(takesOf(messages, moving).length).toBeGreaterThan(takesOf(messages, outer).length)
    for (const track of [outer, ...all]) expect(piecesOf(messages, track), track.name).toEqual({ ...expected(1, 0, 12), ...expected(2, 4, 12) })
  })
  test('a track that is switched by hand misses only the piece in which that was', () => {
    const { all, outer, plain, live, setUp, play } = band()
    setUp()
    let isDone = false
    const messages = play([{ from: 0, to: 12 }], new Map([[plain, tone(200)], [outer, tone(200)]]), { meanwhile: (beat) => {
      if (isDone || beat < 6) return
      isDone = true
      live.turn(plain.switch, 0)
    } })
    for (const track of [outer, ...all].filter((track) => track !== plain)) expect(piecesOf(messages, track), track.name).toEqual(expected(1, 0, 12))
    expect(piecesOf(messages, plain)).toEqual({ ...expected(1, 0, 6), ...expected(1, 7, 12) })
  })
})

describe('Set up and several copies', () => {
  const heardIn = (live: PretendLive) => live.listensTo().filter((what) => what.endsWith(', Post FX'))

  test.each<Manners>([{}, { namesGroups: 'with a number', tool: 'in racks' }])('one press fills the inputs after the effects, and a second press changes nothing', (manners) => {
    const { live, tracks, setUp, status } = openSet(many(40), { copies: 2, manners })
    expect(status()).toBe('Hears 0 of 40 tracks, groups and returns. Stop playback and press Set up.')
    setUp()
    expect(heardIn(live).sort()).toEqual(tracks.map(({ name }) => `${name}, Post FX`).sort())
    expect(status()).toBe('Hears all 40 tracks, groups and returns. 0 full bars heard.')
    const before = live.choices()
    setUp()
    expect(live.choices()).toBe(before)
    expect(live.problems).toEqual([])
  })
  test('after a track is added and one is deleted, only the inputs of those two change', () => {
    const { live, tracks, setUp } = openSet(many(34), { copies: 2 })
    setUp()
    const before = live.listensTo()
    if (tracks[4]) live.remove(tracks[4])
    live.addTrack({ name: 'New' })
    live.wait(5000)
    setUp()
    const after = live.listensTo()
    expect(after.filter((what, i) => what !== before[i])).toEqual(['New, Post FX'])
  })
  test('three copies on a big set ask Live little while nothing happens', () => {
    const { live, setUp } = openSet(many(81), { copies: 3 })
    setUp()
    const before = live.asked()
    live.wait(60_000)
    expect((live.asked() - before) / 60).toBeLessThan(60)
  })
  test('says how many do not fit, and asks for another copy', () => {
    const { setUp, status } = openSet(many(35))
    setUp()
    expect(status()).toBe('4 tracks, groups and returns do not fit. Add another copy of Panner next to this one, and press Set up again.')
  })
  test('while the song plays, Set up changes nothing and says so', () => {
    const { live, setUp, status } = openSet(many(3))
    live.play()
    live.wait(1000)
    setUp()
    expect(live.choices()).toBe(0)
    expect(status()).toBe('Stop playback first. Then press Set up.')
  })
  test('when playback starts in the middle of it, Set up stops', () => {
    const { live, tools } = openSet(many(20))
    tools[0]?.setUp()
    live.wait(300)
    live.play()
    live.wait(5000)
    expect(live.problems).toEqual([])
    expect(heardIn(live).length).toBeGreaterThan(0)
    expect(heardIn(live).length).toBeLessThan(20)
  })
  test('tracks with the same name each get an input of their own', () => {
    const { live, tools, setUp, status } = openSet((live) => ({ twins: [live.addTrack({ name: 'Vox' }), live.addTrack({ name: 'Vox' }), live.addTrack({ name: 'Vox' })] }))
    setUp()
    expect(heardIn(live)).toEqual(['Vox, Post FX', 'Vox, Post FX', 'Vox, Post FX'])
    expect(status()).toMatch(/^Hears all 3/)
    expect(tools).toHaveLength(1)
  })
  test('tracks that Live renumbers while the tool looks at its inputs are not mixed up', () => {
    const { live, tracks, setUp, play } = openSet((live) => ({ tracks: Array.from({ length: 20 }, (_, i) => live.addTrack({ name: `${i + 1}-Audio` })) }), { manners: { questionTakes: 1 } })
    setUp()
    const asked = live.asked()
    for (let waited = 0; waited < 30_000 && live.asked() < asked + 30; waited += 5) live.wait(5)
    tracks.forEach((track, i) => { live.rename(track, `${i + 2}-Audio`) })
    live.wait(1000)
    const played = tracks[3]
    if (!played) throw new Error('the set has 20 tracks')
    const messages = play([{ from: 0, to: 8 }], new Map([[played, tone(1000)]]))
    const withSound = tracks.filter((track) => takesOf(messages, track).some(({ sound }) => sound.flat().some((energy) => energy > 0)))
    expect(withSound.map(({ name }) => name)).toEqual(['5-Audio'])
  })
  describe('inputs chosen by hand', () => {
    const twoTracks = (copies = 1) => {
      const set = openSet((live) => ({ bass: live.addTrack({ name: 'Bass' }), hat: live.addTrack({ name: 'Hat' }) }), { copies })
      set.setUp()
      return set
    }
    const onlySound = (messages: readonly unknown[], track: Track) => takesOf(messages, track).filter(({ sound }) => sound.flat().some((energy) => energy > 0))
    const swap = ({ live, bass, hat }: Pick<ReturnType<typeof twoTracks>, 'live' | 'bass' | 'hat'>, at = 1) => {
      live.listenByHand(at, hat)
      live.listenByHand(at + 1, bass)
    }

    test('two seconds after two inputs are swapped, each track still has its own sound', () => {
      const { live, bass, hat, play } = twoTracks()
      live.wait(5000)
      swap({ live, bass, hat })
      live.wait(1500)
      const messages = play([{ from: 0, to: 8 }], new Map([[hat, tone(5000)]]))
      expect(onlySound(messages, bass)).toEqual([])
      expect(onlySound(messages, hat)).toHaveLength(8)
    })
    test.each([['the copy in charge', 2], ['another copy', 33]])('swapped while the song plays on %s, neither is heard until it stops, and the status says so', (_, first) => {
      const { live, lead, bass, hat, play, status } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }), bass: live.addTrack({ name: 'Bass' }), hat: live.addTrack({ name: 'Hat' }) }), { copies: 2 })
      live.listenByHand(1, lead)
      live.listenByHand(first, bass)
      live.listenByHand(first + 1, hat)
      live.wait(25_000)
      expect(status()).toMatch(/^Hears all 3/)
      let isDone = false
      const messages = play([{ from: 0, to: 12 }], new Map([[lead, tone(1000)], [hat, tone(5000)]]), { meanwhile: (beat) => {
        if (beat > 11) expect(status()).toMatch(/^Hears 1 of 3/)
        if (isDone || beat < 5.5) return
        isDone = true
        swap({ live, bass, hat }, first)
      } })
      expect(onlySound(messages, bass)).toEqual([])
      expect(spans(onlySound(messages, hat))).toEqual(quarters(0, 5))
      expect(spans(onlySound(messages, lead))).toEqual(quarters(0, 12))
      expect(status()).toMatch(/^Hears all 3/)
    })
    test('a track on two inputs counts once', () => {
      const { live, bass, hat, play } = twoTracks(2)
      live.listenByHand(5, hat)
      live.listenByHand(40, hat)
      live.wait(3000)
      const messages = play([{ from: 0, to: 8 }], new Map([[bass, tone(1000)]]))
      expect(live.listensTo().filter((what) => what === 'Hat, Post FX')).toHaveLength(3)
      expect(spans(takesOf(messages, hat))).toEqual(quarters(0, 8))
      expect(spans(takesOf(messages, bass))).toEqual(quarters(0, 8))
    })
    test('when Live repeats what an input hears, nothing is missed', () => {
      const { live, bass, play } = twoTracks()
      let isDone = false
      const messages = play([{ from: 0, to: 8 }], new Map([[bass, tone(1000)]]), { meanwhile: (beat) => {
        if (isDone || beat < 3.5) return
        isDone = true
        live.repeatEverything()
      } })
      expect(spans(onlySound(messages, bass))).toEqual(quarters(0, 8))
    })
    test('a list of inputs that never stays the same does not keep Live busy', () => {
      const { live, tracks, setUp } = openSet(many(40), { manners: { questionTakes: 1 } })
      setUp()
      const names = ['One', 'Other']
      const before = live.asked()
      for (let i = 0; i < 6000; i++) {
        for (const track of tracks.slice(0, 1)) live.rename(track, names[i % 2] ?? '')
        live.wait(10)
      }
      expect((live.asked() - before) / 60).toBeLessThan(250)
    })
    test('without a word from Live, a change is still found within 21 seconds', () => {
      const { live, bass, hat, status } = openSet((live) => ({ bass: live.addTrack({ name: 'Bass' }), hat: live.addTrack({ name: 'Hat' }) }), { manners: { tellsWhatInputsHear: false } })
      live.listenByHand(1, bass)
      live.listenByHand(2, hat)
      live.wait(21_000)
      expect(status()).toMatch(/^Hears all 2/)
    })
    test('Set up empties an input that hears a track for the second time', () => {
      const { live, hat, setUp } = twoTracks(2)
      live.listenByHand(5, hat)
      live.listenByHand(40, hat)
      live.wait(3000)
      setUp()
      expect(heardIn(live)).toEqual(['Bass, Post FX', 'Hat, Post FX'])
    })
    test.each([true, false])('playing in the middle of Set up gives no track the sound of another, if Live tells of a change: %s', (tellsWhatInputsHear) => {
      const { live, tools, tracks, play } = openSet(many(40), { copies: 2, manners: { tellsWhatInputsHear } })
      tracks.slice(0, 31).forEach((track, i) => {
        live.listenByHand(i + 1, track)
        live.listenByHand(i + 33, track)
      })
      live.wait(25_000)
      tools[0]?.setUp()
      live.wait(300)
      live.play()
      live.wait(100)
      const late = tracks.slice(31).filter(({ name }) => live.listensTo().includes(`${name}, Post FX`))
      expect(late.length).toBeGreaterThan(0)
      expect(late.length).toBeLessThan(9)
      const first = tracks.slice(0, 1)
      const messages = play([{ from: 0, to: 8 }], new Map([...first.map((track) => [track, tone(1000)] as const), ...late.map((track) => [track, tone(5000)] as const)]))
      expect(tracks.filter((track) => onlySound(messages, track).length > 0)).toEqual(first)
      for (const track of first) expect(takesOf(messages, track).map(({ from, sound }) => [from, Math.round(loudest(sound).level)])).toEqual(quarters(0, 8).map(([from]) => [from, -15]))
    })
    test('an input that is not after the effects does not count', () => {
      const { live, bass, status } = twoTracks()
      live.listenByHand(1, bass, 'Post Mixer')
      live.wait(2000)
      expect(status()).toMatch(/^Hears 1 of 2/)
    })
  })
  test('a track without sound is not offered by Live, and does not shift the others with that name', () => {
    const { live, bass, setUp, status } = openSet((live) => {
      live.addTrack({ name: '1-MIDI', midi: true })
      live.addTrack({ name: 'Bass', midi: true })
      const [second, third, bass] = [live.addTrack({ name: '2-MIDI' }), live.addTrack({ name: '3-MIDI' }), live.addTrack({ name: 'Bass' })]
      return { second, third, bass }
    })
    setUp()
    expect(heardIn(live)).toEqual(['2-MIDI, Post FX', '3-MIDI, Post FX', 'Bass, Post FX'])
    expect(status()).toMatch(/^Hears all 3/)
    expect(bass.name).toBe('Bass')
  })
  test('one copy is in charge, and another takes over when that one is gone', () => {
    const { live, tools, remove } = openSet(many(3), { copies: 3 })
    expect(tools.map((tool) => tool.screen().length > 1)).toEqual([true, false, false])
    remove(0)
    live.wait(8000)
    expect(tools.slice(1).map((tool) => tool.screen().length > 1)).toEqual([true, false])
  })
  test('a set above 48 kHz is refused, and the user is told', () => {
    expect(openSet(many(2), { rate: 96_000 }).status()).toBe("Panner cannot hear a set at 96000 Hz. Set it to 44100 or 48000 in Live's Audio settings.")
  })
})
