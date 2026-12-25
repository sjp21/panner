import tseslint from 'typescript-eslint'
import panner from './eslint-plugin-panner.js'

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'index.html',
      'studies/**',
      'live-tests/**',
      'coverage/**',
    ],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
  },
  {
    files: ['**/*.ts'],
    extends: [...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { panner },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': 'error',
      'panner/no-add-units': 'error',
      'panner/no-casts': 'error',
      'panner/no-switched-off': 'error',
      'panner/no-host-globals': 'error',
      'panner/no-live-writes': 'error',
    },
  },
  {
    files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
    plugins: { panner },
    rules: {
      'panner/no-switched-off': 'error',
    },
  },
)
