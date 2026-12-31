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
    file: 'src/core/effects.ts', line: 'const boost = Math.min(change, tracks > 0 && tracks >= real ? mostBoost : 1)',
    code: 'tracks >= real', became: 'tracks > real',
    why: 'They differ only for a row that is 40 dB under the loudest one to the last digit. Rounding on the way in moves such a row off that line, so the picture is the same.',
  },
  ...['true', 'counted >= 0'].map((became) => ({
    file: 'src/core/moment.ts', line: 'return counted > 0 ? [{ seconds: counted, inRows }] : []', code: 'counted > 0', became,
    why: 'Then what is too old stays in the list, for 0 seconds, so it counts for nothing. Leaving it out only saves memory.',
  })),
  {
    file: 'src/core/sound.ts', line: 'for (let spot = 0; spot < total.length; spot++) total[spot] = (from[spot] ?? 0) * ofOne + (more[spot] ?? 0) * ofOther',
    code: 'spot < total.length', became: 'spot <= total.length',
    why: 'It goes one past the end of the list, and a list of fixed length ignores that.',
  },
  {
    file: 'src/core/picture.ts', line: 'learned.push(averageOf(m, memory, `${source.id} on ${onReturn}`, { mixers: back.mixers, bars, track: mixers.own }))',
    code: '`${source.id} on ${onReturn}`', became: '``',
    why: 'Then the learned reverbs share one place to be remembered in, and each is worked out again, with the same answer. Remembering them only saves time.',
  },
  {
    file: 'src/core/moment.ts', line: 'const filledBy = (seconds: number) => -Math.expm1(-seconds / smoothedOver)',
    code: '-seconds / smoothedOver', became: '-seconds * smoothedOver',
    why: 'It is one second, and dividing by 1 is the same as multiplying by 1.',
  },
]
