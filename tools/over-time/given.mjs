// What comes from a file, another thread or the page is looked at before it is used.

/** @param {unknown} given @returns {Record<string, unknown>} */
export function fieldsOf(given) {
  if (typeof given !== 'object' || given === null) throw new Error(`Something with fields was expected, not ${String(given)}`)
  return { ...given }
}
/** @param {Record<string, unknown>} fields @param {string} name */
export function numberIn(fields, name) {
  const value = fields[name]
  if (typeof value !== 'number') throw new Error(`"${name}" has to be a number, not ${typeof value}`)
  return value
}
/** @param {Record<string, unknown>} fields @param {string} name */
export function textIn(fields, name) {
  const value = fields[name]
  if (typeof value !== 'string') throw new Error(`"${name}" has to be a text, not ${typeof value}`)
  return value
}
/** @param {unknown} given @returns {unknown[]} */
export function listOf(given) {
  if (!Array.isArray(given)) throw new Error(`A list was expected, not ${typeof given}`)
  return given
}
