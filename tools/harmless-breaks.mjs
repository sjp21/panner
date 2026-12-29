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
  {
    file: 'src/core/picture.ts', line: 'learned.push(averageOf(m, memory, `${source.id} on ${onReturn}`, { mixers: back.mixers, bars, track: mixers.own }))',
    code: '`${source.id} on ${onReturn}`', became: '``',
    why: 'Then the learned reverbs share one place to be remembered in, and each is worked out again, with the same answer. Remembering them only saves time.',
  },
]
