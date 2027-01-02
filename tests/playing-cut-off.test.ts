import { describe, expect, test } from 'vitest'
import { look, parse, receive, start, type Model } from '../src/core'
import { many, openSet, tone } from './listening-set'

/** Set up is pressed on 12 tracks, and playing cuts it off. Then the song stops, and plays again after so many seconds. */
function cutOff({ pressedAfter, playedAgainAfter }: { readonly pressedAfter: number; readonly playedAgainAfter: number }) {
  const { live, tracks, tools, play, status } = openSet(many(12))
  live.wait(pressedAfter)
  tools[0]?.setUp()
  live.wait(400)
  live.play()
  live.wait(100)
  live.stop()
  live.wait(playedAgainAfter * 1000)
  const inputs = live.listensTo()
  const connected = tracks.filter(({ name }) => inputs.includes(`${name}, Post FX`))
  const said = status()?.split(' tracks')[0]
  const messages = play([{ from: 0, to: 6 }], new Map(connected.map((track, i) => [track, tone(200 * 1.5 ** i)])))
  let model: Model = start()
  const moving = new Set<string>()
  for (const raw of messages) {
    const message = parse(raw)
    if ('refused' in message) throw new Error(message.refused)
    model = receive(model, message)
    const { shows, sounds } = look(model)
    if (shows.kind === 'right now') for (const { id } of sounds) moving.add(String(id))
  }
  return { connected: connected.map(({ name }) => name), moving: connected.filter(({ id }) => moving.has(id)).map(({ name }) => name), said }
}

describe('every track that has an input is in the moving picture, also when playing cut Set up off', () => {
  test.each([
    { what: 'nothing at all is heard', pressedAfter: 0 },
    { what: 'only the first track is heard, because the inputs were last read just after it was connected', pressedAfter: 11_950 },
  ])('played again at once: $what', ({ pressedAfter }) => {
    const { connected, moving, said } = cutOff({ pressedAfter, playedAgainAfter: 1 })
    expect(connected.length).toBeGreaterThan(5)
    expect(connected.length).toBeLessThan(12)
    expect({ moving, said }).toEqual({ moving: connected, said: `Hears ${connected.length} of 12` })
  })
  test('played again after 21 seconds, when the inputs were read again', () => {
    const { connected, moving, said } = cutOff({ pressedAfter: 11_950, playedAgainAfter: 21 })
    expect({ moving, said }).toEqual({ moving: connected, said: `Hears ${connected.length} of 12` })
  })
})
