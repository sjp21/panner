import { describe, expect, test } from 'vitest'
import { inNumbers, pictureFor, plannerFor } from '../src/live/without-max'
import { textIn } from '../tools/playthrough.mjs'
import { openSet, tone } from './listening-set'
import { pretendWindow } from './pretend-window'

type Message = Parameters<ReturnType<typeof pictureFor>['note']>[0]
type Measured = Extract<Message, { readonly kind: 'measured' }>

function clockwork() {
  let now = 1000
  const problems: string[] = []
  let woken: { readonly at: number; readonly work: () => void } | undefined
  const after = plannerFor(() => now, (milliseconds, work) => { woken = { at: now + milliseconds, work } }, (work) => {
    try {
      work()
    } catch (problem) {
      problems.push(String(problem))
    }
  })
  return {
    after,
    problems,
    now: () => now,
    takes: (milliseconds: number) => { now += milliseconds },
    wait: (milliseconds: number) => {
      const until = now + milliseconds
      while (woken && woken.at <= until) {
        const { at, work } = woken
        woken = undefined
        now = Math.max(now, at)
        work()
      }
      now = Math.max(now, until)
    },
  }
}
const mixer = (pan: number) => ({ on: true, faderDb: 0, pan, onAutomation: 'none', faderAutomation: 'none', panAutomation: 'none' } as const)
const listed = (id: string, label = id) => ({ id, label, color: 0, kind: 'track', groups: [], feeds: [], drawable: 'yes' } as const)
const sources = (...list: readonly ReturnType<typeof listed>[]): Message => ({ kind: 'sources', list, groups: [] })
const clock = (now: number): Message => ({ kind: 'clock', now })
const moved = (of: string, pan: number): Message => ({ kind: 'mixer moved', of, mixer: mixer(pan) })
const measured = (source: string, from: number): Measured => ({ kind: 'measured', source, edit: 0, pass: 1, bar: 1, from, to: from + 1, sound: [], mixers: { own: mixer(0), groups: [] }, soloed: [] })

function open(how: { readonly lettersTake?: number; readonly isDiskFull?: () => boolean } = {}) {
  const time = clockwork()
  const page = pretendWindow({ onWriting: () => {
    if (how.isDiskFull?.()) throw new Error('the disk is full')
    time.takes(how.lettersTake ?? 0)
  } })
  const picture = pictureFor({ name: 'one', now: time.now, after: time.after, window: page.window })
  const say = (...messages: readonly Message[]) => { for (const message of messages) picture.note(message, inNumbers(JSON.stringify(message))) }
  return { ...time, ...page, picture, say, answer: () => { page.answer(picture.hears) }, hello: () => { picture.hears('hello', []) } }
}
const short = (messages: readonly Readonly<Record<string, unknown>>[]) => messages.map(({ kind, now, of, source, from }) => [kind, now ?? of ?? source, from].flatMap((word) => (typeof word === 'string' || typeof word === 'number' ? [word] : [])).join(' '))

describe('what a window is told when it says hello', () => {
  const before: readonly Message[] = [
    moved('1', 10), { kind: 'playback', playing: true, at: 0 }, sources(listed('1'), listed('2')), clock(1), { kind: 'song', end: 64, beatsPerBar: 4, tempo: 120 },
    { kind: 'loop brace', from: 0, to: 16 }, moved('2', 20), measured('1', 0), moved('1', 30), clock(2), { kind: 'edited', source: '2', edit: 3, bars: 'all' },
  ]
  const state = ['clock 2', 'song', 'loop brace 0', 'sources', 'mixer moved 1', 'playback', 'mixer moved 2', 'edited 2']
  test('the newest state and no sound, with the clock, the song, the loop and the list first', () => {
    const { say, hello, wait, answer, messages, told } = open()
    say(...before)
    wait(1000)
    expect(told).toEqual([])
    hello()
    wait(200)
    answer()
    expect(short(messages())).toEqual(state)
    expect(messages()[4]).toMatchObject({ of: '1', mixer: { pan: 30 } })
  })
  test('the same again for a page that was loaded again, without what was on its way', () => {
    const { say, hello, wait, answer, messages, told } = open()
    say(...before)
    hello()
    wait(200)
    say(measured('1', 1))
    wait(200)
    hello()
    wait(200)
    answer()
    expect(told).toEqual(['begin 0', 'begin 2'])
    expect(short(messages())).toEqual(state)
  })
  test('nothing about a track that is gone', () => {
    const { say, hello, wait, answer, messages } = open()
    say(...before, sources(listed('2')))
    hello()
    wait(200)
    answer()
    expect(short(messages())).not.toContain('mixer moved 1')
    expect(short(messages())).toContain('mixer moved 2')
  })
})

describe('while it plays', () => {
  test('no sound is lost or comes twice, however slowly the window answers and the disk writes', () => {
    const { say, hello, wait, answer, messages, mostWaiting, picture } = open({ lettersTake: 3 })
    const sent: string[] = []
    hello()
    for (let beat = 0; beat < 40; beat++) {
      for (const id of ['1', '2', '3']) {
        const message: Measured = { ...measured(id, beat), sound: Array.from({ length: 3000 }, (_, i) => i) }
        say(message)
        sent.push(`measured ${id} ${beat}`)
      }
      wait(130)
      if (beat % 7 === 0) answer()
    }
    for (let i = 0; i < 10; i++) {
      wait(300)
      answer()
    }
    expect(short(messages())).toEqual(sent)
    expect(mostWaiting()).toBe(2)
    expect(picture.report()[0]).toBe('PICTURE window there, 120 messages sent, 120 taken by core, 0 refused, 0 files on their way, 0 messages waiting')
  })
  test('what could not be written is written again, in the same order', () => {
    let isFull = false
    const { say, hello, wait, answer, messages, problems } = open({ isDiskFull: () => isFull })
    hello()
    isFull = true
    say(measured('1', 0))
    wait(250)
    say(measured('1', 1))
    expect(problems).toContain('Error: the disk is full')
    isFull = false
    wait(250)
    answer()
    expect(short(messages())).toEqual(['measured 1 0', 'measured 1 1'])
  })
  test('the beat is whole once every track has reported it, also in halves, and again after a jump back', () => {
    const { say, hello, wait, answer, arrived } = open()
    const isWholeAfter = (...messages: readonly Message[]) => {
      say(...messages)
      wait(200)
      answer()
      return arrived[arrived.length - 1]?.isBeatWhole
    }
    say(sources(listed('1'), listed('2')))
    hello()
    expect(isWholeAfter(clock(1))).toBe(true)
    expect(isWholeAfter(measured('1', 8))).toBe(false)
    expect(isWholeAfter({ ...measured('2', 8), to: 8.5 })).toBe(false)
    expect(isWholeAfter({ ...measured('2', 8.5), to: 9 })).toBe(true)
    expect(isWholeAfter(measured('1', 4))).toBe(false)
    expect(isWholeAfter(measured('2', 4))).toBe(true)
  })
  test('a window that stays quiet for ten seconds gets nothing more, and starts afresh when it speaks again', () => {
    const { say, hello, wait, answer, messages, told, picture } = open()
    say(clock(1))
    hello()
    wait(200)
    for (let i = 0; i < 30; i++) {
      say(measured('1', i))
      wait(500)
    }
    expect(picture.report()[0]).toMatch(/window not there.* 0 messages waiting$/)
    answer()
    wait(200)
    answer()
    expect(told.slice(1)).toEqual([expect.stringMatching(/^begin [1-9]/)])
    expect(short(messages())).toEqual(['clock 1'])
  })
})

test('asks a few times for a page that does not say hello, and not for one that is there', () => {
  const { picture, wait, told, hello } = open()
  picture.open()
  wait(60_000)
  expect(told).toEqual(['open', 'load', 'load', 'load', 'load', 'load'])
  hello()
  picture.open()
  wait(10_000)
  expect(told.slice(6)).toEqual(['begin 0', 'open'])
})

test('a real song: the window hears exactly what the report holds, with the real names, in plain letters', () => {
  const page = pretendWindow()
  const names = ['Bäss "drop"', 'Gitarre 日本']
  const { tracks, tools, setUp, play, live } = openSet((live) => ({ tracks: names.map((name) => live.addTrack({ name })) }), { window: page.window })
  const [tool] = tools
  const [bass, guitar] = tracks
  if (!tool || !bass || !guitar) throw new Error('no tool')
  setUp()
  tool.windowSays('hello', [])
  play([{ from: 0, to: 8 }], new Map([[bass, tone(100)], [guitar, tone(1000)]]), { meanwhile: (beat) => {
    if (beat % 1 < 0.2) page.answer(tool.windowSays)
    if (beat > 5) live.rename(bass, 'Bäss zwei')
  } })
  for (let i = 0; i < 5; i++) {
    live.wait(300)
    page.answer(tool.windowSays)
  }
  const isSound = ({ kind }: Readonly<Record<string, unknown>>) => kind === 'measured'
  const report = tool.playthrough().map(textIn)
  const heard = page.messages().filter(isSound).map((message) => JSON.stringify(message))
  expect(heard.length).toBeGreaterThanOrEqual(16)
  expect(heard).toEqual(report.filter((line) => line.startsWith('{"kind":"measured"')).map((line) => JSON.stringify(JSON.parse(line))))
  const lists = page.messages().filter(({ kind }) => kind === 'sources')
  expect(lists).toMatchObject([names, ['Bäss zwei', names[1]]].map((labels) => ({ list: labels.map((label) => ({ label })) })))
  expect(report.filter((line) => line.startsWith('{"kind":"sources"')).length).toBeGreaterThan(1)
  expect(page.written.join('')).toMatch(/^[\x20-\x7e]+$/)
  expect([...report, ...tool.report(), ...tool.picture()].join('\n')).not.toMatch(/Bäss|B\\u00e4ss|drop|Gitarre/)
})
