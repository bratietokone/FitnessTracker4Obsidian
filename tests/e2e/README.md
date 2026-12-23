# Fitness Tracker desktop E2E (Fedora)

Adapted from Linker4Obsidian's MIT-licensed test infrastructure. These are opt-in tests of **real Obsidian**, not API mocks.

## Permanent VM test workspace

For routine VM verification use [the permanent test workspace](../manual-vault/README.md):

    OBSIDIAN_E2E_VISIBLE=1 npm run test:workspace:run

This runs all ordinary E2E against the persistent FitnessTracker-Test vault on
both supported desktop versions, with isolated configuration and fixtures.
For an existing unmarked synthetic vault use the documented one-time
`--adopt` option. Standalone `npm run test:e2e` remains disposable.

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

## Desktop runtime testing policy

- Routine development: run the full E2E suite on the latest public stable desktop version, verified against the official release notes. As of 2026-12-14 this is [1.15.1](https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/).
- Minimum supported runtime (currently 1.13.4): repeat the full suite after substantial changes and before every release.
- Before a release: both the current stable and the manifest minimum must pass on the same release candidate; record exact runtime and commit.
- Intermediate versions are diagnostic targets when needed. Early Access is optional and does not replace stable testing.

On the disposable VM:

```bash
# Routine development: installed current stable AppImage, verify reported version
unset OBSIDIAN_E2E_COMPAT_VERSION
OBSIDIAN_E2E_VISIBLE=1 npm run test:e2e
# Optional explicit stable pin if the installed version differs
OBSIDIAN_E2E_COMPAT_VERSION=1.15.1 OBSIDIAN_E2E_VISIBLE=1 npm run test:e2e
# Minimum-supported compatibility target
OBSIDIAN_E2E_COMPAT_VERSION=1.13.4 OBSIDIAN_E2E_VISIBLE=1 npm run test:e2e
```

The harness pins both app and installer versions and may download/cache official release files. Both runs stage the tracked manifest unchanged. The first test asserts the actual live API version, so fallback cannot count as a pass. Approved explicit targets are 1.13.4, 1.13.7 and 1.15.1; update the allowlists in the staging script and Vitest configuration after verifying a new public release. A run without the environment variable uses the installed application and reports its actual version; it is not proof of testing the latest stable unless the version is verified. No personal vault or installed Obsidian is replaced. See [transport version pinning](https://mnaoumov.dev/obsidian-integration-testing/guides/transports/).

Verified on 2026-12-14: installed AppImage on the Fedora test VM reported Obsidian 1.15.1; all nine scenarios passed at be637c4 in 4.38 s (suite 1342 ms). Pinned Obsidian 1.13.4 also passed all nine scenarios at 70c5827 in 3.46 s (suite 1265 ms). Production code and test files were identical between these runs.
