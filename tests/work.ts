// What tools/work.mjs counts the work of.
import { look, places, rows, type Model, type TrackDetails } from '../src/core'
import { groupId, sourceId } from '../src/core/units'
import { hear, listed, measuredMessage, mixerMessage, send } from './song'

const dots = Array.from({ length: 60 * 33 }, (_, i) => ({ row: Math.floor(i / 33), step: i % 33, energy: 1 + (i % 7) }))
const barsOf = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, [{ dots }]]))
const ids = Array.from({ length: 12 }, (_, i) => `track ${i}`)
const clock = (now: number) => ({ kind: 'clock', now })
const song = () => send(hear(ids.map((id, i) => ({ id, now: [{ pan: i }, { pan: -10 }], bars: barsOf(4) }))), [clock(1e6)])
const noGroups = () => hear(ids.map((id) => ({ id, bars: barsOf(4) })))
const oneGroup = () => send(noGroups(), [
  { kind: 'sources', list: ids.map((id) => listed(id, { groups: ['drums'] })), groups: [{ id: 'drums', label: 'drums', color: 0 }] },
  { kind: 'mixer moved', of: 'drums', mixer: mixerMessage() },
])
const pan = (model: Model, pan: number) => send(model, [{ kind: 'mixer moved', of: 'track 3', mixer: mixerMessage({ pan }) }])
const drawn = (model: Model) => {
  const shown = look(model)
  const spots = rows.flatMap((row) => places.map((place) => shown.at(place, row)))
  if (spots.every(({ state }) => state !== 'heard')) throw new Error('This picture is blank, so its work says nothing.')
  return model
}

const everywhere = (model: Model) => {
  const shown = look(model).everywhere
  if (shown === 'nothing heard yet' || shown.tracks.every((count) => count === 0)) throw new Error('No track sits anywhere, so this work says nothing.')
  return model
}
/** Each track also sits at one place. */
const seated = () => send(song(), ids.map((id) => ({ ...measuredMessage(id, 1, { dots: dots.map((dot) => (dot.step === 16 ? { ...dot, energy: 1000 } : dot)) }), pass: 2 })))

/** Automation moves the pan of one track in every bar, in steps of less than one place. */
const swept = () => send(seated(), [
  { kind: 'mixer moved', of: 'track 3', mixer: mixerMessage({ pan: 0, panAutomation: 'active' }) },
  ...Array.from({ length: 64 }, (_, i) => ({ ...measuredMessage('track 3', 1 + Math.floor(i / 16), { dots: dots.filter(({ step }) => step === 16), then: [{ pan: i / 3, panAutomation: 'active' }, { group: 'track 3: group 1' }] }), pass: 3, from: i / 4, to: (i + 1) / 4 })),
])
/** Two tracks over 40 bars, which is four of the parts that core works them out in. */
const long = () => send(hear(['track 3', 'track 4'].map((id) => ({ id, bars: barsOf(40) }))), [{ ...measuredMessage('track 4', 1, { dots: dots.filter(({ step }) => step === 16) }), pass: 2 }, clock(1e6)])

const details = (found: TrackDetails | 'not heard') => {
  if (found === 'not heard') throw new Error('This was not heard, so its work says nothing.')
  if (!places.some((place) => rows.some((row) => found.outline.at(place, row) === 'inside'))) throw new Error('This has no outline, so its work says nothing.')
}

/** Every track goes through two groups, and all of them are heard in the same pieces. */
const heardNow = (from: number, to: number) => {
  const heard = (id: string, groups: readonly string[]) =>
    ({ ...measuredMessage(id, 1 + Math.floor(from / 4), { dots, then: [{}, ...groups.map((group) => ({ group }))] }), pass: 2, from, to })
  const ofGroup = (id: string, around: readonly string[]) => ({ ...heard(id, around), kind: 'group measured', group: id })
  return [...ids.map((id) => heard(id, ['inner', 'outer'])), ofGroup('inner', ['outer']), ofGroup('outer', [])]
}
const playing = (before = song()) => send(before, [
  { kind: 'sources', list: ids.map((id) => listed(id, { groups: ['inner', 'outer'] })), groups: ['inner', 'outer'].map((id) => ({ id, label: id, color: 0 })) },
  ...['inner', 'outer'].map((of) => ({ kind: 'mixer moved', of, mixer: mixerMessage() })), { kind: 'playback', playing: true, at: 0 },
  ...[0, 1, 2, 3, 4].flatMap((beat) => heardNow(beat, beat + 1)),
])

const solo = (id: string, pass: number) => [
  { kind: 'solo', soloed: [id] },
  ...Object.keys(barsOf(4)).map((bar) => ({ ...measuredMessage(id, Number(bar), { dots }), pass, soloed: [id] })),
]

/** A song in which five tracks were soloed, one after another. */
export const afterSolos = (): Model => ids.slice(0, 5).reduce((model, id, i) => drawn(send(model, solo(id, i + 2))), drawn(noGroups()))

/** Each gets a song ready, and returns the part that counts. */
export const jobs: Readonly<Record<string, () => () => void>> = {
  'the first picture of a song': () => { const model = song(); return () => drawn(model) },
  'the same picture again': () => { const model = drawn(song()); return () => drawn(model) },
  'a picture while a slider moves': () => { const model = pan(drawn(song()), 5); return () => drawn(model) },
  'the picture after the slider is let go': () => { const model = send(drawn(pan(drawn(song()), 5)), [clock(2e6)]); return () => drawn(model) },
  'a selected track': () => { const model = drawn(song()); return () => details(look(model).track(sourceId('track 3'))) },
  'a selected group': () => { const model = drawn(oneGroup()); return () => details(look(model).track(groupId('drums'))) },
  'a selected group with 9 of its 12 tracks off': () => {
    const model = drawn(send(oneGroup(), ids.slice(3).map((of) => ({ kind: 'mixer moved', of, mixer: { ...mixerMessage(), on: false } }))))
    return () => details(look(model).track(groupId('drums')))
  },
  'what is everywhere': () => { const model = drawn(seated()); return () => everywhere(model) },
  'what is everywhere again': () => { const model = everywhere(seated()); return () => everywhere(model) },
  'what is everywhere when a pan is swept': () => { const model = drawn(swept()); return () => everywhere(model) },
  'what is everywhere after one bar of it was heard again': () => { const model = send(everywhere(long()), [{ ...measuredMessage('track 3', 20, { dots }), pass: 3 }]); return () => everywhere(model) },
  'what is everywhere after a slider is let go': () => { const model = send(everywhere(pan(seated(), 5)), [clock(2e6)]); return () => everywhere(model) },
  'a selected group after one of its tracks moved': () => {
    const model = drawn(oneGroup())
    details(look(model).track(groupId('drums')))
    const moved = send(model, [{ kind: 'mixer moved', of: 'track 3', mixer: mixerMessage({ faderDb: -3 }) }])
    return () => details(look(moved).track(groupId('drums')))
  },
  'the same picture of a solo again': () => { const model = afterSolos(); return () => drawn(model) },
  'taking in what plays': () => { const [model, heard] = [drawn(playing()), heardNow(5, 6)]; return () => send(model, heard) },
  'taking in the end of a bar': () => { const [model, heard] = [drawn(playing()), heardNow(5, 8)]; return () => send(model, heard) },
  'the moving picture': () => { const model = send(drawn(playing()), heardNow(5, 6)); return () => drawn(model) },
  'what is everywhere in the moving picture': () => { const model = send(everywhere(playing(seated())), heardNow(5, 6)); return () => everywhere(model) },
}
