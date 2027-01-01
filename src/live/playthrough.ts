import type { Sent, SentMeasured } from './messages'

const mostKept = 20_000
const quietestKept = 1e-6

function soundText(sound: readonly number[]): string {
  const loudest = sound.reduce((most, energy) => Math.max(most, energy), 0)
  const spots: string[] = []
  sound.forEach((energy, i) => { if (energy > loudest * quietestKept) spots.push(`${i}:${(10 * Math.log(energy) / Math.LN10).toFixed(1)}`) })
  return spots.join(' ')
}
const measuredIn = (message: Sent): SentMeasured | undefined => (message.kind === 'measured' || message.kind === 'group measured' ? message : undefined)

export function playthroughRecorder(withoutNameOf: (id: string) => string) {
  const latest: Record<string, Sent | undefined> = {}
  let sinceStart: string[] = []
  let measured = 0
  let leftOut = 0

  function withoutNames(message: Sent): Sent | undefined {
    if (message.kind !== 'sources') return undefined
    const list = message.list.map((one) => ({ ...one, label: withoutNameOf(one.id) }))
    return { ...message, list, groups: message.groups.map((one) => ({ ...one, label: withoutNameOf(one.id) })) }
  }
  function lineOf(message: Sent): string {
    const measured = measuredIn(message)
    return JSON.stringify(measured ? { ...measured, sound: soundText(measured.sound) } : message)
  }
  function lineWithoutNames(message: Sent): string {
    return lineOf(withoutNames(message) ?? message)
  }

  return {
    /** Gives the line with the real names, for the window on the user's own computer. */
    note: (message: Sent): string => {
      const line = lineOf(message)
      const isMeasured = measuredIn(message) !== undefined
      if (message.kind === 'playback' && message.playing) {
        sinceStart = ['clock', 'song', 'loop brace', 'sources', 'solo'].concat(Object.keys(latest).filter((key) => key.indexOf('mixer moved') === 0)).map((key) => latest[key]).filter((one) => one !== undefined).map(lineWithoutNames)
        measured = leftOut = 0
      }
      if (isMeasured) measured++
      else latest[message.kind === 'mixer moved' ? `mixer moved ${message.of}` : message.kind] = message
      if (sinceStart.length < mostKept) sinceStart.push(message.kind === 'sources' ? lineWithoutNames(message) : line)
      else leftOut++
      return line
    },
    lines: () => [`${measured} measured, ${leftOut} messages left out`, ...sinceStart],
  }
}
