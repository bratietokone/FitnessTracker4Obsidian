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

1. **Data preservation:** Implemented outcome-only updates using Vault.process; preserve frozen identity, plan, measured fields, unknown YAML properties and manual Markdown. Added unit and desktop regression cases; desktop verification passed: 4/4 at 200ef47 (2026-12-14).
2. **Vault safety:** Implemented actual Vault.configDir validation, literal folder boundaries, stale/moved-file checks and fail-closed invalid settings UI. Added unit, mocked repository and desktop regression tests; desktop verification passed: 5/5 at ea2d094 (2026-12-14).
3. **Architecture:** First extraction: canonical four-language workspace translations, shared native controls, exercise/program dialogs and independent AI, progress and profile tabs. First extraction passed 7/7 desktop cases at f3914d8 (3.78 s) and CI 49378812144. Second extraction moves training, program list, session controller and duplicate-session dialog into independent modules. No arbitrary line limits; second-stage CI 49379653899 and desktop verification 7/7 (3.80 s) passed at 82055fd.
4. **Lifecycle/UI:** Removed explicit detachLeavesOfType on unload; Obsidian manages registered view layout. Migrated settings to native getSettingDefinitions (original minimum app version 1.14.4); fixed popup-document downloads, timers and minor lint advisories without disabling rules. Real settings E2E passed as part of 8/8 desktop cases at f44f893 (4.05 s); CI 49380961529 passed 29/29 unit tests and zero ESLint warnings. Historical SDK 1.13.1 compilation and pinned desktop Obsidian 1.13.4 E2E (8/8 at ac3f1ed, 17.69 s including downloads) passed. See OBSIDIAN_COMPATIBILITY.md for scope, remaining coverage and the approved 1.13.4 minimum runtime; manifest updated, SDK and dependencies unchanged. Further multi-pane, asynchronous redraw and date-rollover coverage remains.
5. **Storage/validation:** first pass adds shared numeric target validation (all four min/max pairs, integer positive sets/reps, existing 100-set limit, positive duration, nonnegative speed, incline 0–90 degrees), rejects malformed YAML nested lists and nonpositive versions, and preserves max-only prescriptions. Added native and exchange regression tests; CI 49387003137 passed at a88832f. Second pass rejects ambiguous active program/session IDs even after manual renames, prevents portable filename collisions and validates item IDs within each workout while permitting shared exercise references. Import preview refuses ambiguous replacement candidates; workspace shows storage errors rather than choosing an arbitrary entry. Regression tests added; CI 49387520049 passed at df5b456. Third pass preserves exact pre-update Markdown in history before using Vault.process with a content comparison; rejects stale editor/import snapshots, keeps the recovery copy on write failure, and never blindly rolls back concurrent edits. Regression tests cover successful archival, backup failure, active-write failure, concurrent edits, stale previews and result/archive preservation on deletion; CI 49387995655 passed at c4b1bdd. Existing desktop deletion test also passed earlier. Fourth pass validates session identity/version, timestamps and explicit numeric measurements; invalid notes remain untouched and are excluded by existing result-reading behavior. Sort by actual timestamp, not textual offset. Extracted outcome-only summary and tested that recording any outcome never fabricates measurements. No chart engine or measured-value entry UI exists in the current MVP; external Bases configuration is not certified. Regression tests added; CI and full desktop E2E pending.
6. **AI exchange:** expand privacy, malformed exchange, preview/confirmation and ZIP content tests. No network or AI integration is required.

## Repository cleanup

PR #1 is closed and superseded; the old feature/mvp-v0.1 branch and merged chore/ci-security-tests branch were removed by the maintainer; verified only main and feat/mvp-foundation remain. The active feat/mvp-foundation branch and main must remain. Retained CI artifacts and historical logs were already audited; normal expiration is preferable to erasing useful diagnostic history. No history rewriting or release.

## Additional regression coverage

Added desktop cases for program editing/version archival, active program deletion guard, retention of result files and explicit AI import confirmation. These exercise the existing real Obsidian harness without reinstalling its dependencies. Desktop verification subsequently passed.

First extended desktop run at 88ceb87: 6/7 passed, including explicit AI import; deletion hit GIO's unsupported system trash on an internal temporary mount. Test-only correction selects recoverable vault-local trash and checks its contents. No production deletion change. Corrected suite passed 7/7 at 2f88a80 (3.82 s, 2026-12-14); CI 49378138947 succeeded.
