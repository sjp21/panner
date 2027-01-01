import { look, parse, places, receive, rows, start } from '../core'
import { endsOf, insideOf, whereOf } from './around'
import { between } from './glide'
import type { Ground } from './ground'
import { landOf, type Land } from './land'
import { eased } from './numbers'
import type { Answer, Scene, Told } from './scene'
import { spreadOf } from './spread'
import { unpacked } from './unpack'
import { nameFor, wordsFor } from './words'

const waitsForABeat = 300
const [shortestGlide, longestGlide] = [100, 500]
const partOfTheBeat = 0.7
const mostTimes = 20_000
const silence = -1200
const spots = rows.length * places.length

const nothing = new Float32Array(spots)
const silent: Ground = { all: nothing.map(() => -Infinity), wide: nothing, returns: nothing, crest: nothing.map(() => -Infinity), tracks: nothing }

type Target = Pick<Scene, 'file' | 'at' | 'isPlaying' | 'inside' | 'name' | 'words'> & { readonly ground: Ground | undefined }
type Lands = { readonly quick: Land; readonly sharp: Land; readonly flat: Float32Array; readonly width: number }
type Around = { readonly tell: (answer: Answer) => void; readonly now: () => number; readonly after: (milliseconds: number, work: () => void) => void }

const inTenths = (levels: ArrayLike<number>) => rows.map((r) => places.map((p) => Math.max(silence, Math.round((levels[r * places.length + p] ?? NaN) * 10))))
const isSame = (one: Target, other: Target) => one.ground === other.ground && one.isPlaying === other.isPlaying && one.name === other.name && one.words === other.words && one.inside.every((spot, i) => spot === other.inside[i])

/** Hears the messages, and draws the newest picture whenever the one before has been put on the screen. */
export function lookingFor({ tell, now, after }: Around) {
  const fresh = () => start()
  let model = fresh()
  let lands: Lands | undefined
  let newest = { file: 0, at: now() }
  let unseenSince: number | undefined
  let isBeatWhole = true
  let target: Target | undefined
  let from: Ground | undefined
  let onScreen: Ground | undefined
  let glide = { since: 0, for: longestGlide }
  let isNew = false
  let isThere = true
  let isBeingShown = false
  let isPlanned = false
  let lastDraw = 0
  let counts = { taken: 0, refused: 0 }
  const looks: number[] = []
  const draws: number[] = []

  function goOn(): void {
    if (isPlanned) return
    isPlanned = true
    after(0, () => {
      isPlanned = false
      if (!lands || isBeingShown) return
      if (unseenSince !== undefined && (isBeatWhole || now() - unseenSince >= waitsForABeat)) lookAgain()
      if (target && !isThere) draw(target, lands)
    })
  }

  function lookAgain(): void {
    const began = now()
    const picture = look(model)
    const { everywhere, selected, shows } = picture
    const track = selected === 'none' ? 'not heard' : picture.track(selected)
    const inside = track === 'not heard' ? new Uint8Array(spots) : insideOf(track)
    const next: Target = {
      ...newest, isPlaying: shows.kind === 'right now', ground: everywhere === 'nothing heard yet' ? undefined : everywhere,
      inside, name: nameFor(picture, inside.indexOf(1) >= 0), words: wordsFor(picture),
    }
    if (looks.length < mostTimes) looks.push(now() - began)
    unseenSince = undefined
    if (target && isSame(target, next)) return
    glide = { since: now(), for: Math.min(longestGlide, Math.max(shortestGlide, (now() - glide.since) * partOfTheBeat)) }
    target = next
    from = onScreen
    isNew = true
    isThere = false
  }

  function draw({ ground, ...about }: Target, { quick, sharp, flat, width }: Lands): void {
    const began = now()
    const part = from && ground ? Math.min(1, (began + lastDraw - glide.since) / glide.for) : 1
    isThere = part === 1
    onScreen = from && ground ? between(from, ground, eased(0, 1, part)) : ground
    const land = isThere && !about.isPlaying ? sharp : quick
    const drawn = land.draw(onScreen ?? silent)
    tell({ kind: 'scene', ...about, isHeard: ground !== undefined, isNew, isThere, pixels: drawn.pixels, where: whereOf(drawn), ends: endsOf(drawn, width), flat })
    isNew = false
    isBeingShown = true
    if (land === quick) lastDraw = now() - began
    if (draws.length < mostTimes) draws.push(now() - began)
    if (!isThere || about.isPlaying) return
    if (ground) tell({ kind: 'still', file: about.file, at: about.at, levels: inTenths(ground.all) })
    tell({ kind: 'numbers', words: `a look: ${spreadOf(looks)}\na draw: ${spreadOf(draws)}` })
  }

  function hear(raw: unknown): void {
    const message = parse(unpacked(raw))
    if ('refused' in message) {
      counts = { ...counts, refused: counts.refused + 1 }
      tell({ kind: 'trouble', words: `The picture left out a message: ${message.refused}` })
      return
    }
    counts = { ...counts, taken: counts.taken + 1 }
    model = receive(model, message)
  }
  function isChanged(): void {
    if (unseenSince === undefined) {
      unseenSince = now()
      after(waitsForABeat, goOn)
    }
    goOn()
  }

  return (told: Told): void => {
    switch (told.kind) {
      case 'window': {
        const quick = landOf({ ...told, sharpness: 1 })
        lands = { width: told.width, quick, sharp: told.sharpness > 1 ? landOf(told) : quick, flat: whereOf(quick.draw(silent)) }
        isThere = target === undefined
        isChanged()
        return
      }
      case 'begin':
        model = fresh()
        counts = { taken: 0, refused: 0 }
        isBeatWhole = true
        isChanged()
        return
      case 'arrived':
        told.messages.forEach(hear)
        tell({ kind: 'heard', file: told.file, ...counts })
        newest = { file: told.file, at: told.at }
        isBeatWhole = told.isBeatWhole
        isChanged()
        return
      case 'shown':
        isBeingShown = false
        if (!isThere || unseenSince !== undefined) goOn()
    }
  }
}
