import type { LiveSet } from './port'

export type Following = {
  /** Every track, return and group in the list whose solo is on. */
  readonly soloed: () => readonly string[]
  /** Stops watching everything, for when the device is taken out. */
  readonly stop: () => void
}

/** Looks at the whole set once, then follows it. Everything it finds goes to `send`, as INTERFACE.md, "Messages for now", lays it out. */
export function follow(live: LiveSet, send: (message: object) => void): Following {
  send({ kind: 'clock', now: live.now() })
  return { soloed: () => [], stop: () => undefined }
}
