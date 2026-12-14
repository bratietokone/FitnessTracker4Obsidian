# Architecture — design baseline

Status: **draft**. The approved browser UI prototype v0.7 is the visual reference; the MVP is implemented in the feature branch and has passed the initial seven desktop regression cases (2f88a80).

## Principles

- The user edits and selects Markdown training programs. Plans, exercise descriptions and result records remain separate inside user-configured vault folders.
- One workout session result = one Markdown file. Each record contains stable program/workout identifiers and a snapshot of the plan as executed. Editing the program never rewrites history.
- Workout UI: single column, required and optional blocks, two *neutral until selected* square buttons (Done / Not as planned), optional explanation only on deviation.
- Separate progress view and collapsed journal. Graphs must never present planned repetitions as measured observations. Obsidian Bases and Bases Chart Views remain the intended data consumers.
- The plugin **never calls an AI API**. It exports a localized package for any external AI and validates/previews the returned Markdown before user-approved import.
- English is canonical; Spanish, Russian and Simplified Chinese UI translations match English keys, analogous to Linker. Generated filenames, schema keys and IDs are English-only; display content may be localized.
- AI-profile fields are optional. Voluntary health details require explicit consent **on every export**; no automatic network transmission.
- Prefer platform-neutral Obsidian Vault APIs. Use platform-neutral Obsidian APIs for the MVP.

## Modules

`src/main.ts` handles lifecycle; `src/settings.ts` handles configuration; `src/locales/` contains settings translations and a typed workspace namespace in view/ (canonical English keys, three matching translations); `src/storage/paths.ts` validates paths. `src/domain/` holds program and session types, validation, serialization, calendar scheduling and the vault repository. `src/ai-exchange/` prepares external AI packets and validates previews. `src/views/fitness-view.ts` coordinates the workspace, shared program selection, training and program tabs. `src/views/components/controls.ts` contains shared native DOM controls; `dialogs/` contains the exercise and program dialogs; `tabs/` contains independent AI exchange (own state), progress and profile rendering. The next refactoring step extracts the remaining training/session and program-list components. Preserve the existing DOM/CSS, vault API boundaries and behavior; verify with the desktop suite.

Program and AI Exchange formats are implemented in the MVP; treat schema v1 as a development contract pending review and migration testing. The external one-file AI format and internal multi-file vault storage remain different concepts.

Do not publish a release until explicitly authorized after CI and local Obsidian testing.
