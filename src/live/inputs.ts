import { askingFor } from './asking'
import type { ChooseForAnInput, LiveSet, Of, RoutingOfAnInput } from './port'
import { choicesIn, idsIn, numberIn, textIn, withoutNumber, type Choice } from './values'

export const inputPassedOn = 0
const afterTheEffects = 'Post FX'
const unused = 'No Input'
const looksAgainAfter = 20_000
const settlesWithin = 1000
const [liveKeepsAChoiceWithin, triesForEach] = [20, 100]

type Offered = { readonly choice: Choice; readonly source: Of | undefined }
type Named = { readonly id: Of; readonly name: string }

function sourcesBehind(choices: readonly Choice[], sources: readonly Named[]): Offered[] {
  const offered: { choice: Choice; source: Of | undefined }[] = choices.map((choice) => ({ choice, source: undefined }))
  const isFound: Record<Of, boolean> = {}
  const asItIs = (name: string) => name
  for (const [offer, known] of [[asItIs, asItIs], [withoutNumber, asItIs], [asItIs, withoutNumber], [withoutNumber, withoutNumber]] as const) {
    for (const { id, name } of sources) {
      const found = isFound[id] ? undefined : offered.filter(({ choice, source }) => source === undefined && offer(choice.display_name) === known(name))[0]
      if (!found) continue
      found.source = id
      isFound[id] = true
    }
  }
  return offered
}

export function inputsFor(live: LiveSet, choose: ChooseForAnInput) {
  const asking = askingFor(live, () => undefined, () => undefined)
  const { get, later, after } = asking
  let hears: readonly (Of | undefined)[] = []
  let trackOfTool: Of | undefined
  let latestLook = 0
  let filling = 0
  let isFilling = false
  /** By their place, inputs that changed while the song played, and when. What they heard until the stop can be anything. */
  const areDoubted: Record<number, { readonly since: number; readonly hasStopped: boolean } | undefined> = {}

  const inputs = () => idsIn(get('this_device', 'audio_inputs'))
  const places = () => idsIn(get('live_set', 'tracks')).concat(idsIn(get('live_set', 'return_tracks')))
  const isPlaying = () => numberIn(get('live_set', 'is_playing')) === 1
  const chosen = (input: Of, property: RoutingOfAnInput) => choicesIn(get(input, property))[0]

  function readOffered(done: (offered: readonly Offered[], inputs: readonly Of[]) => void): void {
    later(() => {
      const all = inputs()
      let sources = places().map((id) => ({ id, name: '' }))
      asking.findTrackOfTool(() => sources.map(({ id }) => id), (track) => {
        trackOfTool = track
        for (const source of sources) later(() => {
          if (source.id === track || numberIn(get(source.id, 'has_audio_output')) === 0) sources = sources.filter((one) => one !== source)
          else source.name = textIn(get(source.id, 'name'))
        })
        later(() => { done(sourcesBehind(all[0] === undefined ? [] : choicesIn(get(all[0], 'available_routing_types')), sources), all) })
      })
    })
  }
  const doubted = () => Object.keys(areDoubted).map(Number)
  const stopped = () => doubted().filter((place) => areDoubted[place]?.hasStopped)
  function look(): void {
    const thisLook = ++latestLook
    later(() => {
      // Until they were told as lost once, nobody would know it: src/live/copies.ts says every second what each copy hears.
      for (const place of stopped()) if (live.now() - (areDoubted[place]?.since ?? 0) >= settlesWithin) delete areDoubted[place]
    })
    readOffered((offered, all) => {
      const found: (Of | undefined)[] = all.map(() => undefined)
      all.forEach((input, i) => {
        if (i !== inputPassedOn) later(() => {
          const type = chosen(input, 'routing_type')
          if (chosen(input, 'routing_channel')?.display_name === afterTheEffects) found[i] = offered.filter(({ choice }) => choice.identifier === type?.identifier)[0]?.source
        })
      })
      later(() => {
        if (thisLook !== latestLook) return
        hears = found.map((id, place) => (areDoubted[place] === undefined ? id : undefined))
        lookWhenStopped(doubted().length > 0 ? settlesWithin : looksAgainAfter)
      })
    })
  }
  function lookIn(wait: number, isAllowed: () => boolean): void {
    const last = latestLook
    after(wait, () => {
      if (last !== latestLook) return
      if (isAllowed()) look()
      else lookIn(wait, isAllowed)
    })
  }
  const lookWhenStopped = (wait: number) => { lookIn(wait, () => !isPlaying() || stopped().length > 0) }

  function watch(): void {
    const { listen, keepNumber } = asking.hold()
    // A stop can be so short that nobody would see it by looking.
    keepNumber('live_set', 'is_playing', (now) => {
      if (now !== 1) for (const place of doubted()) areDoubted[place] = { since: areDoubted[place]?.since ?? 0, hasStopped: true }
    })
    // A track that is back after an undo is heard again by the same input, and Live says nothing about that input.
    for (const list of ['tracks', 'return_tracks']) later(() => { listen('live_set', list, () => { lookWhenStopped(settlesWithin) }) })
    inputs().forEach((input, place) => {
      if (place === inputPassedOn) return
      for (const property of ['routing_type', 'routing_channel'] as const) later(() => {
        const identifier = () => chosen(input, property)?.identifier
        let last = identifier()
        listen(input, property, () => {
          // Everything is read once the filling is done. After that, any change is one that somebody else made.
          if (isFilling) {
            last = undefined
            return
          }
          later(() => {
            const now = identifier()
            if (now !== last) doubt(place)
            last = now
          })
        })
      })
    })
  }
  function doubt(changed: number): void {
    hears = hears.map((id, place) => (place === changed ? undefined : id))
    if (isPlaying()) {
      areDoubted[changed] = { since: live.now(), hasStopped: false }
      lookWhenStopped(settlesWithin)
    } else {
      latestLook++
      lookIn(settlesWithin, () => true)
    }
  }

  function fill(wanted: readonly (Of | undefined)[]): void {
    const thisFilling = ++filling
    isFilling = true
    readOffered((offered, all) => {
      const jobs = all.map((input, place) => {
        const source = wanted[place]
        return { input, place, isUsed: source !== undefined, type: offered.filter((one) => (source === undefined ? one.choice.display_name === unused : one.source === source))[0]?.choice, triesLeft: triesForEach }
      }).filter(({ place }) => place !== inputPassedOn)
      next()
      function next(): void {
        const [job] = jobs
        if (thisFilling !== filling) return
        if (!job || isPlaying()) {
          after(liveKeepsAChoiceWithin, () => {
            if (thisFilling !== filling) return
            isFilling = false
            look()
          })
          return
        }
        const isDone = !!job.type && isRight(job, job.type)
        if (isDone) hears = hears.map((id, place) => (place === job.place && areDoubted[place] === undefined ? wanted[place] : id))
        if (!job.type || job.triesLeft-- === 0 || isDone) {
          jobs.shift()
          later(next)
        } else after(liveKeepsAChoiceWithin, () => { later(next) })
      }
    })
  }
  function isRight({ input, place, isUsed }: { readonly input: Of; readonly place: number; readonly isUsed: boolean }, type: Choice): boolean {
    if (chosen(input, 'routing_type')?.identifier !== type.identifier) {
      choose(place, 'routing_type', type)
      return false
    }
    if (!isUsed) return true
    const channel = choicesIn(get(input, 'available_routing_channels')).filter(({ display_name }) => display_name === afterTheEffects)[0]
    if (!channel) return false
    if (chosen(input, 'routing_channel')?.identifier === channel.identifier) return true
    choose(place, 'routing_channel', channel)
    return false
  }

  later(watch)
  look()
  return { hears: () => hears, isOn: () => trackOfTool, isFilling: () => isFilling, places, fill, stop: asking.stop }
}
