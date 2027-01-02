import type { Card } from './card'
import type { keyFor } from './words'

/** What the page tells its worker. */
export type Told =
  | { readonly kind: 'window'; readonly width: number; readonly height: number; readonly sharpness: number }
  /** Nothing is shown until the last file from before has come, because on the way there it would be an older picture. */
  | { readonly kind: 'begin'; readonly lastFileFromBefore: number | undefined }
  | { readonly kind: 'arrived'; readonly file: number; readonly at: number; readonly isBeatWhole: boolean; readonly messages: readonly unknown[] }
  | { readonly kind: 'shown' }
  | { readonly kind: 'pointed'; readonly spot: { readonly place: number; readonly row: number } | undefined }

/** One picture, ready to be put on the screen. Everything in it belongs together. */
export type Scene = {
  readonly kind: 'scene'
  readonly file: number
  readonly at: number
  readonly isHeard: boolean
  readonly isPlaying: boolean
  readonly isNew: boolean
  readonly isThere: boolean
  readonly pixels: { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray<ArrayBuffer> }
  readonly where: Float32Array
  readonly ends: Float32Array
  readonly flat: Float32Array
  readonly inside: Uint8Array
  readonly name: string
  readonly words: string
  /** How much of the song is heard. Empty if that is all of it. */
  readonly count: string
  readonly key: ReturnType<typeof keyFor>
}

/** What the worker tells the page. */
export type Answer =
  | Scene
  | { readonly kind: 'card'; readonly card: Card | undefined }
  | { readonly kind: 'trouble'; readonly words: string }
  | { readonly kind: 'still'; readonly file: number; readonly at: number; readonly levels: readonly (readonly number[])[] }
  | { readonly kind: 'heard'; readonly file: number; readonly taken: number; readonly refused: number }
  | { readonly kind: 'numbers'; readonly words: string }
