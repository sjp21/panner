import type { Dark, Doubt, Picture } from '../core'

type Open = Extract<Dark, { state: 'open' }>

const count = (number: number, one: string) => `${number} ${one}${number === 1 ? '' : 's'}`

function namesOf([one = '', other, ...more]: readonly string[]): string {
  return other === undefined ? one : more.length === 0 ? `${one} and ${other}` : `${one}, ${other} and ${more.length} more`
}
/** "bars 1, 3 and 5 to 7". */
export function nameOfBars(bars: readonly number[]): string {
  const sorted = [...bars].sort((a, b) => a - b)
  const parts = sorted.flatMap((bar, i) => {
    if (sorted[i - 1] === bar - 1 && sorted[i + 1] === bar + 1) return []
    return sorted[i - 1] === bar - 1 && sorted[i - 2] === bar - 2 ? [`to ${bar}`] : [String(bar)]
  }).reduce<readonly string[]>((done, part) => (part.startsWith('to') ? [...done.slice(0, -1), `${done[done.length - 1] ?? ''} ${part}`] : [...done, part]), [])
  const [last = '', ...before] = [...parts].reverse()
  return `${bars.length === 1 ? 'bar' : 'bars'} ${before.length === 0 ? '' : `${before.reverse().join(', ')} and `}${last}`
}
/** What is soloed, by name. */
const soloOf = ({ soloed, label }: Picture): string => (soloed.length === 0 ? '' : `Solo: ${namesOf(soloed.map(label))}.`)

const sitsOnIt = ({ sitsOn, label }: Picture) => `Panner sits on ${sitsOn === 'none' ? 'it' : label(sitsOn)}, so it can't hear it. Move Panner to an empty track.`

/** Said while the song plays, because what is heard then is not in the song. */
function whyItDoesNotCount({ shows, sessionClips }: Picture): string {
  if (shows.kind !== 'right now') return ''
  if (sessionClips.isArrangementEmpty) return "This doesn't count, because your Arrangement is empty."
  return sessionClips.arePlaying ? "This doesn't count, because clips from the Session view play. Press Back to Arrangement in Live." : ''
}
function whatSessionClipsHide({ sessionClips: { arePlaying, in: bars } }: Picture): string {
  const again = `play ${bars.length === 1 ? 'it' : 'them'} again.`
  return `Clips from the Session view played in ${nameOfBars(bars)}, and Panner only knows the Arrangement. ${arePlaying ? `Press Back to Arrangement in Live, then ${again}` : again.charAt(0).toUpperCase() + again.slice(1)}`
}

const tooQuietWords = 'What plays is too quiet to show next to the loudest bar you played. If that bar was an accident, play it again.'
const soloElsewhereWords = "A track that Panner can't hear is soloed. Until you turn that off, nothing you play counts."

/** Why there is nothing to see yet, and what helps. While something isn't connected, only the device knows that. */
function whyNothing({ listening, help, isPlaying, soloed, soloElsewhere }: Picture): string {
  const isSolo = soloed.length > 0
  if (listening === 'not known yet') return 'Panner is still finding out which tracks it hears.'
  if (isSolo && listening.of === 0) return 'There is nothing to hear in it.'
  if (help !== '') return help
  if (soloElsewhere) return soloElsewhereWords
  if (isPlaying) return 'Listening. The picture comes after the first full beat.'
  return `Nothing heard ${isSolo ? 'in this solo ' : ''}yet.${listening.heard < listening.of ? '' : ' Press play.'}`
}

/** What the line under the picture says. */
export function wordsFor(picture: Picture): string {
  const { shows, oldest, isPlaying, listening, reverbBehind, moving, cannotShow, soloElsewhere, sessionClips, help, dark, label } = picture
  const isPlayingForNothing = isPlaying && listening !== 'not known yet' && listening.heard === 0
  const loudest = (barsHeard: number, barsTotal: number) => `the loudest at each spot. ${barsHeard} of ${count(barsTotal, 'bar')} heard${sessionClips.in.length === 0 ? '' : `, and ${sessionClips.in.length} with clips from the Session view`}.`
  const what = shows.kind === 'right now' ? 'Playing now.'
    : oldest === 'nothing heard yet' || isPlayingForNothing ? whyNothing(picture)
    : help !== '' && !isPlaying ? `${help} Stopped: ${loudest(shows.barsHeard, shows.barsTotal)}`
    : soloElsewhere ? `${soloElsewhereWords} ${isPlaying ? 'You see' : 'Stopped:'} ${loudest(shows.barsHeard, shows.barsTotal)}`
    : isPlaying ? `Listening. Until the first full beat, you see ${loudest(shows.barsHeard, shows.barsTotal)}` : `Stopped: ${loudest(shows.barsHeard, shows.barsTotal)}`
  return [
    soloOf(picture),
    what,
    whyItDoesNotCount(picture),
    dark.state === 'not known' && dark.why === 'too quiet to show' ? tooQuietWords : '',
    reverbBehind ? 'Reverb is from before your last change. Replay to update.' : '',
    cannotShow.length > 0 ? `${count(cannotShow.length, 'track')} cannot be shown.` : '',
    moving.length > 0 ? `Left out while you move it: ${moving.map(label).join(', ')}.` : '',
  ].filter((text) => text !== '').join(' ')
}

/** What the tag of the selected track says. */
export function nameFor({ selected, track, label }: Picture, isOutlined: boolean): string {
  if (selected === 'none') return ''
  const found = track(selected)
  const why = found === 'not heard' ? ': not heard yet' : found.spread === 'silent' ? ': silent' : isOutlined ? '' : ': too quiet to show'
  return label(selected) + why
}

/** How much of the song the tool hears, for as long as that is not all of it. With a solo on, of what is soloed. */
export const heardOf = ({ listening, soloed }: Picture): string =>
  (listening === 'not known yet' || listening.heard === listening.of ? '' : `${listening.heard} of ${listening.of} heard${soloed.length > 0 ? ' in this solo' : ''}`)

/** Why a dark spot is not known. */
export function whyNotKnown(why: Doubt, picture: Picture): string {
  const reasons: Record<Doubt, string> = {
    'nothing heard yet': whyNothing(picture),
    'not told what is heard': 'Panner is still finding out which tracks it hears.',
    'Panner sits on it': sitsOnIt(picture),
    'not all heard': `Only ${heardOf(picture)}. The others may sound here.`,
    'the Arrangement is empty': "Your Arrangement is empty. Panner can only say what is open in there, not in the Session view.",
    'Session clips played': whatSessionClipsHide(picture),
    'heard too late': picture.isPlaying ? 'Not every track was heard yet since you pressed play.' : 'Not every track was heard in the bars you see. Play them again.',
    'beats are missing': 'Panner missed the last few beats. Something new may sound here.',
    'only silence': "Nothing sounded in the bars you played. If your song isn't silent there, Panner isn't hearing it.",
    'takes in what changed': `What ${namesOf(picture.takesInChanged.map(picture.label))} ${picture.takesInChanged.length === 1 ? 'takes' : 'take'} in from other tracks has changed since you played it. Play it again.`,
    'changed since heard': 'Something has changed since you played it. Play it again.',
    'still checking': 'Panner is checking what changed. In a big song that can take a few minutes.',
    'being moved': 'You are moving a track, so it is left out for now.',
    'cannot be shown': 'A track that cannot be shown may sound here.',
    'the loudest changed': 'You changed the loudest part since you played it, so something quiet may be hidden here. Play that part again.',
    'too quiet to show': tooQuietWords,
  }
  return reasons[why]
}

function openWhere(where: Open['in'], isSolo: boolean): string {
  switch (where.kind) {
    case 'every bar': return isSolo ? 'open in this solo' : 'open'
    case 'bars heard': return `open in the ${count(where.heard, 'bar')} heard${isSolo ? ' of this solo' : ''}`
    case 'right now': return `open right now${isSolo ? ' in this solo' : ''}`
  }
}
/** What a dark spot is, and everything that limits it. */
const openAs = ({ in: where, isSolo, isReverbBehind }: Open): string => openWhere(where, isSolo) + (isReverbBehind ? ', apart from reverb' : '')

/** What the card says of an open spot. */
export function openWords(open: Open, picture: Picture): { readonly words: string; readonly why: string } {
  const words = openAs(open)
  return {
    words: words.charAt(0).toUpperCase() + words.slice(1),
    why: [
      open.isSolo ? `${soloOf(picture)} The rest of the song may sound here.` : '',
      open.isReverbBehind && open.in.kind !== 'right now' ? 'Play it again.' : '',
    ].filter((text) => text !== '').join(' '),
  }
}

/** What the color key says about dark: in the line, and under the dark end. */
export function keyFor(dark: Dark): { readonly line: string; readonly end: string } {
  switch (dark.state) {
    case 'open': return { line: `Bright is loud. Dark is ${openAs(dark)}.`, end: openAs(dark) === 'open' ? 'Open' : 'Dark' }
    case 'not known': return { line: 'Bright is loud. Dark is not known yet.', end: 'Not known' }
  }
}
