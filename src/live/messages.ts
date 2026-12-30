// The messages as they are sent: INTERFACE.md, "Messages for now". Plain numbers and text, which core checks and turns into its own types.

type Automation = 'none' | 'active' | 'overridden'
export type SentMixer = {
  readonly on: boolean; readonly faderDb: number | '-inf'; readonly pan: number
  readonly onAutomation: Automation; readonly faderAutomation: Automation; readonly panAutomation: Automation
}
type SentGroup = { readonly id: string; readonly label: string; readonly color: number }
export type SentSource = SentGroup & {
  readonly kind: 'track' | 'return'; readonly groups: readonly string[]; readonly feeds: readonly string[]
  readonly drawable: 'yes' | 'split pan' | 'goes to another track'
}
/** Sent only when something in it is different from the last time. */
export type SentState =
  | { readonly kind: 'song'; readonly end: number; readonly beatsPerBar: number; readonly tempo: number }
  | { readonly kind: 'loop brace'; readonly from: number; readonly to: number }
  | { readonly kind: 'sources'; readonly list: readonly SentSource[]; readonly groups: readonly SentGroup[] }
  | { readonly kind: 'selected'; readonly source: string }
  | { readonly kind: 'playback'; readonly playing: boolean; readonly at: number }
export type Sent =
  | SentState
  | { readonly kind: 'clock'; readonly now: number }
  | { readonly kind: 'mixer moved'; readonly of: string; readonly mixer: SentMixer }
  | { readonly kind: 'send changed'; readonly from: string; readonly to: string; readonly automation: Automation }
  | { readonly kind: 'edited'; readonly source: string; readonly edit: number; readonly bars: readonly number[] | 'all' }
