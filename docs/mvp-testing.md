# MVP test plan — manual Obsidian acceptance

This is a development build, not a published release. Test in a **disposable, backed-up vault**, not in the production vault.

## Install

Download the GitHub Actions `fitness-tracker-test-build` artifact for the feature branch. Extract `main.js`, `manifest.json` and `styles.css` to `<Vault>/.obsidian/plugins/fitness-tracker/`. Enable the plugin, then run `Fitness Tracker: Open Fitness Tracker` from the command palette. Settings are also in `Settings → Community plugins → Fitness Tracker`.

## Tests

- [ ] On first open, select Programs and create a program. Add/edit a day, block and exercise; save. Close/reopen Obsidian, confirm the program is still available.
- [ ] Change a program and save revision 2. Verify revision 1 file is unchanged in `Fitness/programs/<id>/v-0001/program.md`.
- [ ] Select a workout. Both result buttons are initially neutral. Click Done; green only. Reopen the view and confirm state restored from an individual Markdown result.
- [ ] Click Not as planned, specify partial/skipped/modified and optional reason. Save; confirm green is no longer selected, amber is. Reopen and edit result: **same file updated**.
- [ ] Choose a different date; confirm no outcome is assumed. Start a new session on the same date and confirm a second result file is created, not an overwrite.
- [ ] Recovery workout with zero blocks: full rest is allowed; optional blocks do not affect completion.
- [ ] Click an exercise title; create/open the Markdown card; try an embedded image manually.
- [ ] Progress counts match files, collapsed journal opens and each entry opens its own Markdown result. Create/open a `.base` table.
- [ ] Fill the six optional AI profile fields, save to `Fitness/ai-context.md`; check that unselected health data are absent from ZIP.
- [ ] AI export produces a real ZIP containing `ai-request.md`, `format-spec.md`, `example-program.md`, and optional `current-program.md`. Verify all four languages (English, Spanish, Russian, Simplified Chinese) and one language choice.
- [ ] Paste/import a valid AI response; preview and confirm. Try malformed YAML, duplicate IDs, and invalid ranges — no files must be created.
- [ ] Import changed existing `program_id` as a new revision and as a copy; check results were not modified.
- [ ] Test on desktop and if possible mobile; inspect Obsidian developer console for errors.

## Safety rules

The plugin must not connect to external AI services. No export of health context without explicit per-export consent. No silent overwrite of old program versions and no automatic release. Automatic CI tests supplement, but do not replace, this manual check.
