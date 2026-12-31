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
      name: 'view-uses-core-only',
      comment: 'view draws what core returns. Get this from core instead, and never reach into live.',
      severity: 'error',
      from: { path: '^src/view/' },
      to: { pathNot: '^src/(view|core)/' },
    },
    {
      name: 'view-asks-the-picture',
      comment: 'view gets everything it shows from the one Picture that look() returns, so that what is drawn, hovered and read cannot disagree. Ask the picture, or add what is missing to Picture.',
      severity: 'error',
      from: { path: '^src/view/' },
      to: { path: '^src/core/', pathNot: '^src/core/(model|parse|make|spot|types)\\.ts$' },
    },
    {
      name: 'live-uses-core-types-only',
      comment: 'live runs in Max, apart from core. Write "import type" to use a type from core. If you need the math itself, send a message to core and do it there.',
      severity: 'error',
      from: { path: '^src/live/' },
      to: { path: '^src/core/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'live-stands-alone',
      comment: 'live only listens and reports. It may use types from core and nothing else.',
      severity: 'error',
      from: { path: '^src/live/' },
      to: { pathNot: '^src/(live|core)/' },
    },
  ],
  options: {
    // Without this, "import type" is invisible to the rules above.
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
  },
}
