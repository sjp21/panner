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
    samples: (): Readonly<Record<Of, number>> => {
      const all = tracks.listed()
      const isListed: Record<Of, boolean> = {}
      for (const { id } of all) isListed[id] = true
      for (const id of Object.keys(known)) {
        if (isListed[id]) continue
        known[id]?.hold.release()
        delete known[id]
      }
      const late: Record<Of, number> = {}
      const latestInside: Record<Of, number> = {}
      let latest = 0
      for (const track of all.filter(({ kind }) => kind !== 'return').reverse()) {
        const now = late[track.id] = samplesOn(track) + (latestInside[track.id] ?? 0)
        if (track.group !== undefined) latestInside[track.group] = Math.max(latestInside[track.group] ?? 0, now)
        latest = Math.max(latest, now)
      }
      for (const track of all) if (track.kind === 'return') late[track.id] = latest + samplesOn(track)
      return late
    },
  }
}
