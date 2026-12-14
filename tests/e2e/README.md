# Fitness Tracker desktop E2E (Fedora)

Adapted from Linker4Obsidian's MIT-licensed test infrastructure. These are opt-in tests of **real Obsidian**, not API mocks.

## Run on a disposable VM

Use a normal unprivileged graphical session with a trusted Obsidian executable, Node 22.13+ and npm 10.9.9. Do not mount personal vaults, share the home directory or clipboard, or run with sudo. The harness launches a separate Obsidian instance with a temporary profile and temporary vault; that is application isolation, not a filesystem sandbox. Use synthetic data only. See the [harness getting-started guide](https://mnaoumov.dev/obsidian-integration-testing/guides/getting-started/).

From the repository root:

```bash
npm ci --no-audit --no-fund
npm run build
npm run test:e2e:check
npm run test:e2e:setup
OBSIDIAN_E2E_VISIBLE=1 npm run test:e2e
```

Setup installs the nested locked dependencies once, and after lockfile changes. The test command rebuilds and stages only this plugin's main.js, manifest.json and styles.css in tests/e2e/dist/build; it does not install dependencies or copy into a personal vault. Omit OBSIDIAN_E2E_VISIBLE to run the test window hidden. CI only validates lock integrity/consistency, runs a dry-run npm ci, checks syntax, stages the build and audits both locks. It does not execute the desktop scenarios.

Initial scenarios: plugin registration, real workout screen, sample program creation, calendar-based selection and manual day override, saving a result, settings persistence after disable/enable, and preserving historical plans, measured data and manual notes while recording a separate session from a revised program. Tests operate on synthetic files; no OS clipboard, external AI calls or native file-picker interaction. The ZIP download case uses only the harness-owned local CDP endpoint, enables Chromium downloads to a newly created temporary directory with GUID filenames, reads the actual completed files and checks ZIP headers and CRCs, then denies further downloads and removes that directory. It fails closed if the owned endpoint or download control is unavailable; it never falls back to the user's Downloads directory. Do not add native paste shortcuts in the ordinary suite. Failure screenshots and state dumps in tests/e2e/dist/integration-test-failures are private until inspected.

## Dependencies

The nested lock is derived from the verified Linker E2E dependency set: obsidian-integration-testing 19.0.0, Vitest 5.1.2, and the same scoped overrides for WebdriverIO, Puppeteer, glob, Zod, minimatch and css-what. Several overrides cross upstream ranges; runtime compatibility must be verified in this project. Reassess them on harness updates; do not use forced audit downgrades or bypass peer resolution. Audit the nested tree separately:

```bash
npm --prefix tests/e2e audit --package-lock-only
```

No desktop result is claimed until the maintainer has executed the suite. Add independent regression scenarios for program editor/version history, deletion, recovery days, deviation forms, repeated sessions, AI exchange review and consent, malformed inputs and narrow layouts in subsequent steps.

The program deletion case selects Obsidian's vault-local trash in the disposable test vault and restores its previous setting afterwards. Linux system trash may reject internal temporary mounts. The test verifies the removed file's contents in the local trash as well as preserved results and archive; production deletion still respects the user's Obsidian trash setting.

## Optional historical runtime compatibility audit

The regular test command continues to use the installed application. On the disposable VM only, use the same harness with an explicit public runtime candidate:

```bash
OBSIDIAN_E2E_COMPAT_VERSION=1.13.4 OBSIDIAN_E2E_VISIBLE=1 npm run test:e2e
```

The harness pins both app and installer versions and may download/cache official release files. The staging script adjusts only the ignored test build's manifest, not the tracked manifest or CI release artifact. The first test asserts the actual live API version, so a fallback to a different application version cannot count as a compatibility pass. The supported audit candidates are 1.13.4 and 1.13.7. A normal run without this environment variable restores the original staged manifest. No personal vault or installed Obsidian is replaced. See [transport version pinning](https://mnaoumov.dev/obsidian-integration-testing/guides/transports/).
