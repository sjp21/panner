/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-no-live',
      comment:
        'core is pure math and must not import from live (not even with import type). Fix: move shared types into src/core/types.ts and import them from live with "import type".',
      severity: 'error',
      from: { path: '^src/core' },
      to: { path: '^src/live' },
    },
    {
      name: 'core-no-view',
      comment:
        'core is pure math and must not import from view (not even with import type). Fix: keep drawing code in src/view and pass data from core through Picture in src/core/types.ts.',
      severity: 'error',
      from: { path: '^src/core' },
      to: { path: '^src/view' },
    },
    {
      name: 'view-no-live',
      comment:
        'view must not import from live. Fix: pass data from live to core as messages, and have view draw what core returns.',
      severity: 'error',
      from: { path: '^src/view' },
      to: { path: '^src/live' },
    },
    {
      name: 'live-no-view',
      comment:
        'live must not import from view. Fix: keep Max/Live reading in src/live and send plain messages to core.',
      severity: 'error',
      from: { path: '^src/live' },
      to: { path: '^src/view' },
    },
    {
      name: 'live-only-type-imports-from-core',
      comment:
        'live may only import types from core using "import type", never runtime values. Fix: change this import to "import type", or move any Max-side logic into src/live.',
      severity: 'error',
      from: { path: '^src/live' },
      to: {
        path: '^src/core',
        dependencyTypesNot: ['type-only'],
      },
    },
    {
      name: 'core-no-node-builtins',
      comment:
        'core is pure math and must not import Node built-in modules. Fix: remove the runtime dependency and pass any external inputs as plain values.',
      severity: 'error',
      from: { path: '^src/core' },
      to: { dependencyTypes: ['core'] },
    },
  ],
  options: {
    tsPreCompilationDeps: 'specify',
    doNotFollow: {
      path: 'node_modules',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs'],
    },
  },
}
