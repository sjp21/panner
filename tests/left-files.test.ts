// The files that Panner writes for its picture. Max can't delete a file, so they are emptied.
import { expect, test } from 'vitest'
import { ownFilesIn } from '../src/live/without-max'
import { openSet, tone } from './listening-set'
import { pretendFolder, pretendWindow } from './pretend-window'

const filled = (files: Readonly<Record<string, string>>) => Object.keys(files).filter((name) => files[name] !== '').sort()

test('a copy that goes away leaves only empty files, and the next one keeps its own', () => {
  const page = pretendWindow()
  const { live, lead, setUp, play, addCopy, remove, tools } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { window: page.window })
  setUp()
  tools[0]?.openPicture()
  live.wait(2000)
  tools[0]?.windowSays('hello', [1])
  play([{ from: 0, to: 16 }], new Map([[lead, tone(300)]]), { meanwhile: () => { if (tools[0]) page.answer(tools[0].windowSays) } })
  expect(filled(page.files).length).toBeGreaterThan(5)
  addCopy()
  live.wait(5000)
  remove(0)
  expect(filled(page.files)).toEqual([])
  live.wait(6000)
  tools[1]?.openPicture()
  live.wait(2000)
  tools[1]?.windowSays('hello', [1])
  live.wait(2000)
  const own = filled(page.files)
  expect(own.length).toBeGreaterThan(0)
  expect(own.filter((name) => !name.startsWith('panner-2-listening')), 'of the copy that is there').toEqual([])
  live.wait(60_000)
  expect(filled(page.files)).toEqual(expect.arrayContaining(own))
})

test('what older ones left is emptied, and nothing else', () => {
  const page = pretendWindow()
  const old = ['panner-9-listening.html', 'panner-9-listening-3.js', 'panner-012listening-heard-41.js', 'panner-1-listening-s0ldx1-heard-2.js', 'panner-1-listening-s0ldx1-here.js']
  const others = ['panner-notes.txt', 'panner-9-listening.html.txt', 'my panner-9-listening.html', 'panner-.html', 'song.js', 'panner-9-listening-heard-x.js']
  const { live, tools } = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { window: page.window, copies: 2 })
  const leave = (name: string, daysAgo: number) => { page.leave(name, live.now() - daysAgo * 86_400_000) }
  for (const name of [...old, ...others]) leave(name, 2)
  leave('panner-7-listening-0.js', 0.9)
  leave('panner-2-listening-0.js', 30)
  live.wait(20_000)
  const left = [...others, 'panner-7-listening-0.js', 'panner-2-listening-0.js'].sort()
  const without = (names: readonly string[]) => names.filter((name) => !/^panner-1-listening-s\d+-here\.js$/.test(name))
  expect(without(filled(page.files)), 'one of today may be of another Live, and the second copy is there').toEqual(left)
  for (const tool of tools) tool.stop()
  expect(filled(page.files)).toEqual(left)
})

test('two Lives are open at once, each with a first copy of Panner: neither touches the files of the other', () => {
  const folder = pretendFolder()
  const open = () => {
    const page = pretendWindow({ folder })
    const set = openSet((live) => ({ lead: live.addTrack({ name: 'Lead' }) }), { window: page.window })
    const [tool] = set.tools
    if (!tool) throw new Error('no tool')
    const wait = (milliseconds: number) => {
      for (const until = set.live.now() + milliseconds; set.live.now() < until;) {
        set.live.wait(Math.min(200, until - set.live.now()))
        page.answer(tool.windowSays)
      }
    }
    return {
      ...set, page, tool, wait,
      playWithPicture: () => {
        set.setUp()
        tool.openPicture()
        wait(2000)
        tool.windowSays('hello', [1])
        set.play([{ from: 0, to: 16 }], new Map([[set.lead, tone(300)]]), { meanwhile: () => { page.answer(tool.windowSays) } })
        wait(2000)
      },
    }
  }
  const first = open()
  first.playWithPicture()
  const itsFiles = filled(folder.files)
  const itsTexts = itsFiles.map((name) => folder.files[name])
  const second = open()
  second.playWithPicture()
  expect(itsFiles.map((name) => folder.files[name]), 'while the second one starts and plays').toEqual(itsTexts)
  expect(itsFiles.length).toBeGreaterThan(5)
  first.tool.stop()
  expect(itsFiles.filter((name) => folder.files[name] !== ''), 'when it goes').toEqual([])
  expect(filled(folder.files).length, 'the second one is still there').toBeGreaterThan(5)
})

test('a Live in which nothing happens for three days keeps its files when another one starts, and one that crashed does not', () => {
  const day = 86_400_000
  let now = 30 * day
  let planned: { readonly at: number; readonly work: () => void }[] = []
  const wait = (until: number) => {
    for (;;) {
      const [next] = planned.filter(({ at }) => at <= until).sort((one, other) => one.at - other.at)
      if (!next) break
      planned = planned.filter((one) => one !== next)
      now = Math.max(now, next.at)
      next.work()
    }
    now = until
  }
  const folder = pretendFolder(() => now)
  const { window } = pretendWindow({ folder })
  const start = (name: string) => {
    let isGone = false
    const files = ownFilesIn({ name, now: () => now, after: (milliseconds, work) => { planned.push({ at: now + milliseconds, work: () => { if (!isGone) work() } }) }, window, isThere: (copy) => copy === name })
    window.startFile(`panner-${name}-heard-0.js`).add([1])
    window.startFile(`panner-${name}.html`).add([1])
    return { crash: () => { isGone = true }, stop: files.stop }
  }
  const quiet = start('1-listening-s1a')
  start('1-listening-s2b').crash()
  wait(now + 3 * day)
  start('1-listening-s3c')
  wait(now + 60_000)
  const of = (session: string) => filled(folder.files).filter((name) => name.includes(session)).length
  expect([of('s1a'), of('s2b'), of('s3c')]).toEqual([3, 0, 3])
  quiet.stop()
  expect(filled(folder.files).filter((name) => name.includes('here'))).toEqual(['panner-1-listening-s3c-here.js'])
})
