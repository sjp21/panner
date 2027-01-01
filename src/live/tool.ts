import { copiesFor } from './copies'
import type { Following } from './follow'
import type { Copy } from './hearing'
import { inputsFor } from './inputs'
import { listFor, type List } from './list'
import { listening, type Listening, type Tables } from './listening/index'
import { pictureFor, type PictureWindow } from './picture'
import type { ChooseForAnInput, LiveSet } from './port'

export const listeningRow = 3
const checksWhoIsInChargeEvery = 200

type Around = {
  readonly name: string
  readonly choose: ChooseForAnInput
  readonly tablesOf: (copy: string) => Tables
  readonly window: PictureWindow
  readonly say: Parameters<typeof copiesFor>[0]['say']
}

export type Tool = ReturnType<typeof toolFor>
export function toolFor(live: LiveSet, { name, choose, tablesOf, window, say }: Around) {
  const inputs = inputsFor(live, choose)
  const { now, after } = live
  const picture = pictureFor({ name, now, after, window })
  let isStopped = false
  const copies = copiesFor({ name, say, now, after: (milliseconds, work) => { after(milliseconds, () => { if (!isStopped) work() }) }, places: inputs.places, hears: inputs.hears, fill: inputs.fill })
  let ears: Record<string, { readonly sampleRate: number; readonly listening: ReturnType<typeof listening> } | undefined> = {}
  let list: List | undefined
  let answer: string | undefined

  function earsOf(copy: string, sampleRate: number): Listening | undefined {
    if (sampleRate === 0) return undefined
    const known = ears[copy]?.sampleRate === sampleRate ? ears[copy] : { sampleRate, listening: listening(tablesOf(copy), sampleRate) }
    ears[copy] = known
    return known.listening === 'sample rate too high' ? undefined : known.listening
  }
  function heardCopies(): readonly Copy[] {
    const found: Copy[] = []
    for (const { name, sampleRate, hears } of copies.all()) {
      const itsEars = earsOf(name, sampleRate)
      if (itsEars) found.push({ name, ears: itsEars, inputs: hears })
    }
    return found
  }
  function checkWhoIsInCharge(): void {
    if (isStopped) return
    after(checksWhoIsInChargeEvery, checkWhoIsInCharge)
    if (copies.isInCharge() === (list !== undefined)) return
    list?.stop()
    ears = {}
    picture.start()
    list = copies.isInCharge() ? listFor(live, heardCopies, picture.note) : undefined
  }

  function listeningText(): string {
    const all = copies.all()
    const tooHigh = all.filter(({ name }) => ears[name]?.listening === 'sample rate too high')[0]
    if (tooHigh) return `Panner cannot hear a set at ${tooHigh.sampleRate} Hz. Set it to 44100 or 48000 in Live's Audio settings.`
    if (all.every(({ sampleRate }) => sampleRate === 0)) return 'Waiting for the sound. Is the audio on?'
    const sources = list?.sources()
    if (!list || !sources) return ''
    const heard = sources.filter((id) => all.some(({ hears }) => hears.indexOf(id) >= 0)).length
    const { bars, tooLate, liveWasBusy, leftOutToKeepUp, longestPieceInQuarters } = list.heard()
    const inLongerPieces = longestPieceInQuarters > 2 ? ', some only as a whole to keep up' : ', some only in halves of a bar to keep up'
    const keepingUp = `${longestPieceInQuarters > 1 ? inLongerPieces : ''}${leftOutToKeepUp > 0 ? `, ${leftOutToKeepUp} pieces left out to keep up` : ''}`
    if (heard < sources.length) return answer ?? `Hears ${heard} of ${sources.length} tracks, groups and returns. Stop playback and press Set up.`
    return `Hears all ${sources.length} tracks, groups and returns. ${bars} full bars heard${keepingUp}${tooLate > 0 ? `, ${tooLate} sounds read too late` : ''}${liveWasBusy > 0 ? `, ${liveWasBusy} left out because Live was busy` : ''}.`
  }

  function costOfHearing({ soundsNotSilent, workOnThem, longestWork, sent, waitedToBeSent, longestWait }: ReturnType<Following['heard']>): readonly string[] {
    return [
      `Work on what was heard: ${workOnThem} ms for ${soundsNotSilent} sounds, one input at most ${longestWork} ms`,
      `Sent after its piece of the bar ended: ${Math.round(waitedToBeSent / Math.max(1, sent))} ms on average, ${longestWait} at most`,
    ]
  }

  checkWhoIsInCharge()
  return {
    here: copies.here,
    fill: copies.fill,
    setSampleRate: copies.setSampleRate,
    setUp: () => {
      const sources = list?.sources()
      if (!list || !sources) return
      if (list.isPlaying()) {
        answer = 'Stop playback first. Then press Set up.'
        return
      }
      const doNotFit = copies.setUp(sources)
      answer = doNotFit > 0 ? `${doNotFit} tracks, groups and returns do not fit. Add another copy of Panner next to this one, and press Set up again.` : undefined
    },
    screen: (): readonly string[] => {
      if (!list) return [copies.all().some(({ isInCharge }) => isInCharge) ? 'Another copy of Panner is in charge. This one hears more tracks for it. Open the picture there.' : 'Starting.']
      return list.screen().map((line, i) => (i === listeningRow ? listeningText() : line))
    },
    report: () => (list ? [listeningText(), ...costOfHearing(list.heard()), `In the order of the set: ${inputs.places().join(' ')}`, ...list.report()] : ['Another copy of Panner is in charge.']),
    openPicture: () => { if (list) picture.open() },
    windowSays: picture.hears,
    picture: picture.report,
    playthrough: () => list?.playthrough() ?? [],
    firstLook: () => list?.firstLook() ?? 0,
    stop: () => {
      isStopped = true
      picture.stop()
      list?.stop()
      inputs.stop()
    },
  }
}
