import { placesOn, ringsAround, rowOfHz, type Point } from './around'
import { drawnDarkBelow, places } from '../core'
import { lowest, paint } from './color'
import { between } from './numbers'
import type { Card } from './card'
import type { Scene } from './scene'

export const left = 148
export const top = 26
const right = 72
const axis = 40
/** Two lines of words, and under them the color key. A third line goes over the pan. */
const [wordsHigh, keyHigh] = [40, 34]
const foot = wordsHigh + keyHigh
const keyWide = 436
export const sizeOf = (width: number, height: number) => ({ width: Math.max(300, width - left - right), height: Math.max(200, height - top - axis - foot) })

const lines = [60, 150, 500, 2000, 5000, 10_000]
const ends = [20, ...lines, 20_000]
const bands = ['Sub', 'Bass', 'Low mids', 'Mids', 'Presence', 'Highs', 'Air']
const pans = [-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50]
const nameOfPan = (pan: number) => (pan === 0 ? 'C' : `${Math.abs(pan)}${pan < 0 ? 'L' : 'R'}`)
const nameOfHz = (hz: number) => (hz < 1000 ? `${hz} Hz` : `${hz / 1000} kHz`)

const style = `
html, body { margin: 0; height: 100%; overflow: hidden; background: #03030b; color: #a3b0bc; font: 400 14px/18px "Mona Sans", system-ui, sans-serif; -webkit-font-smoothing: antialiased }
canvas, svg, .at { position: absolute }
svg { left: 0; top: 0; overflow: visible; fill: none; stroke-linejoin: round; stroke-linecap: round }
.at { white-space: nowrap }
.hz { font-size: 13px; color: #8c9aa7; transform: translateY(-50%) }
.pan { color: #8c9aa7; transform: translateX(-50%) }
.band { left: 24px; font-size: 15px; color: #c3ccd4; transform: translateY(-50%) }
.tag { background: #ffab5e; color: #1b0d03; font-weight: 650; line-height: 22px; padding: 0 8px; max-width: calc(100% - ${left + right}px); box-sizing: border-box; overflow: hidden; text-overflow: ellipsis }
.words { left: ${left}px; right: ${right}px; background: #03030b; color: #f4f2dc; font-size: 15px; white-space: normal; transform: translateY(-100%) }
.note { color: #8c9aa7; font-size: 13px; line-height: 15px; white-space: normal }
.small { color: #8c9aa7; font-size: 12px }
.small.middle { transform: translateX(-50%) }
.small.end { transform: translateX(-100%) }
.card { background: rgba(3,3,11,.94); border: 1px solid #2b3440; border-radius: 4px; padding: 8px 12px; min-width: 190px; pointer-events: none; color: #c3ccd4; font-size: 13px }
.card b { display: block; color: #f4f2dc; font-size: 16px; line-height: 22px }
.card .sound { display: flex; justify-content: space-between; gap: 24px; color: #f4f2dc }
.card .sound span:first-child { max-width: 260px; overflow: hidden; text-overflow: ellipsis }
.card .reverb { color: #a3b0bc }
.waiting { left: ${left}px; right: ${right}px; top: 250px; white-space: normal; background: #03030b }
.count { left: ${left}px; top: 6px; background: #f4f2dc; color: #03030b; font-size: 26px; font-weight: 700; line-height: 32px; padding: 0 12px }
.card .why { color: #a3b0bc; max-width: 230px; white-space: normal }
.hidden { display: none }
.unplaced > :not(.words):not(.waiting) { visibility: hidden }`

const path = (points: readonly Point[], end = '') => points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + end

function add(kind: string, text = ''): HTMLElement {
  const one = document.createElement('div')
  one.className = `at ${kind}`
  one.textContent = text
  document.body.append(one)
  return one
}
function place(one: HTMLElement, x: number, y: number): void {
  one.style.left = `${x}px`
  one.style.top = `${y}px`
}

const keyHeight = 13
/** One color from silence to the loudest, the way the land is painted. */
function addKey(wide: number, reverb: number, width: number): HTMLElement {
  const color = new Float32Array(3)
  const steps = Array.from({ length: 63 }, (_, i) => {
    paint({ level: lowest + i, wide, reverb, light: 0 }, color)
    return `rgb(${Array.from(color, Math.round).join(',')})`
  })
  const key = add('key')
  key.style.cssText = `width: ${width}px; height: ${keyHeight}px; background: linear-gradient(to right, ${steps.join(', ')})`
  return key
}

/** Everything in the window. Gives back what puts a picture on it. */
export function frame() {
  const look = document.createElement('style')
  look.textContent = style
  const canvas = document.createElement('canvas')
  const drawing = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  document.body.append(look, canvas, drawing)
  // Until there is a land, nobody knows where its names and numbers go.
  document.body.classList.add('unplaced')
  const stroke = (color: string, width: number) => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.setAttribute('stroke', color)
    line.setAttribute('stroke-width', String(width))
    drawing.append(line)
    return line
  }
  const [underLines, acrossLand, ticks, underOutline, outline] = [stroke('rgba(3,3,11,.45)', 3), stroke('rgba(244,242,220,.5)', 1), stroke('#5d6b78', 1), stroke('rgba(3,6,16,.6)', 4.5), stroke('#ffab5e', 2)]
  const values = ends.map((hz) => ({ row: rowOfHz(hz), sides: [add('hz', nameOfHz(hz)), add('hz', nameOfHz(hz))] as const }))
  const names = bands.map((name, i) => ({ row: (rowOfHz(ends[i] ?? 20) + rowOfHz(ends[i + 1] ?? 20_000)) / 2, name: add('band', name) }))
  const marks = pans.map((pan) => ({ pan, name: add('pan', nameOfPan(pan)) }))
  const tag = add('tag')
  const words = add('words', 'Waiting for Live.')
  words.setAttribute('role', 'status')
  const note = add('note')
  const darkEnd = add('small end')
  const count = add('count hidden')
  const keys = [{ from: 0, width: 220, wide: 0, reverb: 0 }, { from: 244, width: 84, wide: 1, reverb: 0 }, { from: 352, width: 84, wide: 1, reverb: 1 }].map(({ from, width, wide, reverb }) => ({ from, key: addKey(wide, reverb, width) }))
  const under = [{ from: 44, name: darkEnd }, { from: 244, name: add('small', 'Wide sound') }, { from: 352, name: add('small', 'Reverb') }]
  const levels = [drawnDarkBelow, -30, -15].map((level) => ({ from: 220 * (1 - level / lowest), name: add('small middle', `\u2212${-level}`) })).concat([{ from: 205, name: add('small middle', '0 dB') }])
  const placeFoot = ({ width, height }: ReturnType<typeof sizeOf>) => {
    const [x, y] = [left + width - keyWide, top + height + axis + wordsHigh]
    place(note, left, y)
    words.style.top = `${y - 3}px`
    note.style.width = `${width - keyWide - 50}px`
    for (const { from, key } of keys) place(key, x + from, y)
    for (const { from, name } of under.concat(levels)) place(name, x + from, y + keyHeight + 1)
  }
  placeFoot(sizeOf(innerWidth, innerHeight))

  function showOutline({ where, flat, inside, name }: Scene, width: number, height: number): void {
    const { at } = placesOn(where, flat)
    const inSight = ({ x, y }: Point) => ({ x: left + between(x, 1.5, width - 1.5), y: top + between(y, 1.5, height - 1.5) })
    const rings = ringsAround(inside).map((ring) => ring.map(([row, pan]) => inSight(at(row, pan))))
    const d = rings.map((ring) => path(ring, 'Z')).join('')
    underOutline.setAttribute('d', d)
    outline.setAttribute('d', d)
    tag.textContent = name
    tag.classList.toggle('hidden', name === '')
    const highest = rings.flat().reduce<Point>((high, point) => (point.y < high.y ? point : high), { x: left + width, y: Infinity })
    const half = tag.offsetWidth / 2
    place(tag, between(highest.x, left + half, left + width - half) - half, (highest.y === Infinity ? top : highest.y) - 25)
  }

  const waiting = add('waiting hidden')
  const wait = (why: string): void => {
    waiting.textContent = why
    waiting.classList.toggle('hidden', why === '')
  }
  const show = (scene: Scene): void => {
    const { width, height } = sizeOf(innerWidth, innerHeight)
    const { pixels, where, ends, flat } = scene
    document.body.classList.remove('unplaced')
    const { at, flatHeight, endHeights } = placesOn(where, flat)
    const floorAt = (row: number) => top + flatHeight(row)
    const bottom = top + height
    canvas.width = pixels.width
    canvas.height = pixels.height
    canvas.getContext('2d')?.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0)
    canvas.style.cssText = `left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px`
    canvas.classList.toggle('hidden', !scene.isHeard)
    const grid = [...lines, 20_000].map(rowOfHz).map((row) => {
      const [first, last] = endHeights(ends, row)
      const onLand = [{ x: 0, y: first }, ...places.map((place) => at(row, place)), { x: width, y: last }]
      return path([{ x: left - 6, y: floorAt(row) }, ...onLand.map(({ x, y }) => ({ x: left + x, y: top + y })), { x: left + width + 6, y: floorAt(row) }])
    }).join('')
    underLines.setAttribute('d', grid)
    acrossLand.setAttribute('d', grid)
    for (const { row, sides: [first, last] } of values) {
      const y = floorAt(row)
      place(first, left - 10 - first.offsetWidth, y)
      place(last, left + width + 10, y)
    }
    for (const { row, name } of names) name.style.top = `${floorAt(row)}px`
    const acrossAt = (pan: number) => left + at(0, pan + 50).x
    for (const { pan, name } of marks) place(name, acrossAt(pan), bottom + 18)
    ticks.setAttribute('d', path([{ x: acrossAt(-50), y: bottom + 3 }, { x: acrossAt(50), y: bottom + 3 }]) + Array.from({ length: 21 }, (_, i) => i * 5 - 50).map((pan) => path([{ x: acrossAt(pan), y: bottom + 5 }, { x: acrossAt(pan), y: bottom + (pan % 10 === 0 ? 12 : 8) }])).join(''))
    words.textContent = scene.words
    note.textContent = scene.key.line
    darkEnd.textContent = scene.key.end
    count.textContent = scene.count
    count.classList.toggle('hidden', scene.count === '')
    placeFoot({ width, height })
    showOutline(scene, width, height)
  }
  const card = add('card hidden')
  card.setAttribute('role', 'tooltip')
  let pointer: Point = { x: 0, y: 0 }
  const showCard = (now: Card | undefined): void => {
    card.classList.toggle('hidden', now === undefined)
    if (!now) return
    const lineOf = (kind: string, ...texts: readonly string[]) => {
      const line = document.createElement(kind === 'where' ? 'b' : 'div')
      line.className = kind
      line.append(...texts.map((text) => Object.assign(document.createElement('span'), { textContent: text })))
      return line
    }
    const hz = 20 * 2 ** ((now.row + 0.5) / 6)
    const shownHz = hz < 1000 ? `${Number(hz.toPrecision(2))} Hz` : `${Number((hz / 1000).toPrecision(2))} kHz`
    card.replaceChildren(
      lineOf('where', `${nameOfPan(now.place - 50)} \u00a0${shownHz}`),
      ...now.sounds.map(({ name, isReturn, level }) => lineOf(isReturn ? 'sound reverb' : 'sound', name, level)),
      lineOf('all', now.words),
      ...(now.why === '' ? [] : [lineOf('why', now.why)]),
    )
    place(card, pointer.x + 18 + card.offsetWidth > innerWidth ? pointer.x - 18 - card.offsetWidth : pointer.x + 18, Math.min(pointer.y + 14, innerHeight - foot - card.offsetHeight - 6))
  }
  /** The spot under the pointer: the one that is drawn nearest to it. */
  const pointAt = ({ where }: Scene, x: number, y: number): { readonly place: number; readonly row: number } | undefined => {
    pointer = { x, y }
    const { width, height } = sizeOf(innerWidth, innerHeight)
    if (x < left || x > left + width || y < top || y > top + height) return undefined
    let nearest = 0
    let least = Infinity
    for (let i = 0; i < where.length / 2; i++) {
      const far = Math.hypot((where[i * 2] ?? NaN) + left - x, (where[i * 2 + 1] ?? NaN) + top - y)
      if (far < least) [nearest, least] = [i, far]
    }
    return { place: nearest % places.length, row: Math.floor(nearest / places.length) }
  }
  return { show, wait, showCard, pointAt }
}
