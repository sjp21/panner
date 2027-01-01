// The parts of core, and the parts that each may use. Only src/core/index.ts, the front door, may use them all.
const parts = {
  doorman: ['mixer', 'shapes', 'units'],
  picture: ['memory', 'mixer', 'shapes', 'units'],
  memory: ['mixer', 'shapes', 'units'],
  mixer: ['shapes', 'units'],
  shapes: ['units'],
  units: [],
}

const error = /** @type {const} */ ('error')

/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'core-stands-alone',
      comment: 'core is pure math and may only import from core. Move the shared type or function into src/core, or pass the value in as an argument.',
      severity: 'error',
      from: { path: '^src/core/' },
      to: { pathNot: '^src/core/' },
    },
    {
      name: 'no-circles',
      comment: 'These files use each other in a circle, so none of them can be read or changed on its own. Move what they share to the part below, or pass it in.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'core-is-its-parts',
      comment: `Inside core there is only the front door and ${Object.keys(parts).join(', ')}. Move this file into the part where it belongs. A new part is a decision for the user.`,
      severity: 'error',
      from: {},
      to: { path: '^src/core/', pathNot: `^src/core/(index\\.ts$|(${Object.keys(parts).join('|')})/)` },
    },
    ...Object.entries(parts).flatMap(([part, below]) => [
      {
        name: `${part}-uses-the-parts-below`,
        comment: `Inside core, ${part} may use ${below.length === 0 ? 'no other part' : `only ${below.join(', ')}`}. Move the code to the part where it belongs, or pass the value in.`,
        severity: error,
        from: { path: `^src/core/${part}/` },
        to: { path: '^src/core/', pathNot: `^src/core/(${[part, ...below].join('|')})/` },
      },
      {
        name: `${part}-has-one-door`,
        comment: `This reaches behind the door of ${part}. Import it from src/core/${part}, also in a test. If the door does not offer it, add it there on purpose.`,
        severity: error,
        from: { pathNot: `^src/core/${part}/` },
        to: { path: `^src/core/${part}/`, pathNot: `^src/core/${part}/index\\.ts$` },
      },
    ]),
    {
      name: 'view-uses-core-only',
      comment: 'view draws what core returns. Get this from core instead, and never reach into live.',
      severity: 'error',
      from: { path: '^src/view/' },
      to: { pathNot: '^src/(view|core)/' },
    },
    {
      name: 'view-uses-the-front-door',
      comment: 'view gets everything it shows from the one Picture that look() returns, so that what is drawn, hovered and read cannot disagree. Import from src/core, and ask the picture. If it cannot say this yet, add it to Picture.',
      severity: 'error',
      from: { path: '^src/view/' },
      to: { path: '^src/core/', pathNot: '^src/core/index\\.ts$' },
    },
    {
      name: 'live-stands-alone',
      comment: 'live only listens and reports, and uses nothing from core or view, not even a type. If you need the math, send a message to core and do it there.',
      severity: 'error',
      from: { path: '^src/live/' },
      to: { pathNot: '^src/live/' },
    },
  ],
  options: {
    // Without this, "import type" is invisible to the rules above.
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
  },
}
