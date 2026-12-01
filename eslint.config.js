import js from '@eslint/js'
import ts from 'typescript-eslint'
import svelte from 'eslint-plugin-svelte'
import globals from 'globals'

export default ts.config(
  { ignores: ['src/lib/contracts/generated/', 'dist/', 'dist-single/', 'node_modules/', 'test-results/', 'playwright-report/', '.venv/', '.claude/'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node, __BUILD_MODE__: 'readonly', __APP_VERSION__: 'readonly' } } },
  { files: ['**/*.svelte', '**/*.svelte.ts'], languageOptions: { parserOptions: { parser: ts.parser } } },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // contract-only rule: the app reads TFOpt's bundle contract, never TFOpt code
      'no-restricted-imports': ['error', { patterns: [{ group: ['/tfopt', '/tfopt/**'], message: 'Contract-only: never import TFOpt code or files; use the vendored bundle contract.' }] }],
      'svelte/require-each-key': 'off',
      'svelte/prefer-svelte-reactivity': 'off',
    },
  },
)
