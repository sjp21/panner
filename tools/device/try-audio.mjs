// Plays made-up songs through the audio code of the device, and checks what is in the tables against answers known beforehand.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { pretendBuffer, pretendGen } from './gen.mjs'

const rate = 48_000
const song = 'src/live/audio/song.genexpr'

/** What the numbering says about a song, played in stretches. @typedef {{ from: number, to: number, tempo?: number }} Played */
/**
 * @param {readonly Played[]} played from beat to beat, one after the other
 * @param {{ perBar?: number, late?: number, beatsAreLate?: number }} [how] `beatsAreLate`: by how many samples the message with the beat is
 */
function numbered(played, { perBar = 4, late = 0, beatsAreLate = 0 } = {}) {
  const buffers = { tNow: pretendBuffer(4, 1), tLog: pretendBuffer(64, 4), tWanted: pretendBuffer(1, 32), tKind: pretendBuffer(32, 32) }
  /** @type {Record<string, number>} */
  const params = { pBar: perBar, pLate: late, pPlaying: 1 }
  const run = pretendGen(song, buffers, params)
  /** @type {{ number: number, from: number, to: number, isJump: boolean }[]} */
  const log = []
  /** The sample at which each number is first the one in use, for the four cells of tNow. @type {Map<number, number>[]} */
  const inUse = [new Map(), new Map(), new Map(), new Map()]
  /** @type {Map<number, number>} */
  const began = new Map()
  let sample = 0
  let known = 0
  const keep = (/** @type {number} */ number) => {
    if (number < 1) return
    const row = number % 64
    if (buffers.tLog.peek(row, 0) !== number) return
    log[number - 1] = { number, from: buffers.tLog.peek(row, 1), to: buffers.tLog.peek(row, 2), isJump: buffers.tLog.peek(row, 3) > 0 }
  }
  const step = (/** @type {number} */ beat) => {
    const number = run(beat - Math.floor(beat))
    if (number !== known) {
      began.set(number, sample)
      keep(known)
    }
    known = number
    inUse.forEach((first, cell) => {
      const now = buffers.tNow.peek(cell, 0)
      if (!first.has(now)) first.set(now, sample)
    })
    sample++
  }
  /** @type {number[]} */
  const sent = []
  for (const { from, to, tempo = 120 } of played) {
    const perSample = tempo / 60 / rate
    const length = Math.round((to - from) / perSample)
    for (let i = 0; i < length; i++) {
      const beat = from + i * perSample
      sent.push(beat)
      params.pBeats = sent[Math.max(0, sent.length - 1 - beatsAreLate)] ?? beat
      step(beat)
    }
  }
  params.pPlaying = 0
  for (let i = 0; i < late + 10_000; i++) step(0)
  keep(known)
  return { log, inUse, began, buffers, params, step }
}
const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.001

function tryNumbers() {
  // Two bars of 4/4 from bar 3: sixteen parts of half a beat.
  const plain = numbered([{ from: 8, to: 16 }])
  assert.equal(plain.log.length, 16)
  plain.log.forEach(({ from, to, isJump }, i) => {
    assert.ok(near(from, 8 + i / 2) && near(to, 8.5 + i / 2), `part ${i + 1} is from ${from} to ${to}`)
    assert.equal(isJump, i === 0)
  })
  // The bar goes by the number of its first part.
  assert.deepEqual([...plain.inUse[0]?.keys() ?? []], [0, 1, 9])
  assert.deepEqual([...plain.inUse[1]?.keys() ?? []], [0, ...Array.from({ length: 16 }, (_, i) => i + 1)])

  // The tables follow the sound: late by its delay, the 1024 samples it waits, and half a window.
  const late = numbered([{ from: 0, to: 8 }], { late: 2355 })
  for (const [cell, half] of [[1, 2048], [3, 8192]].map(([cell = 0, half = 0]) => /** @type {const} */ ([cell, half]))) {
    for (const number of [1, 2, 9, 16]) {
      assert.equal((late.inUse[cell]?.get(number) ?? 0) - (late.began.get(number) ?? 0), 2355 + 1024 + half, `cell ${cell}, number ${number}`)
    }
  }

  // The beat is told up to a fifth of a second late.
  const slow = numbered([{ from: 4, to: 12, tempo: 140 }], { beatsAreLate: 9000 })
  assert.equal(slow.log.length, 16)
  for (const [i, { from }] of slow.log.entries()) assert.ok(near(from, 4 + i / 2), `told late, part ${i + 1} is from ${from}`)
  // And each part starts on its own sample: half a beat at 140 BPM is 10285.7 of them.
  for (let i = 0; i < 16; i++) assert.ok(Math.abs((slow.began.get(i + 1) ?? 0) - i * 10_285.714) < 2, `told late, part ${i + 1} starts at sample ${slow.began.get(i + 1)}`)

  // A loop of two bars, played one and a half times. The jump starts a number and is marked.
  const loop = numbered([{ from: 4, to: 12 }, { from: 4, to: 8 }])
  assert.equal(loop.log.length, 24)
  assert.deepEqual(loop.log.filter(({ isJump }) => isJump).map(({ number }) => number), [1, 17])
  assert.ok(near(loop.log[15]?.to ?? 0, 12) && near(loop.log[16]?.from ?? 0, 4))

  // Clicking to the middle of a bar, further on and back.
  const clicked = numbered([{ from: 0, to: 1.25 }, { from: 9.1, to: 12 }, { from: 9.2, to: 10 }])
  assert.deepEqual(clicked.log.filter(({ isJump }) => isJump).map(({ from }) => Math.round(from * 100) / 100), [0, 9.1, 9.2])
  assert.deepEqual([...clicked.inUse[0]?.keys() ?? []], [0, 1, 4, 10])

  // Back within the same part.
  const back = numbered([{ from: 4, to: 4.4 }, { from: 4.1, to: 4.6 }])
  assert.deepEqual(back.log.map(({ from, isJump }) => [Math.round(from * 100) / 100, isJump]), [[4, true], [4.1, true], [4.5, false]])

  // Bars of 3/4 and 7/8: eight parts each.
  for (const perBar of [3, 3.5]) {
    const bars = numbered([{ from: 0, to: perBar * 2 }], { perBar })
    assert.equal(bars.log.length, 16)
    assert.ok(near(bars.log[8]?.from ?? 0, perBar))
  }
}

/** The parts of src/live that work with the tables, which are TypeScript. */
async function parts() {
  const { outputFiles: [file] } = await build({ stdin: { contents: `export * from './src/live/sound'\nexport * from './src/live/steps'`, resolveDir: '.' }, bundle: true, write: false, format: 'esm' })
  /** @type {unknown} */
  const loaded = await import(`data:text/javascript;base64,${Buffer.from(file?.contents ?? '').toString('base64')}`)
  return /** @type {typeof import('../../src/live/sound') & typeof import('../../src/live/steps')} */ (loaded)
}

/** A plain Fourier transform. @param {Float64Array} re @param {Float64Array} im */
function transform(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j] ?? 0, re[i] ?? 0, im[j] ?? 0, im[i] ?? 0]
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos((-2 * Math.PI * k) / size), Math.sin((-2 * Math.PI * k) / size)]
      for (let i = k; i < n; i += size) {
        const j = i + size / 2
        const [a, b] = [(re[j] ?? 0) * c - (im[j] ?? 0) * s, (re[j] ?? 0) * s + (im[j] ?? 0) * c]
        re[j] = (re[i] ?? 0) - a
        im[j] = (im[i] ?? 0) - b
        re[i] = (re[i] ?? 0) + a
        im[i] = (im[i] ?? 0) + b
      }
    }
  }
}

const source = 5
/**
 * Plays a song of so many beats at 120 BPM through both analyses, as Live would hand it over.
 * @param {number} beats
 * @param {(beat: number) => readonly [left: number, right: number]} sound what one track plays
 * @param {{ late?: number, wanted?: number }} [how] `wanted`: 1 to hear this track in parts
 */
async function heard(beats, sound, { late = 0, wanted = 0 } = {}) {
  const { stepsFor, soundIn, unitOf, short, long } = await parts()
  const buffers = {
    tNow: pretendBuffer(4, 1), tLog: pretendBuffer(64, 4), tWanted: pretendBuffer(1, 32), tKind: pretendBuffer(32, 32),
    tEnergy: pretendBuffer(32 * 3960, 32), tStamp: pretendBuffer(64, 32), tRows: pretendBuffer(3072, 4), tBlend: pretendBuffer(32 * 3072, 3),
  }
  stepsFor(rate).forEach((list, channel) => { list.forEach((value, frame) => { buffers.tRows.poke(value, frame, channel) }) })
  buffers.tWanted.poke(wanted, 0, source)
  // Something is left in the tables from long ago.
  for (let i = 0; i < 32 * 3960; i++) buffers.tEnergy.poke(1e9, i, source)
  /** @type {Record<string, number>} */
  const params = { pLate: late, pPlaying: 1 }
  const number = pretendGen(song, buffers, params)
  const windows = [short, long].map(({ samples, slower }, which) => {
    const hop = samples / 4
    return {
      samples, slower, hop: hop * slower,
      place: pretendGen('src/live/audio/place.genexpr', buffers, {
        pSource: source, pWindow: which, pFloor: (1e-5 * samples / 4) ** 2, pEase: 1 - Math.exp(-(hop * slower) / rate / 0.25),
      }),
      hann: Float64Array.from({ length: samples }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / samples)),
    }
  })
  const perBeat = rate / 2
  const length = beats * perBeat
  const all = length + late + 1024 + 16_384
  const [left, right] = [new Float64Array(all), new Float64Array(all)]
  for (let i = 0; i < length; i++) [left[i + late + 1024], right[i + late + 1024]] = sound(i / perBeat)
  for (let i = 0; i < all; i++) {
    params.pPlaying = i < length ? 1 : 0
    params.pBeats = i / perBeat
    number(i < length ? (i / perBeat) % 1 : 0)
    for (const { samples, slower, hop, place, hann } of windows) {
      if ((i + 1) % hop > 0) continue
      const [lr, li, rr, ri] = [left, new Float64Array(samples), right, new Float64Array(samples)].map((side, k) =>
        k % 2 ? side : Float64Array.from({ length: samples }, (_, n) => (side[i - (samples - 1 - n) * slower] ?? 0) * (hann[n] ?? 0)))
      if (!lr || !li || !rr || !ri) throw new Error('impossible')
      transform(lr, li)
      transform(rr, ri)
      for (let step = 0; step < samples / 2; step++) place(lr[step] ?? 0, li[step] ?? 0, rr[step] ?? 0, ri[step] ?? 0, step)
    }
  }
  /** What the script makes of the table with this number, by row and position. @param {number} number */
  return (number) => {
    const table = Array.from({ length: 3960 }, (_, i) => {
      const isLong = i % 1980 < 22 * 33
      return buffers.tStamp.peek((number % 32) * 2 + (isLong ? 1 : 0), source) === number ? buffers.tEnergy.peek((number % 32) * 3960 + i, source) : 0
    })
    const sound = soundIn(table, unitOf(long, rate), unitOf(short, rate))
    const total = sound.reduce((sum, energy) => sum + energy, 0)
    /** @param {number} row @param {number} position @param {number} [width] */
    const share = (row, position, width = 0) => sound.reduce((sum, energy, i) => sum + (Math.abs(Math.floor(i / 33) - row) <= 1 && Math.abs(i % 33 - position) <= width ? energy : 0), 0) / total
    /** How much of it is in each position. */
    const across = () => Array.from({ length: 33 }, (_, at) => sound.reduce((sum, energy, i) => sum + (i % 33 === at ? energy : 0), 0) / total)
    return { total, share, across }
  }
}
const db = (/** @type {number} */ one, /** @type {number} */ other) => 10 * Math.log10(one / other)
/** Equal power: this much on each side for a position. @param {number} position */
const sides = (position) => /** @type {const} */ ([Math.cos((position / 32) * Math.PI / 2), Math.sin((position / 32) * Math.PI / 2)])
/** Always the same noise. */
function noise() {
  let seed = 1
  return () => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed / 1_073_741_824 - 1
  }
}

async function tryPlacing() {
  // A tone in the second bar of three, 100 ms late. A bar lasts two seconds, and at this level a second of it counts 0.02.
  const tone = async (/** @type {number} */ hz, /** @type {number} */ position) => {
    const [l, r] = sides(position)
    return heard(12, (beat) => {
      const value = beat >= 4 && beat < 8 ? 0.2 * Math.sin(Math.PI * hz * beat) : 0
      return [value * l, value * r]
    }, { late: 4800 })
  }
  // 1000 Hz is in row 33, 65 Hz in row 10.
  for (const [hz, position, row] of /** @type {const} */ ([[1000, 8, 33], [1000, 32, 33], [65, 24, 10]])) {
    const bars = await tone(hz, position)
    const bar = bars(9)
    assert.ok(Math.abs(db(bar.total, 0.04)) < 0.4, `${hz} Hz is ${db(bar.total, 0.04)} dB off`)
    assert.ok(bar.share(row, position) > 0.97, `${hz} Hz: ${bar.share(row, position)} in its spot`)
    // A window reaches over a bar line. So a little is booked next to it, more in the low rows.
    for (const other of [1, 17]) assert.ok(bars(other).total < 0.06 * bar.total, `${hz} Hz: ${bars(other).total / bar.total} in another bar`)
  }

  // The same track in parts: they add up to the bar, and each holds its own part.
  const parted = await heard(8, (beat) => [beat >= 1 && beat < 1.5 ? 0.2 * Math.sin(Math.PI * 1000 * beat) : 0, 0], { wanted: 1 })
  assert.ok(Math.abs(db(parted(3).total, 0.02 * 0.25)) < 0.8 && parted(3).share(33, 0) > 0.97)
  assert.ok(parted(1).total < 0.01 * parted(3).total && parted(5).total < 0.01 * parted(3).total)

  // Two unrelated sides are wide: spread over everything, not piled up in the middle.
  const [one, other] = [noise(), noise()]
  for (let i = 0; i < 999; i++) other()
  const wide = (await heard(12, () => [0.2 * one(), 0.2 * other()]))(9)
  const middle = wide.across().slice(14, 19).reduce((sum, share) => sum + share, 0)
  assert.ok(middle < 0.25, `${middle} of a wide sound is in the middle five positions`)
  // And one side flipped is as wide as it gets, with 50L and 50R at two thirds of the rest.
  const value = noise()
  const flipped = (await heard(8, () => { const now = 0.2 * value(); return [now, -now] }))(1).across()
  for (const [at, share] of flipped.entries()) assert.ok(Math.abs(share / ((at === 0 || at === 32 ? 2 : 3) / 97) - 1) < 0.02, `flipped, position ${at}: ${share}`)
}

export async function tryAudio() {
  tryNumbers()
  await tryPlacing()
}
