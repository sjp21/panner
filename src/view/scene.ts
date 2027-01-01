/** What the page tells its worker. */
export type Told =
  | { readonly kind: 'window'; readonly width: number; readonly height: number; readonly sharpness: number }
  | { readonly kind: 'begin' }
  | { readonly kind: 'arrived'; readonly file: number; readonly at: number; readonly isBeatWhole: boolean; readonly messages: readonly unknown[] }
  | { readonly kind: 'shown' }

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
}

/** What the worker tells the page. */
export type Answer =
  | Scene
  | { readonly kind: 'trouble'; readonly words: string }
  | { readonly kind: 'still'; readonly file: number; readonly at: number; readonly levels: readonly (readonly number[])[] }
  | { readonly kind: 'heard'; readonly file: number; readonly taken: number; readonly refused: number }
  | { readonly kind: 'numbers'; readonly words: string }
