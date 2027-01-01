const spots = 60 * 33

/** @param {readonly number[]} numbers @returns {string} the text that src/live/in-numbers.ts put into them */
export const textIn = (numbers) => Buffer.from(Int32Array.from(numbers).buffer).toString('latin1')

/** @param {string} sound @returns {[number, number][]} each spot and its level in dB */
function spotsIn(sound) {
  const isFromBefore2027 = /^\d+:-?\d+\.\d(?: |$)/.test(sound)
  if (isFromBefore2027) return sound.split(' ').map((spot) => [Number(spot.split(':')[0]), Number(spot.split(':')[1])])
  return (sound.match(/.{4}/g) ?? []).map((four) => {
    const number = [...four].reduceRight((sum, letter) => sum * 57 + letter.charCodeAt(0) - 35, 0)
    return [Math.floor(number / 5331), (number % 5331 - 4500) / 10]
  })
}

/** @param {readonly string[]} lines @returns {unknown[]} the messages for core, as they were sent */
export function messagesIn(lines) {
  return lines.filter((line) => line.startsWith('{')).map((line) => {
    /** @type {unknown} */
    const message = JSON.parse(line)
    if (typeof message !== 'object' || message === null || !('sound' in message)) return message
    const sound = Array.from({ length: spots }, () => 0)
    for (const [at, level] of spotsIn(String(message.sound))) sound[at] = 10 ** (level / 10)
    return { ...message, sound }
  })
}
