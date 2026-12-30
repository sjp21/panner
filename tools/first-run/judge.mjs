import { beatsOfSong, energyOf, tones } from './known.mjs'

/** @typedef {{ from: number, to: number, sound: Map<string, number> }} Stretch */

const decibels = (/** @type {number} */ one, /** @type {number} */ other) => 10 * Math.log10(one / other)
const middle = (/** @type {readonly number[]} */ list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? NaN

/** @param {string} report @returns {Map<number, Stretch[]>} */
function readReport(report) {
  /** @type {Map<number, Stretch[]>} */
  const byInput = new Map()
  /** @type {Stretch | undefined} */
  let open
  for (const line of report.split(/\r?\n/)) {
    const [kind, first = '', from = '', to = ''] = line.split(' ')
    if (kind === 'HEARD') {
      open = { from: Number(from), to: Number(to), sound: new Map() }
      byInput.set(Number(first), [...byInput.get(Number(first)) ?? [], open])
    }
    if (kind !== 'ROW') continue
    for (const spot of line.split(' ').slice(2)) {
      const [position, level] = spot.split(':')
      open?.sound.set(`${first} ${position}`, 10 ** (Number(level) / 1000))
    }
  }
  return byInput
}
/** @param {Stretch | undefined} stretch @param {{ row: number, position: number }} tone @param {boolean} [atAnyPosition] */
const nearTone = (stretch, { row, position }, atAnyPosition = false) => [...stretch?.sound ?? []].reduce((sum, [spot, energy]) => {
  const [r = 0, p = 0] = spot.split(' ').map(Number)
  return Math.abs(r - row) <= 1 && (atAnyPosition || Math.abs(p - position) <= 1) ? sum + energy : sum
}, 0)

/** @param {string} report @returns {{ passed: boolean, lines: string[] }} */
export function judge(report) {
  const lines = report.split(/\r?\n/).filter((line) => /^(Max|RATE|READ|HOST|TABLES|NOW|STAMPS|AVERAGES|LATE|PROBLEM)/.test(line))
  const byInput = readReport(report)
  lines.push(`Inputs with sound: ${[...byInput.keys()].join(', ')}`, `Bars: ${report.split(/\r?\n/).filter((line) => line.startsWith('BAR')).map((line) => line.slice(4)).join(' | ')}`)
  let failures = lines.filter((line) => /^(LATE|PROBLEM)/.test(line)).length
  for (const [input, stretches] of byInput) {
    if (!stretches.some(({ sound }) => sound.size > 0)) continue
    for (const isInParts of [true, false]) {
      const all = stretches.filter(({ from, to }) => to <= beatsOfSong + 0.01 && (to - from > 0.6) === !isInParts)
      if (all.length === 0) {
        lines.push(`Input ${input}, ${isInParts ? 'parts' : 'bars'}: nothing`)
        failures++
        continue
      }
      const [levels, shares, shifts] = [/** @type {number[]} */ ([]), /** @type {number[]} */ ([]), /** @type {number[]} */ ([])]
      for (const tone of tones.filter(({ from, to }) => !isInParts || to - from < 1)) {
        for (const [i, stretch] of all.entries()) {
          if (stretch.from > tone.from + 0.05 || stretch.to < tone.to - 0.05) continue
          const [before, during, after] = [all[i - 1], stretch, all[i + 1]].map((one) => nearTone(one, tone))
          if (during === undefined || before === undefined || after === undefined) continue
          const heard = isInParts ? before + during + after : during
          levels.push(decibels(heard, energyOf(tone)))
          shares.push(during / nearTone(stretch, tone, true))
          if (isInParts) shifts.push((after - before) / heard * 250)
        }
      }
      const farOff = levels.filter((level) => Math.abs(level) > 1).length
      const misplaced = shares.filter((share) => !(share > 0.9)).length
      const late = middle(shifts)
      const isGood = levels.length > 0 && farOff + misplaced === 0 && !(Math.abs(late) > 10)
      if (!isGood) failures++
      lines.push(`Input ${input}, ${isInParts ? 'parts' : 'bars'}: ${levels.length} tones, level off by ${middle(levels).toFixed(2)} dB (worst ${Math.max(...levels.map(Math.abs)).toFixed(2)}), ${farOff} more than 1 dB off, ${misplaced} in the wrong place${isInParts ? `, ${late.toFixed(1)} ms late, about` : ''}: ${isGood ? 'passed' : 'FAILED'}`)
    }
  }
  if (byInput.size === 0) failures++
  return { passed: failures === 0, lines }
}
