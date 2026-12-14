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

The MVP branch contains initial implementations of stages 1–5, including repeating calendar cycles, basic history and external AI exchange. The targeted six-area audit, modularization and baseline desktop regression are complete as of 2026-12-14: 9/9 tests on stable 1.15.1 and minimum 1.13.4, with identical production code and tests. See [CODE_AUDIT.md](CODE_AUDIT.md) and [OBSIDIAN_COMPATIBILITY.md](OBSIDIAN_COMPATIBILITY.md). Next, review remaining MVP requirements and open QA coverage (including measured progress, history filters, exercise notes, optional Bases integration and lifecycle/platform checks) with the maintainer, then agree on the next implementation scope. The main branch still contains the scaffold until the MVP is explicitly accepted.

## Progress — first functional increment (approved 2026-12-14)

- Independent per-view program filter, initially active program, with all programs including historical records of deleted programs. No changes to active training or saved settings.
- Inclusive local calendar dates: current cycle (from computed cycle start through today, only an existing single program), last 7/30/90 days, all recorded time, custom date range. Default 30 days. Invalid or unavailable ranges are reported rather than silently substituted. Switching to all programs while using current cycle returns to 30 days.
- Four recorded outcome counts, percentage completed without deviations = done / (done + partial + modified + skipped). No denominator means no percentage. Recovery and unrecorded days excluded. Counts refer to records, including separate sessions on the same day, not scheduled days.
- Activity chart shows recorded outcomes, including recovery separately. Daily bins for up to 14 days; grouped in seven-day multiples for longer ranges, bounded to 14 bins. No inferred missed workouts or measured progress. Journal uses the same filters and starts collapsed.
- Later separately agreed scopes: reason breakdown, journal search/filtering, exercise library, voluntary measurements and physical progress charts, scheduling, optional Bases integration.

Progress visual feedback (2026-12-14): maintainer found the activity chart hard to interpret and requested spacing/wrapping fixes. Use aligned integer values, compact recovery count label, matching program/period selectors, and a count axis with interval boundaries, localized dates and keyboard/touch-selectable columns showing exact per-outcome counts. Preserve existing aggregation, filters and stored data. Verify desktop and narrow-pane chart readability; native mobile remains to be tested.

At 3cc62ab, CI 49408179744 passed and installed Obsidian 1.15.1 E2E passed 11/11 (5.15 s); the maintainer accepted the revised activity chart. A subsequent screenshot at a narrow desktop width showed crowded metric labels and a clipped selected chart column during resizing. Move progress filters and metrics to compact layout at 640 CSS px, keep the page bounded to its pane, allow labels to wrap, and reveal the existing selected interval on chart resize without changing the filters or recreating the chart. Dispose the chart observer when filters change, when the view redraws or closes. E2E covers live 700 → 569 → 480 → 390 → 320 → 700 px transitions with Russian labels and the same chart instance. Real mobile QA and manual resize confirmation remain open.

Adaptive typography and dates (approved 2026-12-14): choose equal metric grid columns 4/2/1 using measured intrinsic label widths, icon/gap/padding, and available width. Observe width and text size changes; dispose observers on redraw and close. Common program action groups wrap buttons at intrinsic content width instead of shrinking words. Keep font size and never split words in metric labels. In an exceptionally small pane, allow a clipped label with full accessible text/title. Put the formatted selected range directly under the period selector; hide duplicate range for valid custom dates, show invalid-date messages. Use plugin-language Intl date formatting for progress range, journal, chart and program cycle summaries; retain ISO in stored data and native date input values. Native picker appearance may follow OS/browser locale. E2E covers live resizing, font changes and all four language date ranges. Prior 000b2ee CI 49409464793 passed and maintainer confirmed the layout improved, with isolated-letter wrapping remaining; E2E log for that commit was not supplied.

At 8092ec3 CI 49411108672 passed; installed Obsidian 1.15.1 E2E returned 10/11, failing the composite live resize assertion. The log did not identify which width or condition failed. The follow-up test distinguishes the actual CSS container content width from the requested border-box width, waits for the measured grid to settle on both shrink and expansion, and reports failing geometry and individual conditions. Production layout code is unchanged; retesting is required before visual acceptance.
