/** @typedef {{ from: number, to: number, row: number, position: number, level: number }} Tone */

const partsPerBar = 8
const beatsPerPart = 0.5
const barWithLows = 2
export const beatsOfSong = 16

/** @returns {Tone[]} */
function highs() {
  return [0, 1, 3].flatMap((bar, i) => Array.from({ length: partsPerBar }, (_, part) => {
    const from = bar * 4 + part * beatsPerPart
    return { from, to: from + beatsPerPart, row: 24 + i + 4 * ((part * 3) % partsPerBar), position: ((i * partsPerBar + part) * 13) % 33, level: -12 - (part % 3) * 6 }
  }))
}
const lows = [{ row: 8, position: 6 }, { row: 17, position: 24 }].map((spot) => ({ ...spot, from: barWithLows * 4, to: barWithLows * 4 + 4, level: -18 }))
/** @type {readonly Tone[]} */
export const tones = [...highs(), ...lows]

const fadeInBeats = 0.02
/** @param {number} beat at 120 BPM @returns {readonly [left: number, right: number]} */
export function knownSound(beat) {
  let [left, right] = [0, 0]
  for (const { from, to, row, position, level } of tones) {
    if (beat < from || beat >= to) continue
    const hertz = 20 * 2 ** ((row + 0.5) / 6)
    const fade = Math.min(1, (beat - from) / fadeInBeats, (to - beat) / fadeInBeats)
    const value = 10 ** (level / 20) * fade * Math.sin(Math.PI * hertz * beat)
    const angle = (position / 32) * Math.PI / 2
    left += value * Math.cos(angle)
    right += value * Math.sin(angle)
  }
  return [left, right]
}
/** @param {Tone} tone */
export const energyOf = ({ from, to, level }) => 10 ** (level / 10) / 2 * (to - from - fadeInBeats * 4 / 3) / 2

/** @returns {Buffer} */
export function knownWave() {
  const rate = 48_000
  const frames = beatsOfSong * rate / 2
  const data = Buffer.alloc(frames * 4)
  for (let i = 0; i < frames; i++) knownSound(i / rate * 2).forEach((value, side) => data.writeInt16LE(Math.round(value * 32_767), i * 4 + side * 2))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(2, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 4, 28)
  head.writeUInt16LE(4, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}
