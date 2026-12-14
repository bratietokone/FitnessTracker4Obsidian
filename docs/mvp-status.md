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
- First MVP covers manually selected workout days, not automatic scheduling 2/2.
- Detailed quantitative performance analytics require observed measurements, not inferred plan values.
- Exercise cards are basic Markdown notes. Illustrated exercise library and dashboards through Bases Chart Views are follow-up integration work.
- There is no integrated chat, cloud model access, network telemetry or automated release.
- Browser prototype v0.7 was the visual reference; real Obsidian UI must be checked in the maintainer's test vault.

## Local dependency and regression verification (2026-12-14)

The maintainer tested the MVP at 08c4341 with the updated dependency set from PR #3 (1e11aaf), then explicitly installed yaml@2.9.1 as a development dependency. Manifest validation, TypeScript, build and lint (0 errors, 14 warnings) passed before the explicit YAML installation. After it, all 14 unit tests passed and npm audit reported zero known vulnerabilities. The YAML test parser must be declared directly, not relied on as a transitive lint dependency. The lockfile now records that version. Repeat npm ci and tests against the committed tree before merging. No GitHub Actions success or desktop E2E result is implied.
