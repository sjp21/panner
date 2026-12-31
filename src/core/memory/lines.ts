import type { Bar } from '../units'
import { barsOf, drawn, drawnGroups, isShown, sounding, type Bars, type DrawnGroup, type Id, type Known } from './known'
import { isOutOfDate, piecesIn } from './sliders'
import { heardOn } from './solo'

export const heardIn = <B>(bars: ReadonlyMap<Bar, B>, from: Bar, to: Bar) => [...bars].filter(([bar]) => bar >= from && bar <= to)

/** The three lines about what is out of date, and how much of the section was heard. */
export function linesOf(m: Known) {
  const { from, to } = barsOf(m)
  const inSection = <B>(bars: Bars<B>) => heardIn(bars, from, to)
  const sources = drawn(m)
  const heardBars = [...new Set(sources.flatMap(({ bars }) => inSection(bars).map(([bar]) => bar)))]
  const on = sources.filter(({ mixers }) => isShown(mixers))
  const groupsOn = drawnGroups(m).filter(({ mixers }) => isShown(mixers))

  const isChanged = ({ bars }: { readonly bars: Bars<unknown> }) => heardBars.some((bar) => bars.get(bar)?.state !== 'heard')
  /** What was heard with its sliders, or its switch, in a way that no longer holds. The sliders of a group are also saved with what is in it. */
  const heldThen = new Set<Id>()
  for (const { id, mixers: { own, groups }, bars } of [...on, ...groupsOn]) {
    for (const number of heardBars) {
      const heard = bars.get(number)
      if (heard) for (const { mixers: then } of piecesIn(heard.bar)) {
        if (isOutOfDate(own, then.own)) heldThen.add(id)
        for (const group of groups) if (isOutOfDate(group.mixer, then.groups.find((one) => one.id === group.id)?.mixer)) heldThen.add(group.id)
      }
    }
  }
  /** Whether something in the group was heard anew, but the group was not heard with it. */
  const isBehind = ({ id, bars }: DrawnGroup) => [...on, ...groupsOn].some((one) =>
    one.groups.includes(id) && inSection(bars).some(([bar, { pass }]) => (one.bars.get(bar)?.newIn ?? 0) > pass))
  const oldest = (among: readonly { readonly bars: Bars<unknown> }[]) => among.flatMap(({ bars }) => inSection(bars).map(([, { at }]) => at)).sort((a, b) => a - b)[0]
  return {
    barsHeard: heardBars.length,
    changed: [...on.filter((one) => isChanged(one) || heldThen.has(one.id)), ...groupsOn.filter((group) => isChanged(group) || isBehind(group) || heldThen.has(group.id))].map(({ id }) => id),
    reverbBehind: on.some(({ id, bars }) => {
      const feeding = m.sources.filter((source) => heardOn(m, source).has(id))
        .flatMap((source): readonly (Bars<unknown> | undefined)[] => [m.ofSources.bars.get(source.id), ...source.groups.map((group) => m.ofGroups.bars.get(group))])
      return inSection(bars).some(([bar, { changes, pass }]) =>
        // Something new was heard from what feeds it, but not from the return, because the return was off.
        changes !== (m.changes.get(id) ?? 0) || feeding.some((bars) => (bars?.get(bar)?.newIn ?? 0) > pass))
    }),
    // With everything off the picture is silent, but it was still heard.
    oldest: oldest(sounding(m).filter(({ mixers }) => isShown(mixers))) ?? oldest(sources) ?? 'nothing heard yet' as const,
  }
}

