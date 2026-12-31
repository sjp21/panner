import type { Sent, SentMeasured } from './messages'

const mostKept = 3000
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
  let kept = 0
  let leftOut = 0

  function withoutNames(message: Sent): Sent {
    if (message.kind !== 'sources') return message
    const list = message.list.map((one) => ({ ...one, label: withoutNameOf(one.id) }))
    return { ...message, list, groups: message.groups.map((one) => ({ ...one, label: withoutNameOf(one.id) })) }
  }
  function lineOf(message: Sent): string {
    const measured = measuredIn(message)
    return JSON.stringify(measured ? { ...measured, sound: soundText(measured.sound) } : withoutNames(message))
  }

  return {
    note: (message: Sent) => {
      const isMeasured = measuredIn(message) !== undefined
      if (isMeasured && kept >= mostKept) {
        leftOut++
        return
      }
      if (message.kind === 'playback' && message.playing) {
        sinceStart = ['clock', 'song', 'loop brace', 'sources'].concat(Object.keys(latest).filter((key) => key.indexOf('mixer moved') === 0)).map((key) => latest[key]).filter((one) => one !== undefined).map(lineOf)
        kept = leftOut = 0
      }
      if (isMeasured) kept++
      else latest[message.kind === 'mixer moved' ? `mixer moved ${message.of}` : message.kind] = message
      sinceStart.push(lineOf(message))
    },
    kept: () => kept,
    lines: () => [`${kept} measured, ${leftOut} left out`, ...sinceStart],
  }
}
