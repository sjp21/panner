import { expect, test } from 'vitest'
import { listFor, wordingFor } from '../src/live/without-max'
import { addList, drawing } from '../tools/device/patch.mjs'
import { sendOf } from './following'
import { many, openSet } from './listening-set'
import { pretendLive } from './pretend-live'

// How wide Arial is, in thousandths of its size, from the space to the tilde. Anything else counts as 1000.
// In a picture of try 11 in Live, two lines of 433 and 276 points by these numbers were 430 and 273 wide.
const arial = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const widthOf = (text: string, size: number) => [...text].reduce((sum, letter) => sum + (arial[letter.charCodeAt(0) - 32] ?? 1000), 0) * size / 1000
function linesOf(text: string, width: number, size: number): number {
  let [lines, line] = [1, '']
  for (const word of text.split(' ')) {
    const longer = line === '' ? word : `${line} ${word}`
    if (widthOf(longer, size) > width) lines++
    line = widthOf(longer, size) > width ? word : longer
  }
  return lines
}
type Box = { readonly maxclass?: string; readonly text?: string; readonly fontsize?: number; readonly presentation_rect?: readonly number[]; readonly patcher?: { readonly boxes: readonly { readonly box: Box }[] } }
/** The texts of a window, from top to bottom. Max keeps 5 points at each side. */
const textsIn = (boxes: readonly { readonly box: Box }[]) => boxes.map(({ box }) => box).filter(({ maxclass }) => maxclass === 'comment').map(({ presentation_rect: [, top = 0, width = 0, height = 0] = [], fontsize = 12 }) => ({ top, bottom: top + height, width: width - 10, size: fontsize }))
const patch = drawing()
addList(patch, 'js')
const boxes: readonly { readonly box: Box }[] = patch.boxes
const onDevice = textsIn(boxes)
const inWindow = textsIn(boxes.flatMap(({ box }) => box.patcher?.boxes ?? []))
const high = (lines: number, size: number) => 4 + lines * size * 1.1

const longest = [
  "Hears 131 of 200 tracks, groups and returns. Add 10 more copies of Panner next to this one. Then stop playback and press Set up. Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track.",
  `Hears 131 of 200 tracks, groups and returns. ${wordingFor('by itself').addCopies(10, true)} Panner sits on a track with sound, so it can't hear that one. Move Panner to an empty track.`,
  "Hears all 200 tracks, groups and returns. Heard 1234 full bars so far, repeats included, some only in halves of a bar to keep up, 1234 pieces left out to keep up, 123 sounds read too late, 123 left out because Live was busy. A track that Panner can't hear is soloed. Until you turn that off, nothing you play counts.",
  "Panner cannot hear a set at 192000 Hz. Set it to 44100 or 48000 in Live's Audio settings.",
]
test.each([['on the device', onDevice, 0], ['in the list', inWindow, 3]] as const)('the line that says what is heard has room for its longest wording, %s', (_, texts, row) => {
  const [text, next] = texts.slice(row, row + 2)
  if (!text || !next) throw new Error('no such line')
  for (const words of longest) expect(high(linesOf(words, text.width, text.size), text.size), words).toBeLessThanOrEqual(Math.min(text.bottom, next.top) - text.top)
})
test('what each copy says in its first line fits, from the start on', () => {
  const [line] = onDevice
  if (!line) throw new Error('no line')
  const { live, tools } = openSet(many(40), { copies: 2, startsAfter: 0, readingTakes: 5 })
  const said = new Set<string>()
  for (let i = 0; i < 200; i++) {
    for (const tool of tools) said.add(tool.screen()[0] ?? '')
    live.wait(50)
  }
  expect([...said]).toEqual(expect.arrayContaining([expect.stringMatching(/^Another copy/), expect.stringMatching(/^Looking at/), expect.stringMatching(/^40 tracks/)]))
  for (const text of said) expect(linesOf(text, line.width, line.size), text).toBe(1)
})
test('no line lies on top of the next, and all are above the small buttons on the device, which is 169 points high', () => {
  for (const [texts, height] of [[onDevice, 145], [inWindow, 620]] as const) {
    expect(texts.length).toBe(texts === onDevice ? 2 : 26)
    texts.forEach(({ bottom }, i) => { expect(bottom).toBeLessThanOrEqual(texts[i + 1]?.top ?? height) })
  }
})
test.each([['plain', 'Lead vocal double, left side, second take of the bridge '.repeat(5)], ['wide', 'W'.repeat(200)], ['not Latin', '声'.repeat(200)]])('a %s name that is very long stays in its line', (_, name) => {
  const live = pretendLive()
  const track = live.addTrack({ name })
  const band = live.makeGroup(`1 ${name}`, [track])
  live.addReturn(`2 ${name}`)
  live.turn(sendOf(track, 0), 1)
  const list = listFor(live.door)
  live.select(track)
  live.wait(5000)
  live.turn(track.pan, -0.5)
  live.setSolo(track, true)
  live.turn(band.fader, 0.3)
  live.wait(2000)
  const screen = list.screen()
  const [changes, window] = [screen.slice(9), inWindow[0]]
  if (!window) throw new Error('no lines')
  expect(changes.length).toBeGreaterThan(2)
  expect(changes[0]).toMatch(/\.\.\.$/)
  for (const line of changes) expect(linesOf(line, window.width, window.size), line).toBe(1)
  screen.forEach((line, row) => { if (row !== 3) expect(widthOf(line, window.size), line).toBeLessThanOrEqual(window.width) })
  expect(list.report().join('\n')).not.toMatch(/\.\.\./)
})
