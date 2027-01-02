// The right answers, packed: steps from one moment to the next, in hundredths of a dB. Here they become the files that the judge reads.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fieldsOf, numberIn } from './given.mjs'

const spots = 60 * 101

/**
 * @param {string} file
 * @param {string} folder
 */
export function unpack(file, folder) {
  const all = gunzipSync(readFileSync(file))
  const headed = 4 + all.readUInt32LE(0)
  const head = all.subarray(4, headed)
  const count = numberIn(fieldsOf(JSON.parse(head.toString())), 'moments') * spots
  if (all.length !== headed + 10 * count) throw new Error(`${file} is not whole.`)
  mkdirSync(folder, { recursive: true })
  writeFileSync(`${folder}/answers.json`, head)
  let at = headed
  for (const name of ['level', 'lo', 'hi', 'margin']) {
    const now = new Int16Array(spots)
    const values = new Float32Array(count)
    for (let i = 0; i < count; i++, at += 2) {
      const value = (now[i % spots] ?? NaN) + all.readInt16LE(at)
      now[i % spots] = value
      // The page gives everything above 0 dB the top color: INTERFACE.md, "The moving picture".
      values[i] = Math.min(value / 100, name === 'margin' ? Infinity : 0)
    }
    writeFileSync(`${folder}/${name}.f32`, Buffer.from(values.buffer))
  }
  for (const name of ['kind', 'judge']) {
    writeFileSync(`${folder}/${name}.u8`, all.subarray(at, at + count))
    at += count
  }
}
