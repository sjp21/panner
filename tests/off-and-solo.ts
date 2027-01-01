const canBeOff = ['Lead', 'Inner', 'Outer']
/** Lead sits in Inner. Inner and Beside sit in Outer. */
export const wayOut = { Lead: canBeOff, Beside: ['Beside', 'Outer'], Outside: ['Outside'], Inner: ['Inner', 'Outer'], Outer: ['Outer'] }
export const everyWayToBeOff = Array.from({ length: 2 ** canBeOff.length }, (_, way) => canBeOff.filter((_, i) => Math.floor(way / 2 ** i) % 2 === 1))
/** INVARIANTS.md, rule 26. Seen in Live: LIVE_CHECKLIST.md, "What is off, and a solo". */
export const isSilenced = (way: readonly string[], off: readonly string[], soloed: readonly string[]) => way.some((name) => off.includes(name) && !soloed.includes(name))
/** What Live plays. */
export const isPlayed = (way: readonly string[], off: readonly string[], soloed: readonly string[]) => !isSilenced(way, off, soloed) && (soloed.length === 0 || way.some((name) => soloed.includes(name)))
