// The picture opens by itself when Panner is dropped into a set, once, in one window. The rules are those that the user agreed to on 2027-01-02.
import { describe, expect, test } from 'vitest'
import { look, place, row, start } from '../src/core'
import { cardFor } from '../src/view/card'
import { unpacked } from '../src/view/unpack'
import { keyFor, wordsFor } from '../src/view/words'
import { many, openSet, type Setting } from './listening-set'
import { pretendWindow } from './pretend-window'
import { send } from './song'

/** Copies that were added one after another, each with a window of its own. */
function withWindows(setting: Setting = {}, tracks = 3) {
  const pages: ReturnType<typeof pretendWindow>[] = []
  const pageOf = (copy: number) => pages[copy] = pages[copy] ?? pretendWindow()
  const set = openSet(many(tracks), { startsAfter: 0, ...setting, windowOf: (copy) => pageOf(copy).window })
  const opened = () => pages.map(({ told }) => told.filter((word) => word === 'open').length)
  return {
    ...set, pages, pageOf, opened,
    windows: () => opened().filter((times) => times > 0).length,
    opens: () => opened().reduce((sum, times) => sum + times, 0),
    inCharge: () => set.tools.findIndex((tool) => /^\d+ tracks?,/.test(tool.screen()[0] ?? '')),
  }
}
const dropped = { comes: 'by a drop' } as const

describe('a rack that arrives connected, as a file can hold it', () => {
  test.each([[1, 0], [2, 0], [2, 30], [8, 0], [8, 30]])('%i copies dropped, started %i ms apart: one window opens, and nothing has to be connected', (copies, apart) => {
    const { live, tools, windows, opens } = withWindows({ ...dropped, isConnected: true, copies, apart }, 31 * copies)
    live.wait(500)
    expect(opens()).toBe(1)
    live.wait(20_000)
    expect([windows(), opens()]).toEqual([1, 1])
    expect(tools.map((tool) => tool.screen()[3])).toEqual(tools.map(() => `Hears all ${31 * copies} tracks, groups and returns.`))
    expect(live.choices()).toBe(0)
  })
  test.each([1, 2, 8])('%i copies come with a saved set: nothing opens', (copies) => {
    const { live, opens } = withWindows({ isConnected: true, copies, apart: 30 }, 31 * copies)
    live.wait(40_000)
    expect(opens()).toBe(0)
  })
})

describe.each([1, 2, 8])('%i copies', (copies) => {
  test.each([0, 30, 300])('dropped together, and started %i ms apart: one window opens, on the copy that will be in charge, and once', (apart) => {
    const { live, opened, windows, opens, inCharge } = withWindows({ ...dropped, copies, apart })
    live.wait(500)
    expect(opens()).toBe(1)
    live.wait(40_000)
    expect([windows(), opens()]).toEqual([1, 1])
    expect(opened()[inCharge()]).toBe(1)
  })
  test('come with a set that was saved: nothing opens, also not after the first change that the user makes', () => {
    const { live, opens } = withWindows({ copies, apart: 30 })
    live.wait(3000)
    live.offers({ canUndo: true, canRedo: false })
    live.wait(40_000)
    expect(opens()).toBe(0)
  })
  test('a click on any of them opens the window of the one in charge, also after it was closed, and nowhere else', () => {
    const { live, tools, opened, inCharge } = withWindows({ copies, startsAfter: 12_000 })
    const leads = inCharge()
    tools.forEach((tool, i) => {
      tool.openPicture()
      live.wait(5000)
      expect(opened()).toEqual(tools.map((_, copy) => (copy === leads ? i + 1 : 0)))
    })
  })
  test('the window that opened is closed: it stays closed', () => {
    const { live, tools, opens, pages, opened } = withWindows({ ...dropped, copies })
    live.wait(1000)
    const copy = opened().indexOf(1)
    const [page, tool] = [pages[copy], tools[copy]]
    if (!page || !tool) throw new Error('no window opened')
    tool.windowSays('hello', [1])
    for (let i = 0; i < 20; i++) {
      page.answer(tool.windowSays)
      live.wait(500)
    }
    // A window that is closed says nothing more. Nothing else tells the script.
    live.play()
    live.wait(20_000)
    live.stop()
    live.wait(120_000)
    expect(opens()).toBe(1)
  })
  test('every face says what the one in charge hears, and what helps', () => {
    const { live, tools } = withWindows({ ...dropped, copies }, 40)
    const faces = () => [...new Set(tools.map((tool) => tool.screen()[3]))]
    live.wait(12_000)
    expect(faces()).toEqual([`Hears 0 of 40 tracks, groups and returns. ${copies === 1 ? 'Add 1 more copy of Panner next to this one, then press Set up.' : 'Press Set up.'}`])
    tools.at(-1)?.setUp()
    live.wait(1000)
    expect(faces()).toEqual([expect.stringMatching(/^Connecting: \d+ of (?:31|40)\. Don't press play yet\.$/)])
    live.wait(40_000)
    expect(faces()).toEqual([copies === 1 ? 'Hears 31 of 40 tracks, groups and returns. Add 1 more copy of Panner next to this one, then press Set up.' : 'Hears all 40 tracks, groups and returns.'])
  })
})

describe('no second window', () => {
  const settled = (setting: Setting = {}) => {
    const set = withWindows({ ...dropped, startsAfter: 12_000, ...setting })
    expect(set.opens()).toBe(1)
    return set
  }
  test('a second Panner is dropped', () => {
    const { live, addCopy, opens } = settled()
    addCopy()
    live.wait(20_000)
    expect(opens()).toBe(1)
  })
  test('the track of Panner is duplicated, and the first one is deleted half a second later', () => {
    const { live, tracks, addCopy, remove, opens, tools } = settled()
    addCopy()
    tracks.forEach((track, i) => { live.listenByHand(33 + i, track) })
    live.wait(500)
    remove(0)
    live.wait(20_000)
    expect(tools[1]?.screen()[0]).toMatch(/^3 tracks/)
    expect(opens()).toBe(1)
  })
  test('Panner was connected, is deleted, and comes back by an undo', () => {
    const { live, tracks, addCopy, remove, opens } = settled()
    remove(0)
    live.wait(10_000)
    addCopy()
    tracks.forEach((track, i) => { live.listenByHand(33 + i, track) })
    live.offers({ canUndo: true, canRedo: true })
    live.wait(20_000)
    expect(opens()).toBe(1)
  })
  test('the same before it was connected', () => {
    const { live, addCopy, remove, opens } = settled()
    remove(0)
    live.wait(10_000)
    addCopy()
    live.offers({ canUndo: true, canRedo: true })
    live.wait(20_000)
    expect(opens()).toBe(1)
  })
  test('the copy whose window is open is deleted, and another one takes over', () => {
    const { live, remove, opens, tools } = settled({ copies: 2 })
    remove(0)
    live.wait(20_000)
    expect(tools[1]?.screen()[0]).toMatch(/^3 tracks/)
    expect(opens()).toBe(1)
  })
})

// Chosen: if it can't be told, the window opens. One too many is a nuisance, and none after a drop breaks the promise.
test('a saved set is opened in which another device makes an undo step at once: that looks like a drop, and opens one window, once', () => {
  const { live, opens } = withWindows({ copies: 8, apart: 30 })
  live.offers({ canUndo: true, canRedo: false })
  live.wait(40_000)
  expect(opens()).toBe(1)
})
test('the drop was deleted and Panner is dropped again: that is a new drop, and it opens', () => {
  const { live, addCopy, remove, opened } = withWindows({ ...dropped, startsAfter: 12_000 })
  remove(0)
  live.wait(5000)
  addCopy()
  live.wait(1000)
  expect(opened()).toEqual([1, 1])
})
describe('Live writes the drop down as a step only after Panner has started', () => {
  test.each([600, 1800])('%i ms later', (late) => {
    const { live, opens } = withWindows()
    live.wait(late)
    expect(opens()).toBe(0)
    live.offers({ canUndo: true, canRedo: false })
    live.wait(300)
    expect(opens()).toBe(1)
  })
  test('after an undo, so that there is something to redo until then', () => {
    const { live, opens } = withWindows()
    live.offers({ canUndo: true, canRedo: true })
    live.wait(600)
    live.offers({ canUndo: true, canRedo: false })
    live.wait(300)
    expect(opens()).toBe(1)
  })
  test.each([1, 8])('%i copies, and Live stands still for 10 seconds in between: only what Live answered counts as waiting', (copies) => {
    const { live, opens } = withWindows({ copies })
    live.freeze(10_000)
    live.wait(10_050)
    live.offers({ canUndo: true, canRedo: false })
    live.wait(1000)
    expect(opens()).toBe(1)
  })
  test('the face was clicked before that: the window is not opened a second time', () => {
    const { live, tools, opens } = withWindows()
    live.wait(300)
    tools[0]?.openPicture()
    live.offers({ canUndo: true, canRedo: false })
    live.wait(20_000)
    expect(opens()).toBe(1)
  })
})

test('the page is there 0.05 s after the window, as in Live: it is loaded once, and told to begin again when the song is read', () => {
  const { live, tools, pages } = withWindows(dropped)
  const told = () => pages[0]?.told.filter((word) => word === 'load' || word.startsWith('begin'))
  while (!told()?.includes('load')) live.wait(1)
  live.wait(50)
  tools[0]?.windowSays('hello', [1])
  expect(told()).toEqual(['load', 'begin 0'])
  live.wait(20_000)
  expect(told()).toEqual(['load', 'begin 0', 'begin 0'])
})

describe('a track with Panner is duplicated, and Live offers the same as after a drop', () => {
  test.each([['there', 1], ['gone', 2]])('the first copy is %s: %i windows were opened', (first, windows) => {
    const { live, live: { door }, addCopy, remove, opens } = withWindows({ ...dropped, startsAfter: 12_000 })
    if (first === 'gone') {
      remove(0)
      live.wait(5000)
    }
    addCopy()
    expect([door.get('live_set', 'can_undo'), door.get('live_set', 'can_redo')]).toEqual([[1], [0]])
    live.wait(20_000)
    expect(opens()).toBe(windows)
  })
})

describe('how soon', () => {
  const big = { questionTakes: 1, first: 'later' } as const
  test.each([[1, 3], [8, 3], [1, 83], [8, 83]])('%i copies in a set of %i tracks: the page is loaded within a quarter of a second, and before the song is read', (copies, tracks) => {
    const { live, pages, tools } = withWindows({ ...dropped, copies, manners: big }, tracks)
    const from = live.now()
    const isLoaded = () => pages.some(({ told }) => told.includes('load'))
    while (!isLoaded() && live.now() < from + 10_000) live.wait(10)
    expect(live.now() - from).toBeLessThanOrEqual(250)
    const copy = pages.findIndex(({ told }) => told.includes('load'))
    expect(tools[copy]?.screen()).toEqual(['Starting.', '', '', 'Starting.'])
  })
  test.each([['at once', 400], ['never', 3000]])('the song is read when the page is there, which is %s, or after 2 seconds', (when, within) => {
    const { live, tools, pages } = withWindows(dropped)
    live.wait(300)
    if (when === 'at once') tools[0]?.windowSays('hello', [1])
    expect(tools[0]?.screen()[0]).toBe('Starting.')
    live.wait(within)
    expect(tools[0]?.screen()[0]).not.toBe('Starting.')
    expect(pages[0]?.told.filter((word) => word === 'open')).toHaveLength(1)
  })
  test('a click while the page is on its way brings the window back, and does not load the page again', () => {
    const { live, tools, pages } = withWindows(dropped)
    live.wait(500)
    tools[0]?.openPicture()
    live.wait(2500)
    expect(pages[0]?.told.filter((word) => word === 'open' || word === 'load')).toEqual(['open', 'load', 'open'])
  })
})

test('from its first moment the page says what is going on, and never that dark is open', () => {
  const { live, tools: [tool], pages: [page] } = withWindows({ ...dropped, manners: { questionTakes: 1 } }, 83)
  live.wait(200)
  if (!tool || !page) throw new Error('no window')
  tool.windowSays('hello', [1])
  const lines: string[] = []
  const keys = new Set<string>()
  const cards = new Set<string | undefined>()
  for (let i = 0; i < 300; i++) {
    live.wait(50)
    page.answer(tool.windowSays)
    const picture = look(send(start(), page.messages().map(unpacked)))
    const line = wordsFor(picture)
    if (lines.at(-1) !== line) lines.push(line)
    keys.add(keyFor(picture.dark).line)
    cards.add(cardFor(picture, place(50), row(50))?.words)
  }
  expect([...keys]).toEqual(['Bright is loud. Dark is not known yet.'])
  expect([...cards].join()).not.toMatch(/open/i)
  expect(lines[0]).toBe('Panner is still finding out which tracks it hears.')
  expect(lines.at(-1)).toMatch(/^Hears 0 of 83 tracks, groups and returns\./)
})
