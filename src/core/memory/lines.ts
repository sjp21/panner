import type { Bar } from '../units'
import { barsOf, drawn, drawnGroups, isShown, sounding, type Bars, type DrawnGroup, type Id, type Known } from './known'
import { isOutOfDate, piecesIn } from './sliders'
import { heardOn } from './solo'

export const heardIn = <B>(bars: ReadonlyMap<Bar, B>, from: Bar, to: Bar) => [...bars].filter(([bar]) => bar >= from && bar <= to)

/** The bars of the section in which anything was heard that can be drawn. */
export function heardBarsOf(m: Known): readonly Bar[] {
  const { from, to } = barsOf(m)
  return [...new Set(drawn(m).flatMap(({ bars }) => heardIn(bars, from, to).map(([bar]) => bar)))]
}

/** Of those, the ones that were last heard while Live played something else than its Arrangement. */
export const inSessionOf = (on: readonly { readonly bars: Bars<unknown> }[], heardBars: readonly Bar[]): readonly Bar[] =>
  heardBars.filter((bar) => on.some(({ bars }) => bars.get(bar)?.withSessionClips))

/** The three lines about what is out of date, and how much of the section was heard. */
export function linesOf(m: Known) {
  const { from, to } = barsOf(m)
  const inSection = <B>(bars: Bars<B>) => heardIn(bars, from, to)
  const sources = drawn(m)
  const heardBars = heardBarsOf(m)
  const on = sources.filter(({ mixers }) => isShown(mixers))
  const groupsOn = drawnGroups(m).filter(({ mixers }) => isShown(mixers))
  const sessionBars = inSessionOf([...on, ...groupsOn], heardBars)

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
  /** Whether something that is on now was off when the group was last heard, so that its part in the effects is missing. */
  const wasPlayedWithout = ({ id, bars }: DrawnGroup) => [...on, ...groupsOn].some((one) =>
    one.groups.includes(id) && inSection(bars).some(([bar, { pass }]) => (one.bars.get(bar)?.pass ?? pass) < pass))
  const oldest = (among: readonly { readonly bars: Bars<unknown> }[]) => among.flatMap(({ bars }) => inSection(bars).map(([, { at }]) => at)).sort((a, b) => a - b)[0]
  const changedSources = on.filter((one) => isChanged(one) || heldThen.has(one.id))
  return {
    barsHeard: heardBars.length - sessionBars.length,
    sessionBars,
    changed: [...changedSources, ...groupsOn.filter((group) => isChanged(group) || isBehind(group) || heldThen.has(group.id))].map(({ id }) => id),
    takesInChanged: changedSources.filter(({ bars }) => inSection(bars).some(([, { holdsOld }]) => holdsOld)).map(({ id }) => id),
    isGroupIncomplete: () => groupsOn.some(wasPlayedWithout),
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

