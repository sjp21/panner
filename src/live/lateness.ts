import type { Asking, Hold } from './asking'
import type { Of } from './port'
import type { Track, Tracks } from './tracks'
import { idsIn, numberIn } from './values'

type Device = { samples: number; chains: readonly Chain[] }
type Chain = { devices: readonly Device[] }
type Known = { readonly devices: string; readonly hold: Hold; readonly chain: Chain }

const samplesOf = ({ devices }: Chain): number => devices.reduce((sum, { samples, chains }) => sum + Math.max(samples, ...chains.map(samplesOf)), 0)

export function latenessFor(asking: Asking, tracks: Tracks) {
  const { get, later } = asking
  const known: Record<Of, Known | undefined> = {}

  function meet(hold: Hold, chain: Chain, ids: readonly Of[]): void {
    chain.devices = ids.map((id) => {
      const device: Device = { samples: 0, chains: [] }
      later(() => {
        hold.keepNumber(id, 'latency_in_samples', (now) => { device.samples = now }, () => undefined)
        if (numberIn(get(id, 'can_have_chains')) !== 1) return
        device.chains = idsIn(get(id, 'chains')).map((of) => {
          const inside: Chain = { devices: [] }
          later(() => { meet(hold, inside, idsIn(get(of, 'devices'))) })
          return inside
        })
      })
      return device
    })
  }
  function samplesOn({ id, devices = '' }: Track): number {
    const before = known[id]
    if (before?.devices === devices) return samplesOf(before.chain)
    before?.hold.release()
    const one: Known = { devices, hold: asking.hold(), chain: { devices: [] } }
    known[id] = one
    meet(one.hold, one.chain, devices === '' ? [] : devices.split(','))
    return samplesOf(before?.chain ?? one.chain)
  }

  return {
    samples: (): number => {
      const all = tracks.listed()
      for (const id of Object.keys(known)) {
        if (tracks.withId(id)) continue
        known[id]?.hold.release()
        delete known[id]
      }
      const own: Record<Of, number> = {}
      for (const track of all) own[track.id] = samplesOn(track)
      const throughGroups = (track: Track) => [track, ...tracks.groupsAround(track)].reduce((sum, { id }) => sum + (own[id] ?? 0), 0)
      const slowest = (some: readonly Track[]) => some.reduce((most, track) => Math.max(most, throughGroups(track)), 0)
      return slowest(all.filter(({ kind }) => kind !== 'return')) + slowest(all.filter(({ kind }) => kind === 'return'))
    },
  }
}
