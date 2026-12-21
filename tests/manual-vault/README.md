# Permanent Fitness Tracker test workspace (dedicated Fedora VM)

Use a synthetic test vault only. The routine interface matches Linker4Obsidian:
`test:workspace:prepare`, `test:workspace:run`, `test:workspace:reset`.
Never point these commands at a personal vault.

Close all Obsidian windows on the test VM before running the commands. Use a
clean checkout, Node 22 and an active graphical session. Install dependencies
once or when the corresponding lockfile changes:

    npm ci --no-audit --no-fund
    npm run test:e2e:setup

If the dedicated workspace already exists from older manual installs, the
runner refuses to modify the unmarked directory. After checking that it is
the intended synthetic test vault, explicitly adopt it once:

    OBSIDIAN_E2E_VISIBLE=1 npm run test:workspace:run -- --adopt

For every subsequent routine run (or a new workspace):

    OBSIDIAN_E2E_VISIBLE=1 npm run test:workspace:run

Both commands run validation, type checking, lint, build, Node tests and all
real desktop E2E scenarios **in the permanent vault** at
`~/FitnessTracker-Test/FitnessTracker-Test`. By default they run the full
suite separately on Obsidian 1.15.1 and 1.13.4. To run just one supported
runtime for diagnostics, set `OBSIDIAN_E2E_COMPAT_VERSION` explicitly. Each
version starts with a fresh owned application profile, isolated configuration
and synthetic fixtures; the next version cannot reuse the previous test
state. The renderer verifies the actual vault path, configuration and version;
a temporary-vault fallback cannot count as success.

The runner takes a private recovery copy in Reports and verifies the entire
original vault by path and file hash after each run. Each session has a unique
fixture directory and configuration directory. Because the profile's default
path is fixed and deletion tests use Obsidian's native local trash, existing
`Fitness` and `.trash` trees are temporarily moved outside the vault into
the recovery directory before launch, then restored after the test instance
exits. Ordinary plugin settings and other notes are not copied into the test
configuration, overwritten or reset. Keep the normal Obsidian closed for the
entire run. The runner refuses symlinks, case-colliding reserved paths, and
existing session artifacts.

Only after successful desktop checks on all requested versions and a matching
build hash does the runner install the three plugin artifacts into the normal
`.obsidian/plugins/fitness-tracker` configuration. Reopen the ordinary vault
for manual acceptance; its profile, settings, notes and results are preserved.
Reports contain the tested commit, actual path/version, build hashes and output.
They are local/private; inspect them before sharing.

`npm run test:workspace:prepare` builds and installs without E2E (manual
checks only). `npm run test:workspace:reset` backs up and restores only the
managed example note, never the existing profile, inventory, results or
settings.

An assertion failure retains the recovery and generated fixture files under
Reports. If the run is killed before cleanup, do not delete the lock, session
directories or recovery copy automatically, rerun, or open the normal vault.
Inspect the recovery path recorded in `.fitness-e2e-pending` and the parked original trees; recover
the exact moved originals without overwriting existing files. Unexpected
out-of-scope changes fail the preservation check and keep the original copy.

The standalone `npm run test:e2e` continues to use disposable vaults and
isolated profiles. CI only performs structural and headless checks; it does
not open the permanent workspace or execute real desktop E2E.
