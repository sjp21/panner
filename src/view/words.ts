import type { Picture } from '../core'

const count = (number: number, one: string) => `${number} ${one}${number === 1 ? '' : 's'}`

/** What the line under the picture says. */
export function wordsFor({ shows, oldest, soloed, reverbBehind, moving, cannotShow, label }: Picture): string {
  const what = oldest === 'nothing heard yet' ? soloed.length > 0 ? 'Nothing heard in this solo yet.' : 'Nothing heard yet. Press play.'
    : shows.kind === 'right now' ? 'Playing now.' : `Stopped: the loudest of ${count(shows.barsHeard, 'bar')} heard.`
  return [
    what,
    reverbBehind ? 'Reverb is from before your last change. Replay to update.' : '',
    moving.length > 0 ? `Left out while you move it: ${moving.map(label).join(', ')}.` : '',
    cannotShow.length > 0 ? `${count(cannotShow.length, 'track')} cannot be shown.` : '',
  ].filter((text) => text !== '').join(' ')
}

/** What the tag of the selected track says. */
export function nameFor({ selected, track, label }: Picture, isOutlined: boolean): string {
  if (selected === 'none') return ''
  const found = track(selected)
  const why = found === 'not heard' ? ': not heard yet' : found.spread === 'silent' ? ': silent' : isOutlined ? '' : ': too quiet to show'
  return label(selected) + why
}
