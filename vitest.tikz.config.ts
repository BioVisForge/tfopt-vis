import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// TikZ checks on the files the e2e test exported from the built app (test-results/tikz): run `npm run test:e2e` first.
export default defineConfig({ plugins: [svelte()], define: { __BUILD_MODE__: '"single"', __APP_VERSION__: '"test"' }, test: { include: ['tests/tikz/**/*.test.ts'], environment: 'node', testTimeout: 300_000 } })
