// Is each picture right at its moment? Compares what the reader found in a picture with the answers, by A9 and A13 of ACCEPTANCE.md. Limits are fixed there.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { addTo, agree, enough, lost, samePaleFrom } from './reader.mjs'

/** @typedef {import('./reader.mjs').Picture} Picture */
/** @typedef {import('./reader.mjs').Read} Read */
/** @typedef {import('./reader.mjs').Reader} Reader */
/**
 * What has to be seen at one moment, for each spot.
 * @typedef {object} Answer
 * @property {Float32Array} level dB from zero
 * @property {Uint8Array} kind
 * @property {Float32Array} margin dB over the next kind
 * @property {Float32Array} lo the range that is allowed
 * @property {Float32Array} hi
 * @property {Uint8Array} judge 1 = lit or dark is sure, 2 = level, 4 = color
 * @property {Float32Array} wide how much of each spot is wide or a return
 */
/** @typedef {ReturnType<typeof answersFrom>} Answers */
/** @typedef {ReturnType<typeof judgeFrame>} Judged */
/** @typedef {{ readonly k: number, readonly isClear: boolean, readonly late: number }} Moment k: steps before the frame's own moment */
/** @typedef {{ readonly row: number, readonly from: number, readonly to: number, readonly level: number }} Tone */
/** @typedef {Tone & { readonly place: number, readonly rowOff: number }} ToneOff how far off it is in the picture */
/** @typedef {ReturnType<typeof compare>} Compared */
/** @typedef {ReturnType<typeof paintOf>} Paint */
/** @typedef {{ readonly name: string, readonly value: string, readonly limit: string, readonly isPassed: boolean | undefined }} Line isPassed: undefined if it could not be judged */

const limits = /** @type {const} */ ({ late: [0.75, 1.0, 1.5], level: [2, 0.9, 5], openLit: 0.02, usedDark: 0.01, worstFrameDark: 0.05, place: 1, row: 1, color: 0.98, worstFrameColor: 0.95, still: 0.75 })
const spots = 6060, across = 101, back = 3, openBelow = -45
/** The step from dark to lit goes from -46 to -44 dB (DESIGN.md, "The look"), so in between the picture may say either. */
const surelyUsed = -44, surelyOpen = -46
/** @param {number} dB */
const at10 = (dB) => 10 ** (dB / 10)

/** @param {string} file */
function aboutAnswers(file) {
  /** @type {unknown} */
  const about = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof about !== 'object' || about === null || !('rows' in about && 'pans' in about && 'start' in about && 'step' in about && 'moments' in about)) throw new Error(`${file} doesn't say which answers these are`)
  const { rows, pans, start, step, moments } = about
  if (rows !== 60 || !Array.isArray(pans) || pans[2] !== across) throw new Error('The answers have another number of rows or places')
  if (typeof start !== 'number' || typeof step !== 'number' || typeof moments !== 'number') throw new Error(`${file} doesn't say when its moments are`)
  return { start, step, count: moments }
}
/**
 * The answers, as `moving/answers/moving.py` writes them into a folder: answers.json (rows, pans, start, step, moments), level.f32, kind.u8, margin.f32, lo.f32 and hi.f32 (the range that is allowed) and judge.u8 (1 = lit or dark is sure, 2 = level, 4 = color).
 * Moment by moment, row by row from 20 Hz, from 50L to 50R, in dB from zero.
 * @param {string} folder
 * @param {readonly number[]} [changes] the song times at which a sound starts, stops, steps or jumps (schedule.csv). Without it, the answers themselves say when something changed.
 */
export function answersFrom(folder, changes) {
  const { start, step, count } = aboutAnswers(join(folder, 'answers.json'))
  /** @param {string} name @param {number} each */
  const bytes = (name, each) => {
    const b = readFileSync(join(folder, name))
    if (b.length !== count * spots * each) throw new Error(`${name} holds ${b.length} bytes, not ${count * spots * each}`)
    return b
  }
  /** @param {string} name */
  const numbers = (name) => { const b = bytes(name, 4); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)).map((v) => (v > -120 ? v : -120)) }
  /** Above 0 dB the page gives the top color (INTERFACE.md, "The moving picture"), so for pixels 0 is the most. @param {Float32Array} list */
  const top = (list) => list.map((v) => Math.min(0, v))
  const level = top(numbers('level.f32')), kind = bytes('kind.u8', 1), margin = numbers('margin.f32'), lo = top(numbers('lo.f32')), hi = top(numbers('hi.f32')), judge = bytes('judge.u8', 1)
  const nothing = new Float32Array(spots).fill(-120)
  /** @type {Answer} */
  const silence = { level: nothing, kind: new Uint8Array(spots), margin: new Float32Array(spots).fill(99), lo: nothing, hi: nothing, judge: new Uint8Array(spots).fill(7), wide: new Float32Array(spots) }
  /** @type {Map<number, Answer>} */
  const known = new Map()
  /** What has to be seen at a moment. Before the first one there is nothing. @param {number} moment @returns {Answer} */
  const at = (moment) => {
    if (moment < 0) return silence
    const n = Math.min(moment, count - 1), had = known.get(n)
    if (had) return had
    const a = n * spots, b = a + spots, kinds = kind.subarray(a, b), margins = margin.subarray(a, b)
    const wide = Float32Array.from(kinds, (k, i) => { const next = at10(-(margins[i] ?? lost())), other = next / (1 + next); return k === 1 ? other : k === 0 ? 0 : 1 - other })
    const one = { level: level.subarray(a, b), kind: kinds, margin: margins, lo: lo.subarray(a, b), hi: hi.subarray(a, b), judge: judge.subarray(a, b), wide }
    known.set(n, one)
    return one
  }
  return { start, step, count, changes, indexOf: (/** @type {number} */ t) => Math.floor((t - start) / step + 1e-6), at }
}
/** @param {number} dB */
const shown = (dB) => (dB < openBelow ? openBelow - 1 : Math.min(0, dB))
/** How different two moments look, in dB at a typical lit spot. @param {Float32Array} one @param {Float32Array} other */
function apart(one, other) {
  let s = 0, n = 0
  for (let i = 0; i < spots; i++) {
    const a = shown(one[i] ?? lost()), b = shown(other[i] ?? lost())
    if (a < openBelow && b < openBelow) continue
    s += Math.min(20, Math.abs(a - b))
    n++
  }
  return n === 0 ? 0 : s / n
}

/** So much a wrong spot counts when the moment is looked for: as far off as A9 lets a level be. More, and a row that is lit by mistake decides which moment fits. */
const mostFor = 5
/** How far the picture is from what it should show at a moment, over every spot that one of them has lit: from the level where the answers are sure of it, else from the range that they allow. @param {Read} read @param {Answer} answer */
function costOf({ dB, seen }, { level, judge, lo, hi }) {
  let sum = 0, n = 0
  for (let i = 0; i < spots; i++) {
    if ((seen[i] ?? lost()) < enough) continue
    const a = shown(dB[i] ?? lost()), b = shown(level[i] ?? lost())
    if (a < openBelow && b < openBelow) continue
    n++
    sum += Math.min(mostFor, (judge[i] ?? lost()) & 2 ? Math.abs(a - b) : Math.max(0, shown(lo[i] ?? lost()) - a, a - shown(hi[i] ?? lost())))
  }
  return n === 0 ? 0 : sum / n
}
/** How far the picture is from each moment, by steps before now. @param {Read} read @param {Answers} answers @param {number} now */
function costsOf(read, answers, now) {
  /** @type {number[]} */
  const costs = []
  for (let k = 0; k * answers.step <= back + 1e-6; k++) costs.push(costOf(read, answers.at(now - k)))
  return costs
}
/** The moment, as steps before now, whose answer is nearest to what was read. @param {Read} read @param {Answers} answers @param {number} now */
function fitMoment(read, answers, now) {
  let found = { k: 0, cost: Infinity }
  costsOf(read, answers, now).forEach((cost, k) => { if (cost < found.cost - 1e-6) found = { k, cost } })
  return found.k
}

/**
 * Reads one picture, taken at this song time, and says how far each moment up to 3 s back is from it. All of them together go to verdictOn.
 * @param {Reader} reader @param {Picture} image @param {number} time @param {Answers} answers
 * @param {import('./reader.mjs').Places} [where] the page's own places of its spots, if there are any
 */
export function judgeFrame(reader, image, time, answers, where) {
  const now = answers.indexOf(time)
  const guess = (/** @type {number} */ k) => { const { level, wide } = answers.at(now - Math.round(k)); return { ground: level.map((v) => Math.max(-62, v)), wide } }
  let found = reader.find(image, [0.3, 0.7, 1.2, 1.8, 2.5].map((seconds) => guess(seconds / answers.step)), undefined, where)
  // While the pins still disagree, on from the moments around the nearest one: what they say is only tried, the pins decide.
  for (const around of [[0, -3, 3], [0, -1, 1, -2, 2], [0, -5, 5]]) {
    if (where || found.read.misfit < 0.01) break
    const nearest = fitMoment(found.read, answers, now)
    found = reader.find(image, around.map((d) => guess(Math.max(0, nearest + d))), found)
  }
  const plain = reader.plain(image), { local } = found.read
  // Where the pixels contradict each other, the height of the ground was not found, and nothing can be read.
  const read = { ...found.read, seen: found.read.seen.map((v, i) => ((local[i] ?? lost()) > agree ? 0 : v)) }
  return { time, now, read, plain, costs: costsOf(read, answers, now), glance: glanceAt(image, reader) }
}

/** At most this many dB worse at a typical lit spot is nearly as good as the best moment: about what the reading itself is off. And if all that are nearly as good lie this close together, the moment is clear. */
const nearlyAsGood = 0.3, closeTogether = 0.4
/** Which moment each picture shows: CHOICES.md, "Changed 2027-01-02". @param {readonly Judged[]} frames @param {Answers} answers @returns {Moment[]} */
function momentsOf(frames, answers) {
  const all = frames.map(({ costs, time, now }) => {
    const least = Math.min(...costs), good = costs.flatMap((c, k) => (c <= least + nearlyAsGood ? [k] : [])), best = costs.indexOf(least)
    const lateFor = (/** @type {number} */ k) => time - answers.start - (now - k) * answers.step
    return { time, good, best, isClear: ((good.at(-1) ?? lost()) - (good[0] ?? lost())) * answers.step <= closeTogether + 1e-6, lateFor }
  })
  const sure = all.flatMap(({ time, best, isClear, lateFor }) => (isClear && hasChanged(answers, time) ? [lateFor(best)] : [])), middle = quantile(sure.length ? sure : [0.5], .5)
  return all.map(({ good, best, isClear, lateFor }) => {
    const k = isClear ? best : good.reduce((b, k) => (Math.abs(lateFor(k) - middle) < Math.abs(lateFor(b) - middle) ? k : b))
    return { k, isClear, late: lateFor(k) }
  })
}

/** Above this level purple and gray can't be told apart, so there only blue is a wrong color for them. */
const pale = samePaleFrom()
/** One picture against the answer of its moment, spot by spot. @param {Judged} frame @param {Moment} itsMoment @param {Answers} answers */
function compare({ time, now, read, plain, costs, glance }, { k, isClear, late }, answers) {
  const answer = answers.at(now - k), { level: want, kind: kinds, margin, judge } = answer, before = answers.at(now - k - Math.round(1 / answers.step)), isWideNear = wideLately(answers, now)
  const many = { blind: 0, blindUsed: 0, used: 0, dark: 0, half: 0, halfOpen: 0, lit0: 0, unsure: 0, open: 0, lit: 0, clear: 0, right: 0, wrong: 0, untold: 0, pale: 0, notWide: 0, falsePurple: 0 }
  /** @type {number[]} */
  const off = []
  for (let i = 0; i < spots; i++) {
    const isRead = (read.seen[i] ?? lost()) >= enough
    if (isRead && !isWideNear[i]) {
      many.notWide++
      if (read.kind[i] === 2 && (read.dB[i] ?? lost()) > openBelow + 2) many.falsePurple++
    }
    const w = want[i] ?? lost(), isLit = w >= openBelow, r = read.dB[i] ?? lost(), isDark = r < openBelow, sure = judge[i] ?? lost()
    if (isLit) many.lit0++
    if (!isRead) {
      many.blind++
      if (isLit) many.blindUsed++
      continue
    }
    if (sure & 1) {
      if (w >= surelyUsed) {
        many.used++
        if (r < surelyOpen) many.dark++
        else if (r < surelyUsed) many.half++
      }
      if (w < surelyOpen) {
        many.open++
        if (r > surelyUsed) many.lit++
        else if (r >= surelyOpen) many.halfOpen++
      }
    } else if (isLit) many.unsure++
    if (isLit && sure & 2) off.push(shown(r) - w)
    if (!isLit || !(sure & 4) || (margin[i] ?? lost()) < 6 || w < surelyUsed || isDark) continue
    many.clear++
    const kind = read.kind[i] ?? lost(), wanted = kinds[i] ?? lost(), was = (before.level[i] ?? lost()) >= openBelow ? before.kind[i] ?? lost() : 0
    // A13: a change from narrow to wide may show a second later than the sound.
    if (kind === wanted || (kind !== 0 && kind === was)) many.right++
    else if (kind === 0) many.untold++
    else if (w >= pale && wanted !== 1 && kind !== 1) { many.pale++; many.untold++ }
    else many.wrong++
  }
  const tones = tonesIn(want).filter((tone) => (judge[middleOf(tone)] ?? lost()) & 2)
  return {
    time, late, isClear, cost: costs[k] ?? lost(), isMoving: hasChanged(answers, time), ...many, off, read, glance, moment: now - k,
    tones: tones.map((tone) => ({ ...tone, ...offBy(tone, want, read.dB) })), paint: paintOf(plain, answer, tones),
  }
}
/** The same for the picture with nothing undone. @param {Judged['plain']} plain @param {Answer} answer @param {readonly Tone[]} tones */
function paintOf(plain, { level: want, judge }, tones) {
  const many = { used: 0, dark: 0, open: 0, lit: 0, blind: 0 }
  for (let i = 0; i < spots; i++) {
    if ((plain.seen[i] ?? lost()) < enough) { many.blind++; continue }
    if (!((judge[i] ?? lost()) & 1)) continue
    const w = want[i] ?? lost(), r = plain.dB[i] ?? lost()
    if (w >= surelyUsed) { many.used++; if (r < surelyOpen) many.dark++ }
    if (w < surelyOpen) { many.open++; if (r > surelyUsed) many.lit++ }
  }
  return { ...many, tones: tones.filter((tone) => (plain.seen[middleOf(tone)] ?? lost()) >= enough).map((tone) => ({ ...tone, ...offBy(tone, want, plain.dB) })) }
}
/** Spots where something wide, a return or an unclear mix of colors (less than 6 dB) was lit in the last 3 s, there or a row away. Anywhere else purple is wrong. @param {Answers} answers @param {number} now */
function wideLately(answers, now) {
  const near = new Uint8Array(spots)
  for (let k = 0; k <= Math.round(back / answers.step); k += 2) {
    const { level, kind, margin } = answers.at(now - k)
    for (let i = 0; i < spots; i++) {
      if ((level[i] ?? lost()) < openBelow || ((kind[i] ?? lost()) < 2 && (margin[i] ?? lost()) >= 6)) continue
      for (const j of [i - across, i, i + across]) if (j >= 0 && j < spots) near[j] = 1
    }
  }
  return near
}
/** How light each piece of 20 by 20 pixels of the map is. @param {Picture} image @param {Pick<Reader, 'W' | 'H'>} map */
function glanceAt({ data, width, channels = 3, from }, { W, H }) {
  const [x0, y0] = from === 'canvas' ? [0, 0] : [148, 26], across = Math.ceil(W / 20), sum = new Float32Array(across * Math.ceil(H / 20))
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = ((y + y0) * width + x + x0) * channels
    addTo(sum, Math.floor(y / 20) * across + Math.floor(x / 20), (.3 * (data[o] ?? lost()) + .59 * (data[o + 1] ?? lost()) + .11 * (data[o + 2] ?? lost())) / 400)
  }
  return sum
}
/** Whether the sound changed in the last 3 s. Only then can a picture be late. @param {Answers} answers @param {number} time */
function hasChanged(answers, time) {
  if (answers.changes) return answers.changes.some((t) => t <= time && t > time - back)
  const n = answers.indexOf(time), { level: a } = answers.at(n), { level: b } = answers.at(n - Math.round(back / answers.step))
  let many = 0
  for (let i = 0; i < spots; i++) if (Math.abs(shown(a[i] ?? lost()) - shown(b[i] ?? lost())) > 2) many++
  return many > 5
}

/** The spot in the middle of a tone. @param {Tone} tone */
const middleOf = ({ row, from, to }) => row * across + ((from + to) >> 1)
/** Strips of light that stand alone, where the answers are sure of the level: one place, drawn 9 wide, and the rows on both sides quieter. Only for those can be said where the tone is. @param {Float32Array} dB */
function tonesIn(dB) {
  /** @type {Tone[]} */
  const tones = []
  const v = (/** @type {number} */ r, /** @type {number} */ p) => (r < 0 || r > 59 || p < 0 || p > 100 ? -120 : dB[r * across + p] ?? lost())
  for (let r = 0; r < 60; r++) for (let p = 0; p < across; p++) {
    const m = v(r, p)
    if (m < -30 || v(r, p - 1) >= m - 6) continue
    let end = p
    while (end < 100 && v(r, end + 1) > m - 3 && end - p < 12) end++
    const isCut = p === 0 || end === 100
    if (end - p > 8 || (end - p < 8 && !isCut) || Math.max(v(r, p - 2), v(r, end + 2), v(r, p - 6), v(r, end + 6)) > m - 15) continue
    let isAlone = true
    for (let q = p - 4; q <= end + 4; q++) for (const d of [-3, -2, 2, 3]) if (v(r + d, q) > m - 12) isAlone = false
    if (isAlone && v(r - 1, p + 1) <= m && v(r + 1, p + 1) < m) tones.push({ row: r, from: p, to: end, level: m })
  }
  return tones
}
/** The middle of the light of a tone, in the picture and in the answer. @param {Tone} tone @param {Float32Array} want @param {Float32Array} read */
function offBy({ row, from, to }, want, read) {
  const middle = (/** @type {Float32Array} */ dB) => {
    let most = -120
    for (let r = Math.max(0, row - 2); r <= Math.min(59, row + 2); r++) for (let p = Math.max(0, from - 5); p <= Math.min(100, to + 5); p++) most = Math.max(most, dB[r * across + p] ?? lost())
    let e = 0, x = 0, y = 0
    for (let r = Math.max(0, row - 2); r <= Math.min(59, row + 2); r++) for (let p = Math.max(0, from - 5); p <= Math.min(100, to + 5); p++) {
      const v = dB[r * across + p] ?? lost()
      if (v < Math.max(openBelow, most - 12)) continue
      const w = at10(v)
      e += w
      x += w * p
      y += w * r
    }
    return e === 0 ? { x: NaN, y: NaN } : { x: x / e, y: y / e }
  }
  const a = middle(want), b = middle(read)
  return { place: b.x - a.x, rowOff: b.y - a.y }
}

/** The longest time in which the picture stood still while the sound went on changing: no piece of it got lighter or darker by more than 1.5 of 255, though the answers moved by 1 dB or more at a typical lit spot. @param {readonly Compared[]} frames @param {Answers} answers */
function longestStill(frames, answers) {
  const isSame = (/** @type {Compared} */ one, /** @type {Compared | undefined} */ other) => other !== undefined && one.glance.every((v, k) => Math.abs(v - (other.glance[k] ?? lost())) < 1.5)
  const levelAt = (/** @type {Compared} */ { time }) => answers.at(answers.indexOf(time)).level
  let longest = 0, at = 0, j = 0
  frames.forEach((first, i) => {
    j = Math.max(j, i)
    while (isSame(first, frames[j + 1])) j++
    const last = frames[j] ?? lost(), long = last.time - first.time
    if (long > longest && apart(levelAt(first), levelAt(last)) >= 1) { longest = long; at = first.time }
  })
  return { longest, at }
}

/** Of nothing it is NaN, which is within no limit. @param {readonly number[]} list @param {number} part */
const quantile = (list, part) => { const s = Float64Array.from(list).sort(); return s.length === 0 ? NaN : s[Math.min(s.length - 1, Math.floor(part * s.length))] ?? lost() }
/** @param {number} a @param {number} b */
const share = (a, b) => (b === 0 ? 0 : a / b)
/** @param {number} v */
const inPercent = (v) => `${(100 * v).toFixed(2)}%`
/** @param {ToneOff} tone */
const isInPlace = ({ place, rowOff }) => Math.abs(place) <= limits.place && Math.abs(rowOff) <= limits.row
/** The frame with the largest share, the first one if there are more. @template T @param {readonly T[]} frames @param {(frame: T) => number} shareOf @returns {T | undefined} */
const worstBy = (frames, shareOf) => { let [worst] = frames; for (const f of frames) if (worst !== undefined && shareOf(f) > shareOf(worst)) worst = f; return worst }
/** The line on standing still needs a frame at least this often, in seconds. */
const framesApart = 0.1

/** Where the paint really lands: the same frames with nothing undone. @param {readonly Paint[]} paints @returns {Line[]} */
function paintLines(paints) {
  const sum = (/** @type {'used' | 'dark' | 'open' | 'lit'} */ name) => paints.reduce((s, p) => s + p[name], 0), lit = share(sum('lit'), sum('open')), dark = share(sum('dark'), sum('used'))
  const all = paints.flatMap(({ tones }) => tones), well = all.filter(isInPlace), most = (/** @type {'place' | 'rowOff'} */ way) => Math.max(0, ...all.map((t) => Math.abs(t[way])).filter(Number.isFinite)).toFixed(1)
  return [
    { name: 'middle of each tone', value: `${well.length} of ${all.length}, worst ${most('place')} units and ${most('rowOff')} rows off`, limit: 'every one within 1 and 1', isPassed: all.length > 0 && well.length === all.length },
    { name: 'silent spots lit', value: inPercent(lit), limit: '2%', isPassed: lit <= limits.openLit },
    { name: 'used spots dark', value: inPercent(dark), limit: '1%', isPassed: dark <= limits.usedDark },
  ]
}
/** All frames together against the limits. isPassed of a line is undefined if it could not be judged; then the whole is not passed. @param {readonly Judged[]} taken @param {Answers} answers @param {{ readonly needed?: number }} [how] */
export function verdictOn(taken, answers, { needed = 0 } = {}) {
  const moments = momentsOf(taken, answers), frames = taken.map((f, i) => compare(f, moments[i] ?? lost(), answers))
  const add = (/** @type {'blind' | 'blindUsed' | 'used' | 'dark' | 'half' | 'halfOpen' | 'lit0' | 'unsure' | 'open' | 'lit' | 'clear' | 'right' | 'wrong' | 'untold' | 'pale' | 'notWide' | 'falsePurple'} */ name) => frames.reduce((s, f) => s + f[name], 0)
  /** @type {Line[]} */
  const lines = []
  /** @param {string} name @param {string} value @param {string} limit @param {boolean | undefined} isPassed */
  const say = (name, value, limit, isPassed) => { lines.push({ name, value, limit, isPassed }) }
  if (needed) say('frames judged', String(frames.length), `at least ${needed}`, frames.length >= needed)

  const moving = frames.filter((f) => f.isMoving), late = moving.filter((f) => f.isClear).map((f) => f.late), [lateMiddle, lateMost, lateWorst] = limits.late
  say('moment clear', `${late.length} of ${moving.length} frames within 3 s of a change`, 'a third', late.length * 3 >= moving.length)
  say('late, middle frame', `${quantile(late, .5).toFixed(2)} s`, `${lateMiddle} s`, quantile(late, .5) <= lateMiddle)
  say('late, 95%', `${quantile(late, .95).toFixed(2)} s`, `${lateMost} s`, quantile(late, .95) <= lateMost)
  say('late, worst', `${Math.max(...late).toFixed(2)} s (of ${late.length})`, `${lateWorst} s`, Math.max(...late) <= lateWorst)

  const tones = frames.flatMap((f) => f.tones), inPlace = tones.filter(isInPlace)
  const mostOff = (/** @type {'place' | 'rowOff'} */ way) => Math.max(0, ...tones.map((t) => Math.abs(t[way]))).toFixed(1)
  say('tones in their place', `${inPlace.length} of ${tones.length}, worst ${mostOff('place')} units and ${mostOff('rowOff')} rows off`, 'every one within 1 and 1', tones.length > 0 && inPlace.length === tones.length)

  const off = frames.flatMap((f) => f.off.map(Math.abs)), near = share(off.filter((d) => d <= 5).length, off.length)
  say('level, typically', `${quantile(off, .5).toFixed(2)} dB`, '2 dB', quantile(off, .5) <= limits.level[0])
  say('level, within 5 dB', inPercent(near), '90%', near >= limits.level[1])

  const lit = share(add('lit'), add('open')), dark = share(add('dark'), add('used'))
  say('silent spots lit', inPercent(lit), '2%', lit <= limits.openLit)
  say('used spots dark', inPercent(dark), '1%', dark <= limits.usedDark)
  const darkOf = (/** @type {Compared} */ f) => share(f.dark, f.used), darkest = worstBy(frames, darkOf)
  if (!darkest) throw new Error('There are no frames to judge')
  say('worst frame, used spots dark', `${inPercent(darkOf(darkest))} at ${darkest.time.toFixed(2)} s`, '5%', darkOf(darkest) <= limits.worstFrameDark)

  // The 2% of silent spots that may be lit hide a purple edge beside a sound that jumps, and "right color" looks only where something plays.
  say('purple where nothing wide plays', `${add('falsePurple')} of ${add('notWide')} spots`, 'none', add('notWide') > 0 && add('falsePurple') === 0)

  const oddest = worstBy(frames.filter((f) => f.right + f.wrong > 0), (f) => share(f.wrong, f.right + f.wrong))
  if (oddest) {
    const right = share(add('right'), add('right') + add('wrong')), least = share(oddest.right, oddest.right + oddest.wrong)
    say('right color', inPercent(right), '98%', right >= limits.color)
    say('worst frame, right color', `${inPercent(least)} at ${oddest.time.toFixed(2)} s`, '95%', least >= limits.worstFrameColor)
  }

  // Not in A9, added 2027-01-02: a picture that is otherwise half a second late may freeze for a second and still be under 1.5 s. So that is looked for by itself.
  const gaps = frames.slice(1).map((f, i) => f.time - (frames[i] ?? lost()).time), widest = frames.length < 2 ? Infinity : Math.max(...gaps)
  // With a frame each half second, a freeze of a second looks like half a second (found 2027-01-02). So with frames further apart than this, the line is not judged, and then the whole is not passed.
  if (widest > framesApart + 0.005) say('stands still while the sound changes', `NOT JUDGED: frames up to ${widest.toFixed(2)} s apart, they have to be at most ${framesApart} s apart`, `${limits.still} s`, undefined)
  else {
    const still = longestStill(frames, answers)
    say('stands still while the sound changes', `${still.longest.toFixed(2)} s at ${still.at.toFixed(2)} s`, `${limits.still} s`, still.longest <= limits.still)
  }

  const notes = [
    `can't be read: ${inPercent(share(add('blind'), frames.length * spots))} of all spots, ${inPercent(share(add('blindUsed'), add('lit0')))} of the lit ones; `
      + `read right on the step between dark and lit: ${inPercent(share(add('half'), add('used')))} of the used, ${inPercent(share(add('halfOpen'), add('open')))} of the silent ones; `
      + `the answers themselves are unsure whether lit at ${inPercent(share(add('unsure'), add('lit0')))} of the lit ones`,
    `level judged at ${inPercent(share(off.length, add('lit0')))} of the lit spots, color at ${inPercent(share(add('clear') - add('untold'), add('lit0')))}; `
      + `at ${inPercent(share(add('untold'), add('clear')))} of the clear spots the color can't be told from the picture${pale < 1 ? `, of these ${add('pale')} because purple and gray are too much alike from ${pale} dB up` : ''}`,
  ]
  // A line of its own in ACCEPTANCE.md, so it isn't part of isPassed.
  const paint = paintLines(frames.map((f) => f.paint))
  return { isPassed: lines.every((l) => l.isPassed === true), lines, notes, frames, paint, isPaintPassed: paint.every((l) => l.isPassed) }
}
