# Implementation roadmap

Each step requires a separate scope discussion, feature branch, PR, CI and local testing by the maintainer. The next step must not start automatically.

| Stage | Deliverable | Exit test |
| --- | --- | --- |
| 0 | TypeScript scaffold, CI, documentation, locales | Installable development build, no workout mutations |
| 1 | Program Markdown schema, parser, validation, safe storage | Fixtures and malformed inputs, no silent overwrite |
| 2 | Workout UI from approved v0.7, states and saving results | Done in one click; mutually exclusive state; saved Markdown |
| 3 | Program editor and versioned templates | Editing a plan leaves old results intact |
| 4 | External AI export/import, four languages, diff | No AI API; private fields opt-in; explicit confirmation |
| 5 | Progress, history, exercise cards, Bases views | Charts use only measured data, collapsed journal |
| 6 | QA, documentation and release readiness | Explicit approval for any version/release changes |

The MVP branch contains initial implementations of stages 1–5, including repeating calendar cycles, basic history and external AI exchange. The immediate priority is desktop regression coverage, then correction of the audit findings, modular UI/localization and completion of measured progress. The main branch still contains the scaffold until the MVP is explicitly accepted.
