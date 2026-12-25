import tseslint from 'typescript-eslint'
import { pannerPlugin } from './eslint-rules/panner-plugin.mjs'

const sharedRules = {
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-unused-vars': 'error',
  '@typescript-eslint/ban-ts-comment': [
    'error',
    {
      'ts-expect-error': true,
      'ts-ignore': true,
      'ts-nocheck': true,
      'ts-check': false,
    },
  ],
  'panner/no-add-db-or-gain': 'error',
  'panner/no-casts-outside-make': 'error',
  'panner/no-suppression-comments': 'error',
}

function makeFolderConfig(files, project, extraRules = {}) {
  return [
    ...tseslint.configs.strictTypeChecked.map((cfg) => ({
      ...cfg,
      files,
    })),
    {
      files,
      linterOptions: {
        noInlineConfig: true,
      },
      languageOptions: {
        parserOptions: {
          project,
          tsconfigRootDir: import.meta.dirname,
        },
      },
      plugins: {
        panner: pannerPlugin,
      },
      rules: {
        ...sharedRules,
        ...extraRules,
      },
    },
  ]
}

export default [
  {
    ignores: ['node_modules/**', 'studies/**', 'live-tests/**', 'index.html'],
  },
  ...makeFolderConfig(['src/core/**/*.ts'], './src/core/tsconfig.json', {
    'panner/no-forbidden-core-globals': 'error',
  }),
  ...makeFolderConfig(['src/view/**/*.ts'], './src/view/tsconfig.json'),
  ...makeFolderConfig(['src/live/**/*.ts'], './src/live/tsconfig.json', {
    'panner/no-write-to-live': 'error',
  }),
  ...makeFolderConfig(['tests/**/*.ts'], './tests/tsconfig.json'),
]
