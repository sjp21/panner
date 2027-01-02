// Turns the pixels of one frame of Panner's map back into a level for each of its 60 x 101 spots, or says that a spot can't be read.
// It gets ONLY pixels: no number that Panner keeps or reports. What it knows beforehand:
//  - the color scale that the user signed (DESIGN.md, "The look": [dB, L] and [C, h]), read backwards. Nothing is learned from what the page draws;
//  - light and shade of the texture, less than 6 dB by DESIGN.md: worked out for each pin from the height of its neighbors, with the amounts fixed here;
//  - how the map is laid out in the window, and that the ground rises with the sound (src/view/land.ts, ground.ts, rock.ts): that says where a spot shows.

/** @typedef {{ readonly c: readonly number[], readonly h: readonly number[], readonly shade: number, readonly lit: number }} Scale the colors of one kind of sound: C and h at each of `dBs` */
/**
 * @typedef {object} Picture
 * @property {Uint8Array} data
 * @property {number} width
 * @property {number} height
 * @property {number} [channels] 3 if it isn't said
 * @property {'canvas' | 'window'} [from] canvas: the page's only canvas, which has nothing on top. window, also if it isn't said: the whole inside of the window, with lines, outline and name tag on top; what they cover can't be read.
 */
/** @typedef {{ readonly ground: Float32Array, readonly wide: Float32Array }} Guess ground: levels from which to work out how high the ground is, 60 x 101. wide: how much of each is wide or a return, 0 to 1 */
/** @typedef {ArrayLike<number>} Places the page's own places of its spots: x and y on the canvas for each */
/**
 * What was read, for each spot.
 * @typedef {object} Read
 * @property {Float32Array} dB -62 = dark
 * @property {Uint8Array} kind 0 can't tell or dark, 1 blue, 2 purple, 3 gray
 * @property {Float32Array} wide
 * @property {Float32Array} gray
 * @property {Float32Array} seen under `enough` it can't be read
 * @property {number} misfit how badly the pins agree with each other
 * @property {Float32Array} local the same around each spot
 * @property {Float32Array | undefined} near the same closer around it. Only of a quick reading
 */
/** @typedef {Guess & { readonly read: Read }} Found */
/** @typedef {ReturnType<typeof readerFor>} Reader */

/** For a place in a list where there has to be a number. Nothing there is a mistake in the code, and it must never pass for a number. @returns {never} */
export const lost = () => { throw new Error('There is no number at this place of the list') }
/** @param {Float32Array} list @param {number} i @param {number} more */
export const addTo = (list, i, more) => { list[i] = (list[i] ?? lost()) + more }

const rowsN = 60, placesN = 101, spotsN = rowsN * placesN, floor = -62
/** @param {number} v @param {number} a @param {number} b */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
/** @param {number} a @param {number} b @param {number} v */
const eased = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

// ---- colors, from DESIGN.md's table (the step at -45 is drawn from -46 to -44)
const dBs = [-62, -46, -44, -36, -26, -16, -7, 0], bright = [.115, .135, .27, .34, .46, .63, .82, .97]
/** @type {Scale} */
const blueScale = { c: [.025, .025, .085, .105, .12, .12, .095, .06], h: [275, 275, 265, 260, 244, 220, 192, 108], shade: 44, lit: -14 }
/** @type {Scale} */
const purpleScale = { c: [.025, .025, .1, .125, .16, .16, .1, .045], h: [285, 285, 300, 305, 311, 316, 322, 330], shade: -26, lit: 8 }
/** @type {Scale} */
const grayScale = { c: [.02, .02, .03, .034, .034, .032, .028, .018], h: [282, 282, 282, 282, 282, 282, 282, 282], shade: -26, lit: 8 }
/** @param {readonly number[]} list @param {number} dB */
const along = (list, dB) => {
  let i = 1
  while (i < dBs.length - 1 && dB > (dBs[i] ?? lost())) i++
  const [low, high, from, to] = [dBs[i - 1] ?? lost(), dBs[i] ?? lost(), list[i - 1] ?? lost(), list[i] ?? lost()]
  return from + (to - from) * clamp((dB - low) / (high - low), 0, 1)
}
/** @param {number} L @param {number} C @param {number} h @returns {number[]} */
function srgb(L, C, h) {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180)
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
  ]
  if (C > .001 && rgb.some((v) => v < -.0005 || v > 1.0005)) return srgb(L, C * .92, h)
  return rgb.map((v) => { v = clamp(v, 0, 1); return 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055) })
}
const nLevel = 249, nLight = 21 // quarter dB, and light from -1 to 1
/** @param {Scale} scale */
function tableOf({ c, h, shade, lit }) {
  const t = new Float32Array(nLevel * nLight * 3)
  for (let i = 0; i < nLevel; i++) for (let j = 0; j < nLight; j++) {
    const dB = floor + i / 4, light = j / 10 - 1, room = eased(-44, -30, dB), up = light > 0
    const L = clamp(along(bright, dB) + (up ? .055 : .08) * light * (.3 + .7 * room), .06, .985)
    t.set(srgb(L, along(c, dB) * (up ? 1 + .1 * light : 1 - .45 * light), along(h, dB) + (up ? lit : -shade) * light * room), (i * nLight + j) * 3)
  }
  return t
}
const blueTable = tableOf(blueScale), purpleTable = tableOf(purpleScale), grayTable = tableOf(grayScale)
const [skyRed = lost(), skyGreen = lost(), skyBlue = lost()] = srgb(.1, .025, 275)

// ---- the texture, which stands still on the screen
/** @param {number} x @param {number} y @param {number} kind */
const still = (x, y, kind) => {
  const m = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(kind | 0, 1274126177), s = Math.imul(m ^ (m >>> 13), 1103515245)
  return ((s ^ (s >>> 16)) >>> 0) / 4294967296
}
/** @param {number} t */
const gentle = (t) => t * t * t * (t * (t * 6 - 15) + 10)
/** @param {number} x @param {number} y @param {number} kind */
const hills = (x, y, kind) => {
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j
  const g = (/** @type {number} */ p, /** @type {number} */ q) => { const w = still(i + p, j + q, kind) * 6.2832; return Math.cos(w) * (a - p) + Math.sin(w) * (b - q) }
  const u = gentle(a), v = gentle(b), near = g(0, 0) * (1 - u) + g(1, 0) * u, far = g(0, 1) * (1 - u) + g(1, 1) * u
  return 1.5 * (near * (1 - v) + far * v)
}
/** @param {number} x @param {number} y */
const rock = (x, y) => {
  const p = x * .82 + y * .57, q = y * .82 - x * .57, a = p + 26 * hills(p / 90, q / 90, 1), b = q + 26 * hills(p / 70 + 9, q / 70, 2)
  const large = 1 - Math.abs(hills(a / 74, b / 26, 3)) * 2.4, small = 1 - Math.abs(hills(a / 34, b / 13, 4)) * 2.4
  return clamp(.62 * large + .34 * small * (.5 + .5 * large) + .22 * hills(a / 13, b / 7, 5) - .28, -1.2, 1.2)
}

/** How far the pixels around a spot may disagree, in dB squared. More means that the height of the ground was not found there, so nothing there can be read. */
export const agree = 0.7
/** How much of a spot has to be in sight. A whole one has about 9. */
export const enough = 1.5
/** The color of a level, for a flat map. @param {number} dB @param {Scale} scale */
const paletteAt = (dB, { c, h }) => srgb(along(bright, clamp(dB, floor, 0)), along(c, clamp(dB, floor, 0)), along(h, clamp(dB, floor, 0)))
/** How wrong the reader's color is at 98% of the spots, in steps of 255: gray-purple.mjs, on made-up blocks of pure purple and gray. */
const colorError = 3.3
/** From which level up purple and gray are so close in DESIGN.md's table that this error can turn one into the other. Infinity: nowhere. They are closest at 0 dB, 12.4 steps, so that takes an error of 6.2. */
export const samePaleFrom = (error = colorError) => {
  for (let dB = -44; dB <= 0; dB += .25) {
    let isSo = true
    for (let up = dB; up <= 0; up += .25) {
      const gray = paletteAt(up, grayScale)
      if (Math.hypot(...paletteAt(up, purpleScale).map((v, i) => v - (gray[i] ?? lost()))) >= 2 * error) isSo = false
    }
    if (isSo) return dB
  }
  return Infinity
}
const around = { left: 148, top: 26, right: 72, below: 40 + 74 }

/**
 * A reader for a window whose inside is width x height points. It reads pictures with one pixel for each point.
 * @param {number} width @param {number} height
 * @param {{ readonly fray: number }} how How far the page draws ragged sides on purpose: `frayInPan` in src/view/land.ts, in places; in rows it is half of that. There is no default, because with a wrong one right code is read 2.3 dB off.
 */
export function readerFor(width, height, { fray }) {
  if (!(fray >= 0)) throw new Error('readerFor needs { fray }: frayInPan of the version that drew the frames. 1.5 up to 13b, 0.75 from 13c on')
  const W = Math.max(300, width - around.left - around.right), H = Math.max(200, height - around.top - around.below)
  const lift = clamp(H * .2, 44, 140) * .3, front = H - 5, far = lift * .52 + 8, unit = (W - 2 * Math.max(16, W * .022)) / 101, small = W < 500 ? .8 : 1, pinW = 2.9 * small
  const xOf = (/** @type {number} */ p) => W / 2 + (p - 50) * unit
  const yOf = (/** @type {number} */ r) => front - (front - far) * (r + .5) / rowsN
  const lines = [60, 150, 500, 2000, 5000, 10000, 20000].map((hz) => 6 * Math.log2(hz / 20) - .5)
  /** @type {{ readonly y: number, readonly left: number, readonly first: number, readonly n: number }[]} */
  const pinRows = []
  let count = 0
  /** Each row of pins has as many. */
  const inARow = Math.ceil(W / pinW) + 2
  for (let y = H + lift * .75; y > far - 26; y -= 2.25 * small) {
    if (y < yOf(rowsN + 6 - 1.2)) continue
    pinRows.push({ y, left: (((pinRows.length * .36) % 1) - 1) * pinW, first: count, n: inARow })
    count += inARow
  }
  const f = () => new Float32Array(count)
  const rowAt = f(), placeAt = f(), rough = f(), grain = f(), tall = f(), smooth = f(), light = f(), mean = f(), seen = f(), level = f(), wide = f(), gray = f(), weight = f()
  for (const { y, left, first, n } of pinRows) {
    const row = (front - y) / (front - far) * rowsN - .5
    for (let k = 0; k < n; k++) {
      const x = left + (k + .5) * pinW - W / 2, c = rock(x + 2000, y * 1.25 + 900), i = first + k
      rough[i] = c
      grain[i] = still(k, first, 7) - .5
      rowAt[i] = clamp(row + fray / 2 * c, -6, 65.6)
      placeAt[i] = clamp(x / unit + 50 + fray * c, -10, 110.3)
    }
  }

  // ---- how high the ground is, from the levels
  const across = 121, deep = 72, size = across * deep, grid = () => new Float32Array(size)
  const dropRow = [0, 2, 5, 9.5, 15, 21, 28], dropPan = Array.from({ length: 31 }, (_, d) => d < 6 ? 3.2 * d + .1 * d * d : 22.8 + 5 * (d - 6))
  const past = new Float32Array(size), nearest = new Int32Array(size)
  for (let i = 0; i < size; i++) {
    const r = Math.floor(i / across) - 6, p = i % across - 10, a = clamp(r, 0, rowsN - 1), b = clamp(p, 0, placesN - 1)
    nearest[i] = a * placesN + b
    past[i] = 5 * Math.max(0, r - a) + 3 * Math.abs(p - b)
  }
  /** @param {Float32Array} g @param {number} step @param {number} middle how much a point counts itself, where the one before and the one after count 1 */
  const blend = (g, step, middle) => g.map((v, i) => (i < step || i >= size - step ? v : ((g[i - step] ?? lost()) + middle * v + (g[i + step] ?? lost())) / (middle + 2)))
  /** @param {Float32Array} from @param {readonly number[]} drops @param {boolean} isRow @param {number} start @param {number} above */
  const raise = (from, drops, isRow, start, above) => {
    const to = grid().fill(start), step = isRow ? across : 1, long = isRow ? deep : across
    for (let i = 0; i < size; i++) {
      const v = from[i] ?? lost()
      if (v < above) continue
      const at = isRow ? Math.floor(i / across) : i % across
      for (let d = Math.max(-at, 1 - drops.length); d < Math.min(long - at, drops.length); d++) {
        const j = i + d * step, w = v - (drops[Math.abs(d)] ?? lost())
        if (w > (to[j] ?? lost())) to[j] = w
      }
    }
    return to
  }
  /** @param {Float32Array} dB @param {Float32Array} wideShare */
  function heightsFrom(dB, wideShare) {
    // What sits at one place is drawn 9 places wide, so its own place is where everything within 4 places is as loud.
    const own = new Float32Array(spotsN), narrow = dB.map((v, i) => v + 10 * Math.log10(Math.max(1e-6, 1 - (wideShare[i] ?? lost()))))
    const energyAt = (/** @type {Float32Array} */ list, /** @type {number} */ i) => 10 ** ((list[i] ?? lost()) / 10)
    for (let r = 0; r < rowsN; r++) {
      const o = r * placesN
      for (let p = 0; p < placesN; p++) {
        let low = 99
        for (let q = Math.max(0, p - 4); q <= Math.min(placesN - 1, p + 4); q++) { const v = narrow[o + q] ?? lost(); if (v < low) low = v }
        own[o + p] = low
      }
      // At 50L and 50R the strip is cut off. There its inner edge says where the sound is.
      for (let p = 0; p < 5; p++) for (const { at, step } of [{ at: o + p, step: 1 }, { at: o + placesN - 1 - p, step: -1 }]) {
        const drop = energyAt(narrow, at + 4 * step) - energyAt(narrow, at + 5 * step) + energyAt(own, at + 9 * step)
        own[at] = Math.min(own[at] ?? lost(), drop > 0 ? 10 * Math.log10(drop) : -99)
      }
    }
    const crest = grid()
    for (let i = 0; i < size; i++) { const p = i % across - 10; crest[i] = p >= 0 && p < placesN ? (own[nearest[i] ?? lost()] ?? lost()) - (past[i] ?? lost()) : -99 }
    const slopes = blend(blend(raise(raise(crest, dropRow, true, -99, -45), dropPan, false, -78, -70), across, 2), 1, 2), h = grid()
    for (let i = 0; i < size; i++) {
      const s = nearest[i] ?? lost(), w = Math.max(floor, (dB[s] ?? lost()) - (past[i] ?? lost())) + 10 * Math.log10(Math.max(1e-9, wideShare[s] ?? lost()))
      h[i] = clamp((Math.max(slopes[i] ?? lost(), w) + 45) / 45, 0, 1) ** 1.25
    }
    for (let i = across; i < size; i++) h[i] = Math.max(h[i] ?? lost(), (h[i - across] ?? lost()) - .058)
    return h
  }
  /** @param {number} t @returns {[number, number, number, number]} */
  const spline = (t) => [(1 - t) ** 3 / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, t * t * t / 6]
  const thirds = [0, 1, 2].map((k) => spline(k / 3)), fineAcross = 361, fineDeep = 214, fineRows = new Float32Array(fineAcross * deep), fine = new Float32Array(fineAcross * fineDeep)
  /** @param {Float32Array} h */
  function finer(h) {
    for (let r = 0; r < deep; r++) for (let x = 0; x < fineAcross; x++) {
      const c = Math.floor(x / 3), w = thirds[x % 3] ?? lost()
      let s = 0
      for (let k = 0; k < 4; k++) s += (w[k] ?? lost()) * (h[r * across + clamp(c + k - 1, 0, across - 1)] ?? lost())
      fineRows[r * fineAcross + x] = s
    }
    for (let y = 0; y < fineDeep; y++) {
      const c = Math.floor(y / 3), [w0, w1, w2, w3] = thirds[y % 3] ?? lost(), rowFrom = (/** @type {number} */ k) => clamp(c + k - 1, 0, deep - 1) * fineAcross
      const a0 = rowFrom(0), a1 = rowFrom(1), a2 = rowFrom(2), a3 = rowFrom(3)
      for (let x = 0; x < fineAcross; x++) fine[y * fineAcross + x] = w0 * (fineRows[a0 + x] ?? lost()) + w1 * (fineRows[a1 + x] ?? lost()) + w2 * (fineRows[a2 + x] ?? lost()) + w3 * (fineRows[a3 + x] ?? lost())
    }
  }
  /** The ground from how high each spot stands. The page smooths its ground by a curve through 4 points each way; here that is undone first, so that between the spots it is the same again. @param {Places} where */
  function fromWhere(where) {
    const want = grid(), h = grid()
    for (let i = 0; i < size; i++) {
      const r = Math.floor(i / across) - 6, p = i % across - 10, a = clamp(r, 0, rowsN - 1), b = clamp(p, 0, placesN - 1)
      h[i] = want[i] = Math.max(0, (yOf(a) - (where[(a * placesN + b) * 2 + 1] ?? lost())) / lift - (5 * Math.max(0, r - a) + 3 * Math.abs(p - b)) / 36)
    }
    for (let turn = 0; turn < 24; turn++) {
      const now = blend(blend(h, across, 4), 1, 4)
      for (let i = 0; i < size; i++) addTo(h, i, (want[i] ?? lost()) - (now[i] ?? lost()))
    }
    return h
  }
  /** @param {number} row @param {number} place */
  const heightAt = (row, place) => {
    const x = clamp((place + 10) * 3, 0, 359.99), y = clamp((row + 6) * 3, 0, 212.99), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, at = j * fineAcross + i
    const [f0, f1, f2, f3] = [fine[at] ?? lost(), fine[at + 1] ?? lost(), fine[at + fineAcross] ?? lost(), fine[at + fineAcross + 1] ?? lost()]
    return (f0 * (1 - a) + f1 * a) * (1 - b) + (f2 * (1 - a) + f3 * a) * b
  }

  // ---- which pixel shows which pin
  const pinOf = new Int32Array(W * H), down = new Int16Array(W * H), top = new Int32Array(W)
  const fading = pinRows.map(({ y }) => eased(far - 26, far + 4, y))
  function layOut() {
    for (let i = 0; i < count; i++) {
      const rise = heightAt(rowAt[i] ?? lost(), placeAt[i] ?? lost()), up = eased(.01, .3, rise)
      smooth[i] = rise
      tall[i] = Math.max(0, rise + (rough[i] ?? lost()) * (.02 + .13 * up) + (grain[i] ?? lost()) * (.012 + .035 * up))
    }
    for (const { first, n } of pinRows) {
      let sum = 0
      for (let k = 0; k < n; k++) {
        sum += (tall[first + k] ?? lost()) - (k < 9 ? 0 : tall[first + k - 9] ?? lost())
        mean[first + Math.max(0, k - 4)] = sum / Math.min(9, k + 1)
      }
    }
    pinRows.forEach(({ first, n }, r) => {
      const { first: before } = pinRows[Math.max(0, r - 4)] ?? lost(), { first: after } = pinRows[Math.min(pinRows.length - 1, r + 4)] ?? lost()
      for (let k = 0; k < n; k++) {
        const R = first + Math.min(n - 1, k + 3), Lx = first + Math.max(0, k - 4)
        const s = 3.8 * ((tall[R] ?? lost()) - (smooth[R] ?? lost()) - (tall[Lx] ?? lost()) + (smooth[Lx] ?? lost()))
          + 3.06 * ((tall[after + k] ?? lost()) - (tall[before + k] ?? lost()))
          + 5.76 * ((tall[first + k] ?? lost()) - ((mean[first + k] ?? lost()) * 2 + (mean[before + k] ?? lost()) + (mean[after + k] ?? lost())) / 4)
        light[first + k] = s / Math.sqrt(1 + s * s)
      }
    })
    pinOf.fill(-1)
    top.fill(H)
    for (const { y, left, first, n } of pinRows) for (let k = 0; k < n; k++) {
      const a = Math.round(left + k * pinW), b = Math.round(left + (k + 1) * pinW)
      if (b <= 0 || a >= W) continue
      const end = Math.max(0, Math.round(y - (tall[first + k] ?? lost()) * lift))
      for (let x = Math.max(0, a); x < b && x < W; x++) {
        const start = (top[x] ?? lost()) - 1
        if (start < end) continue
        top[x] = end
        for (let l = start; l >= end; l--) { const at = l * W + x; pinOf[at] = first + k; down[at] = l - end }
      }
    }
  }
  /** How bright a pin is over its whole width, beside its color. */
  const usual = .81
  /** @param {number} x @param {number} a @param {number} b */
  const sideOf = (x, a, b) => 1.06 - 3 * ((x + .5 - (a + b) / 2) / (b - a)) ** 2

  // ---- what can't be read
  const hidden = new Uint8Array(W * H)
  /** @param {Uint8Array} rgb @param {(x: number, y: number) => number} offset */
  function hide(rgb, offset) {
    hidden.fill(0)
    hidden.fill(1, 0, W * 12)
    for (const row of lines) for (let x = 0; x < W; x++) {
      const p = clamp((x + .5 - W / 2) / unit + 50, 0, 100), r = Math.min(row, rowsN - 1), q = Math.floor(r), t = r - q, next = Math.min(rowsN - 1, q + 1)
      const y = (yOf(q) - heightAt(q, p) * lift) * (1 - t) + (yOf(next) - heightAt(next, p) * lift) * t - (row - r) * (front - far) / rowsN
      for (let l = Math.floor(y - 2); l <= Math.ceil(y + 1); l++) if (l >= 0 && l < H) hidden[l * W + x] = 1
    }
    // The outline and the name tag are orange, and nothing else in the map is.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = offset(x, y), r = rgb[o] ?? lost(), g = rgb[o + 1] ?? lost(), b = rgb[o + 2] ?? lost()
      if (r > 110 && r - b > 45 && r - g > 25) for (let l = Math.max(0, y - 3); l <= Math.min(H - 1, y + 3); l++) hidden.fill(1, l * W + Math.max(0, x - 3), l * W + Math.min(W, x + 4))
    }
  }
  /** Where a pixel of the map starts in the data. @param {Picture} picture @returns {(x: number, y: number) => number} */
  const offsetIn = ({ width: stride, channels = 3, from = 'window' }) => (from === 'canvas' ? (x, y) => (y * stride + x) * channels : (x, y) => ((y + around.top) * stride + x + around.left) * channels)

  // ---- a color back into a level and how much of it is wide
  /** One channel of a mixed color. @param {number} o where the color starts in the tables @param {number} w how much is wide @param {number} v how much of that is gray @param {number} c */
  const mix = (o, w, v, c) => { const n = blueTable[o + c] ?? lost(), s = purpleTable[o + c] ?? lost(); return n + (s + ((grayTable[o + c] ?? lost()) - s) * v - n) * w }
  /** The level whose color comes closest, and how wide. @param {number} r @param {number} g @param {number} b @param {number} lightHere */
  function colorToLevel(r, g, b, lightHere) {
    const j = Math.round((lightHere + 1) * 10), sum = r * .3 + g * .59 + b * .11, rgb = [r, g, b]
    let w = 0, v = 0, i = 0
    for (let turn = 0; turn < 5; turn++) {
      let lo = 0, hi = nLevel - 1
      const at = (/** @type {number} */ i) => { const o = (i * nLight + j) * 3; return .3 * mix(o, w, v, 0) + .59 * mix(o, w, v, 1) + .11 * mix(o, w, v, 2) }
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m) < sum) lo = m; else hi = m }
      const a = at(lo), c = at(hi)
      i = lo + clamp((sum - a) / Math.max(1e-3, c - a), 0, 1)
      const o = (Math.round(i) * nLight + j) * 3
      let best = Infinity, bestW = w, bestV = v
      for (const rev of [0, .5, 1]) {
        let p = 0, q = 0
        for (let c = 0; c < 3; c++) {
          const n = blueTable[o + c] ?? lost(), purple = purpleTable[o + c] ?? lost()
          const s = purple + ((grayTable[o + c] ?? lost()) - purple) * rev - n, d = (rgb[c] ?? lost()) - n
          p += s * d
          q += s * s
        }
        const share = clamp(p / Math.max(1, q), 0, 1)
        let e = rev * .5
        for (let c = 0; c < 3; c++) e += ((rgb[c] ?? lost()) - mix(o, share, rev, c)) ** 2
        if (e < best) { best = e; bestW = share; bestV = rev }
      }
      const change = Math.abs(bestW - w) + Math.abs(bestV - v)
      w = bestW
      v = bestV
      if (change < .01) break
    }
    return { dB: floor + i / 4, w, v }
  }
  const slots = 1 << 20, keys = new Int32Array(slots).fill(-1), foundLevel = new Float32Array(slots), foundWide = new Float32Array(slots), foundGray = new Float32Array(slots)
  /** Where in `foundLevel`, `foundWide` and `foundGray` the answer for this color is. @param {number} r @param {number} g @param {number} b @param {number} lightHere */
  function lookUp(r, g, b, lightHere) {
    const key = ((Math.round(clamp(r, 0, 255)) << 8 | Math.round(clamp(g, 0, 255))) << 8 | Math.round(clamp(b, 0, 255))) * 21 + Math.round((lightHere + 1) * 10), at = Math.imul(key, 2654435761) >>> 12
    if (keys[at] !== key) {
      const { dB, w, v } = colorToLevel(r, g, b, lightHere)
      keys[at] = key
      foundLevel[at] = dB
      foundWide[at] = w
      foundGray[at] = v
    }
    return at
  }
  const red = f(), green = f(), blue = f()

  // ---- from pins to spots: each pin shows a place between four spots
  const cell = new Int32Array(count), pa = f(), pb = f(), inMap = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    const r = rowAt[i] ?? lost(), p = placeAt[i] ?? lost(), q = clamp(Math.floor(r), 0, rowsN - 2), c = clamp(Math.floor(p), 0, placesN - 2)
    inMap[i] = r > -.9 && r < rowsN - .1 && p > -.9 && p < placesN - .1 ? 1 : 0
    cell[i] = q * placesN + c
    pb[i] = clamp(r - q, 0, 1)
    pa[i] = clamp(p - c, 0, 1)
  }
  const local = new Float32Array(spotsN), heavy = new Float32Array(spotsN)
  /** @param {Float32Array} values @param {Float32Array} start @param {number} lowest @param {number} highest @param {number} turns */
  function solve(values, start, lowest, highest, turns) {
    const x = Float32Array.from(start), up = new Float32Array(spotsN), sum = new Float32Array(spotsN)
    for (let turn = 0; turn < turns; turn++) {
      up.fill(0)
      sum.fill(0)
      for (let i = 0; i < count; i++) {
        const w = weight[i] ?? lost()
        if (w === 0) continue
        const s = cell[i] ?? lost(), a = pa[i] ?? lost(), b = pb[i] ?? lost(), w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b
        const e = (values[i] ?? lost()) - ((x[s] ?? lost()) * w0 + (x[s + 1] ?? lost()) * w1 + (x[s + placesN] ?? lost()) * w2 + (x[s + placesN + 1] ?? lost()) * w3)
        addTo(up, s, w * w0 * e)
        addTo(up, s + 1, w * w1 * e)
        addTo(up, s + placesN, w * w2 * e)
        addTo(up, s + placesN + 1, w * w3 * e)
        addTo(sum, s, w * w0)
        addTo(sum, s + 1, w * w1)
        addTo(sum, s + placesN, w * w2)
        addTo(sum, s + placesN + 1, w * w3)
      }
      for (let s = 0; s < spotsN; s++) { const all = sum[s] ?? lost(); if (all > .02) x[s] = clamp((x[s] ?? lost()) + 1.3 * (up[s] ?? lost()) / all, lowest, highest) }
    }
    return { x, sum }
  }
  /** For each corner between spots, the sum of everything before it. @param {Float32Array} list */
  function sumsOf(list) {
    const t = new Float64Array((rowsN + 1) * (placesN + 1))
    for (let r = 0; r < rowsN; r++) {
      let line = 0
      for (let p = 0; p < placesN; p++) { line += list[r * placesN + p] ?? lost(); t[(r + 1) * (placesN + 1) + p + 1] = (t[r * (placesN + 1) + p + 1] ?? lost()) + line }
    }
    return t
  }
  /** How badly the pins agree around each spot, `high` rows and `broad` places to each side. @param {number} high @param {number} broad */
  function aroundEach(high, broad) {
    const a = sumsOf(local), b = sumsOf(heavy), out = new Float32Array(spotsN)
    for (let r = 0; r < rowsN; r++) for (let p = 0; p < placesN; p++) {
      const r0 = Math.max(0, r - high) * (placesN + 1), r1 = Math.min(rowsN, r + high + 1) * (placesN + 1), p0 = Math.max(0, p - broad), p1 = Math.min(placesN, p + broad + 1)
      const box = (/** @type {Float64Array} */ t) => (t[r1 + p1] ?? lost()) - (t[r0 + p1] ?? lost()) - (t[r1 + p0] ?? lost()) + (t[r0 + p0] ?? lost())
      out[r * placesN + p] = box(a) / Math.max(1, box(b))
    }
    return out
  }
  /** Blue that is in the shade is no wide sound. @param {Float32Array} wide @param {Float32Array} dB @param {number} [all] from here on a spot is taken to be all wide */
  const cleared = (wide, dB, all = .98) => wide.map((w, i) => ((dB[i] ?? lost()) < -44 || w < .2 ? 0 : w > all ? 1 : .25 + .5 * w))

  /**
   * ground and wide: a guess of the levels. The judge gives those of the answer that it compares with: where its spots would show. where: instead of a guess, where the page says that its spots are.
   * @param {Picture} picture
   * @param {{ readonly ground?: Float32Array, readonly wide?: Float32Array, readonly where?: Places, readonly isQuick?: boolean }} how
   * @returns {Read}
   */
  function read(picture, { ground, wide: wideOf = new Float32Array(spotsN), where, isQuick = false }) {
    const { data: rgb, width: stride, height: high, from = 'window' } = picture, isCanvas = from === 'canvas'
    if (stride !== (isCanvas ? W : width) || high !== (isCanvas ? H : height)) throw new Error(`A picture of ${stride} x ${high}. The ${from} has to be ${isCanvas ? W : width} x ${isCanvas ? H : height}: make it smaller first (shrink in images.mjs)`)
    const offset = offsetIn(picture), start = ground ?? new Float32Array(spotsN).fill(floor)
    finer(where ? fromWhere(where) : heightsFrom(start, wideOf))
    layOut()
    if (isCanvas) hidden.fill(0)
    else hide(rgb, offset)
    red.fill(0)
    green.fill(0)
    blue.fill(0)
    seen.fill(0)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const at = y * W + x, i = pinOf[at] ?? lost()
      if (i < 0 || hidden[at] || !inMap[i]) continue
      const r = Math.floor(i / inARow), { left, first } = pinRows[r] ?? lost(), k = i - first, a = Math.round(left + k * pinW), b = Math.round(left + (k + 1) * pinW), d = down[at] ?? lost()
      const shine = sideOf(x, a, b) * (d < 1.2 ? 1.12 : d < 14 ? 1 - .035 * d : .5), o = offset(x, y), fade = fading[r] ?? lost()
      if (fade < .3) continue
      const inRed = rgb[o] ?? lost(), inGreen = rgb[o + 1] ?? lost(), inBlue = rgb[o + 2] ?? lost()
      // The shine is the same for every color. Taken out with the brightness in mind: dark edges say less.
      // A channel at the end of its range is cut off and says a wrong color, so such a pixel only counts where a pin has no other.
      const w = shine * shine * (Math.max(inRed, inGreen, inBlue) > 253 ? .002 : 1)
      addTo(red, i, w * (inRed / shine - skyRed * (1 - fade)) / fade)
      addTo(green, i, w * (inGreen / shine - skyGreen * (1 - fade)) / fade)
      addTo(blue, i, w * (inBlue / shine - skyBlue * (1 - fade)) / fade)
      addTo(seen, i, w)
    }
    for (let i = 0; i < count; i++) {
      weight[i] = 0
      const n = seen[i] ?? lost()
      if (n < .5) continue
      const at = lookUp((red[i] ?? lost()) / n, (green[i] ?? lost()) / n, (blue[i] ?? lost()) / n, light[i] ?? lost()), l = foundLevel[at] ?? lost(), w = foundWide[at] ?? lost()
      wide[i] = w
      gray[i] = w * (foundGray[at] ?? lost())
      // The texture also makes each pin a little louder or quieter than its spot.
      const off = (rough[i] ?? lost()) * 2.2 + (grain[i] ?? lost()) * 2
      let own = l
      for (let t = 0; t < 4; t++) own = l - off * eased(-51, -30, own)
      level[i] = clamp(own, floor, 3)
      // Below -46 the color hardly changes with the level, so there a pin can be many dB off: it counts for a fifth.
      weight[i] = Math.min(4, n) * (own < -46 ? 0.2 : 1)
    }
    const nothing = new Float32Array(spotsN), turns = isQuick ? 6 : 16
    const { x: dB, sum } = solve(level, start, floor, 3, turns), { x: paintedWide } = solve(wide, nothing, 0, 1, turns), paintedGray = isQuick ? nothing : solve(gray, nothing, 0, 1, 16).x
    // How well the pins agree with each other. It says whether the ground was taken to be as high as it is drawn.
    let bad = 0, all = 0
    local.fill(0)
    heavy.fill(0)
    for (let i = 0; i < count; i++) {
      if (!weight[i]) continue
      const w = Math.min(4, seen[i] ?? lost()), s = cell[i] ?? lost(), a = pa[i] ?? lost(), b = pb[i] ?? lost()
      const there = ((dB[s] ?? lost()) * (1 - a) + (dB[s + 1] ?? lost()) * a) * (1 - b) + ((dB[s + placesN] ?? lost()) * (1 - a) + (dB[s + placesN + 1] ?? lost()) * a) * b
      const e = Math.max(-47, level[i] ?? lost()) - Math.max(-47, there), b2 = w * Math.min(100, e * e)
      bad += b2
      all += w
      addTo(local, s, b2)
      addTo(heavy, s, w)
    }
    const kind = Uint8Array.from(dB, (v, i) => {
      const w = paintedWide[i] ?? lost(), g = w > 0 ? (paintedGray[i] ?? lost()) / w : 0
      return (sum[i] ?? lost()) < enough || v < -44 ? 0 : w < .45 ? 1 : w > .55 && g < .45 ? 2 : w > .55 && g > .55 ? 3 : 0
    })
    return { dB, kind, wide: paintedWide, gray: paintedGray, seen: sum, misfit: bad / all, local: aroundEach(3, 8), near: isQuick ? aroundEach(2, 3) : undefined }
  }

  /**
   * A first guess from the picture alone. What is as bright as L dB stands ((L + 45) / 45) ^ 1.25 high, a single row less because the ground is smooth, so its row is that much lower than it shows. A sound at one place is an arch of 9 places with its top in the middle: its row is the one of the top.
   * @param {Picture} picture @param {{ readonly highWide: number, readonly highNarrow: number, readonly louder: number }} how @returns {Guess}
   */
  function bare(picture, { highWide, highNarrow, louder }) {
    const { data: rgb } = picture, offset = offsetIn(picture), ground = new Float32Array(spotsN).fill(floor), wide = new Float32Array(spotsN), line = new Float32Array(placesN * H), share = new Float32Array(placesN * H)
    if (picture.from === 'canvas') hidden.fill(0)
    for (let p = 0; p < placesN; p++) {
      const x0 = Math.max(0, Math.round(xOf(p) - 2 * pinW)), x1 = Math.min(W, Math.round(xOf(p) + 2 * pinW))
      for (let y = 0; y < H; y++) {
        let most = -1, o = 0
        for (let x = x0; x < x1; x++) {
          const q = offset(x, y), v = (rgb[q] ?? lost()) * .3 + (rgb[q + 1] ?? lost()) * .59 + (rgb[q + 2] ?? lost()) * .11
          if (v > most) { most = v; o = q }
        }
        const at = lookUp((rgb[o] ?? lost()) / 1.06, (rgb[o + 1] ?? lost()) / 1.06, (rgb[o + 2] ?? lost()) / 1.06, 0)
        line[p * H + y] = foundLevel[at] ?? lost()
        share[p * H + y] = foundWide[at] ?? lost()
      }
    }
    const rowAtY = (/** @type {number} */ y, /** @type {number} */ dB, /** @type {number} */ by) => Math.round((front - y - by * lift * clamp((dB + 45) / 45, 0, 1) ** 1.25) / (front - far) * rowsN - .5)
    // The bands of light in each place: where they are brightest, and the middle of that.
    const bands = Array.from({ length: placesN }, (_, p) => {
      /** @type {{ readonly y: number, readonly dB: number, readonly wide: number }[]} */
      const list = []
      for (let y = 1; y < H - 1; y++) {
        const v = line[p * H + y] ?? lost()
        if (v < -43) continue
        let end = y, top = v, sumY = 0, sumW = 0, w = 0
        for (; end < H - 1; end++) {
          const u = line[p * H + end] ?? lost(), e = 10 ** (u / 10)
          if (!(u >= -43)) break
          top = Math.max(top, u)
          sumY += e * end
          sumW += e
          w += e * (share[p * H + end] ?? lost())
        }
        if (end - y >= 2) list.push({ y: sumY / sumW, dB: top, wide: w / sumW })
        y = end
      }
      return list
    })
    /** @param {number} r @param {number} p @param {number} dB @param {number} w */
    const put = (r, p, dB, w) => {
      if (r < 0 || r >= rowsN || p < 0 || p >= placesN) return
      const i = r * placesN + p
      if (dB > (ground[i] ?? lost())) { ground[i] = dB; wide[i] = w }
    }
    bands.forEach((list, p) => {
      for (const b of list) {
        const isWide = b.wide > .45, dB = Math.min(3, b.dB + louder), r = rowAtY(b.y, dB, isWide ? highWide : highNarrow)
        if (isWide) { put(r, p, dB, 1); continue }
        let isTop = true
        for (const beside of bands.slice(Math.max(0, p - 4), p + 5)) for (const o of beside) if (Math.abs(o.y - b.y) < 10 && o.wide <= .45 && o.y < b.y - .6) isTop = false
        if (isTop) for (let q = p - 4; q <= p + 4; q++) put(r, q, dB, 0)
      }
    })
    return { ground, wide }
  }
  /** @param {Guess} one @param {number} by @returns {Guess} */
  const byRows = (one, by) => {
    const ground = new Float32Array(spotsN).fill(floor), wide = new Float32Array(spotsN)
    for (let r = 0; r < rowsN; r++) {
      const from = r - by
      if (from < 0 || from >= rowsN) continue
      ground.set(one.ground.subarray(from * placesN, (from + 1) * placesN), r * placesN)
      wide.set(one.wide.subarray(from * placesN, (from + 1) * placesN), r * placesN)
    }
    return { ground, wide }
  }
  /** The picture with NOTHING undone, right after `find`: what is painted around the point where the lines and labels put each spot, one place wide and one row high. No ragged side, shade or texture is taken into account; only that the land is high, because the lines bend with it, and that pins are darker at their sides, everywhere alike. @param {Picture} picture */
  function plain(picture) {
    const { data: rgb } = picture, offset = offsetIn(picture), dB = new Float32Array(spotsN).fill(floor), seen = new Float32Array(spotsN), kind = new Uint8Array(spotsN), rowHigh = (front - far) / rowsN
    for (let p = 0; p < placesN; p++) {
      let highest = Infinity
      const x0 = Math.max(0, Math.round(xOf(p) - unit / 2)), x1 = Math.min(W, Math.round(xOf(p) + unit / 2))
      for (let r = 0; r < rowsN; r++) {
        const y = yOf(r) - heightAt(r, p) * lift, i = r * placesN + p, isBehind = y > highest - rowHigh * .25
        highest = Math.min(highest, y)
        if (isBehind) continue
        let a = 0, b = 0, c = 0, n = 0
        for (let l = Math.max(0, Math.round(y - rowHigh / 2)); l < Math.min(H, Math.round(y + rowHigh / 2)); l++) for (let x = x0; x < x1; x++) {
          if (hidden[l * W + x]) continue
          const o = offset(x, l)
          a += rgb[o] ?? lost()
          b += rgb[o + 1] ?? lost()
          c += rgb[o + 2] ?? lost()
          n++
        }
        if (n < 12) continue
        const at = lookUp(a / n / usual, b / n / usual, c / n / usual, 0), here = foundLevel[at] ?? lost()
        dB[i] = here
        kind[i] = here < -44 ? 0 : (foundWide[at] ?? lost()) < .45 ? 1 : (foundGray[at] ?? lost()) < .45 ? 2 : 3
        seen[i] = 9
      }
    }
    return { dB, seen, kind }
  }

  /** A middle of 5 places. Loudness along a row comes in steps, not in jitter: this takes the reading's noise out, and noise would make the ground too low. @param {Float32Array} list */
  const calm = (list) => list.map((_, i) => {
    const r = Math.floor(i / placesN), p = i % placesN
    return [-2, -1, 0, 1, 2].map((d) => list[r * placesN + clamp(p + d, 0, placesN - 1)] ?? lost()).sort((a, b) => a - b)[2] ?? lost()
  })
  /** @template {Found} T @param {T} a @param {T} b */
  const better = (a, b) => (b.read.misfit < a.read.misfit ? b : a)
  const most = 14
  /**
   * Reads a picture without knowing beforehand how high its ground is. A wrong height shows in the picture itself: then pins that show the same spot disagree. So of some guesses
   * it takes the one with which the pins agree best, tries all of it louder and quieter, and then does the same place by place. Nothing but pixels decides. `before` is such an answer, to go on from.
   * @param {Picture} image @param {readonly Guess[]} guesses @param {Found} [before] @param {Places} [where] @returns {Found}
   */
  function find(image, guesses, before, where) {
    // Where the page says that its spots are, the pixels have to agree. Right pictures of the two clips stay below 0.02.
    if (where) {
      const found = read(image, { where })
      if (found.misfit >= 0.06) throw new Error('The picture is wrong: its spots are not drawn where the page says they are (whereIs).')
      return { read: found, ground: found.dB, wide: found.wide }
    }
    /** @param {Guess} guess @returns {Found} */
    const look = ({ ground, wide }) => ({ ground, wide, read: read(image, { ground, wide, isQuick: true }) })
    const again = before && look(before)
    const ways = [
      { highWide: .67, highNarrow: .9, louder: 0 }, { highWide: .5, highNarrow: .75, louder: 0 }, { highWide: .85, highNarrow: 1, louder: 0 },
      { highWide: .67, highNarrow: .9, louder: 3 }, { highWide: .67, highNarrow: .9, louder: -3 },
    ]
    const tried = ways.map((how) => bare(image, how)).concat(guesses).map(look)
    let best = tried.reduce(better)
    if (again) best = better(best, again)
    const isGood = () => best.read.misfit < 0.01
    /** @param {readonly Found[]} list @param {'local' | 'near'} by */
    const pickFrom = (list, by) => {
      const ground = Float32Array.from(best.ground), wide = Float32Array.from(best.wide)
      let isSame = true
      for (let i = 0; i < spotsN; i++) {
        let least = ((best.read[by] ?? lost())[i] ?? lost()) * 0.98 - 1e-4
        for (const t of list) {
          const here = (t.read[by] ?? lost())[i] ?? lost()
          if (here < least) { least = here; ground[i] = t.ground[i] ?? lost(); wide[i] = t.wide[i] ?? lost(); isSame = false }
        }
      }
      if (!isSame) best = better(best, look({ ground, wide }))
    }
    if (!isGood()) pickFrom(tried, 'local')
    // Then again and again, all of it: louder, quieter, a row up or down, or as it was just read. Each place takes what makes its own pins agree.
    /** @param {number} by */
    const louder = (by) => look({ ground: best.ground.map((v) => (v > -58 ? clamp(v + by, floor, 3) : v)), wide: best.wide })
    /** @param {number} by */
    const moved = (by) => look(byRows(best, by))
    const byReading = () => look({ ground: best.read.dB, wide: cleared(best.read.wide, best.read.dB) })
    const calmReading = () => { const ground = calm(best.read.dB); return look({ ground, wide: cleared(calm(best.read.wide), ground, .9) }) }
    const calmed = () => look({ ground: calm(best.ground), wide: calm(best.wide) })
    let idle = 0
    for (let turn = 0; turn < most && idle < 3 && !isGood(); turn++) {
      const had = best.read.misfit, step = [5, 2.5, 1.2, 4, 2, 1, .5][turn % 7] ?? lost()
      const near = [louder(step), louder(-step), ...(turn % 2 ? [] : [moved(1), moved(-1)])]
      best = near.reduce(better, best)
      pickFrom(near, 'local')
      pickFrom(near, 'near')
      const again = [byReading(), calmReading(), calmed()]
      best = again.reduce(better, best)
      pickFrom(again, 'local')
      pickFrom(again, 'near')
      idle = best.read.misfit > had * 0.97 ? idle + 1 : 0
    }
    return { ...best, read: read(image, { ground: best.ground, wide: best.wide }) }
  }
  return { W, H, plain, find }
}
