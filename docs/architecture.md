# Architecture — design baseline

Status: **draft**. The approved browser UI prototype v0.7 is the visual reference; the current TypeScript plugin is only a development scaffold.

## Principles

- The user edits and selects Markdown training programs. Plans, exercise descriptions and result records remain separate inside user-configured vault folders.
- One workout session result = one Markdown file. Each record contains stable program/workout identifiers and a snapshot of the plan as executed. Editing the program never rewrites history.
- Workout UI: single column, required and optional blocks, two *neutral until selected* square buttons (Done / Not as planned), optional explanation only on deviation.
- Separate progress view and collapsed journal. Graphs must never present planned repetitions as measured observations. Obsidian Bases and Bases Chart Views remain the intended data consumers.
- The plugin **never calls an AI API**. It exports a localized package for any external AI and validates/previews the returned Markdown before user-approved import.
- English is canonical; Spanish, Russian and Simplified Chinese UI translations match English keys, analogous to Linker. Generated filenames, schema keys and IDs are English-only; display content may be localized.
- AI-profile fields are optional. Voluntary health details require explicit consent **on every export**; no automatic network transmission.
- Prefer platform-neutral Obsidian Vault APIs. No Node/Electron-only functionality is required in the scaffold.

## Modules

`src/main.ts` handles lifecycle; `src/settings.ts` handles configuration; `src/locales/` contains UI text; `src/storage/` begins safe-path handling. Implement `src/programs/`, `src/results/`, `src/exercises/`, `src/ai-exchange/`, and `src/views/` in separate reviewed PRs rather than committing inert placeholder modules.

Program and AI Exchange formats are described in earlier design drafts but **are not yet implemented or finalized in this repository**. The external one-file AI format and internal multi-file vault storage remain different concepts.

Do not publish a release until explicitly authorized after CI and local Obsidian testing.
