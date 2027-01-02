import { copiesFor } from './copies'
import type { Following } from './follow'
import type { Copy } from './hearing'
import { inputsFor } from './inputs'
import { ownFilesIn } from './leftovers'
import { listFor, type List } from './list'
import { listening, type Listening, type Tables } from './listening/index'
import { openingFor } from './opening'
import { pictureFor, type PictureWindow } from './picture'
import type { ChooseForAnInput, LiveSet, Of } from './port'
import { wording } from './wording'

export const listeningRow = 3
const checksWhoIsInChargeEvery = 200
/** Another copy says every second what it hears. Without anything new for this long, it is done with what it could do. */
const isStuckAfter = 10_000
const looking = 'Looking at your song. This can take several seconds.'
/** Reading the song can hold Live up, and with it a page that is opening. So it waits for the page, but not for long. */
const pageGoesFirstFor = 2000
/** So that a copy that came later knows it too. */
const saysWhatIsHeardEvery = 1000

type Around = {
  readonly name: string
  /** Never the same for two that started apart, because all Lives on a computer write in one folder. It begins with an s. */
  readonly session: string
  readonly choose: ChooseForAnInput
  readonly tablesOf: (copy: string) => Tables
  readonly window: PictureWindow
  readonly say: Parameters<typeof copiesFor>[0]['say'] & {
    readonly setUp: () => void
    readonly open: () => void
    /** What the one in charge hears, and what helps. */
    readonly hearing: (words: string) => void
  }
}

export type Tool = ReturnType<typeof toolFor>
export function toolFor(live: LiveSet, { name, session, choose, tablesOf, window, say }: Around) {
  const inputs = inputsFor(live, choose)
  const { now, after } = live
  const filesAre = `${name}-${session}`
  const picture = pictureFor({ name: filesAre, now, after, window })
  let isStopped = false
  const afterIfThere = (milliseconds: number, work: () => void) => { after(milliseconds, () => { if (!isStopped) work() }) }
  const copies = copiesFor({ name, say, now, after: afterIfThere, places: inputs.places, hears: inputs.hears, isOn: inputs.isOn, fill: inputs.fill })
  let ears: Record<string, { readonly sampleRate: number; readonly listening: ReturnType<typeof listening> } | undefined> = {}
  let list: List | undefined
  let ownFiles: ReturnType<typeof ownFilesIn> | undefined
  let isPressedTooEarly = false
  /** What Set up is doing in all copies: how many will be heard, and when that last went up. Playing ends it, however short. */
  let connecting: { readonly until: number; readonly heard: number; readonly at: number; readonly timesPlayed: number } | undefined
  /** When the picture was asked for on any copy, if that could not be done yet. */
  let pressedAt: number | undefined
  let isAskedFor = false
  /** When Set up was pressed on any copy, until it is done. */
  let setUpPressedAt: number | undefined
  let openedItselfAt = -Infinity
  let said = { words: '', at: -Infinity }
  let heardFromTheOther = 'Starting.'

  function earsOf(copy: string, sampleRate: number): Listening | undefined {
    if (sampleRate === 0) return undefined
    const known = ears[copy]?.sampleRate === sampleRate ? ears[copy] : { sampleRate, listening: listening(tablesOf(copy), sampleRate) }
    ears[copy] = known
    return known.listening === 'sample rate too high' ? undefined : known.listening
  }
  /** Each track is heard by one input only: a duplicated Panner hears the same ones as the first. */
  function heardCopies(): readonly Copy[] {
    const found: Copy[] = []
    const isHeard: Record<Of, boolean> = {}
    const ofOneInput = (id: Of | undefined) => {
      if (id === undefined || isHeard[id]) return undefined
      isHeard[id] = true
      return id
    }
    for (const { name: its, sampleRate, hears, on } of copies.all()) {
      const itsEars = earsOf(its, sampleRate)
      if (itsEars) found.push({ name: its, ears: itsEars, inputs: hears.map(ofOneInput), otherIsOn: its === name ? undefined : on })
    }
    return found
  }
  const isAnotherInCharge = () => !copies.isInCharge() && copies.all().some(({ isInCharge }) => isInCharge)
  function openPicture(): void {
    pressedAt = copies.isInCharge() ? undefined : now()
    if (copies.isInCharge()) picture.open()
  }
  openingFor({ live, after: afterIfThere, isSettled: () => isAskedFor || isAnotherInCharge(), open: () => {
    openedItselfAt = now()
    copies.takeCharge()
    picture.open()
  } })
  function sayWhatIsHeard(): void {
    if (!list || copies.all().length < 2) return
    const words = listeningText()
    if (words === said.words && now() - said.at < saysWhatIsHeardEvery) return
    said = { words, at: now() }
    say.hearing(words)
  }
  function checkWhoIsInCharge(): void {
    if (isStopped) return
    after(checksWhoIsInChargeEvery, checkWhoIsInCharge)
    // The other one is there, so the picture opens there. One that was just deleted says nothing any more.
    if (pressedAt !== undefined && copies.anotherLedAt() > pressedAt) pressedAt = undefined
    if (setUpPressedAt !== undefined && copies.anotherLedAt() > setUpPressedAt) setUpPressedAt = undefined
    if (list?.isPlaying() !== true) isPressedTooEarly = false
    setUp()
    checkConnecting()
    sayWhatIsHeard()
    if (!list && !picture.isThere() && now() - openedItselfAt < pageGoesFirstFor) return
    if (copies.isInCharge() === (list !== undefined)) return
    list?.stop()
    ears = {}
    connecting = undefined
    picture.start()
    list = copies.isInCharge() ? listFor(live, heardCopies, picture.note, whatIsMissing) : undefined
    if (list) ownFiles = ownFiles ?? ownFilesIn({ name: filesAre, now, after: afterIfThere, window, isThere: (copy) => copies.all().some(({ name }) => name === copy) })
    if (pressedAt !== undefined) openPicture()
  }

  /** The one in charge does it, as soon as it knows the set and what each copy hears. */
  function setUp(): void {
    const sources = list?.sources()
    if (setUpPressedAt === undefined || !list || !sources || copies.all().some(({ hears }) => hears.length === 0)) return
    setUpPressedAt = undefined
    if (list.isPlaying()) {
      isPressedTooEarly = true
      return
    }
    const doNotFit = copies.setUp(sources, list.isOn())
    connecting = { until: sources.length - doNotFit, heard: nowHears()?.heard ?? 0, at: now(), timesPlayed: list.timesPlayed() }
  }
  function checkConnecting(): void {
    if (!connecting) return
    const { heard = 0 } = nowHears() ?? {}
    if (heard > connecting.heard) connecting = { ...connecting, heard, at: now() }
    const goesOn = inputs.isFilling() || (copies.all().length > 1 && heard < connecting.until && now() - connecting.at < isStuckAfter)
    if (!goesOn || list?.timesPlayed() !== connecting.timesPlayed) connecting = undefined
  }

  /** What the device and the page say while something is missing, and what to do then. */
  function whatIsMissing(): string {
    const all = copies.all()
    const tooHigh = all.filter(({ name }) => ears[name]?.listening === 'sample rate too high')[0]
    if (tooHigh) return `Panner cannot hear a set at ${tooHigh.sampleRate} Hz. Set it to 44100 or 48000 in Live's Audio settings.`
    if (all.every(({ sampleRate }) => sampleRate === 0)) return 'Waiting for the sound. Is the audio on?'
    const hears = nowHears()
    if (!list || !hears) return ''
    const { heard, of, isOnASound } = hears
    if (connecting) return `Connecting: ${heard} of ${of}. Don't press play yet.`
    if (of === 0) return 'There is nothing to hear yet. Add a track with sound.'
    const sits = isOnASound ? ' Panner sits on a track with sound, so it can\'t hear that one. Move Panner to an empty track.' : ''
    const isMissingMore = heard + (isOnASound ? 1 : 0) < of
    if (isMissingMore && isPressedTooEarly) return wording.pressedWhilePlaying
    return heard === of ? '' : `Hears ${heard} of ${of} tracks, groups and returns.${isMissingMore ? ` ${whatHelps(all.length)}` : ''}${sits}`
  }
  function listeningText(): string {
    const missing = whatIsMissing()
    if (!list || missing !== '') return missing
    if (!list.sources()) return looking
    const solo = list.isSoloElsewhere() ? " A track that Panner can't hear is soloed. Until you turn that off, nothing you play counts." : ''
    const { bars, tooLate, liveWasBusy, leftOutToKeepUp, longestPieceInQuarters } = list.heard()
    const inLongerPieces = longestPieceInQuarters > 2 ? ', some only as a whole to keep up' : ', some only in halves of a bar to keep up'
    const keepingUp = `${longestPieceInQuarters > 1 ? inLongerPieces : ''}${leftOutToKeepUp > 0 ? `, ${leftOutToKeepUp} pieces left out to keep up` : ''}`
    const sofar = bars > 0 ? ` Heard ${bars} full bar${bars === 1 ? '' : 's'} so far, repeats included` : ' No full bar yet'
    const limits = `${keepingUp}${tooLate > 0 ? `, ${tooLate} sounds read too late` : ''}${liveWasBusy > 0 ? `, ${liveWasBusy} left out because Live was busy` : ''}`
    return `Hears all ${nowHears()?.of ?? 0} tracks, groups and returns.${bars > 0 || limits !== '' ? `${sofar}${limits}.` : ''}${solo}`
  }
  function nowHears() {
    if (!list?.sources()) return undefined
    return list.hears(copies.all().reduce<readonly (Of | undefined)[]>((inputs, { hears }) => inputs.concat(hears), []))
  }
  function whatHelps(copiesNow: number): string {
    const isPlaying = list?.isPlaying() === true
    const inEach = inputs.hears().length - 1
    const copiesMore = inEach > 0 ? Math.ceil((list?.sources()?.length ?? 0) / inEach) - copiesNow : 0
    return copiesMore <= 0 ? wording.connect(isPlaying) : wording.addCopies(copiesMore, isPlaying)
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
    on: copies.on,
    fill: copies.fill,
    setSampleRate: copies.setSampleRate,
    /** Any copy can be pressed, and each of them is told. */
    setUp: say.setUp,
    setUpPressed: () => {
      setUpPressedAt = now()
      setUp()
    },
    screen: (): readonly string[] => {
      if (!list) return isAnotherInCharge() ? ['Another copy is in charge. This one hears more tracks for it.', '', '', heardFromTheOther] : ['Starting.', '', '', 'Starting.']
      const lines = list.screen()
      return lines.length > listeningRow ? lines.map((line, i) => (i === listeningRow ? listeningText() : line)) : [...lines, '', '', listeningText()]
    },
    report: () => (list ? [listeningText(), ...costOfHearing(list.heard()), `In the order of the set: ${inputs.places().join(' ')}`, ...list.report()] : ['Another copy of Panner is in charge.']),
    /** Any copy can be clicked. Each of them is told, and the one in charge opens it. */
    openPicture: say.open,
    openPressed: () => {
      isAskedFor = true
      openPicture()
    },
    hearing: (words: string) => { heardFromTheOther = words },
    windowSays: picture.hears,
    picture: picture.report,
    playthrough: () => list?.playthrough() ?? [],
    firstLook: () => list?.firstLook() ?? 0,
    stop: () => {
      isStopped = true
      picture.stop()
      ownFiles?.stop()
      list?.stop()
      inputs.stop()
    },
  }
}
