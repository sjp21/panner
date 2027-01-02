export type Values = readonly unknown[]

export type Of = string

export type RoutingOfAnInput = 'routing_type' | 'routing_channel'
export type ChooseForAnInput = (place: number, property: RoutingOfAnInput, choice: { readonly display_name: string; readonly identifier: unknown }) => void

export type LiveSet = {
  readonly get: (of: Of, property: string) => Values
  readonly watch: (of: Of, property: string, told: (values: Values) => void) => () => void
  readonly words: (slider: Of, value: number) => string
  readonly now: () => number
  readonly after: (milliseconds: number, work: () => void) => void
}
