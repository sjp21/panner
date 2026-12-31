// A page that is only here so that the browser tests have something to test. The first real page replaces it.
// It has no look worth keeping: delete it then, and do not copy from it.
import { inDb, inLufs, place, places, row, rows } from '../../src/core/make'
import { choose, look, receive, start } from '../../src/core/model'
import { parse } from '../../src/core/parse'
import { answerFor } from '../../src/core/spot'
import type { Choice, Picture, Spot } from '../../src/core/types'
import { inlet } from '../contract'

const size = { width: 1040, height: 640 }
const x = (p: number) => 20 + p * 10
const y = (r: number) => 620 - r * 10
const nameOf = (p: number) => (p === 50 ? 'C' : p < 50 ? `${50 - p}L` : `${p - 50}R`)
const levelOf = (spot: Spot) => answerFor(spot, { heard: (level) => `${inDb(level).toFixed(1)} dB`, silent: 'silent', 'nothing heard yet': 'nothing heard yet' })

const gray = (light: number) => `rgb(${Array(3).fill(Math.round(255 * light)).join()})`

const canvas = Object.assign(document.createElement('canvas'), size)
const pen = canvas.getContext('2d')
const sections = document.createElement('fieldset')
const lines = document.createElement('p')
lines.setAttribute('role', 'status')
const card = document.createElement('div')
card.setAttribute('role', 'tooltip')
const details = document.createElement('section')
details.setAttribute('aria-label', 'Details')
document.body.append(sections, canvas, lines, card, details)

let model = start()
let shown: Picture = look(model)

function option({ label, section }: Choice) {
  const button = Object.assign(document.createElement('input'), { type: 'radio', name: 'section', checked: shown.choices.chosen.section.kind === section.kind })
  button.addEventListener('change', () => { model = choose(model, section); draw() })
  const text = document.createElement('label')
  text.append(button, label)
  return text
}

function draw() {
  shown = look(model)
  sections.replaceChildren(option(shown.choices.wholeSong), option(shown.choices.loop))
  const nothing = shown.oldest === 'nothing heard yet'
  lines.textContent = [
    !nothing ? '' : shown.soloed.length > 0 ? 'Nothing heard in this solo yet.' : 'Nothing heard yet.',
    shown.reverbBehind ? 'Reverb is from before your last change. Replay to update.' : '',
  ].join(' ')
  if (!pen) return
  pen.fillStyle = nothing ? '#334' : '#000'
  pen.fillRect(0, 0, size.width, size.height)
  for (const r of rows) {
    for (const p of places) {
      pen.fillStyle = answerFor(shown.at(p, r), { heard: (level) => gray(Math.max(0.15, 1 + inDb(level) / 60)), silent: '#000', 'nothing heard yet': '#334' })
      pen.fillRect(x(p) - 4, y(r) - 4, 9, 9)
    }
  }
}

function spotUnder(event: MouseEvent) {
  const [p, r] = [Math.round((event.offsetX - 20) / 10), Math.round((620 - event.offsetY) / 10)]
  return p >= 0 && p <= 100 && r >= 0 && r <= 59 ? { p: place(p), r: row(r), name: nameOf(p) } : undefined
}
canvas.addEventListener('mousemove', (event) => {
  const spot = spotUnder(event)
  card.textContent = spot ? `${spot.name}: ${levelOf(shown.at(spot.p, spot.r))}` : ''
})
canvas.addEventListener('click', (event) => {
  const spot = spotUnder(event)
  if (!spot) return
  const { spot: there, loudest } = shown.details(spot.p, spot.r)
  const names = loudest === 'nothing heard yet' ? [] : loudest.map(({ source, level }) => `${shown.label(source)} ${inDb(level).toFixed(1)} dB`)
  const { selected } = shown
  const track = selected === 'none' ? 'nothing selected' : shown.track(selected)
  const about = selected === 'none' || track === 'nothing selected' ? [] : track === 'not heard' ? [`${shown.label(selected)}: not heard`] : [
    `${shown.label(selected)}: ${track.spread === 'silent' ? 'silent' : `${nameOf(track.spread.from)} to ${nameOf(track.spread.to)}`}`,
    track.loudness === 'silent' ? 'silent' : `${inLufs(track.loudness).toFixed(1)} LUFS`,
  ]
  details.replaceChildren(...[levelOf(there), ...names, ...about].map((text) => Object.assign(document.createElement('p'), { textContent: text })))
})

window.whereIs = (p, r) => {
  const { left, top } = canvas.getBoundingClientRect()
  return { x: left + x(p), y: top + y(r) }
}
window.max?.bindInlet(inlet, (text) => {
  const message = parse(JSON.parse(text))
  if ('refused' in message) throw new Error(message.refused)
  model = receive(model, message)
  draw()
})
draw()
