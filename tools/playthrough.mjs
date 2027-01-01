const spots = 60 * 33

/** @param {readonly string[]} lines @returns {unknown[]} the messages for core, as they were sent */
export function messagesIn(lines) {
  return lines.filter((line) => line.startsWith('{')).map((line) => {
    /** @type {unknown} */
    const message = JSON.parse(line)
    if (typeof message !== 'object' || message === null || !('sound' in message)) return message
    const sound = Array.from({ length: spots }, () => 0)
    for (const spot of String(message.sound).split(' ').filter((text) => text !== '')) {
      const [at, level] = spot.split(':').map(Number)
      sound[at ?? 0] = 10 ** ((level ?? 0) / 10)
    }
    return { ...message, sound }
  })
}
