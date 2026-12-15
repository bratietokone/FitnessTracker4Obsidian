# AI exchange — approved export architecture (2026-12-15)

## Scope and status

Approved: four task modes, library export levels, independent image option, one modular export pipeline with task-specific defaults and editable contents, prompts derived from the actual package. The detailed response contract, import review and media handling are separate decisions. This is a design document, not a claim that the features are implemented.

Baseline: at 06349fe the installed Obsidian E2E suite passed all 16 cases and the maintainer accepted the program editor visual changes; CI 49619522100 succeeded.

## Workflow

User selects a task, reviews and adjusts the suggested context, explicitly exports a local package, passes it to an external AI, and imports/reviews the response if it contains actionable changes. No vendor or model dependency; no automatic AI calls or network transmission. Separate preparation of AI context from packaging so a future, explicitly approved API transport could reuse the same data preparation and consent rules.

## Task profiles

| Context | Create program | Adjust program | Analyze training | Populate/enrich library |
| --- | --- | --- | --- | --- |
| General instructions, task prompt, response specification | Yes | Yes | Yes | Yes |
| Training profile | Yes | Yes | Yes | No |
| Exercise library (short) | Yes | Yes | Yes | Yes |
| Selected current program | No | Yes | Yes | No |
| Training history | No | Yes | Yes | No |
| Control measurements (future) | No | Yes | Yes | No |

These are suggested defaults, not a fixed export of all files. The user can customize included context. Required inputs and unsupported combinations must be validated rather than silently substituted; the detailed per-mode requirements will be defined with the task contracts. Health is never a suggested inclusion: explicit per-export consent is required, contingent on profile inclusion and consumed even on failure. Show the selected context before export. A task change selects the new task defaults and must not carry health consent across tasks. History scope is user-selectable; actual data selection and relevant dates should be visible. Measurements do not appear as available until the feature exists. Never invent missing training or measurement data.

## Library options

- None: no library context or associated images.
- Short (default): stable exercise IDs, titles, aliases, category, primary/secondary muscles and equipment; include available free-form classification vocabulary for consistent AI output.
- Full: additionally descriptions, technique and Markdown content.
- Images: independent opt-in, off by default, effective only if library is included. Export only explicitly selected library image content, not arbitrary vault attachments. Details of media eligibility, limits and packaging remain to be agreed. Do not fetch remote images automatically.

Use existing stable exercise IDs for reuse. Free-form user content stays in its original language, and the four supported output/instruction languages remain en, es, ru and zh-CN (auto or explicitly chosen). Technical IDs, keys and filenames remain ASCII/English. Do not automatically translate or merge user classification values.

## Module boundaries

- Task profile: suggested context, required inputs, task-specific instructions and expected response type.
- Export selection: effective included modules, options, scope and one-time consent; snapshot at export initiation.
- Context providers: independently prepare profile, library, program, results, future measurements, and selected images. They accept explicit input/scope rather than branching on all task modes; use repository read APIs.
- Context model: prepared typed data plus metadata describing the actual included sections, independent of ZIP/download/UI.
- Prompt/specification renderer: shared instructions, task template, actual context inventory and limitations, response specification, and optional user request. Never instruct the AI to use data not included; distinguish no records from unavailable/omitted data.
- Package builder: serialize selected context into localized Markdown and permitted media, build a manifest/inventory of actual contents, create ZIP locally, and download it. Reuse shared ZIP functionality; do not implement four separate exporters.
- UI: choose task/language/options, display the actual planned content, manage explicit consent and export state; no serialization or task-specific storage code.

Prefer a clear typed design and logical module boundaries, not file size limits or abstract plugin registries without a demonstrated need. Names of new source files and public APIs are implementation details, not fixed here.

## Existing compatibility and implementation stages

The current src/ai-exchange/ai.ts supports create/update and outputs ai-request.md, format-spec.md, example-program.md, optionally current-program.md and ai-context.md. It has a text-only ZIP builder. The current src/views/tabs/ai-exchange.ts owns UI state, captures consent at click, and imports pasted text or .md/.txt via the v1 program-exchange parser and review. Replace the external v1 exchange with v2 only; no legacy response compatibility is required. Retain native vault storage formats and existing privacy, validation, review invalidation, stale-save and history protections. Keep the old UI working only until both new export and import are connected, then remove obsolete external exchange code. Do not treat the earlier illustrative README/PROMPT/PROFILE filenames as a mandated rename.

1. Agree response contracts per task, including whether analysis is readable only or also importable, text vs archive representations, library card operations and media semantics.
2. Extract/refine shared context and packaging functions without behavior regression; add typed task profiles and context providers.
3. Add task-specific export UI and actual inventory, short/full/none library levels, scoped history, localization, and approved media export.
4. Implement approved response parsing, review, safe application and exercise reference resolution. New cards may be created; existing cards reused by ID. Updates require explicit review; potential name matches must not silently overwrite or merge. Preserve unknown user properties, stable IDs, history and independent library ownership. No writes on review.
5. Verify deterministic package selection, consent consumption, all four locales, omitted/empty context, rejection of obsolete external response formats, unchanged native storage roundtrips, media limits, data preservation, failure handling and real Obsidian E2E.

The maintainer approved Markdown as the common response format and ZIP solely as a transport containing the same response plus attachments. Analysis can be read in chat or optionally imported as a report. See [response contract](AI_RESPONSE.md). Detailed media rules and import conflict/recovery policies remain open.

## ZIP transport implementation

The maintainer approved replacing the hand-written STORED ZIP writer with the pure-JavaScript fflate library (MIT). Pin 0.8.3 initially, which fixes GHSA-px8p-9vwx-vf98 (CVE-2026-45820); keep dependency updates under normal review. Build explicitly resolves fflate/browser even with the existing Node-targeted Obsidian bundle. The shared archive module accepts UTF-8 text or binary bytes, compresses locally, uses portable generated paths, and rejects duplicate or conflicting entries. No system commands, Node compression APIs or remote services in runtime code. Test readers use independent Node zlib only in the desktop/unit harness. Untrusted ZIP import remains a separate stage: require limits on input, per-entry and total inflated bytes and file count, safe names, allowed types, no automatic extraction to vault paths, and explicit confirmation. Mobile execution still requires real device QA.
