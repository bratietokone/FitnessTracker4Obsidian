# Data contract — draft

Before stage 1, approve a strict Markdown schema with stable IDs, program versions, ordered workouts, required/optional blocks and exercise prescriptions. User-facing titles and descriptions may be localized; generated file names and schema keys use English identifiers.

Each training session will be saved in its own Markdown file in a user-chosen `results` folder. Snapshot the planned workload before completion and never rewrite historical results when a program changes. The initially unselected Done / Not as planned buttons must be mutually exclusive; an unselected result is not a skipped workout. Optional blocks do not determine completion.

Observed repetitions, weights, speed, incline and duration must be stored only if actually measured or entered. A one-click Done response cannot fabricate measured strength progress.

External AI transfer is a localized single-file exchange format, distinct from the internal program file layout. Import requires structural validation and a diff preview; it never overwrites results.

## Existing session edits

An explicit update changes only status, deviation type, reason and comment. Session ID, timestamp, program version, workout identity, frozen plan and measured values remain those in the existing result file, including edits made since the view loaded. Unknown frontmatter and manual Markdown are preserved. The unchanged generated comment prefix is synchronized; edited prose is left intact even if it differs from the structured comment. Ambiguous result blocks or unsafe managed YAML syntax are rejected without rewriting the file. A separate new session uses the current plan version and has no fabricated measurements.

## Imported prescription validation

Set and repetition counts must be positive safe integers; sets retain the existing maximum of 100. Duration is positive and finite, speed is nonnegative and finite, and incline options are finite angles from 0 to 90 degrees. Both ends of any supplied range must be ordered. Single-sided ranges remain valid; fractional time and speed are supported. YAML workout blocks and block exercises must be explicit arrays (empty arrays are valid); malformed or absent lists and nonpositive program versions are rejected rather than silently replaced. No physiological maximum for time, speed or repetitions is introduced by this validation.

## Identity and filename conflicts

Program IDs are unique among readable active programs (archived versions are excluded); session IDs are unique among readable results, regardless of filename or date. Workout IDs are unique within a program, block IDs within a workout, and prescription item IDs within a workout. A shared exercise reference may recur across items and workouts. Duplicate stored identities are reported with conflicting paths and prevent ambiguous reads and saves; no files are removed or renamed automatically. New program IDs with colliding filename slugs are refused, including after a manual rename. New program and session paths are checked against loaded files and folders using case-insensitive NFC comparison for portability. Existing naming and IDs are otherwise preserved.

## Program updates and deletion

An explicit program update requires a higher version and the same program identity. The editor and AI replacement preview pass their original parsed program as an optimistic concurrency check. The repository archives the exact current Markdown before using Vault.process to replace the active file only if its contents still match that backup. Backup creation failure aborts before any active write. If the active update fails or a concurrent edit is detected, the backup remains and its path is reported. The plugin does not attempt a blind rollback that could destroy newer changes; recovery is manual if needed. Program deletion uses Obsidian trash for the selected program file only; result files and archived versions remain untouched. This does not add a separate UI for browsing deleted programs' results.

## Session statistics and observations

The progress summary counts recorded session outcomes only. It never counts planned repetitions as performed or infers measurements from a Done outcome. Observations remain optional in the result JSON; zero is a valid explicit measurement, and missing values remain missing. Known observation fields must be finite numbers, with nonnegative safe-integer reps, nonnegative weight/time/speed and signed incline from -90 to 90 degrees. Observations may reference an exercise not present in the frozen plan (a modified workout). Result dates are timezone-qualified ISO timestamps; ordering uses the actual instant. Invalid result notes are not rewritten and follow the existing exclusion behavior. Frozen snapshots are checked for matching workout identity and a blocks array, not revalidated against current plan prescriptions. No measurement properties are generated for external Bases and no physical-measurement charts are implemented by this pass.
