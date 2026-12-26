// Breaks in core that no test could ever notice, each with the reason. See tools/judge-breaks.mjs.

const silentGap = 'With nothing shared, it spreads zero energy, which changes nothing. The check only saves time.'
const silentLine = 'if (toLeft > 0) for (const { place, share } of gap) total.add(row, place, energy(2 * toLeft * share))'

/** @type {readonly import('./judge-breaks.mjs').Harmless[]} */
export const harmless = [
  { file: 'src/core/mixer.ts', line: silentLine, code: 'toLeft > 0', became: 'true', why: silentGap },
  { file: 'src/core/mixer.ts', line: silentLine, code: 'toLeft > 0', became: 'toLeft >= 0', why: silentGap },
  {
    file: 'src/core/sound.ts',
    line: 'for (let spot = 0; spot < to.length; spot++) to[spot] = (to[spot] ?? 0) + (from[spot] ?? 0) * share',
    code: 'spot < to.length', became: 'spot <= to.length',
    why: 'It goes one past the end of the list, and a list of fixed length ignores that.',
  },
]
