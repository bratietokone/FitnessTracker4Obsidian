# MVP audit — 2026-12-14

Scope: synchronized MVP at 276311b; source, tracked files, dependencies, tests and branches. CI passed at 49357575898. This is a targeted code review, not a release certification.

## Cleanup

- Removed unused chosenWorkoutId state (the calendar and manual selection already determine the workout).
- Removed the development-only status command and unused status translations; retained the stable open-fitness-tracker command ID with localized user-visible names.
- Consolidated obsolete grid day-tile CSS into the active single-row style, retaining selection, border, alignment, typography and compact behavior.
- Consolidated redundant path unit checks into the dedicated locale/path suite, retaining coverage.
- Corrected scaffold-only manifest description. No release/version change.
- Kept dependency lockfiles, all functional modules, four languages, security hook, manual acceptance plan, and development history.

## Follow-up priorities

1. **Data preservation:** saveSession currently regenerates the snapshot/program version when updating an existing session; preserve frozen identity, plan, measured fields and manual Markdown body on edits. Add unit and desktop regression coverage before accepting the MVP.
2. **Vault safety:** validate the actual Vault.configDir (not just the default .obsidian folder), enforce folder boundaries for exercise reads and guard against invalid persisted settings. Test custom config directories and malformed input.
3. **Architecture:** split fitness-view.ts by tab, modal and session controller, and move inline LANG translations into canonical locale modules; avoid arbitrary line limits. Establish E2E coverage first.
4. **Lifecycle/UI:** investigate detachLeavesOfType on unload, multiple panes, asynchronous redraws and rollover while the view remains open. Address remaining Obsidian lint advisories without disabling safeguards.
5. **Storage/validation:** review imported target bounds, duplicate IDs and sanitized filename collisions, preservation of results after program deletion, and program update rollback. Charts must use measured data only.
6. **AI exchange:** expand privacy, malformed exchange, preview/confirmation and ZIP content tests. No network or AI integration is required.

## Repository cleanup

PR #1 is closed and superseded; the old feature/mvp-v0.1 branch and merged chore/ci-security-tests branch are candidates for removal after verifying their tips. The active feat/mvp-foundation branch and main must remain. Retained CI artifacts and historical logs were already audited; normal expiration is preferable to erasing useful diagnostic history. No history rewriting or release.
