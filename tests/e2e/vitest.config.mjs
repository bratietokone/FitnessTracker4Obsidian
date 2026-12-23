import { defineConfig } from 'vitest/config';

// Both modes run an owned Obsidian process with a fresh profile. Only the
// workspace runner supplies the validated permanent vault session.
const permanent = Boolean(process.env.FITNESS_E2E_VAULT);
if (Boolean(process.env.FITNESS_E2E_CONFIG)!==permanent ||
    Boolean(process.env.FITNESS_E2E_FIXTURES)!==permanent)
  throw new Error('Incomplete permanent E2E session configuration');
const candidate = process.env.OBSIDIAN_E2E_COMPAT_VERSION;
if (candidate && !['1.13.4','1.13.7','1.15.1'].includes(candidate)) {
  throw new Error('Unsupported compatibility audit candidate: '+candidate);
}

export default defineConfig({
  test: {
    include: ['*.e2e.test.mjs'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 45_000,
    hookTimeout: 120_000,
    globalSetup: [permanent ? './permanent-workspace.mjs' : 'obsidian-integration-testing/vitest-global-setup-plugin'],
    setupFiles: ['obsidian-integration-testing/vitest-setup', ...(permanent ? ['./verify-target.mjs'] : [])],
    environmentOptions: {
      obsidianTransport: {
        type: 'obsidian-cdp',
        ...(candidate ? { obsidianVersion:candidate, obsidianInstallerVersion:candidate } : {}),
        isObsidianAppVisible: process.env.OBSIDIAN_E2E_VISIBLE === '1'
      }
    }
  }
});
