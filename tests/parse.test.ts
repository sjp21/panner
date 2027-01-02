// Every message from Live is checked once, on arrival. Anything malformed is refused, and says why.
import { describe, expect, test } from 'vitest'
import { parse, rows } from '../src/core'
import { steps } from '../src/core/units'
import { measuredMessage, mixerMessage } from './song'

const measured = measuredMessage('7', 3, { dots: [{ row: 2, step: 5, energy: 1.5 }] })
const grouped = { ...measured, kind: 'group measured', source: undefined, group: '9' }
const throughGroup = { own: mixerMessage(), groups: [{ id: '9', mixer: mixerMessage({ faderDb: -10 }) }] }
const sources = {
  kind: 'sources',
  list: [
    { id: '7', label: 'Vocal', color: 0xff8800, kind: 'track', groups: ['9'], feeds: ['8'], listensTo: 'everything', drawable: 'yes' },
    { id: '8', label: 'A-Reverb', color: 0, kind: 'return', groups: [], feeds: [], listensTo: 'none', drawable: 'split pan' },
  ],
  groups: [{ id: '9', label: 'Voices', color: 0xffffff }],
}

describe('good messages are taken as they are', () => {
  test.each([
    sources,
    { kind: 'edited', source: '7', edit: 2, bars: [1, 4] },
    { kind: 'edited', source: '7', edit: 0, bars: 'all' },
    { kind: 'send changed', from: '7', to: '8', automation: 'active' },
    { kind: 'playback', playing: true, at: 0 },
    { kind: 'playback', playing: false, at: 12.5 },
    { kind: 'selected', source: '7' },
    { kind: 'selected', source: 'none' },
    { kind: 'clock', now: 1798243200000 },
    { kind: 'song', end: 320, beatsPerBar: 3.5, tempo: 93.5 },
    { kind: 'loop brace', from: 0, to: 0.25 },
    { kind: 'solo', soloed: [] },
    { kind: 'solo', soloed: ['7', '9'] },
    { kind: 'listening', to: [] },
    { kind: 'listening', to: ['7', '9'] },
    { kind: 'listening', to: ['7'], sitsOn: '9' },
    { kind: 'help', words: '' },
    { kind: 'checking', isDone: false },
    { kind: 'session clips', arePlaying: true },
    { kind: 'solo', soloed: [], isElsewhere: true },
  ])('$kind', (message) => {
    expect(parse(message)).toEqual(message)
  })

  test('mixer moved: the fader arrives in decibels and becomes energy', () => {
    const mixer = { on: false, pan: -30.5, onAutomation: 'active', faderAutomation: 'active', panAutomation: 'overridden' }
    const answer = parse({ kind: 'mixer moved', of: '7', mixer: { ...mixer, faderDb: -10 } })
    if (!('mixer' in answer)) throw new Error('no mixer')
    const { fader, ...rest } = answer.mixer
    expect(rest).toEqual(mixer)
    expect(fader).toBeCloseTo(0.1, 12)
  })
  test('tracks at different depths in the same nested groups', () => {
    expect(parse(nested(['9', '10'], ['10']))).toEqual(nested(['9', '10'], ['10']))
  })
  test('mixer moved: a fader all the way down', () => {
    expect(parse({ kind: 'mixer moved', of: '7', mixer: mixerMessage({ faderDb: '-inf' }) })).toMatchObject({ mixer: { fader: 0 } })
  })

  test.each([[measured, { source: '7' }], [grouped, { group: '9' }]] as const)('measured, for a track and for a group', (message, name) => {
    const answer = parse({ ...message, mixers: throughGroup, edit: 4, pass: 6, soloed: ['7', '9'], withSessionClips: true })
    expect(answer).toMatchObject({ kind: message.kind, ...name, edit: 4, pass: 6, withSessionClips: true, bar: 3, from: 8, to: 12, soloed: ['7', '9'], mixers: { own: { fader: 1, pan: 0 }, groups: [{ id: '9', mixer: { fader: 0.1 } }] } })
    if (!('sound' in answer)) throw new Error('no sound')
    expect(answer.sound.stage).toBe('before mixer')
    const lit = rows.flatMap((row) => steps.map((step) => ({ row, step, energy: answer.sound.at(row, step) }))).filter(({ energy }) => energy !== 0)
    expect(lit).toEqual([{ row: 2, step: 5, energy: 1.5 }])
  })
  test('changing the message afterwards does not change what core was given', () => {
    const message = measuredMessage('7', 3, { dots: [{ row: 2, step: 5, energy: 1.5 }] })
    const answer = parse(message)
    message.sound.fill(9)
    if (!('sound' in answer)) throw new Error('no sound')
    expect(rows.flatMap((row) => steps.map((step) => answer.sound.at(row, step))).filter((energy) => energy === 9)).toEqual([])
  })
})

const withSound = (energy: unknown, count = 1980) => ({ ...measured, sound: Array.from({ length: count }, (_, i) => (i === 40 ? energy : 0)) })
const withMixer = (mixer: unknown) => ({ kind: 'mixer moved', of: '7', mixer })
const [vocal, reverb] = sources.list
/** Two tracks, with the groups each says it sits in, innermost first. */
const nested = (one: readonly string[], other: readonly string[]) => ({
  ...sources, list: [{ ...vocal, groups: one }, { ...vocal, id: '6', groups: other }, reverb], groups: [...sources.groups, { id: '10', label: 'Band', color: 0 }],
})

describe('malformed messages are refused, with the reason', () => {
  test.each(([
    [undefined, 'message should be an object'],
    [null, 'message should be an object'],
    ['clock', 'message should be an object'],
    [{}, 'kind should be one of: measured, group measured, edited, mixer moved, sources, send changed, playback, selected, clock, song, loop brace, solo, listening, help, checking, session clips'],
    [{ kind: 'tempo' }, 'kind should be one of: measured, group measured, edited, mixer moved, sources, send changed, playback, selected, clock, song, loop brace, solo, listening, help, checking, session clips'],

    [{ ...measured, source: undefined }, 'source should be a name'],
    [{ ...measured, source: 7 }, 'source should be a name'],
    [{ ...measured, source: '' }, 'source should be a name'],
    [{ ...measured, source: 'none' }, 'source should be a name'],
    [{ ...grouped, group: '' }, 'group should be a name'],
    [{ ...measured, edit: -1 }, 'edit should be a whole number from 0, not -1'],
    [{ ...measured, edit: 1.5 }, 'edit should be a whole number from 0, not 1.5'],
    [{ ...measured, pass: '1' }, 'pass should be a number'],
    [{ ...measured, pass: -1 }, 'pass should be a whole number from 0, not -1'],
    [{ ...measured, bar: 0 }, 'bar should be a whole number from 1, not 0'],
    [{ ...measured, bar: 2.5 }, 'bar should be a whole number from 1, not 2.5'],
    [{ ...measured, from: -1 }, 'from should be 0 or more, not -1'],
    [{ ...measured, from: 12 }, 'to should come after from'],
    [{ ...measured, to: Infinity }, 'to should be 0 or more, not Infinity'],
    [{ ...measured, soloed: '7' }, 'soloed should be a list'],
    [{ ...measured, soloed: ['7', 8] }, 'soloed 2 should be a name'],
    [{ ...measured, mixers: undefined }, 'mixers should be an object'],
    [{ ...grouped, mixers: { groups: [] } }, 'own should be an object'],
    [{ ...measured, mixers: { ...throughGroup, groups: [mixerMessage()] } }, 'id should be a name'],
    [{ ...measured, mixers: { ...throughGroup, groups: [{ id: '9' }] } }, 'mixer should be an object'],
    [{ ...measured, mixers: { ...throughGroup, groups: [...throughGroup.groups, ...throughGroup.groups] } }, 'groups should name each group once'],
    [{ ...measured, sound: 'loud' }, 'sound should be a list'],
    [withSound(1, 1979), 'sound should have 1980 numbers, not 1979'],
    [withSound(1, 1981), 'sound should have 1980 numbers, not 1981'],
    [withSound(-0.5), 'sound 41 should be 0 or more, not -0.5'],
    // Far too small to keep, but still negative.
    [withSound(-1e-46), 'sound 41 should be 0 or more, not -1e-46'],
    [withSound(NaN), 'sound 41 should be 0 or more, not NaN'],
    [withSound(Infinity), 'sound 41 should be 0 or more, not Infinity'],
    [withSound(1.1e30), 'sound 41 should be at most 1e+30, not 1.1e+30'],
    [withSound(null), 'sound 41 should be a number'],

    [withMixer(undefined), 'mixer should be an object'],
    [withMixer({ ...mixerMessage(), on: 1 }), 'on should be true or false'],
    [withMixer({ ...mixerMessage(), pan: -50.1 }), 'pan should be from -50 to 50, not -50.1'],
    [withMixer({ ...mixerMessage(), pan: 50.1 }), 'pan should be from -50 to 50, not 50.1'],
    [withMixer({ ...mixerMessage(), faderDb: undefined }), 'faderDb should be a number'],
    [withMixer({ ...mixerMessage(), faderDb: 'loud' }), 'faderDb should be a number'],
    [withMixer({ ...mixerMessage(), faderDb: 6.1 }), 'faderDb should be 6 or less, not 6.1'],
    [withMixer({ ...mixerMessage(), faderDb: -Infinity }), 'faderDb should be 6 or less, not -Infinity'],
    [withMixer({ ...mixerMessage(), onAutomation: 'on' }), 'onAutomation should be one of: none, active, overridden'],
    [withMixer({ ...mixerMessage(), faderAutomation: 'on' }), 'faderAutomation should be one of: none, active, overridden'],
    [withMixer({ ...mixerMessage(), panAutomation: true }), 'panAutomation should be one of: none, active, overridden'],
    [{ ...withMixer(mixerMessage()), of: undefined }, 'of should be a name'],

    [{ ...sources, list: undefined }, 'list should be a list'],
    [{ ...sources, groups: [{ id: '9' }] }, 'label should be text'],
    [{ ...sources, groups: [{ id: '', label: '' }] }, 'id should be a name'],
    [{ ...sources, list: [{ ...vocal, kind: 'master' }, reverb] }, 'kind should be one of: track, return'],
    [{ ...sources, list: [{ ...vocal, drawable: 'no' }, reverb] }, 'drawable should be one of: yes, split pan, goes to another track'],
    [{ ...sources, list: [{ ...vocal, label: null }, reverb] }, 'label should be text'],
    [{ ...sources, list: [{ ...vocal, color: undefined }, reverb] }, 'color should be a number'],
    [{ ...sources, list: [{ ...vocal, color: 0x1000000 }, reverb] }, 'color should be a whole number from 0 to 16777215, not 16777216'],
    [{ ...sources, groups: [{ id: '9', label: 'Voices', color: '#ff8800' }] }, 'color should be a number'],
    [{ ...sources, list: [vocal, reverb, vocal] }, '7 is listed twice'],
    [{ ...sources, groups: [{ id: '9', label: '', color: 0 }, { id: '7', label: '', color: 0 }] }, '7 is listed twice'],
    [{ ...sources, groups: [] }, '7 is in group 9, which is not listed'],
    [{ ...sources, list: [{ ...vocal, groups: ['9', '9'] }, reverb] }, '7 is in the same group twice'],
    [nested(['9', '10'], ['10', '9']), 'group 10 sits inside different groups for different tracks'],
    [nested(['9', '10'], ['9']), 'group 9 sits inside different groups for different tracks'],
    [{ ...sources, groups: [{ id: '10', label: 'Drums', color: 0 }] }, '7 is in group 9, which is not listed'],
    [{ ...sources, list: [vocal] }, '7 feeds 8, which is not a listed return'],
    [{ ...sources, list: [{ ...vocal, feeds: ['7'] }, reverb] }, '7 feeds 7, which is not a listed return'],

    [{ kind: 'edited', source: '7', edit: 1, bars: 'some' }, 'bars should be a list'],
    [{ kind: 'edited', source: '7', edit: 1, bars: [1, 0] }, 'bars 2 should be a whole number from 1, not 0'],
    [{ kind: 'send changed', from: '7' }, 'to should be a name'],
    [{ kind: 'send changed', to: '7' }, 'from should be a name'],
    [{ kind: 'send changed', from: '7', to: '8' }, 'automation should be one of: none, active, overridden'],
    [{ kind: 'playback', playing: 'yes', at: 1 }, 'playing should be true or false'],
    [{ kind: 'playback', playing: true, at: -1 }, 'at should be 0 or more, not -1'],
    [{ kind: 'selected' }, 'source should be a name'],
    [{ kind: 'clock', now: -1 }, 'now should be 0 or more, not -1'],
    [{ kind: 'song', end: -1, beatsPerBar: 4, tempo: 120 }, 'end should be 0 or more, not -1'],
    [{ kind: 'song', end: 1, beatsPerBar: 0.009, tempo: 120 }, 'beatsPerBar should be from 0.01 to 1000, not 0.009'],
    [{ kind: 'song', end: 1, beatsPerBar: 1001, tempo: 120 }, 'beatsPerBar should be from 0.01 to 1000, not 1001'],
    [{ kind: 'song', end: 1.1e9, beatsPerBar: 4, tempo: 120 }, 'end should be at most 1000000000, not 1100000000'],
    [{ ...measured, bar: 1e9 + 1 }, 'bar should be at most 1000000000, not 1000000001'],
    [{ ...measured, to: 1.1e9 }, 'to should be at most 1000000000, not 1100000000'],
    [{ kind: 'song', end: 1, beatsPerBar: 4 }, 'tempo should be a number'],
    [{ kind: 'song', end: 1, beatsPerBar: 4, tempo: 0 }, 'tempo should be more than 0, not 0'],
    [{ kind: 'song', end: 1, beatsPerBar: 4, tempo: Infinity }, 'tempo should be more than 0, not Infinity'],
    [{ kind: 'song', end: 1, beatsPerBar: 4, tempo: 0.009 }, 'tempo should be from 0.01 to 100000, not 0.009'],
    [{ kind: 'song', end: 1, beatsPerBar: 4, tempo: 100_001 }, 'tempo should be from 0.01 to 100000, not 100001'],
    [{ kind: 'loop brace', from: 4, to: 4 }, 'to should come after from'],
    [{ kind: 'solo' }, 'soloed should be a list'],
    [{ kind: 'solo', soloed: ['7', ''] }, 'soloed 2 should be a name'],
    [{ kind: 'listening' }, 'to should be a list'],
    [{ kind: 'solo', soloed: [], isElsewhere: 1 }, 'isElsewhere should be true or false'],
    [{ ...measured, beganBeforeChange: undefined }, 'beganBeforeChange should be true or false'],
    [{ ...measured, withSessionClips: 1 }, 'withSessionClips should be true or false'],
    [{ kind: 'listening', to: ['7', 9] }, 'to 2 should be a name'],
    [{ kind: 'listening', to: ['7'], sitsOn: 9 }, 'sitsOn should be a name'],
  ] satisfies [unknown, string][]).map(([message, refused]) => ({ message, refused })))('$refused', ({ message, refused }) => {
    expect(parse(message)).toEqual({ refused })
  })
})

test('a mistake inside core is not passed off as a bad message', () => {
  const trap = { get kind() { throw new TypeError('broken') } }
  expect(() => parse(trap)).toThrow('broken')
})
