import { askingFor } from './asking'
import type { LiveSet, Of } from './port'
import { choicesIn, idsIn, isSame, numberIn, textIn, withoutNumber, type Choice } from './values'

const inputPassedOn = 0
const afterTheEffects = 'Post FX'
const looksAgainAfter = 20_000
const settlesWithin = 1000

type Offered = { readonly choice: Choice; readonly source: Of | undefined }
type Named = { readonly id: Of; readonly name: string }

function sourcesBehind(choices: readonly Choice[], sources: readonly Named[]): Offered[] {
  const offered: { choice: Choice; source: Of | undefined }[] = choices.map((choice) => ({ choice, source: undefined }))
  const isFound: Record<Of, boolean> = {}
  for (const nameOf of [(name: string) => name, withoutNumber]) {
    for (const { id, name } of sources) {
      const found = isFound[id] ? undefined : offered.filter(({ choice, source }) => source === undefined && nameOf(choice.display_name) === nameOf(name))[0]
      if (!found) continue
      found.source = id
      isFound[id] = true
    }
  }
  return offered
}

export function inputsFor(live: LiveSet, hearsSomethingElse: () => void) {
  const asking = askingFor(live, () => undefined, () => undefined)
  const { get, later, once, after } = asking
  let hears: readonly (Of | undefined)[] = []
  let latestLook = 0

  const inputs = () => idsIn(get('this_device', 'audio_inputs'))
  const places = () => idsIn(get('live_set', 'tracks')).concat(idsIn(get('live_set', 'return_tracks')))
  const isPlaying = () => numberIn(get('live_set', 'is_playing')) === 1
  const chosen = (input: Of, property: string) => choicesIn(get(input, property))[0]

  function readOffered(done: (offered: readonly Offered[], inputs: readonly Of[]) => void): void {
    later(() => {
      const all = inputs()
      const typesOffered = () => (all[0] === undefined ? [] : get(all[0], 'available_routing_types'))
      const before = typesOffered()
      let sources = places().map((id) => ({ id, name: '' }))
      asking.findTrackOfTool(() => sources.map(({ id }) => id), (track) => {
        for (const source of sources) later(() => {
          if (source.id === track || numberIn(get(source.id, 'has_audio_output')) === 0) sources = sources.filter((one) => one !== source)
          else source.name = textIn(get(source.id, 'name'))
        })
        later(() => {
          if (isSame(before, typesOffered())) done(sourcesBehind(choicesIn(before), sources), all)
          else after(settlesWithin, () => { readOffered(done) })
        })
      })
    })
  }
  function look(): void {
    const thisLook = ++latestLook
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
        hears = found
        lookWhenStopped(looksAgainAfter)
      })
    })
  }
  function lookWhenStopped(wait: number): void {
    const last = latestLook
    after(wait, () => {
      if (last !== latestLook) return
      if (isPlaying()) lookWhenStopped(wait)
      else look()
    })
  }
  function watch(): void {
    const { listen } = asking.hold()
    inputs().forEach((input, i) => {
      if (i === inputPassedOn) return
      for (const property of ['routing_type', 'routing_channel'] as const) later(() => {
        const identifier = () => chosen(input, property)?.identifier
        let last = identifier()
        listen(input, property, () => {
          later(() => {
            const now = identifier()
            if (now !== last) forget(i)
            last = now
          })
        })
      })
    })
  }
  function forget(changed: number): void {
    latestLook++
    hears = hears.map((id, i) => (i === changed ? undefined : id))
    once('say what it hears', hearsSomethingElse)
    lookWhenStopped(settlesWithin)
  }

  later(watch)
  look()
  return { hears: () => hears, places, stop: asking.stop }
}
