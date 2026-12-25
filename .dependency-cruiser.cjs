/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-stays-pure',
      comment:
        'core must not import live or view. Keep core as math only: move the import out of src/core.',
      severity: 'error',
      from: { path: '^src/core' },
      to: { path: '^src/(live|view)' },
    },
    {
      name: 'view-not-live',
      comment: 'view must not import live. view draws what core returns. Import from src/core instead.',
      severity: 'error',
      from: { path: '^src/view' },
      to: { path: '^src/live' },
    },
    {
      name: 'live-not-view',
      comment: 'live must not import view. live only reads Live and Max.',
      severity: 'error',
      from: { path: '^src/live' },
      to: { path: '^src/view' },
    },
    {
      name: 'live-core-types-only',
      comment:
        'live may import only types from core, with import type. Do not import a value from src/core into src/live.',
      severity: 'error',
      from: { path: '^src/live' },
      to: {
        path: '^src/core',
        dependencyTypesNot: ['type-only'],
      },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    doNotFollow: { path: 'node_modules' },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
}
