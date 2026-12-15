# AI response contract — first implementation increment

Status: v2 parser, text package export, review UI and confirmed card/program application implemented; CI and real Obsidian retest pending. Media transport pending; report persistence and explicit review selection connected. Markdown is the canonical response; ZIP will contain response.md plus explicitly referenced attachments. Both will use one validated response model. The maintainer explicitly chose v2 as the sole external AI exchange format. No v1 fallback or native vault file import through the new AI response parser. Internal vault storage remains unchanged; no schema migration of stored vault files.

## Markdown v2

Start with YAML frontmatter containing ft_type: fitness_exchange, ft_schema: 2 and task: create | update | analyze | library. Use at most one top-level fenced YAML block of each supported kind. No YAML aliases, duplicate keys, ambiguous or unknown reserved blocks. The Markdown text limit remains 1 MiB. Human-readable prose outside the blocks is not imported as a report; put anything to retain inside fitness-report. Technical IDs remain portable ASCII; user-visible values may be localized.

- fitness-plan: required for create/update, forbidden for analyze/library. Fields program_id, version, name, optional description, workouts. Each workout has workout_id, name, optional kind, workday, notes, blocks. Blocks have id, name, required, exercises. Prescriptions have item_id, exercise_id, name and optional sets, reps (string or positive integer), duration_minutes, weight_kg, details and structured target (existing v1 keys and ranges). Stored program model remains schemaVersion 1. Stable exercise and prescription IDs are independent.
- fitness-exercises: optional for create/update, required and nonempty for library, forbidden for analyze. A YAML object with exercises array, each entry exercise_id and operation: create (default) or update. Optional fields title, aliases, category, primary_muscles, secondary_muscles, equipment, description (Markdown body). Create requires title; update requires at least one supplied field. Absent fields of an update are not proposed changes. Explicit empty lists/text can propose clearing fields, requiring later confirmation. No deletion operation. Case-equivalent duplicate proposals rejected.
- fitness-report: YAML title and body (Markdown). Required for analyze, optional in other tasks. No other data writes for analysis. Reports may be explicitly saved as independent Markdown notes.

Example:

````markdown
---
ft_type: fitness_exchange
ft_schema: 2
task: create
---

```fitness-plan
program_id: home
version: 1
name: Home training
workouts:
  - workout_id: day-1
    name: Strength
    kind: strength
    blocks:
      - id: main
        name: Main
        required: true
        exercises:
          - item_id: push-1
            exercise_id: push-ups
            name: Push-ups
            sets: 3
            reps: 10
```

```fitness-exercises
exercises:
  - operation: create
    exercise_id: push-ups
    title: Push-ups
    primary_muscles: [Chest]
    description: |
      ## Technique
      Move in a controlled manner.
```
````

## Boundaries

The parser is pure and returns typed proposals. It cannot resolve existing cards, choose an update, create files, download media, or apply anything. Explicit update is not consent. The review/application layer will check all references, possible name collisions, stale originals and destination safety; preserve unknown existing fields and history. No automatic overwrite. The existing text-only entry point does not accept image fields or unresolved archive image references. The separate ZIP binding entry point now validates explicit main/inline media references against inspected attachments; it cannot yet be used by the confirmed import UI. See AI_MEDIA.md for the extended v2 contract. The AI UI now uses v2 only for both export and import. Obsolete external v1 exporter and review functions are removed. Native vault readers and writers remain separate; existing stored program notes are not migrated. Bounded ZIP transport and structural media/reference inspection exist; no ZIP UI, decoding or confirmed attachment writes yet.

## Read-only review and decisions

The shared review module resolves stable IDs (portable case equivalence) against a snapshot of existing cards and programs, regardless of transport. Existing ID is reused by default, even if AI mistakenly proposes create; never overwrite on that basis. Explicit update is opt-in and only supplied fields change; preserve image, ID, and other content. New cards with no ID or name/alias collision default to create. NFC/case/whitespace-equivalent title/alias matches in existing or incoming cards are suggestions only; require an explicit choice to create or reuse an existing candidate (skip only if not referenced). Missing references without a card proposal block apply unless the user explicitly selects a matching existing card. Unknown update targets cannot create cards implicitly. Program identity conflicts require explicit replace or copy; a missing update target can only become a new copy. Plugin controls versions (new/copy 1, replacement previous +1) and rewrites only the imported prescriptions to the chosen stable exercise IDs/current titles. Reports are saved only if explicitly selected. This module compiles a write plan but performs no I/O. UI and stale-file revalidation are connected; partial multi-file failures retain completed paths and require a new review. Reports remain read-only unless explicitly selected for saving.

## Report persistence foundation

An explicitly selected report will be saved as an ordinary Markdown note in configurable Fitness/reports (default), with type fitness-ai-report, schema_version 1, locally generated report_id, title, created_at and task. Preserve report body exactly; technical filenames are locally assigned from date and generated ID, not AI titles. Do not overwrite any note. Report folder must not overlap other managed folders; invalid report storage does not disable the existing workflows. No extra primary tab, no automatic saving, no automatic export of previously saved reports. The repository, confirmed coordinator and optional review checkbox are connected.

## Confirmed report application

The coordinator now captures the optional validated report folder during read-only review and rechecks it before other writes and immediately before saving a selected report. An unavailable or changed report destination requires a new review if saving is selected; declining the report does not block program/card imports. Reports are written last, after cards and program, and the completed result includes the report path. A report-only analysis needs no library/program reads. Failures after earlier writes report completed paths; there is no cross-file rollback. The optional checkbox and success UI are connected; unchecked reports make no writes.

## Report review UI

Show the report using the existing disclosure and an inert formatted Markdown subset. For mixed responses, an unchecked optional save choice remains outside the disclosure. For report-only analysis, the save button itself is explicit confirmation; there is no checkbox. The reviewed destination is always visible. Unavailable destination disables only report selection. Include selected report in mixed-response file count; report-only save requires a valid reviewed destination. After a successful report save, remain in AI import and show the actual saved path, open-note action and links to the program/library destinations when relevant. New input, cancellation, navigation or review resets the transient selection; no automatic exports. Preview uses fixed DOM elements and text nodes for headings, paragraphs, simple lists, tables, quotes, emphasis and inert code. Unsupported markup, links, embeds and HTML are displayed as text; no resource resolution or Obsidian Markdown postprocessors. Saved note content remains unchanged. Four locales and real Obsidian E2E added; actual visual and E2E confirmation pending.
