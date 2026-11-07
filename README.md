# Fitness Tracker for Obsidian

**Documentation language:** [English](README.md) | [Русский](README.ru.md) | [Español](README.es.md) | [简体中文](README.zh-CN.md)

> **Unreleased MVP test build on `feature/mvp-v0.1`.** Not yet tested by the maintainer in Obsidian and not published. Do not use in your production vault.

Fitness Tracker is an offline-first Obsidian workout planner and session logger. Programs, exercise cards and per-session results are Markdown files in configurable vault folders. No built-in AI chat or network API is used.

## Features in the development build

- **Training:** select a program and a day, view required/optional blocks, and use two square buttons. A completed plan takes one click; deviations open optional details. Saved results restore after reopening.
- **Programs:** create/edit workouts, blocks, exercises and targets through a UI. Editing an existing program creates a new immutable revision.
- **Results:** one `.md` file per session, with status and a snapshot of the original plan. Markdown notes added by hand survive status changes.
- **Progress:** counts for completed/partial/skipped/changed sessions, collapsed history with links to result files, and an optional `.base` history table for Obsidian Bases / Bases Chart Views.
- **Exercise cards:** open or create editable technique notes. Actual illustrations are not bundled in this MVP.
- **External AI exchange:** offline ZIP with localized instructions and an importable example; paste or upload a program and validate it before saving. Changing a program never rewrites past results.
- **AI context:** six optional free-text fields; health details are excluded from exports unless separately included for that export.
- **Localization:** English, Español, Русский, 简体中文. Generated filenames and schema keys stay English.

## Install the unreleased test build

1. Back up your vault or use a dedicated test vault.
2. Open [GitHub Actions](https://github.com/bratietokone/FitnessTracker4Obsidian/actions) and select a successful run from `feature/mvp-v0.1`.
3. Download `fitness-tracker-test-build`; extract `main.js`, `manifest.json`, and `styles.css` from `fitness-tracker/`.
4. Place them in `<Vault>/.obsidian/plugins/fitness-tracker/`.
5. Reload community plugins in Obsidian, enable Fitness Tracker, then click its dumbbell ribbon icon or use **Open Fitness Tracker** in the command palette.

## First use

Open **Programs → New program**, edit the example day and save. Then open **Training**, select its day and record the outcome. You can also paste a valid `program.md` into **Work with AI → Import AI response**. All programs use `ft_schema: 1` and one `fitness-plan` code block.

Default folders are `Fitness/programs`, `Fitness/results`, `Fitness/exercises`, `Fitness/ai-exports`, and `Fitness/ai-context.md`. Change them in plugin settings before creating data.

## Limits and testing

The MVP supports **manual selection** of training days; automatic 2/2 calendars, exercise illustration packs, per-set numerical tracking, and ready-made graph layouts remain future work. A one-click success is **not** a measured weight or rep record. Bases Chart Views is a separate optional community plugin.

See [MVP acceptance checklist](docs/mvp-testing.md), [architecture](docs/architecture.md), and [development plan](docs/development-plan.md). CI must pass and the maintainer must test locally before merging or approving a release.

## Privacy and release policy

The plugin does not contact an AI provider. The user decides which ZIP or copied text to submit externally. Vault synchronization may synchronize AI profile files. The project uses separate feature branches and pull requests; no release is published automatically. License selection remains pending.
