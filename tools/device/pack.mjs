// Puts a patch and its script in one .amxd file. The layout was copied from Cycling '74's own devices, which this method
// rebuilds byte for byte. Devices made this way have run in Live 11.3.43.

const number = (/** @type {number} */ n) => {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(n)
  return bytes
}
const field = (/** @type {string} */ tag, /** @type {Buffer} */ value) => Buffer.concat([Buffer.from(tag), number(8 + value.length), value])
const name = (/** @type {string} */ text) => {
  const bytes = Buffer.from(`${text}\0`)
  return Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)])
}
const little = (/** @type {number} */ n) => Buffer.from(number(n)).reverse()

/**
 * @param {readonly { name: string, kind: 'JSON' | 'TEXT', data: string }[]} files the device itself first
 * @returns {Buffer}
 */
function pack(files) {
  const bodies = files.map(({ data }) => Buffer.from(data))
  let at = 16
  const entries = files.map((file, i) => {
    const size = bodies[i]?.length ?? 0
    const entry = Buffer.concat([
      field('type', Buffer.from(file.kind)), field('fnam', name(file.name)), field('sz32', number(size)), field('of32', number(at)),
      field('vers', number(0)), field('flag', number(i === 0 ? 17 : 0)), field('mdat', number(0xdfeaf784)),
    ])
    at += size
    return field('dire', entry)
  })
  const chunk = Buffer.concat([Buffer.from('mx@c'), number(16), number(0), number(at), ...bodies, field('dlst', Buffer.concat(entries))])
  return Buffer.concat([Buffer.from('ampf'), little(4), Buffer.from('aaaa'), Buffer.from('meta'), little(4), little(7), Buffer.from('ptch'), little(chunk.length), chunk])
}

/**
 * @param {string} name @param {object} patcher
 * @param {{ readonly name: string, readonly code: string }} script
 * @param {readonly { readonly name: string, readonly patch: object }[]} [abstractions]
 */
export function packDevice(name, patcher, script, abstractions = []) {
  const asPatch = (/** @type {object} */ patch) => `${JSON.stringify({ patcher: patch }, null, 1)}\n\0`
  const patches = [{ name, patch: patcher }, ...abstractions].map((one) => /** @type {const} */ ({ name: one.name, kind: 'JSON', data: asPatch(one.patch) }))
  const canChangeTheSet = /live\.(?:object|remote~|path|observer)/.exec(patches.map(({ data }) => data).join())
  if (canChangeTheSet) throw new Error(`The patch holds ${canChangeTheSet[0]}, which can change the user's set or is not needed.`)
  return pack([...patches, { name: script.name, kind: 'TEXT', data: script.code }])
}
