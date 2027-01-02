import { describe, expect, test } from 'vitest'
import { spotInNumbers } from '../src/live/without-max'
import { lookingFor } from '../src/view/looking'
import type { Answer, Scene } from '../src/view/scene'
import { textIn } from '../tools/playthrough.mjs'
import { listed, measuredMessage, mixerMessage } from './song'

const where = (row: number, place: number) => row * 101 + place
const fast = { width: 320, height: 200 }

function open({ sharpness = 1, drawingTakes = 0 } = {}) {
  let now = 1000
  let planned: { readonly at: number; readonly work: () => void }[] = []
  const answers: Answer[] = []
  const hears = lookingFor({
    tell: (answer) => {
      if (answer.kind === 'scene') now += drawingTakes
      answers.push(answer)
    },
    now: () => now,
    after: (milliseconds, work) => { planned.push({ at: now + milliseconds, work }) },
  })
  const wait = (milliseconds: number) => {
    const until = now + milliseconds
    for (let next = planned.find(({ at }) => at <= until); next; next = planned.find(({ at }) => at <= until)) {
      const first = planned.reduce((soonest, one) => (one.at < soonest.at ? one : soonest), next)
      planned = planned.filter((one) => one !== first)
      now = Math.max(now, first.at)
      first.work()
    }
    now = Math.max(now, until)
  }
  const scenes = () => answers.flatMap((answer): readonly Scene[] => (answer.kind === 'scene' ? [answer] : []))
  let file = 0
  hears({ kind: 'window', ...fast, sharpness })
  return {
    answers, wait, scenes,
    newest: () => {
      const last = scenes().pop()
      if (!last) throw new Error('nothing was drawn')
      return last
    },
    say: (messages: readonly unknown[], isBeatWhole = true) => { hears({ kind: 'arrived', file: file++, at: now, isBeatWhole, messages }) },
    begin: (lastFileFromBefore?: number) => { hears({ kind: 'begin', lastFileFromBefore }) },
    /** Puts each picture on the screen as it comes, until nothing new comes. */
    finish: () => {
      for (let i = 0; i < 100; i++) {
        hears({ kind: 'shown' })
        wait(50)
      }
    },
    shown: () => { hears({ kind: 'shown' }) },
  }
}
const song = [{ kind: 'clock', now: 1 }, { kind: 'song', end: 64, beatsPerBar: 4, tempo: 120 }, { kind: 'sources', list: [listed('1', { label: 'Guitar' }), listed('2', { label: 'Bass' })], groups: [] },
  ...['1', '2'].map((of) => ({ kind: 'mixer moved', of, mixer: mixerMessage() }))]
const playing = (is: boolean) => ({ kind: 'playback', playing: is, at: 0 })
/** One tone, the way live sends it. Step 8 is 25L, and 24 is 25R. */
const bar = (id: string, number: number, row: number, step: number, level: number) => ({ ...measuredMessage(id, number, { dots: [] }), sound: textIn([spotInNumbers(row * 33 + step, 10 * level)]) })
const level = (answers: readonly Answer[], row: number, place: number) => answers.flatMap((answer) => (answer.kind === 'still' ? [answer.levels[row]?.[place]] : [])).pop()

describe('what the window shows', () => {
  test('without any sound, words and no land', () => {
    const { finish, say, newest } = open()
    say([...song, { kind: 'listening', to: ['1', '2'] }])
    finish()
    expect(newest()).toMatchObject({ isHeard: false, words: 'Nothing heard yet. Press play.', name: '' })
  })
  test('after a stop, the loudest bar, with each tone at its own pan and pitch, and then it stands still', () => {
    const { finish, say, newest, answers, scenes } = open()
    say([...song, { kind: 'selected', source: '1' }, playing(true), bar('1', 1, 30, 8, -10), bar('2', 1, 10, 24, 0), bar('1', 2, 30, 8, -20), bar('2', 2, 10, 24, 0)])
    finish()
    expect(newest()).toMatchObject({ isHeard: true, isPlaying: true, words: 'Playing now.' })
    expect(level(answers, 30, 25)).toBeUndefined()
    expect(answers.filter(({ kind }) => kind === 'numbers'), 'Max keeps every text').toEqual([])
    say([playing(false), { kind: 'clock', now: 5000 }])
    finish()
    expect(newest()).toMatchObject({ isPlaying: false, isThere: true, name: 'Guitar', words: 'Stopped: the loudest at each spot. 2 of 16 bars heard.' })
    expect([level(answers, 30, 25), level(answers, 10, 75), level(answers, 30, 75), level(answers, 29, 25)]).toEqual([-100, 0, -1200, -1200])
    const { inside } = newest()
    expect([inside[where(30, 21)], inside[where(30, 29)], inside[where(30, 20)], inside[where(30, 30)], inside[where(10, 75)]]).toEqual([1, 1, 0, 0, 0])
    const drawn = scenes().length
    for (let i = 1; i < 10; i++) {
      say([{ kind: 'clock', now: 5000 + 500 * i }])
      finish()
    }
    expect(scenes()).toHaveLength(drawn)
  })
  test.each([
    ['not heard yet', []],
    ['too quiet to show', [bar('1', 1, 30, 8, -60)]],
    ['silent', [{ ...bar('1', 1, 30, 8, 0), sound: '' }]],
  ])('a selected track that is %s says so', (why, heard) => {
    const { finish, say, newest } = open()
    say([...song, { kind: 'selected', source: '1' }, bar('2', 1, 10, 24, 0), ...heard])
    finish()
    expect(newest().name).toBe(`Guitar: ${why}`)
  })
  test('a page that starts again has forgotten everything', () => {
    const { finish, say, newest, begin } = open()
    say([...song, bar('2', 1, 10, 24, 0)])
    finish()
    expect(newest().isHeard).toBe(true)
    begin()
    say(song)
    finish()
    expect(newest().isHeard).toBe(false)
  })
  test('a message that core refuses is told, and the rest is still shown', () => {
    const { finish, say, newest, answers } = open()
    say([...song, { kind: 'nonsense' }, bar('2', 1, 10, 24, 0)])
    finish()
    expect(answers.filter(({ kind }) => kind === 'trouble')).toHaveLength(1)
    expect(answers).toContainEqual({ kind: 'heard', file: 0, taken: 6, refused: 1 })
    expect(newest().isHeard).toBe(true)
  })
})

describe('when it draws', () => {
  test('a beat that is not whole waits for the rest, but not longer than 300 ms', () => {
    const { finish, say, wait, scenes, shown } = open()
    say(song)
    finish()
    const before = scenes().length
    say([playing(true), bar('1', 1, 30, 8, 0)], false)
    wait(250)
    expect(scenes()).toHaveLength(before)
    say([bar('2', 1, 10, 24, 0)])
    wait(1)
    expect(scenes()).toHaveLength(before + 1)
    finish()
    const then = scenes().length
    say([bar('1', 2, 30, 8, -5)], false)
    wait(310)
    shown()
    expect(scenes()).toHaveLength(then + 1)
  })
  test('one picture at a time, and always the newest', () => {
    const { finish, say, wait, scenes, newest } = open({ drawingTakes: 60 })
    say([...song, playing(true), bar('1', 1, 30, 8, 0)])
    finish()
    const before = scenes().length
    for (let number = 2; number < 9; number++) {
      say([bar('1', number, 30, 8 + number, 0)])
      wait(100)
    }
    expect(scenes()).toHaveLength(before + 1)
    finish()
    expect(newest()).toMatchObject({ file: 7, isThere: true })
  })
  test('it moves on the way to a new picture, and stands sharp after a stop', () => {
    const { finish, say, scenes, newest } = open({ sharpness: 2 })
    say([...song, playing(true), bar('1', 1, 30, 8, 0)])
    finish()
    const before = scenes().length
    expect(newest().pixels.width).toBe(fast.width)
    say([bar('1', 2, 30, 24, 0)])
    finish()
    const way = scenes().slice(before)
    expect(way.length).toBeGreaterThan(3)
    expect(way.map(({ isNew }) => isNew)).toEqual(way.map((_, i) => i === 0))
    const lifts = way.map(({ where: spots, flat }) => (flat[where(30, 75) * 2 + 1] ?? 0) - (spots[where(30, 75) * 2 + 1] ?? 0))
    expect(lifts).toEqual(lifts.slice().sort((a, b) => a - b))
    expect(lifts.pop()).toBeGreaterThan(5)
    say([playing(false)])
    finish()
    expect(newest().pixels.width).toBe(2 * fast.width)
  })
})
