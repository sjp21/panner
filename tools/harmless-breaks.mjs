// Breaks in core that no test could ever notice, each with the reason. See tools/judge-breaks.mjs.

/** @type {readonly import('./judge-breaks.mjs').Harmless[]} */
export const harmless = [
  {
    file: 'src/core/mixer.ts', line: 'known.set(pans.join(), landing)', code: 'known.set(pans.join(), landing)', became: ';',
    why: 'Then it is worked out again each time, with the same answer. Remembering it only saves time.',
  },
  {
    file: 'src/core/sound.ts', line: 'for (let spot = 0; spot < to.length; spot++) to[spot] = (to[spot] ?? 0) + (from[spot] ?? 0)',
    code: 'spot < to.length', became: 'spot <= to.length',
    why: 'It goes one past the end of the list, and a list of fixed length ignores that.',
  },
]
