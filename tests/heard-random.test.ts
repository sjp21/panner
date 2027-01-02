// Random orders of everything the state table in DESIGN.md lists, against a record of what the table says.
import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { choose, look, place, row, type Model, type Picture } from '../src/core'
import {
  click, click_, clock, delay, drum, edited, everything, guitar, inDrums, level, mixer, named, newSet, play, playDrums, playback, reverb, rowOf, sendChanged, set, soloing, song, sources, type Part,
} from './messages'
import { atRest, differences, lit, loop, nearby, send } from './song'

const names = ['guitar', 'drum', 'reverb', 'drums'] as const
type Thing = (typeof names)[number]
const thing = fc.constantFrom(...names)
const bar = fc.integer({ min: 1, max: 3 })
const amount = fc.integer({ min: 1, max: 400 })
/** What the effects of the drum group do in one take: how much they turn its tracks up or down, and what they add in a row of its own. */
const effects = fc.record({ times: fc.constantFrom(0.5, 1, 2), added: amount })
const addedRow = 40
const sliders = fc.record({ faderDb: fc.constantFrom(-6, -3, 0), pan: fc.constantFrom(-20, 0, 20) })
const step = fc.oneof(
  { weight: 5, arbitrary: fc.record({ do: fc.constant('play'), what: fc.uniqueArray(thing, { minLength: 1 }), bar, amount, effects, stretches: fc.integer({ min: 1, max: 3 }) }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('move while playing'), what: thing, bar, amount, effects, mover: fc.constantFrom('guitar', 'drum'), to: sliders }) },
  { weight: 5, arbitrary: fc.record({ do: fc.constant('play badly'), what: thing, bar, amount, effects, how: fc.constantFrom('first half', 'second half', 'jump', 'solo', 'off', 'edit', 'late') }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('stop') }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('edit'), what: thing, bars: fc.oneof(fc.constant('all' as const), fc.uniqueArray(bar)) }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('turn'), what: thing, on: fc.boolean() }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('move'), what: thing, to: sliders }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('send'), from: fc.constantFrom('guitar', 'drum') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('delete and bring back'), what: fc.constantFrom('guitar', 'drum') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('regroup') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('rename') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('tempo') }) },
)
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never
type Sliders = { readonly on: boolean; readonly faderDb: number; readonly pan: number }
/** `pass` is when it was last heard, and `newIn` when that was last something new. */
type Expected = { readonly state: 'heard' | 'edited'; readonly amount: number; readonly at: number; readonly pass: number; readonly newIn: number }

/** Plays the part of Live, and keeps its own record of what the documents say should come of it. */
function script(steps: readonly Step[]) {
  const table = new Map<Thing, Map<number, Expected>>(names.map((name) => [name, new Map()]))
  const knobs: Record<Thing, Sliders> = {
    guitar: { on: true, faderDb: 0, pan: 0 }, drum: { on: true, faderDb: 0, pan: 0 }, reverb: { on: true, faderDb: 0, pan: 0 }, drums: { on: true, faderDb: 0, pan: 0 },
  }
  const edits: Record<Thing, number> = { guitar: 0, drum: 0, reverb: 0, drums: 0 }
  const steppedMessages: { readonly sent: object[]; readonly playing: boolean }[] = []
  let sent: object[] = []
  let [pass, now, tempo, label, grouped, playing] = [1, 1000, 120, 0, false, false]
  // The reverb line. In which bars the reverb is from before a change, and whether what it measures now may be.
  const reverbBehind = new Set<number>()
  let reverbUnsure = false
  // The same for the drum group, whose tracks may have changed since its last measurement. And what its effects did, and to which tracks.
  let groupUnsure = false
  /** The sliders that each was last heard with, and what was moved by hand since its last stretch or in the bar it just played. */
  const slidersIn = new Map<Thing, string>()
  const movedIn = new Set<Thing>()
  const slidersOf = (what: Thing) => `${knobs[what].faderDb}, ${knobs[what].pan}`
  /** Everything here plays in the middle, where a pan changes nothing about how much there is. */
  const intoGroup = (what: Thing, energy: number) => energy * 10 ** (knobs[what].faderDb / 10)
  const learned = new Map<number, { readonly times: number; readonly tracks: readonly Thing[] }>()
  let effects: { readonly times: number; readonly added: number } = { times: 1, added: 1 }

  const list = () => [click_, { ...guitar, label: `${label}`, groups: grouped ? ['drums'] : [] }, drum, reverb, delay]
  const inGroup = (what: Thing) => what === 'drum' || (what === 'guitar' && grouped)
  const isOn = (what: Thing) => knobs[what].on && (!inGroup(what) || knobs.drums.on)
  /** A track that leaves the group is still in what was heard of it, unless the group was heard since without the track. */
  const leaveGroup = (what: Thing) => {
    groupUnsure = true
    const inGroupToo = [...table.get(what) ?? []].filter(([bar, { pass }]) => pass >= (table.get('drums')?.get(bar)?.pass ?? Infinity))
    markEdited('drums', inGroupToo.map(([bar]) => bar))
  }
  const markEdited = (what: Thing, bars: readonly number[] | 'all') => {
    const heard = table.get(what)
    for (const [bar, was] of heard ?? []) if (bars === 'all' || bars.includes(bar)) heard?.set(bar, { ...was, state: 'edited' })
  }
  const reverbChanged = () => {
    for (const bar of [1, 2, 3]) reverbBehind.add(bar)
    reverbUnsure = true
  }
  const start = () => {
    if (!playing) {
      reverbUnsure = groupUnsure = false
      for (const name of names) slidersIn.set(name, slidersOf(name))
    }
    playing = true
    sent.push(playback(true))
  }
  /** One message, with the sliders as they are. */
  const part = (what: Thing, bar: number, energy: number, more: Part = {}) => {
    const then = [knobs[what], ...(inGroup(what) ? [{ group: 'drums', ...knobs.drums }] : [])]
    const isFromBeforeEdit = more.edit !== undefined
    if (slidersIn.has(what) && slidersIn.get(what) !== slidersOf(what)) movedIn.add(what)
    if (!isFromBeforeEdit) slidersIn.set(what, slidersOf(what))
    const beganBeforeChange = (what === 'reverb' && reverbUnsure) || (what === 'drums' && groupUnsure)
    const all = { edit: edits[what], pass, then, beganBeforeChange, ...more }
    if (what !== 'drums') sent.push(play(what, bar, energy, all))
    else {
      const { times, added } = effects
      const [fromDrum, fromGuitar] = [playDrums(bar, all, isOn('drum') ? times * intoGroup('drum', energy) : 0), play('guitar', bar, grouped && isOn('guitar') ? times * intoGroup('guitar', energy) : 0, all)]
      // As much of what is added as this stretch is of the bar.
      const own = new Map([[addedRow * 33 + 16, (added * ((more.to ?? 4) - (more.from ?? 0))) / 4]])
      sent.push({ ...fromDrum, sound: fromDrum.sound.map((energy, i) => energy + (fromGuitar.sound[i] ?? 0) + (own.get(i) ?? 0)) })
    }
  }
  /** The group's bar counts once everything in it that is on was heard in the same pass, with sliders that were not moved by hand. */
  const finishGroup = (bar: number) => {
    const inIt = (['drum', 'guitar'] as const).filter((name) => inGroup(name) && isOn(name))
    if (!inIt.every((name) => { const heard = table.get(name)?.get(bar); return heard?.state === 'heard' && heard.pass === pass })) return
    if (inIt.some((name) => movedIn.has(name))) return
    const was = table.get('drums')?.get(bar)
    table.get('drums')?.set(bar, { state: 'heard', amount: effects.added, at: now, pass, newIn: was?.state === 'heard' ? was.newIn : pass })
    learned.set(bar, { times: effects.times, tracks: inIt })
  }
  /** A whole bar, with something that happens after its first stretch. */
  const wholeBar = (what: Thing, bar: number, amount: number, stretches: number, between: () => void) => {
    const unsure = reverbUnsure
    if (what === 'drums') groupSure = !groupUnsure
    const beat = (i: number) => (4 * i) / stretches
    movedIn.delete(what)
    part(what, bar, amount / stretches, { from: beat(0), to: beat(1) })
    if (what === 'drums') groupUnsure = false
    if (what === 'reverb') reverbUnsure = false
    if (what === 'reverb' && isOn(what) && !unsure) reverbBehind.delete(bar)
    if (what === 'reverb' && isOn(what) && unsure) reverbBehind.add(bar)
    between()
    for (let i = 1; i < stretches; i++) part(what, bar, amount / stretches, { from: beat(i), to: beat(i + 1) })
    if (what === 'reverb' && stretches > 1) reverbUnsure = false
    if (what === 'drums') {
      groupSure &&= !groupUnsure
      groupUnsure = false
    }
    if (!isOn(what) || what === 'drums') return
    const was = table.get(what)?.get(bar)
    table.get(what)?.set(bar, { state: 'heard', amount, at: now, pass, newIn: was?.state === 'heard' ? was.newIn : pass })
  }
  const setKnobs = (what: Thing, change: Partial<Sliders>) => {
    const was = knobs[what]
    // The pan of a group would move the tracks in it, which other tests cover.
    const next = { ...was, ...change, ...(what === 'drums' ? { pan: 0 } : {}) }
    knobs[what] = next
    sent.push(mixer(what, next))
    const same = was.on === next.on && (!next.on || (was.faderDb === next.faderDb && was.pan === next.pan))
    if (what !== 'reverb' && !same) reverbChanged()
    if (inGroup(what) && !same && was.on === next.on) groupUnsure = true
  }

  let groupSure = false
  for (const step of steps) {
    now += 10
    if ('effects' in step) effects = step.effects
    groupSure = false
    pass += 1
    sent = [clock(now)]
    switch (step.do) {
      case 'play':
        start()
        for (const what of step.what) wholeBar(what, step.bar, step.amount, step.stretches, () => undefined)
        if (groupSure && isOn('drums')) finishGroup(step.bar)
        break
      case 'move while playing':
        start()
        wholeBar(step.what, step.bar, step.amount, 2, () => { setKnobs(step.mover, step.to) })
        if (groupSure && isOn('drums')) finishGroup(step.bar)
        break
      case 'play badly': {
        const { what, bar, amount, how } = step
        start()
        if (how === 'first half') part(what, bar, amount, { to: 2 })
        if (how === 'second half') part(what, bar, amount, { from: 2 })
        if (how === 'jump') {
          part(what, bar, amount, { to: 2 })
          pass++
          part(what, bar, amount, { from: 2 })
        }
        if (how === 'solo') {
          part(what, bar, amount, { to: 2 })
          part(what, bar, amount, { from: 2, soloed: ['guitar'] })
        }
        if (how === 'off') {
          part(what, bar, amount, { to: 2, then: [{ ...knobs[what], on: false }, ...(inGroup(what) ? [{ group: 'drums', ...knobs.drums }] : [])] })
          part(what, bar, amount, { from: 2 })
        }
        if (how === 'edit') {
          part(what, bar, amount, { to: 2 })
          sent.push(edited(what, ++edits[what], [bar]))
          part(what, bar, amount, { from: 2 })
          markEdited(what, [bar])
          if (inGroup(what)) groupUnsure = true
        }
        if (how === 'late') {
          sent.push(edited(what, ++edits[what], []))
          part(what, bar, amount, { edit: edits[what] - 1 })
          if (inGroup(what)) groupUnsure = true
        } else if (what === 'reverb') reverbUnsure = false
        else if (what === 'drums') groupUnsure = false
        break
      }
      case 'stop':
        playing = false
        sent.push(playback(false))
        break
      case 'edit':
        sent.push(edited(step.what, ++edits[step.what], step.bars))
        markEdited(step.what, step.bars)
        if (inGroup(step.what)) groupUnsure = true
        break
      case 'turn':
        setKnobs(step.what, { on: step.on })
        break
      case 'move':
        setKnobs(step.what, step.to)
        break
      case 'send':
        sent.push(sendChanged(step.from, 'reverb'))
        reverbChanged()
        break
      case 'delete and bring back':
        // It comes back with its number of edits at 0, as after an undo.
        edits[step.what] = 0
        sent.push(sources(list().filter(({ id }) => id !== step.what)), sources(list()), mixer(step.what, knobs[step.what]))
        if (inGroup(step.what)) leaveGroup(step.what)
        table.get(step.what)?.clear()
        if (knobs[step.what].on) reverbChanged()
        break
      case 'regroup':
        if (grouped) leaveGroup('guitar')
        grouped = !grouped
        sent.push(sources(list()))
        markEdited('guitar', 'all')
        if (knobs.guitar.on) reverbChanged()
        break
      case 'rename':
        label++
        sent.push(sources(list().reverse()))
        break
      case 'tempo':
        sent.push(song({ tempo: ++tempo }))
        for (const name of names) markEdited(name, 'all')
    }
    steppedMessages.push({ sent, playing })
  }

  /** What the documents say this bar should look like. The click was heard in every bar, so an unheard bar is always named. */
  const expected = (bar: number) => {
    const heard = (name: Thing) => table.get(name)?.get(bar)
    const sounding = (['guitar', 'drum', 'reverb'] as const).filter(isOn)
    const lit = sounding.flatMap((name): [string, number][] => {
      const { faderDb, pan } = knobs[name]
      const amount = heard(name)?.amount
      const effect = learned.get(bar)?.tracks.includes(name) ? 10 * Math.log10(learned.get(bar)?.times ?? 1) : 0
      const db = faderDb + (inGroup(name) ? knobs.drums.faderDb + effect : 0)
      return amount === undefined ? [] : [[`row ${rowOf[name]}, place ${50 + pan}`, 10 * Math.log10(amount / 1000) + db]]
    })
    const [returned, group] = [heard('reverb'), heard('drums')]
    const own: [string, number][] = group && sounding.some(inGroup) ? [[`row ${addedRow}, place 50`, 10 * Math.log10(group.amount / 1000) + knobs.drums.faderDb]] : []
    const newer = (['guitar', 'drum', 'drums'] as const).some((name) => returned && (heard(name)?.newIn ?? 0) > returned.pass)
    const isBehind = (name: Thing) => name === 'drums' && sounding.some((track) => inGroup(track) && group && (heard(track)?.newIn ?? 0) > group.pass)
    return {
      changed: [...names.filter((name) => isOn(name) && (heard(name)?.state !== 'heard' || isBehind(name))), ...(tempo > 120 ? ['click'] : [])].sort(),
      lit: new Map([[`row ${rowOf.click}, place 50`, 0], ...lit, ...own]),
      reverbBehind: isOn('reverb') && returned !== undefined && (reverbBehind.has(bar) || newer),
      times: [...sounding, ...(sounding.some(inGroup) ? ['drums'] as const : [])].flatMap((name) => heard(name)?.at ?? []),
    }
  }
  return { steps: steppedMessages, messages: steppedMessages.flatMap(({ sent }) => sent), expected }
}

/** The click is heard in all three bars, long before anything else, and the delay never. */
const opening = [mixer('delay', { on: false }), clock(500), ...click(1, 2, 3)]
const before = send(set, opening)
const steps = fc.array(step, { minLength: 1, maxLength: 25 })
const everyBar = (model: Model) => [1, 2, 3].map((bar) => ({ bar, picture: loop(model, bar) }))

test('rules 1, 9 and 18: any order of playing, editing and moving gives what the state table says', async () => {
  await fc.assert(fc.property(steps, (steps) => {
    const { messages, expected } = script(steps)
    const model = send(before, messages)
    for (const { bar, picture } of everyBar(model)) {
      const want = expected(bar)
      expect({ bar, changed: [...picture.changed].sort(), reverbBehind: picture.reverbBehind, oldest: picture.oldest })
        .toEqual({ bar, changed: want.changed, reverbBehind: want.reverbBehind, oldest: 500 })
      expect(differences(lit(picture), nearby(want.lit))).toEqual([])
      // With the click off, the oldest of the others. With everything off, it is the click again.
      expect(loop(send(model, [mixer('click', { on: false })]), bar).oldest).toBe(want.times.length > 0 ? Math.min(...want.times) : 500)
    }
  }))
})

test('rule 16: once nothing is soloed any more, the picture and the lines are as if there had been no solo', async () => {
  const solo = fc.record({ after: fc.nat(), what: thing, bar, amount })
  await fc.assert(fc.property(steps, fc.array(solo, { minLength: 1, maxLength: 5 }), (steps, solos) => {
    const { steps: all, messages } = script(steps)
    const withSolos = all.flatMap(({ sent, playing }, i) => [
      ...sent,
      // The solo plays through whole bars, of every source. Its edit number is high, so only the solo can be why it does not count.
      ...solos.filter(({ after }) => after % all.length === i).flatMap(({ what, bar, amount }) => {
        const heard = [...everything(bar), play('guitar', bar, amount), play('guitar', bar, amount, { then: inDrums }), play('reverb', bar, amount)]
          .map((message) => ({ ...message, pass: 1e6 + i, edit: 1e6, soloed: [what] }))
        // While the song plays, or with a start and a stop of its own.
        return [soloing(what), ...(playing ? heard : [playback(true), ...heard, playback(false)]), soloing()]
      }),
    ])
    const soloed = everyBar(send(before, withSolos))
    everyBar(send(before, messages)).forEach(({ picture }, i) => {
      const other = soloed[i]?.picture
      if (!other) throw new Error('nothing to test')
      expect(level(picture, 'click')).toBe(0)
      expect(differences(lit(other), lit(picture))).toEqual([])
      expect([other.changed, other.reverbBehind, other.oldest]).toEqual([picture.changed, picture.reverbBehind, picture.oldest])
    })
  }))
})

const widthOf = (shown: Picture, name: string) => {
  const found = shown.track(named(name))
  return found === 'not heard' ? found : [found.spread, found.loudness, found.outline.reverbMissing]
}
test('looking often gives the same picture as looking once', async () => {
  // core remembers what it worked out for the last picture, so this is where something remembered for too long would show.
  const section = fc.record({ after: fc.nat(), kind: fc.constantFrom('loop', 'whole song'), from: bar })
  await fc.assert(fc.property(steps, fc.array(section, { maxLength: 6 }), (steps, sections) => {
    const { steps: all } = script(steps)
    const walk = (seen: (model: Model) => void) => all.reduce((model, { sent }, i) => {
      const chosen = sections.filter(({ after }) => after % all.length === i)
        .reduce((model, { kind, from }) => choose(send(model, [{ kind: 'loop brace', from: (from - 1) * 4, to: from * 4 }]), { kind }), model)
      seen(chosen)
      return sent.reduce((model: Model, message) => {
        const next = send(model, [message])
        seen(next)
        return next
      }, chosen)
    }, send(newSet(), opening))
    // Any question makes core work out all of what it is about.
    const touch = (model: Model) => { const shown = look(model); shown.sounds.forEach(({ at }) => at(place(50), row(0))); for (const name of names) shown.track(named(name)) }
    const ask = (model: Model) => { const shown = look(model); return { shown, spots: lit(shown), sounds: shown.sounds.map((sound) => [sound.id, [...lit(sound)]]) } }
    // Each walk starts with a set of its own, because two that come from the same one share what core remembers.
    const [oftenLeft, onceLeft] = [walk(touch), walk(() => undefined)]
    expect(level(look(atRest(onceLeft)), 'click')).toBe(0)
    // As it was left, which may be while the song plays or a slider moves, and then at rest.
    for (const [often, once] of [[ask(oftenLeft), ask(onceLeft)], [ask(atRest(oftenLeft)), ask(atRest(onceLeft))]] as const) {
      expect(differences(often.spots, once.spots)).toEqual([])
      expect(often.sounds).toEqual(once.sounds)
      for (const line of ['choices', 'shows', 'changed', 'reverbBehind', 'oldest', 'cannotShow', 'selected', 'moving'] as const) expect(often.shown[line]).toEqual(once.shown[line])
      for (const name of [...names, 'delay', 'click']) expect(widthOf(often.shown, name)).toEqual(widthOf(once.shown, name))
    }
  }))
})
