import { askingFor } from './asking'
import type { ChooseForAnInput, LiveSet, Of, RoutingOfAnInput } from './port'
import { choicesIn, idsIn, numberIn, textIn, withoutNumber, type Choice } from './values'

const afterTheEffects = 'Post FX'
const unused = 'No Input'
const looksAgainAfter = 2000
const [liveKeepsAChoiceWithin, triesForEach] = [20, 100]

type Offered = { readonly choice: Choice; readonly source: Of | undefined }
type Named = { readonly id: Of; readonly name: string }

function sourcesBehind(choices: readonly Choice[], sources: readonly Named[]): Offered[] {
  const offered: { choice: Choice; source: Of | undefined }[] = choices.map((choice) => ({ choice, source: undefined }))
  let next = 0
  for (const { id, name } of sources) {
    const isIt = ({ choice, source }: Offered) => source === undefined && withoutNumber(choice.display_name) === withoutNumber(name)
    const at = offered.map((_, i) => (next + i) % offered.length).filter((i) => offered[i] && isIt(offered[i]))[0]
    const found = at === undefined ? undefined : offered[at]
    if (at === undefined || !found) continue
    found.source = id
    next = at + 1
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
  const chosen = (input: Of, property: RoutingOfAnInput) => choicesIn(get(input, property))[0]

  function readOffered(done: (offered: readonly Offered[], inputs: readonly Of[]) => void): void {
    later(() => {
      const all = inputs()
      const sources = places().map((id) => ({ id, name: '' }))
      for (const source of sources) later(() => { source.name = textIn(get(source.id, 'name')) })
      later(() => { done(sourcesBehind(all[0] === undefined ? [] : choicesIn(get(all[0], 'available_routing_types')), sources), all) })
    })
  }
  function look(done: () => void): void {
    readOffered((offered, all) => {
      const found: (Of | undefined)[] = all.map(() => undefined)
      all.forEach((input, i) => {
        later(() => {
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
    after(looksAgainAfter, () => { look(lookAgain) })
  }

  function fill(wanted: readonly (Of | undefined)[]): void {
    const thisFilling = ++filling
    readOffered((offered, all) => {
      const jobs = all.map((input, i) => {
        const source = wanted[i]
        return { input, place: i, isUsed: source !== undefined, type: offered.filter((one) => (source === undefined ? one.choice.display_name === unused : one.source === source))[0]?.choice, triesLeft: triesForEach }
      })
      next()
      function next(): void {
        const [job] = jobs
        if (thisFilling !== filling || numberIn(get('live_set', 'is_playing')) === 1) return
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
