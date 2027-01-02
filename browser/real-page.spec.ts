// The page that the device opens, heard through files the way Max hands them over. It can't hover, click or choose yet, so
// the stand-in keeps its own tests.
import { expect, test, type Page } from './tool'

/** The size of the window that the device opens, whatever the settings of the run say. */
test.use({ viewport: { width: 1040, height: 640 } })

const mixer = { on: true, faderDb: 0, pan: 0, onAutomation: 'none', faderAutomation: 'none', panAutomation: 'none' }
const tracks = [{ id: '1', label: 'Guitar' }, { id: '2', label: 'Bass' }]
const set = [
  { kind: 'clock', now: 1 }, { kind: 'song', end: 64, beatsPerBar: 4, tempo: 120 },
  { kind: 'sources', list: tracks.map((one) => ({ ...one, color: 0, kind: 'track', groups: [], feeds: [], drawable: 'yes' })), groups: [] },
  ...tracks.map(({ id }) => ({ kind: 'mixer moved', of: id, mixer })),
]
const songOf = (bars: number) => ({ kind: 'song', end: 4 * bars, beatsPerBar: 4, tempo: 120 })
/** See src/live/in-numbers.ts. */
const inLetters = (place: number, level: number) => String.fromCharCode(...[1, 57, 57 ** 2, 57 ** 3].map((size) => 35 + Math.floor((place * 5331 + 4500 + 10 * level) / size) % 57))
/** Five rows with one level at one place: step 8 is 25L, and 24 is 25R. */
const heard = (source: string, rows: readonly number[], step: number, level: number) => ({
  kind: 'measured', source, edit: 0, pass: 1, bar: 1, from: 0, to: 4, mixers: { own: mixer, groups: [] }, soloed: [], beganBeforeChange: false, sound: rows.map((row) => inLetters(row * 33 + step, level)).join(''),
})
const [high, low] = [[28, 29, 30, 31, 32], [8, 9, 10, 11, 12]]
const listening = (...to: readonly string[]) => ({ kind: 'listening', to })

/** Opens the page in a pretend Max. Gives what the page says, and how to talk to it. */
async function inMax(page: Page, answers = true, lastFromBefore?: number) {
  const said: string[] = []
  page.on('console', (message) => { if (message.type() === 'info') said.push(message.text()) })
  await page.addInitScript(() => {
    Object.assign(window, { max: {
      bindInlet: (name: string, listen: (...words: readonly unknown[]) => void) => {
        window.addEventListener(`max ${name}`, (event) => { if (event instanceof CustomEvent && Array.isArray(event.detail)) listen(...Array.from<unknown>(event.detail)) })
      },
      outlet: (...words: readonly unknown[]) => { console.info(words.join(' ')) },
    } })
  })
  await page.goto('index.html')
  await expect.poll(() => said).toContain('hello 1')
  const say = (name: string, ...words: readonly unknown[]) => page.evaluate(({ name, words }) => { window.dispatchEvent(new CustomEvent(`max ${name}`, { detail: words })) }, { name, words })
  let file = 0
  if (answers) await say('begin', 0, 'words', ...(lastFromBefore === undefined ? [] : [lastFromBefore]))
  return {
    said,
    say,
    hear: async (messages: readonly unknown[]) => {
      await say('st_file', file, `data:text/javascript,${encodeURIComponent(`arrived(${file},1,true,${JSON.stringify(messages)})//`)}`)
      file++
    },
  }
}

test('until Live answers it asks again, and says in full that it waits', async ({ page }) => {
  const { said, say } = await inMax(page, false)
  await page.clock.runFor(4000)
  await expect.poll(() => said).toContain('hello 3')
  await expect(page).toHaveTitle(/^hello \d+$/)
  const why = page.getByText('Nothing came back from Live yet.')
  await expect(why).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Waiting for Live.')
  const [text, key] = [await why.boundingBox(), await page.getByText('Wide sound').boundingBox()]
  expect((text?.y ?? NaN) + (text?.height ?? NaN)).toBeLessThan(key?.y ?? NaN)
  expect((text?.x ?? NaN) + (text?.width ?? NaN)).toBeLessThanOrEqual(1040)
  await page.screenshot({ path: 'reports/waiting.png' })
  await say('begin', 0, 'title')
  await expect(why).toBeHidden()
  await expect(page.getByRole('status')).toHaveText('Panner is still finding out which tracks it hears.')
  await say('st_file', 0, `data:text/javascript,${encodeURIComponent('arrived(0,1,true,[])//')}`)
  await expect(page).toHaveTitle('got 0 0 0')
})

test('from its first moment the page is dark and holds one line, also while it loads what was played', async ({ page }) => {
  // A worker that never answers, as in the second before it has started.
  await page.addInitScript(() => { Object.assign(window, { Worker: class extends EventTarget { postMessage() { /* Nobody is there yet. */ } } }) })
  const { say } = await inMax(page, false)
  const all = page.locator('body > .at')
  const visible = async () => (await Promise.all((await all.all()).map(async (one) => ((await one.isVisible()) ? one.innerText() : '')))).filter((text) => text !== '')
  const isDark = async () => {
    const png = await page.screenshot({ path: `reports/first-moment-${(await visible()).length}.png` })
    return page.evaluate(async (url) => {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
      const pen = canvas.getContext('2d')
      if (!pen) throw new Error('No canvas')
      pen.drawImage(image, 0, 0)
      const { data } = pen.getImageData(0, 0, image.width, image.height)
      let light = 0
      for (let i = 0; i < data.length; i += 4) if ((data[i] ?? 255) > 40) light++
      return light / (data.length / 4)
    }, `data:image/png;base64,${png.toString('base64')}`)
  }
  expect(await all.count()).toBeGreaterThan(20)
  expect(await visible()).toEqual(['Waiting for Live.'])
  const light = await isDark()
  expect(light).toBeGreaterThan(0)
  expect(light).toBeLessThan(0.01)
  await say('begin', 0, 'words', 3)
  expect(await visible()).toEqual(['Waiting for Live.', '0%'])
  expect(await isDark()).toBeLessThan(0.01)
})

test('before the first picture is worked out, no text lies in the corner', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(window, { Worker: class extends EventTarget { postMessage() { return undefined } } }) })
  const { said } = await inMax(page, false)
  await expect(page.getByRole('status')).toHaveText('Waiting for Live.')
  expect(said.filter((words) => words.startsWith('trouble'))).toEqual([])
  const inTheCorner = await page.locator('.at:visible').evaluateAll((ones) => ones.flatMap((one) => {
    const { left, top } = one.getBoundingClientRect()
    return one.textContent !== '' && left < 60 && top < 60 ? [one.textContent] : []
  }))
  expect(inTheCorner).toEqual([])
  await page.screenshot({ path: 'reports/before-the-first-picture.png' })
})

test('a page that opens late loads what was heard before, says how far it is, and only then shows the picture', async ({ page }) => {
  const { said, say, hear } = await inMax(page, true, 2)
  const before = (file: number, messages: readonly unknown[]) => say('st_file', file, `data:text/javascript,${encodeURIComponent(`heardBefore(${JSON.stringify(messages)})//`)}`)
  const words = page.getByRole('status')
  const loading = page.getByText(/^\d+%$/)
  await expect(loading).toHaveText('0%')
  await expect(words).toHaveText('Loading what you played so far.')
  await before(0, [...set, songOf(2), listening('1', '2'), { kind: 'playback', playing: true, at: 0 }])
  await expect(loading).toHaveText('33%')
  await before(1, [heard('1', high, 8, -20), heard('2', low, 24, 0)])
  await expect(loading).toHaveText('67%')
  await expect(words).toHaveText('Loading what you played so far.')
  await expect(page.locator('canvas')).toBeHidden()
  await page.screenshot({ path: 'reports/loading.png' })
  await before(2, [{ kind: 'playback', playing: false, at: 4 }])
  await expect(loading).toBeHidden()
  await expect(words).toHaveText('Stopped: the loudest at each spot. 1 of 2 bars heard.')
  await expect(page.locator('canvas')).toBeVisible()
  await hear([])
  expect(said.filter((words) => words.startsWith('got')).slice(0, 3)).toEqual(['got 0 8 0', 'got 1 10 0', 'got 2 11 0'])
  expect(said.filter((words) => words.startsWith('trouble'))).toEqual([])
})

test('before anything was heard there are words and no land', async ({ page }) => {
  const { hear } = await inMax(page)
  await hear([...set, listening('1', '2')])
  await expect(page.getByRole('status')).toHaveText('Nothing heard yet. Press play.')
  await hear([{ kind: 'playback', playing: true, at: 0 }])
  await expect(page.getByRole('status')).toHaveText('Listening. The picture comes after the first full beat.')
  await expect(page.locator('canvas')).toBeHidden()
})

test('a color key says where open ends: it is dark up to there, and clearly brighter above it', async ({ page }) => {
  const { hear } = await inMax(page)
  await hear([...set, songOf(1), listening('1', '2'), heard('1', high, 8, -20), heard('2', low, 24, 0)])
  await expect(page.getByText('Open', { exact: true })).toBeVisible()
  const key = page.locator('.key').first()
  const [bar, line] = [await key.boundingBox(), await page.getByText('\u221245').boundingBox()]
  if (!bar || !line) throw new Error('no key')
  const greens = await key.evaluate((one) => Array.from(getComputedStyle(one).backgroundImage.matchAll(/rgb\(\d+, (\d+)/g), ([, green]) => Number(green)))
  const greenAt = (x: number) => greens[Math.round(((x - bar.x) / bar.width) * (greens.length - 1))] ?? NaN
  const end = line.x + line.width / 2
  expect(greenAt(end - 8)).toBeLessThan(15)
  expect(greenAt(end + 8)).toBeGreaterThan(greenAt(end - 8) + 20)
  expect(greenAt(bar.x + bar.width)).toBeGreaterThan(200)
})

test('each sound is bright at its own pan and pitch, the louder one more, and the selected track has its name over it', async ({ page, tool }) => {
  const { hear, said } = await inMax(page)
  await hear([...set, { kind: 'selected', source: '1' }, { kind: 'playback', playing: true, at: 0 }])
  await hear([heard('1', high, 8, -20), heard('2', low, 24, 0)])
  await expect(page.getByRole('status')).toHaveText('Playing now.')
  await hear([{ kind: 'playback', playing: false, at: 4 }, { kind: 'clock', now: 5000 }])
  await expect(page.getByRole('status')).toHaveText('Stopped: the loudest at each spot. 1 of 16 bars heard.')
  await expect.poll(() => said.some((words) => words.startsWith('settled'))).toBe(true)
  expect(said.filter((words) => words.startsWith('got'))).toEqual(['got 0 7 0', 'got 1 9 0', 'got 2 11 0'])
  expect(said.filter((words) => words.startsWith('trouble'))).toEqual([])

  const [guitar = 0, bass = 0, ...open] = await tool.light([{ row: 30, place: 25 }, { row: 10, place: 75 }, { row: 30, place: 75 }, { row: 10, place: 25 }, { row: 50, place: 50 }])
  expect(guitar).toBeGreaterThan(0.4)
  expect(bass).toBeGreaterThan(guitar + 0.15)
  for (const light of open) expect(light).toBeLessThan(0.2)

  const [spot] = await tool.where([{ row: 30, place: 25 }])
  const tag = await page.getByText('Guitar', { exact: true }).boundingBox()
  if (!spot || !tag) throw new Error('no tag')
  expect(Math.abs(tag.x + tag.width / 2 - spot.x)).toBeLessThan(30)
  expect(spot.y - tag.y).toBeGreaterThan(0)
  expect(spot.y - tag.y).toBeLessThan(90)
  const fromEnd = (name: string) => page.getByText(name, { exact: true }).first().boundingBox()
  const [line500, line2k] = [await fromEnd('500 Hz'), await fromEnd('2 kHz')]
  expect(line500?.y).toBeGreaterThan(spot.y)
  expect(line2k?.y).toBeLessThan(spot.y)
})

test('pointing at a spot names what sounds there, and open ground says Open, in the bar that was heard', async ({ page, tool }) => {
  const { hear, said } = await inMax(page)
  const card = page.getByRole('tooltip')
  await hear([...set, listening('1', '2'), { kind: 'playback', playing: true, at: 0 }, heard('1', high, 8, -20), heard('2', low, 24, 0)])
  await hear([{ kind: 'playback', playing: false, at: 4 }, { kind: 'clock', now: 5000 }])
  await expect.poll(() => said.some((words) => words.startsWith('settled'))).toBe(true)
  await expect(card).toBeHidden()

  const [guitar, bass, open] = await tool.where([{ row: 30, place: 25 }, { row: 10, place: 75 }, { row: 50, place: 50 }])
  if (!guitar || !bass || !open) throw new Error('no spots')
  await page.mouse.move(guitar.x, guitar.y)
  await expect(card).toContainText('25L \u00a0680 Hz')
  await expect(card).toContainText('Guitar\u221220 dB')
  await expect(card).not.toContainText('Bass')
  await page.mouse.move(bass.x, bass.y)
  await expect(card).toContainText('25R')
  await expect(card).toContainText('Bass0 dB')
  await expect(card).not.toContainText('Guitar')
  await page.mouse.move(open.x, open.y)
  await expect(card).toContainText('C ')
  await expect(card).toContainText('Open in the 1 bar heard')
  await page.mouse.move(5, 5)
  await expect(card).toBeHidden()
})

// Never a wrong "open" (the user, 2027-01-01). A song of three tracks, of which the vocal is what goes wrong.
test.describe('what the page calls open', () => {
  const vocal = { id: '3', label: 'Vocal', color: 0, kind: 'track', groups: [], feeds: [], drawable: 'yes' }
  const listOf = (third: object = vocal) => ({ kind: 'sources', list: [...tracks.map((one) => ({ ...vocal, ...one })), third], groups: [] })
  const vocalIs = (sliders: object = {}) => ({ kind: 'mixer moved', of: '3', mixer: { ...mixer, ...sliders } })
  const three = [...set, songOf(1), listOf(), vocalIs()]
  const loud = [heard('1', high, 8, -20), heard('2', low, 24, 0)]
  const dark = { row: 20, place: 50 }
  const silent = heard('3', [], 16, 0)
  const sings = heard('3', [18, 19, 20, 21, 22], 16, -6)
  const again = (messages: readonly object[]) => messages.map((message) => ({ ...message, pass: 2 }))

  /** Plays one bar and stops. Then the pointer rests on a dark spot. */
  async function played(page: Page, tool: { readonly where: (spots: readonly (typeof dark)[]) => Promise<readonly { readonly x: number; readonly y: number }[]> }, messages: readonly unknown[]) {
    const { hear, said } = await inMax(page)
    await hear([...messages, { kind: 'playback', playing: false, at: 4 }, { kind: 'clock', now: 5000 }])
    await expect.poll(() => said.some((words) => words.startsWith('settled'))).toBe(true)
    const [spot] = await tool.where([dark])
    if (!spot) throw new Error('no spot')
    await page.mouse.move(spot.x, spot.y)
    const card = page.getByRole('tooltip')
    return {
      hear, card, spot, count: page.getByText(/^\d+ of \d+ heard$/),
      /** The card and the color key say the same. Under the dark end it says "Open" only if nothing limits that. */
      isOpen: async (limit = '', then = '') => {
        await expect(card.getByText(`Open${limit}`, { exact: true })).toBeVisible()
        if (then !== '') await expect(card.getByText(then, { exact: true })).toBeVisible()
        await expect(card).not.toContainText('Not known')
        await expect(page.getByText(`Bright is loud. Dark is open${limit}.`, { exact: true })).toBeVisible()
        await expect(page.locator('.small.end')).toHaveText(limit === '' ? 'Open' : 'Dark')
        await expect(page.getByText(/^\d+ of \d+ heard$/)).toBeHidden()
      },
      isNotKnown: async (why: string) => {
        await expect(card).toContainText('Not known')
        await expect(card).toContainText(why)
        await expect(page.getByText('Dark is not known yet')).toBeVisible()
        await expect(page.getByText(/open(?! picture)/i)).toHaveCount(0)
      },
    }
  }

  test('a song of which two of three tracks are heard says so, large, and calls nothing open. Heard in full, it does', async ({ page, tool }) => {
    const { hear, card, count, spot, isNotKnown, isOpen } = await played(page, tool, [...three, listening('1', '2'), ...loud])
    await isNotKnown('2 of 3')
    await expect(count).toHaveText('2 of 3 heard')
    const [end, line] = [await page.getByText('Not known', { exact: true }).first().boundingBox(), await page.getByText('\u221245').boundingBox()]
    expect((end?.x ?? NaN) + (end?.width ?? NaN), 'the words under the key do not run into each other').toBeLessThan(line?.x ?? NaN)
    const [box, size] = [await count.boundingBox(), await count.evaluate((one) => parseFloat(getComputedStyle(one).fontSize))]
    expect(size).toBeGreaterThanOrEqual(24)
    const [highest] = await tool.where([{ row: 59, place: 0 }])
    expect((box?.y ?? NaN) + (box?.height ?? NaN), 'it covers no spot').toBeLessThanOrEqual(highest?.y ?? NaN)
    const [bass = 0] = await tool.light([{ row: 10, place: 75 }])
    expect(bass, 'what is heard is still drawn').toBeGreaterThan(0.5)
    await page.mouse.move(spot.x, spot.y)
    await hear([listening('1', '2', '3'), ...again([...loud, silent])])
    await isOpen()
    const [bassSpot] = await tool.where([{ row: 10, place: 75 }])
    if (!bassSpot) throw new Error('no spot')
    await page.mouse.move(bassSpot.x, bassSpot.y)
    await expect(card).toContainText('Bass0 dB')
  })
  for (const { when, plays } of [
    { when: 'before it was played', plays: [] },
    { when: 'while it plays', plays: [{ kind: 'playback', playing: true, at: 0 }] },
    { when: 'after it was played', plays: [{ kind: 'playback', playing: true, at: 0 }, { kind: 'playback', playing: false, at: 4 }] },
  ]) {
    test(`a song of which no track is heard is not open, ${when}`, async ({ page }) => {
      const { hear } = await inMax(page)
      const words = `Hears 0 of 3 tracks, groups and returns. ${when === 'while it plays' ? 'Stop playback, then press Set up.' : 'Press Set up.'}`
      await hear([...three, listening(), { kind: 'help', words }, ...plays])
      await expect(page.getByText(/^\d+ of \d+ heard$/)).toHaveText('0 of 3 heard')
      await expect(page.getByRole('status')).toHaveText(words)
      await expect(page.getByText('Dark is not known yet')).toBeVisible()
      await expect(page.getByText(/open(?! picture)/i)).toHaveCount(0)
    })
  }
  test('a song of 83 tracks of which 36 are heard: it says so and is open nowhere, before and after it is played', async ({ page, tool }) => {
    const helps = 'Hears 36 of 83 tracks, groups and returns. Press Set up.'
    const many = Array.from({ length: 83 }, (_, i) => ({ ...vocal, id: `${i + 1}`, label: `Track ${i + 1}` }))
    const connected = many.slice(0, 36).map(({ id }) => id)
    const all = [...set, songOf(1), { kind: 'sources', list: many, groups: [] }, ...many.map(({ id }) => ({ kind: 'mixer moved', of: id, mixer })), listening(...connected), { kind: 'help', words: helps }]
    const { hear } = await inMax(page)
    await hear(all)
    await expect(page.getByText(/^\d+ of \d+ heard$/)).toHaveText('36 of 83 heard')
    await expect(page.getByRole('status')).toHaveText(helps)
    await expect(page.getByText('Dark is not known yet')).toBeVisible()
    const { count, isNotKnown } = await played(page, tool, [...all, ...loud, ...connected.slice(2).map((id) => heard(id, [], 16, 0))])
    await expect(count).toHaveText('36 of 83 heard')
    await expect(page.getByRole('status')).toHaveText(`${helps} Stopped: the loudest at each spot. 1 of 1 bar heard.`)
    await isNotKnown('Only 36 of 83 heard. The others may sound here.')
  })
  test('after a loud accident next to which nothing can be seen, nothing is open. It is once the bar was played again', async ({ page, tool }) => {
    const accident = [...loud, heard('3', [18, 19, 20, 21, 22], 16, 0)]
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, songOf(2), listening('1', '2', '3'), ...accident])
    const quiet = (messages: readonly { readonly source: string }[]) => messages.map(({ source }, i) => ({ ...heard(source, i === 0 ? high : i === 1 ? low : [], 16, -60), pass: 2, bar: 2, from: 4, to: 8 }))
    await hear([{ kind: 'playback', playing: true, at: 4 }, ...quiet([...loud, silent])])
    await isNotKnown('too quiet to show next to the loudest bar')
    await expect(page.getByRole('status')).toHaveText('Playing now. What plays is too quiet to show next to the loudest bar you played. If that bar was an accident, play it again.')
    await page.screenshot({ path: 'reports/accident.png' })
    await hear([...[...loud.map(({ source }, i) => heard(source, i === 0 ? high : low, 16, -60)), silent].map((message) => ({ ...message, pass: 3 })), { kind: 'playback', playing: false, at: 4 }])
    await isOpen()
  })
  test('after an edit of the loudest part the picture is as bright as before, and a spot that it may hide is not open until that part was played again', async ({ page, tool }) => {
    const inBar = (bar: number, pass: number, vocal: readonly number[], edit = 0) => [heard('1', high, 8, -60), heard('2', low, 24, -20), { ...heard('3', vocal, 16, 0), edit }]
      .map((message) => ({ ...message, pass, bar, from: bar * 4 - 4, to: bar * 4 }))
    const { hear, card, isNotKnown, isOpen } = await played(page, tool, [...three, songOf(2), listening('1', '2', '3'), ...inBar(1, 1, []), ...inBar(2, 1, [18, 19, 20])])
    const [guitar, bass] = [{ row: 30, place: 25 }, { row: 10, place: 75 }]
    await hear([{ kind: 'playback', playing: true, at: 0 }, ...inBar(1, 2, [])])
    const before = await tool.light([guitar, bass])
    expect(before[1]).toBeGreaterThan(0.2)
    const [hidden] = await tool.where([guitar])
    if (!hidden) throw new Error('no spot')
    await page.mouse.move(hidden.x, hidden.y)
    await isOpen(' right now')
    await hear([{ kind: 'edited', source: '3', edit: 1, bars: [2] }, { kind: 'playback', playing: true, at: 0 }, ...inBar(1, 3, [], 1)])
    await isNotKnown('You changed the loudest part since you played it, so something quiet may be hidden here. Play that part again.')
    expect(await tool.light([guitar, bass])).toEqual(before)
    await page.screenshot({ path: 'reports/loudest-changed.png' })
    await hear([...inBar(2, 3, [], 1), { kind: 'playback', playing: false, at: 8 }])
    await page.mouse.move(hidden.x, hidden.y)
    await expect(card).toContainText('Guitar')
    await expect(page.getByText('Bright is loud. Dark is open.', { exact: true })).toBeVisible()
  })
  test('after a stop a dark spot is open again only once the inputs of the tracks were read', async ({ page, tool }) => {
    const { hear, isOpen, isNotKnown } = await played(page, tool, [...three, listening('1', '2', '3'), ...loud, sings])
    await page.mouse.move(5, 5)
    const [empty] = await tool.where([{ row: 50, place: 50 }])
    if (!empty) throw new Error('no spot')
    await page.mouse.move(empty.x, empty.y)
    await isOpen()
    await hear([{ kind: 'checking', isDone: false }, { kind: 'playback', playing: false, at: 4 }])
    await isNotKnown('Panner is checking what changed. In a big song that can take a few minutes.')
    await page.screenshot({ path: 'reports/inputs-not-read.png' })
    await hear([{ kind: 'checking', isDone: true }])
    await isOpen()
  })
  test('a clip from the Session view plays: the line says that it does not count, and afterwards the card says which bar to play again', async ({ page, tool }) => {
    const inBar = (bar: number) => [...loud, sings].map((message) => ({ ...message, bar, from: bar * 4 - 4, to: bar * 4 }))
    const { hear, isOpen, isNotKnown } = await played(page, tool, [...three, songOf(2), listening('1', '2', '3'), ...inBar(1)])
    await page.mouse.move(5, 5)
    const [empty] = await tool.where([{ row: 50, place: 50 }])
    if (!empty) throw new Error('no spot')
    await page.mouse.move(empty.x, empty.y)
    await hear([{ kind: 'playback', playing: true, at: 4 }, { kind: 'session clips', arePlaying: true }, ...inBar(2).map((message) => ({ ...message, pass: 2, withSessionClips: true }))])
    await isOpen(' right now')
    await expect(page.getByRole('status')).toHaveText("Playing now. This doesn't count, because clips from the Session view play. Press Back to Arrangement in Live.")
    await page.screenshot({ path: 'reports/session-clip-plays.png' })
    await hear([{ kind: 'playback', playing: false, at: 8 }])
    await expect(page.getByRole('status')).toHaveText('Stopped: the loudest at each spot. 1 of 2 bars heard, and 1 with clips from the Session view.')
    await isNotKnown('Clips from the Session view played in bar 2, and Panner only knows the Arrangement. Press Back to Arrangement in Live, then play it again.')
    await hear([{ kind: 'session clips', arePlaying: false }])
    await isNotKnown('Clips from the Session view played in bar 2, and Panner only knows the Arrangement. Play it again.')
    await page.screenshot({ path: 'reports/session-clip-played.png' })
  })
  test('a track that takes in the Master, after another one was muted: it is named, and neither dark nor what it lights up is certain', async ({ page, tool }) => {
    const { hear, card, isOpen, isNotKnown } = await played(page, tool, [...three, listOf({ ...vocal, listensTo: 'everything' }), listening('1', '2', '3'), ...loud, sings])
    await page.mouse.move(5, 5)
    const [lit, empty] = await tool.where([{ row: 20, place: 50 }, { row: 50, place: 50 }])
    if (!lit || !empty) throw new Error('no spots')
    await page.mouse.move(lit.x, lit.y)
    await expect(card).toContainText('Vocal')
    await hear([{ kind: 'mixer moved', of: '1', mixer: { ...mixer, on: false } }])
    const why = 'What Vocal takes in from other tracks has changed since you played it. Play it again.'
    await isNotKnown(why)
    await page.mouse.move(empty.x, empty.y)
    await expect(card).not.toContainText('210 Hz')
    await isNotKnown(why)
    await page.screenshot({ path: 'reports/takes-in.png' })
    await hear([{ kind: 'playback', playing: true, at: 0 }, ...again([{ ...heard('1', [], 16, 0), mixers: { own: { ...mixer, on: false }, groups: [] } }, heard('2', low, 24, 0), sings]), { kind: 'playback', playing: false, at: 4 }])
    await isOpen()
  })
  test('before Live has said what is heard, nothing is open', async ({ page, tool }) => {
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, ...loud, silent])
    await isNotKnown('still finding out')
    await hear([listening('1', '2', '3')])
    await isOpen()
  })
  test('a track that gets its input after the song was played is not known until it is played again', async ({ page, tool }) => {
    const { hear, card, count, isNotKnown } = await played(page, tool, [...three, listening('1', '2'), ...loud])
    await hear([listening('1', '2', '3')])
    await expect(count).toBeHidden()
    await isNotKnown('Play them again')
    await hear(again([...loud, sings]))
    await expect(card).toContainText('Vocal')
    await expect(page.getByText('Dark is open')).toBeVisible()
  })
  test('a track that is added after the song was played', async ({ page, tool }) => {
    const { hear, count, isNotKnown, isOpen } = await played(page, tool, [...set, songOf(1), listening('1', '2'), ...loud])
    await isOpen()
    await hear([listOf(), vocalIs()])
    await isNotKnown('2 of 3')
    await expect(count).toHaveText('2 of 3 heard')
  })
  test('a track that is off holds nothing up, and is not known once it is turned on', async ({ page, tool }) => {
    const off = { ...mixer, on: false }
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, vocalIs(off), listening('1', '2', '3'), ...loud, { ...silent, mixers: { own: off, groups: [] } }])
    await isOpen()
    await hear([vocalIs()])
    await isNotKnown('Play them again')
    await hear(again([...loud, silent]))
    await isOpen()
  })
  test('only silence came in: it says what that can mean, until something sounds', async ({ page, tool }) => {
    const quiet = [heard('1', [], 8, 0), heard('2', [], 24, 0), silent]
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, listening('1', '2', '3'), ...quiet])
    await isNotKnown("Nothing sounded in the bars you played. If your song isn't silent there, Panner isn't hearing it.")
    await hear(again([...loud, silent]))
    await isOpen()
  })
  test('the song plays and no beats come in any more: it says so until they do', async ({ page, tool }) => {
    const at = (from: number) => [...loud, silent].map((message) => ({ ...message, pass: 2, from, to: from + 1 }))
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, listening('1', '2', '3'), ...loud, silent])
    await hear([{ kind: 'playback', playing: true, at: 0 }, ...at(0)])
    await isOpen(' right now')
    await hear([{ kind: 'clock', now: 6400 }])
    await isOpen(' right now')
    await hear([{ kind: 'clock', now: 6600 }])
    await isNotKnown('Panner missed the last few beats. Something new may sound here.')
    await hear(at(3))
    await isOpen(' right now')
  })
  test.describe('a group that is turned off or on while the song is stopped, with a return that hears its track', () => {
    const groupIs = (on: boolean) => ({ kind: 'mixer moved', of: 'g', mixer: { ...mixer, on } })
    /** One bar with the vocal in the group. Its reverb is at the dark spot, and the vocal itself elsewhere. */
    const bar = (isOn: boolean, pass: number) => {
      const inGroup = { own: mixer, groups: [{ id: 'g', mixer: { ...mixer, on: isOn } }] }
      const voice = isOn ? heard('3', [40, 41, 42, 43, 44], 16, -6) : heard('3', [], 16, 0)
      return [
        ...loud, { ...voice, mixers: inGroup }, { ...voice, source: undefined, kind: 'group measured', group: 'g', mixers: { own: inGroup.groups[0]?.mixer, groups: [] } },
        isOn ? { ...sings, source: 'hall' } : { ...silent, source: 'hall' },
      ].map((message) => ({ ...message, pass }))
    }
    const band = (whatElseFeeds: readonly string[], isOn: boolean) => [
      ...set, songOf(1), {
        kind: 'sources', groups: [{ id: 'g', label: 'Band', color: 0 }], list: [
          ...tracks.map((one) => ({ ...vocal, ...one, feeds: whatElseFeeds.includes(one.id) ? ['hall'] : [] })), { ...vocal, groups: ['g'], feeds: ['hall'] }, { ...vocal, id: 'hall', label: 'Hall', kind: 'return' },
        ],
      }, vocalIs(), { kind: 'mixer moved', of: 'hall', mixer }, groupIs(isOn), listening('1', '2', '3', 'hall', 'g'), { kind: 'playback', playing: true, at: 0 }, ...bar(isOn, 1),
    ]
    test('off: its reverb goes with it', async ({ page, tool }) => {
      const { hear, card, isOpen } = await played(page, tool, band([], true))
      await expect(card).toContainText('Hall')
      await hear([groupIs(false)])
      await isOpen(', apart from reverb', 'Play it again.')
      await expect(card).not.toContainText('Hall')
    })
    test('off, and another track plays into that return too: how much is left is not known until it is played again', async ({ page, tool }) => {
      const { hear, card } = await played(page, tool, band(['2'], true))
      await expect(card).toContainText('Hall')
      await hear([groupIs(false)])
      await expect(card).toContainText('Not known')
      await expect(card).toContainText('Something has changed since you played it. Play it again.')
      await expect(card).not.toContainText(/open/i)
    })
    test('on, after the song was played without it: nothing is open until it is played again', async ({ page, tool }) => {
      const { hear, card, isOpen, isNotKnown } = await played(page, tool, band([], false))
      await isOpen()
      await hear([groupIs(true)])
      await isNotKnown('Play them again')
      await hear([{ kind: 'playback', playing: true, at: 0 }, ...bar(true, 2), { kind: 'playback', playing: false, at: 4 }])
      await expect(card).toContainText('Hall')
    })
  })
  test('a track that was edited, until it is played again', async ({ page, tool }) => {
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, listening('1', '2', '3'), ...loud, silent])
    await isOpen()
    await hear([{ kind: 'edited', source: '3', edit: 1, bars: [1] }])
    await isNotKnown('changed since')
    await hear([{ ...silent, pass: 2, edit: 1 }])
    await isOpen()
  })
  test('a track that is being panned is left out, so where it was is not open', async ({ page, tool }) => {
    const { hear, card, isNotKnown } = await played(page, tool, [...three, listening('1', '2', '3'), ...loud, sings])
    await expect(card).toContainText('Vocal')
    await hear([vocalIs({ pan: 30 })])
    await isNotKnown('moving')
    await hear([{ kind: 'clock', now: 6100 }])
    await expect(page.getByText('Dark is open')).toBeVisible()
  })
  test('a track that cannot be shown, if it sounds', async ({ page, tool }) => {
    const { hear, isNotKnown, isOpen } = await played(page, tool, [...three, listOf({ ...vocal, drawable: 'split pan' }), listening('1', '2', '3'), ...loud, sings])
    await isNotKnown('cannot be shown')
    await hear([{ ...silent, pass: 2 }])
    await isOpen()
  })
  /** Where the letters themselves are, and not the box around them. */
  const lettersOf = (page: Page, of: string) => page.locator(of).first().evaluate((one) => {
    const range = document.createRange()
    range.selectNodeContents(one)
    const { left, right, top, bottom } = range.getBoundingClientRect()
    return { left, right, top, bottom, isCut: one.scrollWidth > one.clientWidth || one.scrollHeight > one.clientHeight, window: { width: innerWidth, height: innerHeight } }
  })
  type Box = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }
  const touch = (one: Box, other: Box) => one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom
  /** Nothing covers the line of words or the line of the key, and neither runs out of the window. */
  async function canBeRead(page: Page) {
    for (const line of ['.words', '.note']) {
      const letters = await lettersOf(page, line)
      expect(letters.isCut, line).toBe(false)
      expect(letters.right).toBeLessThanOrEqual(letters.window.width)
      expect(letters.bottom).toBeLessThanOrEqual(letters.window.height)
      for (const other of ['.key', '.small', '.pan', '.card', line === '.words' ? '.note' : '.words']) {
        for (const box of await page.locator(other).evaluateAll((all) => all.map((one) => { const { left, right, top, bottom } = one.getBoundingClientRect(); return { left, right, top, bottom } }))) {
          expect(touch(letters, box), `${line} and ${other}`).toBe(false)
        }
      }
    }
  }
  const inBar = (bar: number, messages: readonly ReturnType<typeof heard>[]) => messages.map((message) => ({ ...message, bar, from: 4 * bar - 4, to: 4 * bar }))

  test('3 of 4 bars heard: it is open in those, and only the fourth makes it open', async ({ page, tool }) => {
    const { hear, isOpen } = await played(page, tool, [...three, songOf(4), listening('1', '2', '3'), ...[1, 2, 3].flatMap((bar) => inBar(bar, [...loud, silent]))])
    await isOpen(' in the 3 bars heard')
    await expect(page.getByRole('status')).toContainText('3 of 4 bars heard')
    await canBeRead(page)
    await hear(inBar(4, [...loud, silent]))
    await isOpen()
    await expect(page.getByRole('status')).toContainText('4 of 4 bars heard')
  })
  test('while the song plays it is open right now, and in a solo it is open in this solo', async ({ page, tool }) => {
    const { hear, isOpen } = await played(page, tool, [...three, listening('1', '2', '3'), ...loud, silent])
    await hear([{ kind: 'playback', playing: true, at: 0 }, ...again([...loud, silent])])
    await expect(page.getByRole('status')).toHaveText('Playing now.')
    await isOpen(' right now')
    await hear([{ kind: 'playback', playing: false, at: 4 }, { kind: 'solo', soloed: ['2'] }])
    await expect(page.getByRole('status')).toHaveText('Solo: Bass. Nothing heard in this solo yet. Press play.')
    await hear([{ ...heard('2', low, 24, 0), soloed: ['2'], pass: 3 }])
    await isOpen(' in this solo', 'Solo: Bass. The rest of the song may sound here.')
    await expect(page.getByRole('status')).toHaveText('Solo: Bass. Stopped: the loudest at each spot. 1 of 1 bar heard.')
    await canBeRead(page)
  })
  test('reverb that is from before a change: open says so, what to do, and the line that warns can be read', async ({ page, tool }) => {
    const hall = { ...vocal, id: '4', label: 'Hall', kind: 'return' }
    const list = { kind: 'sources', groups: [], list: [...tracks.map((one) => ({ ...vocal, ...one })), { ...vocal, feeds: ['4'] }, hall] }
    const { hear, isOpen } = await played(page, tool, [
      ...three, songOf(4), list, { kind: 'mixer moved', of: '4', mixer }, listening('1', '2', '3', '4'), { kind: 'playback', playing: true, at: 0 },
      ...[1, 2, 3].flatMap((bar) => inBar(bar, [...loud, silent, heard('4', [], 16, 0)])),
    ])
    await isOpen(' in the 3 bars heard')
    await hear([vocalIs({ faderDb: -6 }), { kind: 'clock', now: 9000 }])
    await isOpen(' in the 3 bars heard, apart from reverb', 'Play it again.')
    await expect(page.getByRole('status')).toContainText('Reverb is from before your last change. Replay to update.')
    await canBeRead(page)
    for (const spot of await tool.where([{ row: 0, place: 50 }, { row: 1, place: 2 }, { row: 1, place: 98 }])) {
      await page.mouse.move(spot.x, spot.y)
      await expect(page.getByRole('tooltip')).toContainText('Hz')
      await canBeRead(page)
    }
  })
  test('Panner on a track that makes sound: it says which, and what to do', async ({ page, tool }) => {
    const { count, isNotKnown } = await played(page, tool, [...three, { ...listening('1', '2'), sitsOn: '3' }, ...loud])
    await isNotKnown("Panner sits on Vocal, so it can't hear it. Move Panner to an empty track.")
    await expect(count).toHaveText('2 of 3 heard')
  })
})

test.describe('whatever the font in Live is, every text can be read to its end', () => {
  const longName = 'Lead vocal double, left side, second take of the bridge with the long reverb tail '.repeat(3)
  const helps = "Hears 31 of 83 tracks, groups and returns. Add 2 more copies of Panner next to this one. Then stop playback and press Set up. Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track."
  const named = (label: string) => [set[0], songOf(4), { kind: 'sources', list: [label, 'Bass'].map((label, i) => ({ id: `${i + 1}`, label, color: 0, kind: 'track', groups: [], feeds: [], drawable: 'yes' })), groups: [] }, ...set.slice(3)]
  for (const { what, messages } of [
    { what: 'what helps, while nothing was heard', messages: [...set, listening('1'), { kind: 'help', words: helps }] },
    { what: 'what helps, after something was heard', messages: [...set, songOf(64), listening('1'), { kind: 'help', words: helps.replace('one. Then stop playback and', 'one, then') }, heard('1', high, 8, 0), { kind: 'playback', playing: false, at: 4 }] },
    { what: 'a picture in a solo, with everything there is to say', messages: [...set, songOf(4), listening('1', '2'), { kind: 'playback', playing: true, at: 0 }, heard('1', high, 8, -20), heard('2', low, 24, 0), { kind: 'playback', playing: false, at: 4 }, { kind: 'solo', soloed: [], isElsewhere: true }] },
    { what: 'a long name of a track that is moved', messages: [...named('Lead vocal double, left side, second take of the bridge'), listening('1', '2'), { kind: 'playback', playing: true, at: 0 }, heard('1', high, 8, 0), heard('2', low, 24, 0), { kind: 'playback', playing: false, at: 4 }, { kind: 'mixer moved', of: '1', mixer: { ...mixer, pan: 10 } }, { kind: 'mixer moved', of: '1', mixer: { ...mixer, pan: 12 } }] },
    { what: 'a track with a very long name', messages: [...named(longName), listening('1', '2'), { kind: 'selected', source: '1' }, { kind: 'playback', playing: true, at: 0 }, heard('1', high, 8, 0), heard('2', low, 24, 0), { kind: 'playback', playing: false, at: 4 }] },
  ]) {
    test(what, async ({ page }) => {
      const { hear } = await inMax(page)
      await page.addStyleTag({ content: 'div, span, b { letter-spacing: 1.5px }' })
      await hear(messages)
      await expect(page.getByRole('status')).not.toHaveText(/Waiting for Live|finding out/)
      const spot = await page.evaluate(() => window.whereIs?.(25, 30) ?? { x: 0, y: 0 })
      await page.mouse.move(spot.x, spot.y)
      await page.waitForTimeout(500)
      await page.screenshot({ path: `reports/${what.replaceAll(' ', '-')}.png` })
      const all = page.locator('.at:visible, .sound span:visible')
      const wrong = await all.evaluateAll((ones) => ones.filter((one) => one.textContent !== '').flatMap((one) => {
        const { left, right, top, bottom } = one.getBoundingClientRect()
        const isCut = one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline' && !one.matches('.tag, .sound span')
        return left < 0 || top < 0 || right > innerWidth || bottom > innerHeight || isCut ? [one.textContent] : []
      }))
      expect(wrong).toEqual([])
      const [words, note, axis] = [await page.getByRole('status').boundingBox(), await page.getByText('Bright is loud.').boundingBox(), await page.getByText('50L').boundingBox()]
      expect((words?.y ?? NaN) + (words?.height ?? NaN), 'the line ends above the color key').toBeLessThanOrEqual(note?.y ?? NaN)
      if (!what.startsWith('what helps')) expect((axis?.y ?? NaN) + (axis?.height ?? NaN), 'the line begins below the pan').toBeLessThanOrEqual((words?.y ?? NaN) + 1)
    })
  }
})
