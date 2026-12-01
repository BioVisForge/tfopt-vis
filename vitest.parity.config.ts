import { defineConfig } from 'vitest/config'

// Parity tests against TFOpt's own output (bundle tables and tests/reference/scenarios.json). From phoskintime-vis (see NOTICE).
export default defineConfig({ test: { include: ['tests/parity/**/*.test.ts'], environment: 'node' } })
