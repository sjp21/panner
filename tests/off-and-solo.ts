const canBeOff = ['Lead', 'Inner', 'Outer']
/** Lead sits in Inner. Inner and Beside sit in Outer. */
export const wayOut = { Lead: canBeOff, Beside: ['Beside', 'Outer'], Outside: ['Outside'], Inner: ['Inner', 'Outer'], Outer: ['Outer'] }
export const everyWayToBeOff = Array.from({ length: 2 ** canBeOff.length }, (_, way) => canBeOff.filter((_, i) => Math.floor(way / 2 ** i) % 2 === 1))
/** INVARIANTS.md, rule 26. */
export const isOff = (way: readonly string[], off: readonly string[]) => way.some((name) => off.includes(name))
/** What Live plays: DESIGN.md, decision 33. Which of these were seen in Live is in LIVE_CHECKLIST.md, "What is off, and a solo". */
export const isPlayed = (way: readonly string[], off: readonly string[], soloed: readonly string[]) => !isOff(way, off) && (soloed.length === 0 || way.some((name) => soloed.includes(name)))
