// Plays two clips through the built device in a pretend Live, and compares what the real page draws with the right answers:
// place, level, color and how late. It passes only if it judged both clips to the end and every line is right.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { browsers } from './browser/old-browsers.mjs'
import { unpack } from './over-time/answers.mjs'
import { fieldsOf, listOf, numberIn, textIn } from './over-time/given.mjs'
import { answersFrom, judgeFrame, verdictOn } from './over-time/judge.mjs'
import { playInto } from './over-time/play.mjs'
import { readerFor } from './over-time/reader.mjs'

const right = new URL('over-time/right/', import.meta.url).pathname
/** jump: a dry sound at 34L, a second of silence, the same at 34R. It was drawn wide in the real Live. */
const clips = [{ name: 'short', seconds: 12 }, { name: 'jump', seconds: 6 }]
const perSecond = 10
/** Before this the page has had nothing to draw yet. */
const from = 1.1

// An old device could pass for the new one.
rmSync('reports/device', { recursive: true, force: true })
execFileSync('node', ['tools/device.mjs'])

const view = readFileSync('src/view/land.ts', 'utf8')
const fray = Number(/^const frayInPan = ([\d.]+)$/m.exec(view)?.[1])
if (!(fray >= 0)) throw new Error('src/view/land.ts no longer says how ragged the sides are (frayInPan), and the picture cannot be read without it.')

const program = browsers().at(-1)?.program
if (program === undefined) throw new Error('There is no browser.')
const browser = await chromium.launch({ executablePath: program })

/** Plays one clip and gives what the judge says about it. @param {{ readonly name: string, readonly seconds: number }} clip */
async function look({ name, seconds }) {
  const page = await browser.newPage({ viewport: { width: 1040, height: 640 }, deviceScaleFactor: 1 })
  let last = -1
  const { frames, problems } = await playInto(page, { name, beats: 2 * seconds, times: 2, watchedFrom: 0 }, {
    frameAt: (beat) => {
      if (beat - last < 2 / perSecond - 1e-6) return false
      last = beat
      return true
    },
  })
  await page.close()
  if (problems.length > 0) throw new Error(problems.join('\n'))

  const unpacked = `reports/over-time/${name}`
  unpack(`${right}${name}.answers.gz`, unpacked)
  const { tracks } = fieldsOf(JSON.parse(readFileSync(`${right}${name}.json`, 'utf8')))
  const tones = listOf(tracks).flatMap((track) => listOf(fieldsOf(track)['tones'])).map(fieldsOf)
  const changes = tones.flatMap((tone) => [numberIn(tone, 'start'), numberIn(tone, 'end')])
  const answers = answersFrom(unpacked, [...new Set(changes)].sort((a, b) => a - b))
  const reader = readerFor(1040, 640, { fray })
  const judged = frames.filter(({ beat, width }) => width > 0 && beat / 2 >= from).map(({ beat, pixels, where }) => judgeFrame(
    reader,
    { data: Buffer.from(pixels, 'base64'), width: reader.W, height: reader.H, channels: 4, from: 'canvas' },
    beat / 2, answers, Float32Array.from(where),
  ))
  const expected = Math.floor((seconds - from) * perSecond) - 1
  if (judged.length < expected) throw new Error(`Only ${judged.length} of ${expected} frames of "${name}" could be judged.`)
  const { lines } = verdictOn(judged, answers)
  if (lines.length < 14) throw new Error(`The judge looked at ${lines.length} things in "${name}" instead of 14.`)
  return { name, frames: judged.length, lines }
}
const looked = await Promise.all(clips.map(look))
await browser.close()

// Faults that the user knows of and allows for now. Each may not get worse, and has to leave the list once it is gone.
const known = listOf(JSON.parse(readFileSync(new URL('over-time/known-faults.json', import.meta.url), 'utf8'))).map(fieldsOf)
  .map((fault) => ({ clip: textIn(fault, 'clip'), line: textIn(fault, 'line'), allowed: numberIn(fault, 'allowed') }))
const atLeast = new Set(['worst frame, right color', 'right color'])
const wrong = known.filter(({ clip, line }) => !looked.some((one) => one.name === clip && one.lines.some(({ name, isPassed }) => name === line && isPassed === false)))
  .map(({ clip, line }) => `"${line}" of "${clip}" is right now. Take it off tools/over-time/known-faults.json.`)
for (const { name: clip, lines } of looked) {
  console.log(`\n"${clip}"`)
  for (const { name, value, limit, isPassed } of lines) {
    const fault = known.find((one) => one.clip === clip && one.line === name)
    const size = parseFloat(value)
    const isAllowed = fault !== undefined && isPassed === false && (atLeast.has(name) ? size >= fault.allowed : size <= fault.allowed)
    const says = isPassed === true ? 'right' : isAllowed ? 'KNOWN' : 'WRONG'
    console.log(`${says}  ${name}: ${value} (limit ${limit}${isAllowed ? `, allowed for now ${fault.allowed}` : ''})`)
    if (says === 'WRONG') wrong.push(`"${clip}", ${name}: ${value}, limit ${limit}.`)
  }
}
if (wrong.length > 0) {
  console.log(`\nThe picture is wrong:\n${wrong.join('\n')}`)
  process.exitCode = 1
} else {
  console.log(`\nThe picture was right in ${looked.reduce((sum, { frames }) => sum + frames, 0)} frames, apart from ${known.length} known faults.`)
}
