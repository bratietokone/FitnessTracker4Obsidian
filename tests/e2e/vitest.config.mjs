import { defineConfig } from 'vitest/config';

// The harness launches a separate Obsidian process, temporary user-data-dir
// and disposable vault. Never attach to the user's everyday Obsidian instance.
export default defineConfig({
  test: {
    include: ['*.e2e.test.mjs'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 45_000,
    hookTimeout: 120_000,
    globalSetup: ['obsidian-integration-testing/vitest-global-setup-plugin'],
    setupFiles: ['obsidian-integration-testing/vitest-setup'],
    environmentOptions: {
      obsidianTransport: {
        type: 'obsidian-cdp',
        isObsidianAppVisible: process.env.OBSIDIAN_E2E_VISIBLE === '1'
      }
    }
  }
});
