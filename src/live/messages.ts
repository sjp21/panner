export type Automation = 'none' | 'active' | 'overridden'
export type SentMixer = {
  readonly on: boolean; readonly faderDb: number | '-inf'; readonly pan: number
  readonly onAutomation: Automation; readonly faderAutomation: Automation; readonly panAutomation: Automation
}
export type SentMixers = { readonly own: SentMixer; readonly groups: readonly { readonly id: string; readonly mixer: SentMixer }[] }
type SentGroup = { readonly id: string; readonly label: string; readonly color: number }
export type SentSource = SentGroup & {
  readonly kind: 'track' | 'return'; readonly groups: readonly string[]; readonly feeds: readonly string[]
  readonly drawable: 'yes' | 'split pan' | 'goes to another track'
}
export type SentState =
  | { readonly kind: 'song'; readonly end: number; readonly beatsPerBar: number; readonly tempo: number }
  | { readonly kind: 'loop brace'; readonly from: number; readonly to: number }
  | { readonly kind: 'sources'; readonly list: readonly SentSource[]; readonly groups: readonly SentGroup[] }
  | { readonly kind: 'solo'; readonly soloed: readonly string[] }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: number }
type Heard = {
  readonly edit: number; readonly pass: number; readonly bar: number; readonly from: number; readonly to: number
  readonly sound: readonly number[]; readonly mixers: SentMixers; readonly soloed: readonly string[]
}
export type SentMeasured = (Heard & { readonly kind: 'measured'; readonly source: string }) | (Heard & { readonly kind: 'group measured'; readonly group: string })
export type Sent =
  | SentMeasured
  | SentState
  | { readonly kind: 'clock'; readonly now: number }
  | { readonly kind: 'selected'; readonly source: string }
  | { readonly kind: 'mixer moved'; readonly of: string; readonly mixer: SentMixer }
  | { readonly kind: 'send changed'; readonly from: string; readonly to: string; readonly automation: Automation }
  | { readonly kind: 'edited'; readonly source: string; readonly edit: number; readonly bars: readonly number[] | 'all' }
