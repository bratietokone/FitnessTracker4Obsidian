# AI response contract — first implementation increment

Status: parser foundation implemented, UI, export instructions, media transport and applying changes are pending. Markdown is the canonical response; ZIP will contain response.md plus explicitly referenced attachments. Both will use one validated response model. The maintainer explicitly chose v2 as the sole external AI exchange format. No v1 fallback or native vault file import through the new AI response parser. Internal vault storage remains unchanged; no schema migration of stored vault files.

## Markdown v2

Start with YAML frontmatter containing ft_type: fitness_exchange, ft_schema: 2 and task: create | update | analyze | library. Use at most one top-level fenced YAML block of each supported kind. No YAML aliases, duplicate keys, ambiguous or unknown reserved blocks. The Markdown text limit remains 1 MiB. Human-readable prose outside the blocks is not imported as a report; put anything to retain inside fitness-report. Technical IDs remain portable ASCII; user-visible values may be localized.

- fitness-plan: required for create/update, forbidden for analyze/library. Fields program_id, version, name, optional description, workouts. Each workout has workout_id, name, optional kind, workday, notes, blocks. Blocks have id, name, required, exercises. Prescriptions have item_id, exercise_id, name and optional sets, reps (string or positive integer), duration_minutes, weight_kg, details and structured target (existing v1 keys and ranges). Stored program model remains schemaVersion 1. Stable exercise and prescription IDs are independent.
- fitness-exercises: optional for create/update, required and nonempty for library, forbidden for analyze. A YAML object with exercises array, each entry exercise_id and operation: create (default) or update. Optional fields title, aliases, category, primary_muscles, secondary_muscles, equipment, description (Markdown body). Create requires title; update requires at least one supplied field. Absent fields of an update are not proposed changes. Explicit empty lists/text can propose clearing fields, requiring later confirmation. No deletion operation. Case-equivalent duplicate proposals rejected.
- fitness-report: YAML title and body (Markdown). Required for analyze, optional in other tasks. No other data writes for analysis. Saving reports, destination and filename generation will be implemented separately.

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

The parser is pure and returns typed proposals. It cannot resolve existing cards, choose an update, create files, download media, or apply anything. Explicit update is not consent. The review/application layer will check all references, possible name collisions, stale originals and destination safety; preserve unknown existing fields and history. No automatic overwrite. Image fields are intentionally not accepted in this text-only increment; their reference semantics and archive validation must be added together. The pre-existing UI temporarily retains its old workflow until the new review flow and matching export templates replace it. Remove the obsolete external exchange code and update its tests during that coordinated cutover; retain native storage readers and writers. No ZIP extraction or report persistence yet.

## Read-only review and decisions

The shared review module resolves stable IDs (portable case equivalence) against a snapshot of existing cards and programs, regardless of transport. Existing ID is reused by default, even if AI mistakenly proposes create; never overwrite on that basis. Explicit update is opt-in and only supplied fields change; preserve image, ID, and other content. New cards with no ID or name/alias collision default to create. NFC/case/whitespace-equivalent title/alias matches in existing or incoming cards are suggestions only; require an explicit choice to create or reuse an existing candidate (skip only if not referenced). Missing references without a card proposal block apply unless the user explicitly selects a matching existing card. Unknown update targets cannot create cards implicitly. Program identity conflicts require explicit replace or copy; a missing update target can only become a new copy. Plugin controls versions (new/copy 1, replacement previous +1) and rewrites only the imported prescriptions to the chosen stable exercise IDs/current titles. Reports are saved only if explicitly selected. This module compiles a write plan but performs no I/O. UI, stale-file revalidation, multi-file application and failure recovery remain pending.
