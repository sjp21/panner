import { beatsOfSong, energyOf, tones } from './known.mjs'

/** @typedef {{ round: string, from: number, to: number, sound: Map<string, number> }} Stretch */

// Utility on the Master at -12 dB, and the Master's fader at -6 dB.
const inputs = [
  { name: 'The track itself', level: 0 }, { name: 'Master, Pre FX', level: 0 }, { name: 'Master, Post FX', level: -12 },
  { name: 'Master, Post Mixer', level: -18 }, { name: 'Resampling', level: -18 },
]

const decibels = (/** @type {number} */ one, /** @type {number} */ other) => 10 * Math.log10(one / other)
const middle = (/** @type {readonly number[]} */ list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? NaN

/** @param {string} report @returns {Map<number, Stretch[]>} */
function readReport(report) {
  /** @type {Map<number, Stretch[]>} */
  const byInput = new Map()
  /** @type {Stretch | undefined} */
  let open
  let round = ''
  for (const line of report.split(/\r?\n/)) {
    const [kind, first = '', from = '', to = ''] = line.split(' ')
    if (kind === 'PIECE') round = to
    if (kind === 'HEARD') {
      open = { round, from: Number(from), to: Number(to), sound: new Map() }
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
/** @param {readonly Stretch[]} pieces @returns {Stretch[]} */
function wholeBars(pieces) {
  return pieces.flatMap((first, i) => {
    const four = pieces.slice(i, i + 4)
    const last = four[3]
    if (!last || Math.abs(first.from % 4) > 0.05 || Math.abs(last.to - first.from - 4) > 0.05 || four.some(({ round }) => round !== first.round)) return []
    /** @type {Map<string, number>} */
    const sound = new Map()
    for (const piece of four) for (const [spot, energy] of piece.sound) sound.set(spot, (sound.get(spot) ?? 0) + energy)
    return [{ round: first.round, from: first.from, to: last.to, sound }]
  })
}
/** @param {Stretch | undefined} stretch @param {{ row: number, position: number }} tone @param {boolean} [atAnyPosition] */
const nearTone = (stretch, { row, position }, atAnyPosition = false) => [...stretch?.sound ?? []].reduce((sum, [spot, energy]) => {
  const [r = 0, p = 0] = spot.split(' ').map(Number)
  return Math.abs(r - row) <= 1 && (atAnyPosition || Math.abs(p - position) <= 1) ? sum + energy : sum
}, 0)

/** @param {readonly Stretch[]} all @param {boolean} isInParts @param {number} level */
function compare(all, isInParts, level) {
  const [levels, shares, shifts] = [/** @type {number[]} */ ([]), /** @type {number[]} */ ([]), /** @type {number[]} */ ([])]
  for (const tone of tones.filter(({ from, to }) => !isInParts || to - from < 1)) {
    for (const [i, stretch] of all.entries()) {
      if (stretch.from > tone.from + 0.05 || stretch.to < tone.to - 0.05) continue
      const [before = 0, during = 0, after = 0] = [all[i - 1], stretch, all[i + 1]].map((one) => nearTone(one, tone))
      const heard = isInParts ? before + during + after : during
      levels.push(decibels(heard, energyOf(tone)) - level)
      shares.push(during / nearTone(stretch, tone, true))
      if (isInParts) shifts.push((after - before) / heard * 250)
    }
  }
  const [farOff, misplaced, late] = [levels.filter((off) => !(Math.abs(off) <= 1)).length, shares.filter((share) => !(share > 0.9)).length, middle(shifts)]
  return {
    isGood: levels.length > 0 && farOff + misplaced === 0 && !(Math.abs(late) > 10),
    text: `${levels.length} tones, off by ${middle(levels).toFixed(2)} dB, ${farOff} more than 1 dB off, ${misplaced} in the wrong place${isInParts ? `, ${late.toFixed(1)} ms late` : ''}`,
  }
}

/** @param {string} report @returns {{ canHearTheMaster: boolean, lines: string[] }} */
export function judge(report) {
  const lines = report.split(/\r?\n/).filter((line) => /^(Max|RATE|OFFERED|INPUT|LATE|PROBLEM)/.test(line))
  const byInput = readReport(report)
  let canHearTheMaster = !lines.some((line) => /^(LATE|PROBLEM)/.test(line))
  for (const [input, { name, level }] of inputs.entries()) {
    const heard = (byInput.get(input) ?? []).filter(({ to }) => to <= beatsOfSong + 0.01)
    for (const { what, isInParts, round } of [{ what: 'in parts', isInParts: true, round: 'normal' }, { what: 'whole bars', isInParts: false, round: 'normal' }, { what: 'with a solo', isInParts: false, round: 'solo' }]) {
      const alike = heard.filter((stretch) => stretch.round === round && (stretch.to - stretch.from < 0.6) === isInParts)
      const all = isInParts ? alike : wholeBars(alike)
      const { isGood, text } = all.some(({ sound }) => sound.size > 0) ? compare(all, isInParts, level) : { isGood: false, text: 'heard nothing' }
      lines.push(`${name}, ${what}: ${text}: ${isGood ? 'passed' : 'FAILED'}`)
      if ((input === 0 || name === 'Master, Post FX') && !isGood) canHearTheMaster = false
    }
  }
  return { canHearTheMaster, lines }
}
