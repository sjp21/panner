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
const measured = (source: string, from: number): Measured => ({ kind: 'measured', source, edit: 0, pass: 1, bar: 1, from, to: from + 1, sound: [], beganBeforeChange: false, mixers: { own: mixer(0), groups: [] }, soloed: [] })

function open(how: { readonly lettersTake?: number; readonly isDiskFull?: () => boolean } = {}) {
  const time = clockwork()
  const page = pretendWindow({ onWriting: () => {
    if (how.isDiskFull?.()) throw new Error('the disk is full')
    time.takes(how.lettersTake ?? 0)
  } })
  const picture = pictureFor({ name: 'one', now: time.now, after: time.after, window: page.window })
  const say = (...messages: readonly Message[]) => { for (const message of messages) picture.note(message, inNumbers(JSON.stringify(message))) }
  return { ...time, ...page, picture, say, answer: (hears = picture.hears) => { page.answer(hears) }, hello: () => { picture.hears('hello', [1]) } }
}
const short = (messages: readonly Readonly<Record<string, unknown>>[]) => messages.map(({ kind, now, of, source, from }) => [kind, now ?? of ?? source, from].flatMap((word) => (typeof word === 'string' || typeof word === 'number' ? [word] : [])).join(' '))

describe('what a window is told when it says hello', () => {
  const before: readonly Message[] = [
    moved('1', 10), { kind: 'playback', playing: true, at: 0 }, sources(listed('1'), listed('2')), clock(1), { kind: 'song', end: 64, beatsPerBar: 4, tempo: 120 },
    { kind: 'loop brace', from: 0, to: 16 }, moved('2', 20), measured('1', 0), moved('1', 30), clock(2), { kind: 'edited', source: '2', edit: 3, bars: 'all' },
  ]
  const inOrder = ['mixer moved 1', 'playback', 'sources', 'clock 1', 'song', 'loop brace 0', 'mixer moved 2', 'measured 1 0', 'mixer moved 1', 'clock 2', 'edited 2']
  test('everything that was sent before, in the same order', () => {
    const { say, hello, wait, answer, messages, told } = open()
    say(...before)
    wait(1000)
    expect(told).toEqual([])
    hello()
    wait(200)
    answer()
    expect(short(messages())).toEqual(inOrder)
    expect(messages().filter(({ of }) => of === '1')).toMatchObject([{ mixer: { pan: 10 } }, { mixer: { pan: 30 } }])
  })
  test('the same again for a page that was loaded again, and what was on its way once', () => {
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
    expect(short(messages())).toEqual([...inOrder, 'measured 1 1'])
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
  test('a window that stays quiet for ten seconds gets nothing more, and everything once it speaks again', () => {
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
    expect(short(messages())).toEqual(['clock 1', ...Array.from({ length: 30 }, (_, i) => `measured 1 ${i}`)])
  })
})

test('loads a page that stays silent once more, and not one that is there', () => {
  const { picture, wait, told, hello } = open()
  picture.open()
  wait(4500)
  expect(told).toEqual(['open', 'load', 'load'])
  hello()
  picture.open()
  wait(10_000)
  expect(told.slice(3)).toEqual(['begin 0', 'open'])
})

describe('when Max drops what the page says', () => {
  test('it is let through as soon as the title shows that the page is there', () => {
    const { picture, wait, told, hello } = open()
    picture.open()
    wait(800)
    picture.hears('title', ['panner-one.html'])
    expect(told).toEqual(['open', 'load'])
    picture.hears('hello', [])
    expect(told).toEqual(['open', 'load'])
    picture.hears('title', ['hello 1'])
    hello()
    wait(20_000)
    expect(told).toEqual(['open', 'load', 'speak', 'begin 0'])
  })

  test('the title does instead, and no sound is lost', () => {
    const { picture, wait, told, say, answer, arrived } = open()
    say(sources(listed('a')))
    picture.open()
    wait(800)
    for (const title of ['hello 1', 'hello 2', 'hello 3']) picture.hears('title', [title])
    expect(told.slice(2)).toEqual(['speak', 'speak', 'speak', 'begin 0 title'])
    for (let beat = 0; beat < 40; beat++) {
      say(measured('a', beat))
      wait(450)
      const titles: string[] = []
      answer((word, rest) => { titles.push([word, ...rest].join(' ')) })
      picture.hears('title', titles.slice(-1))
    }
    expect(arrived.flatMap(({ messages }) => messages).filter(({ kind }) => kind === 'measured').map(({ from }) => from)).toEqual(Array.from({ length: 40 }, (_, beat) => beat))
    expect(told.slice(6).filter((word) => word !== 'speak')).toEqual([])
    expect(picture.report()[0]).toContain('window there, 41 messages sent, 41 taken by core')
  })

  test('the window gets everything unasked when nothing at all comes back, for as long as it plays', () => {
    const { picture, wait, told, say, answer, arrived } = open()
    say(sources(listed('a')), moved('a', -20))
    picture.open()
    wait(8000)
    expect(told).toEqual(['open', 'load', 'load', 'begin 0 nothing'])
    for (let beat = 0; beat < 60; beat++) {
      say(measured('a', beat))
      wait(450)
      answer(() => undefined)
    }
    expect(arrived[0]?.messages.map(({ kind }) => kind)).toEqual(['sources', 'mixer moved'])
    expect(arrived.flatMap(({ messages }) => messages).filter(({ kind }) => kind === 'measured')).toHaveLength(60)
  })
})

test('a real song: the window hears exactly what the report holds, with the real names, in plain letters', () => {
  const page = pretendWindow()
  const names = ['Bäss "drop"', 'Gitarre 日本']
  const { tracks, tools, setUp, play, live } = openSet((live) => ({ tracks: names.map((name) => live.addTrack({ name })) }), { window: page.window })
  const [tool] = tools
  const [bass, guitar] = tracks
  if (!tool || !bass || !guitar) throw new Error('no tool')
  setUp()
  tool.windowSays('hello', [1])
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

describe('Open picture, pressed while the tool is still starting', () => {
  /** A set whose first copy is deleted or stays, and then one more that an undo brought back just now, so that it doesn't open by itself. */
  function justAdded({ isAlone }: { readonly isAlone: boolean }) {
    const page = pretendWindow()
    const { live, tools, addCopy, remove } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { window: page.window })
    if (isAlone) remove(0)
    addCopy()
    live.offers({ canUndo: true, canRedo: true })
    const tool = tools[1]
    if (!tool) throw new Error('no second copy')
    return { live, tool, remove, opened: () => page.told.filter((word) => word === 'open').length }
  }
  test.each([1, 3])('one window opens, once this copy leads, after %i presses', (presses) => {
    const { live, tool, opened } = justAdded({ isAlone: true })
    for (let i = 0; i < presses; i++) {
      live.wait(200)
      tool.openPicture()
    }
    expect(opened()).toBe(0)
    live.wait(4000)
    expect(opened()).toBe(1)
    live.wait(20_000)
    expect(opened()).toBe(1)
    tool.openPicture()
    expect(opened()).toBe(2)
  })
  test('without a press nothing opens', () => {
    const { live, opened } = justAdded({ isAlone: true })
    live.wait(30_000)
    expect(opened()).toBe(0)
  })
  test.each([0, 2000])('another copy leads: a press after %i ms opens the window there, and not once more when this copy leads later', (after) => {
    const { live, tool, remove, opened } = justAdded({ isAlone: false })
    live.wait(after)
    tool.openPicture()
    live.wait(5000)
    expect(opened()).toBe(1)
    expect(tool.screen()[0]).toMatch(/^Another copy is in charge\./)
    remove(0)
    live.wait(10_000)
    expect(tool.screen()[0]).toMatch(/^1 track,/)
    expect(opened()).toBe(1)
  })
  test.each([0, 500, 2000, 3500])('the copy that leads was deleted, and %i ms later it is pressed on the other one: it opens once that one leads', (after) => {
    const { live, tool, remove, opened } = justAdded({ isAlone: false })
    live.wait(10_000)
    remove(0)
    live.wait(after)
    tool.openPicture()
    live.wait(10_000)
    expect(opened()).toBe(1)
  })
})
