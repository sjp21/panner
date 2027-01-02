// Uses the page like a person at a mouse, with the messages of a made-up song in place of Live.
import { expect, test as base, type Page } from '@playwright/test'
import { inlet } from './contract'

type Where = { readonly place: number; readonly row: number }

const heard = (messages: readonly unknown[]) => messages.map((message) => JSON.stringify(message))

/** How light a color looks, from 0 to 1 (the L of OKLab), averaged over 3 by 3 pixels around each point. */
async function lightness(reader: Page, png: Buffer, points: readonly { x: number; y: number }[]): Promise<readonly number[]> {
  return reader.evaluate(async ({ url, points }) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height })
    const pen = canvas.getContext('2d')
    if (!pen) throw new Error('No canvas')
    pen.drawImage(image, 0, 0)
    const even = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    return points.map(({ x, y }) => {
      if (x < 1 || y < 1 || x > image.width - 2 || y > image.height - 2) throw new Error(`A spot is outside the window: ${x}, ${y}`)
      const { data } = pen.getImageData(Math.round(x) - 1, Math.round(y) - 1, 3, 3)
      let sum = 0
      for (let i = 0; i < data.length; i += 4) {
        const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]].map((value) => even((value ?? 0) / 255))
        sum += 0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
          + 0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
          - 0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
      }
      return sum / 9
    })
  }, { url: `data:image/png;base64,${png.toString('base64')}`, points })
}

class Tool {
  constructor(readonly page: Page, private readonly reader: Page) {}

  /** Live says these things, one after another. */
  async hear(messages: readonly unknown[]) {
    await this.page.evaluate(({ inlet, texts }) => { for (const text of texts) window.dispatchEvent(new CustomEvent(`max ${inlet}`, { detail: text })) }, { inlet, texts: heard(messages) })
    // A page may wait for its next frame before it draws.
    await this.page.clock.runFor(100)
  }

  /** Where these spots are in the window. */
  where(spots: readonly Where[]) {
    return this.page.evaluate((spots) => spots.map(({ place, row }) => {
      if (!window.whereIs) throw new Error('The page has to say where a spot is: see browser/contract.ts')
      return window.whereIs(place, row)
    }), spots)
  }

  private async moveTo(place: number, row: number) {
    const [at] = await this.where([{ place, row }])
    if (!at) throw new Error('No such spot')
    await this.page.mouse.move(at.x, at.y)
    await this.page.clock.runFor(100)
    return at
  }

  /** Points at a spot. Gives what the card says there: all of it, and the first level in it. */
  async point(place: number, row: number) {
    await this.moveTo(place, row)
    const card = this.page.getByRole('tooltip')
    const says = (await card.isVisible()) ? await card.innerText() : ''
    const level = /([-−]?\d+(?:\.\d+)?)\s*dB/.exec(says)?.[1]
    return { says, level: level === undefined ? 'no level' as const : Number(level.replace('−', '-')) }
  }

  async click(place: number, row: number) {
    const { x, y } = await this.moveTo(place, row)
    await this.page.mouse.click(x, y)
    await this.page.clock.runFor(100)
  }

  /** The finished picture. Movement that runs by itself is at its end, so that it is the same every time. */
  picture(path?: string) {
    return this.page.screenshot({ animations: 'disabled', ...(path === undefined ? {} : { path }) })
  }

  /** How light the finished picture is at these spots. */
  async light(spots: readonly Where[]) {
    // Out of the way, so that nothing about the pointer covers a spot.
    await this.page.mouse.move(0, 0)
    await this.page.clock.runFor(100)
    return lightness(this.reader, await this.picture(), await this.where(spots))
  }

  async choose(section: string | RegExp) {
    await this.page.getByText(section).click()
    await this.page.clock.runFor(100)
    await expect(this.page.getByRole('radio', { name: section })).toBeChecked()
  }
}

/** A song that nobody has saved is not to be found on the computer afterwards. */
async function savesNothing(page: Page) {
  const saved = await page.evaluate(async () => [
    ...Object.keys(localStorage), ...Object.keys(sessionStorage), document.cookie, window.name, location.search, location.hash,
    ...(await indexedDB.databases()).map(({ name = 'a database' }) => name),
  ].filter((name) => name !== ''))
  // Not an expect: with one here, a test that checks nothing would count as one that does.
  if (saved.length > 0) throw new Error(`The page may only draw, but it saved something: ${saved.join(', ')}`)
}

export { expect, type Page }
export const test = base.extend<{ tool: Tool }>({
  // Also for a test that does not ask for it, because this is what keeps a page from failing unseen.
  tool: [async ({ page, browser }, use, info) => {
    const { project } = info
    // Without this, a test in the wrong browser would look like one in the right one.
    if (`Chrome ${browser.version().split('.')[0]}` !== project.name) throw new Error(`This is Chrome ${browser.version()}, not ${project.name}`)
    const wrong: string[] = []
    page.on('pageerror', (error) => wrong.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') wrong.push(message.text()) })
    page.on('request', (request) => { if (!/^(?:data|blob):|\/(?:index|real)\.html$/.test(request.url())) wrong.push(`The page is one file, but asks for something else: ${request.url()}`) })
    await page.addInitScript(() => {
      window.max = {
        outlet: () => undefined,
        bindInlet: (name, listen) => {
          window.addEventListener(`max ${name}`, (event) => { if (event instanceof CustomEvent) listen(String(event.detail)) })
        },
      }
    })
    // Time only passes when a test says so.
    await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
    await page.goto('index.html')
    await page.clock.pauseAt(new Date('2026-01-01T12:00:10Z'))
    // The picture is read somewhere else, so that nothing about the page can change what is read.
    const elsewhere = await browser.newContext()
    const tool = new Tool(page, await elsewhere.newPage())
    await use(tool)
    await tool.picture(info.outputPath('page.png'))
    await elsewhere.close()
    if (wrong.length > 0) throw new Error(`The page reported errors:\n${[...new Set(wrong)].join('\n')}`)
    await savesNothing(page)
  }, { auto: true }],
})
