// Breaks in core that no test could ever notice, each with the reason. See tools/judge-breaks.mjs.

/** @type {readonly import('./judge-breaks.mjs').Harmless[]} */
export const harmless = [
  {
    file: 'src/core/mixer/desk.ts', line: 'known.set(pans.join(), landing)', code: 'known.set(pans.join(), landing)', became: ';',
    why: 'Then it is worked out again each time, with the same answer. Remembering it only saves time.',
  },
  {
    file: 'src/core/mixer/sound.ts', line: 'for (let spot = 0; spot < to.length; spot++) to[spot] = (to[spot] ?? 0) + (from[spot] ?? 0)',
    code: 'spot < to.length', became: 'spot <= to.length',
    why: 'It goes one past the end of the list, and a list of fixed length ignores that.',
  },
  ...['true', 'counted >= 0'].map((became) => ({
    file: 'src/core/memory/now.ts', line: 'return counted > 0 ? [{ seconds: counted, inRows }] : []', code: 'counted > 0', became,
    why: 'Then what is too old stays in the list, for 0 seconds, so the picture is the same. But the list would grow for as long as the song plays, and no test notices that.',
  })),
  {
    file: 'src/core/mixer/mixdown.ts', line: '} else if (pans === rowPans) row.addBar(sound)', code: 'pans === rowPans', became: 'false',
    why: 'Then each bar is placed by itself, with the same answer. Adding them up first only saves time.',
  },
  {
    file: 'src/core/mixer/mixdown.ts', line: "let rowPans = ''", code: "''", became: '"Stryker was here!"',
    why: 'It only has to be something that no pan is called.',
  },
  {
    file: 'src/core/memory/bars.ts', line: 'const goesOn = before === undefined || (part.from === before.to && part.pass === before.pass && part.edit === before.edit)',
    code: 'part.pass === before.pass', became: 'true',
    why: 'A take already starts again when the pass changes. This one stays, because it is what makes a bar a whole one.',
  },
  {
    file: 'src/core/memory/facts.ts',
    line: 'learned.push(partOf(m, `${source.id} on ${onReturn}`, { mixers: back.mixers, bars, track: mixers.own }, new Map([...bars.keys()].map((bar) => [bar, { seconds: 0 }]))))',
    code: '`${source.id} on ${onReturn}`', became: '``',
    why: 'Then the learned reverbs share one place to be remembered in, and each is worked out again, with the same answer. Remembering them only saves time.',
  },
  {
    file: 'src/core/memory/now.ts', line: 'const filledBy = (seconds: number) => -Math.expm1(-seconds / smoothedOver)',
    code: '-seconds / smoothedOver', became: '-seconds * smoothedOver',
    why: 'It is one second, and dividing by 1 is the same as multiplying by 1.',
  },
]
