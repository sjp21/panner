import { askingFor } from './asking'
import type { ChooseForAnInput, LiveSet, Of, RoutingOfAnInput } from './port'
import { choicesIn, idsIn, isSame, numberIn, textIn, withoutNumber, type Choice } from './values'

export const inputPassedOn = 0
const afterTheEffects = 'Post FX'
const unused = 'No Input'
const looksAgainAfter = 20_000
const [liveKeepsAChoiceWithin, triesForEach] = [20, 100]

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

export function inputsFor(live: LiveSet, choose: ChooseForAnInput) {
  const asking = askingFor(live, () => undefined, () => undefined)
  const { get, later, after } = asking
  let hears: readonly (Of | undefined)[] = []
  let filling = 0

  const inputs = () => idsIn(get('this_device', 'audio_inputs'))
  const places = () => idsIn(get('live_set', 'tracks')).concat(idsIn(get('live_set', 'return_tracks')))
  const isPlaying = () => numberIn(get('live_set', 'is_playing')) === 1
  const chosen = (input: Of, property: RoutingOfAnInput) => choicesIn(get(input, property))[0]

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
          else readOffered(done)
        })
      })
    })
  }
  function look(done: () => void): void {
    readOffered((offered, all) => {
      const found: (Of | undefined)[] = all.map(() => undefined)
      all.forEach((input, i) => {
        if (i !== inputPassedOn) later(() => {
          const type = chosen(input, 'routing_type')
          if (chosen(input, 'routing_channel')?.display_name === afterTheEffects) found[i] = offered.filter(({ choice }) => choice.identifier === type?.identifier)[0]?.source
        })
      })
      later(() => {
        hears = found
        done()
      })
    })
  }
  function lookAgain(): void {
    after(looksAgainAfter, () => {
      if (isPlaying()) lookAgain()
      else look(lookAgain)
    })
  }

  function fill(wanted: readonly (Of | undefined)[]): void {
    const thisFilling = ++filling
    readOffered((offered, all) => {
      const jobs = all.map((input, place) => {
        const source = wanted[place]
        return { input, place, isUsed: source !== undefined, type: offered.filter((one) => (source === undefined ? one.choice.display_name === unused : one.source === source))[0]?.choice, triesLeft: triesForEach }
      }).filter(({ place }) => place !== inputPassedOn)
      next()
      function next(): void {
        const [job] = jobs
        if (thisFilling !== filling || isPlaying()) return
        if (!job) {
          look(() => undefined)
          return
        }
        if (!job.type || job.triesLeft-- === 0 || isRight(job, job.type)) {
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

  look(lookAgain)
  return { hears: () => hears, places, fill, stop: asking.stop }
}
