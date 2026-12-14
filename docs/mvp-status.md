# MVP implementation status

The current feature branch contains the first integrated MVP candidate, **not a release**. The CI test build includes styles.css.

Functional areas:
- Native Obsidian view and approved single-column workout layout
- Markdown programs and validation; in-vault result files with plan snapshots
- Program editor; external AI ZIP export and reviewed Markdown import
- Four-language UI strings for the native view
- Optional AI context, health opt-in for each export
- A compact progress summary and collapsed Markdown results journal

Known limitations to address during local testing:
- Calendar cycles now repeat all program days from a per-program start date; fixed weekdays and shift-aware scheduling (including 2/2) are not implemented.
- Detailed quantitative performance analytics require observed measurements, not inferred plan values.
- Exercise cards are basic Markdown notes. Illustrated exercise library and dashboards through Bases Chart Views are follow-up integration work.
- There is no integrated chat, cloud model access, network telemetry or automated release.
- Browser prototype v0.7 was the visual reference; real Obsidian UI must be checked in the maintainer's test vault.

## Local dependency and regression verification (2026-12-14)

The maintainer tested the MVP at 08c4341 with the updated dependency set from PR #3 (1e11aaf), then explicitly installed yaml@2.9.1 as a development dependency. Manifest validation, TypeScript, build and lint (0 errors, 14 warnings) passed before the explicit YAML installation. After it, all 14 unit tests passed and npm audit reported zero known vulnerabilities. The YAML test parser must be declared directly, not relied on as a transitive lint dependency. The lockfile now records that version. Clean npm ci and all 14 tests subsequently passed at a6078a0; CI 49357575898 passed on the synchronized MVP. Subsequent targeted code audit and expanded desktop regression are documented below.

## Targeted audit baseline — 2026-12-14

All six audit areas in [CODE_AUDIT.md](CODE_AUDIT.md) completed their planned baseline review and regression checks. CI 49391154923 passed at 70c5827. The identical production code and test suite passed 9/9 desktop scenarios on installed Obsidian 1.15.1 (be637c4, 4.38 s) and minimum supported 1.13.4 (70c5827, 3.46 s). Native ZIP download/consent and confirmed import were included. The tracked minimum remains 1.13.4. This is not a release or exhaustive platform certification. Remaining product scope and QA items require review before the next implementation stage; the feature branch has not been merged into main.
