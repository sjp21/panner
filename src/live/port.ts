// The only door to Live. It reads and it watches, and there is no way through it to change anything.

/** What Live says about a value. Always a list: [0.85], ['Lead vox'], or ['id', 5, 'id', 7] for objects. */
export type Values = readonly unknown[]

/** Live's own number for an object as text, or one of the three places everything starts from. */
export type Of = string

export type LiveSet = {
  /** The value now. An object that no longer exists answers with an empty list. */
  readonly get: (of: Of, property: string) => Values
  /** Reports the value now, then every time Live announces it, also when it did not change. Gives back how to stop. */
  readonly watch: (of: Of, property: string, told: (values: Values) => void) => () => void
  /** Live's own words for a slider at this value, such as "-24.0 dB". Nothing for one that no longer exists. */
  readonly words: (slider: Of, value: number) => string
  /** Milliseconds since 1970. */
  readonly now: () => number
  /** Does the work once, this many milliseconds from now. Live's own work goes on in between. */
  readonly after: (milliseconds: number, work: () => void) => void
}
