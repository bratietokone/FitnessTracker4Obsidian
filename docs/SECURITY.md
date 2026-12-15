# Development security and privacy

Fitness Tracker is intended to be a public, local-first Obsidian plugin. All user training programs, history, profile information, and optional health context must remain outside source control. **Never commit real vault data or private logs.** Use invented program names and synthetic fixtures.

## Before changing repository visibility

- Review every branch and reachable Git history, not only the current working tree.
- Check files, commit messages, author emails, past Actions artifacts and releases for personal identifiers.
- Run a whole-history Gitleaks scan. It finds *some* secrets, not every private username, path, health record, device ID or email.
- Check whether a `.gitignore` rule merely hides a file that has already been committed. Deleting a tracked file does not erase it from Git history.
- If any credential was committed, rotate/revoke it before considering publication.
- Confirm that no personal vaults, screenshots or unredacted logs were uploaded.

The GitHub repository visibility change must be carried out by an administrator. This codebase contains no action that automatically changes visibility.

## CI controls (based on Linker4Obsidian)

GitHub Actions runs on PRs, pushes to `main`, and manual dispatch, not every feature-branch push. Duplicate runs are cancelled; the job has a timeout and read-only contents permission. It checks:

1. Git history for secrets using a digest-pinned Gitleaks container, with output redaction and no scan-container network.
2. The real opt-in local pre-commit hook against synthetic fixtures in an isolated temporary Git repository.
3. npm dependency audit (advisory only, with a 7-day report artifact).
4. Manifest/lockfile validation, TypeScript, ESLint, unit tests and deterministic build.
5. A downloadable development build, **not** a release.

An advisory npm finding is not automatically a security incident or a justification for forced dependency downgrades; review the advisory's relevance and fixes. CI does not guarantee security or actual in-app Obsidian behavior.

## Optional local pre-commit guard

Requires Gitleaks. Check existing hooks first:

```bash
git config --show-origin --get core.hooksPath
git rev-parse --git-path hooks/pre-commit
```

If no hooks need preserving, opt in:

```bash
git config --local core.hooksPath .githooks
```

For an extra local privacy check, place literal patterns under `.git`, not in a tracked file:

```bash
patterns=$(git rev-parse --git-path fitness-private-patterns)
(umask 077; touch "$patterns")
chmod 600 "$patterns"
${EDITOR:-vi} "$patterns"
```

Each nonempty line should contain one private username, machine name, home directory or exact personal path. **Never put passwords or secrets in this file.** The hook prints matching filenames only.

Test the hook:

```bash
bash tests/security-hook.test.sh
```

To stop using this hook without disturbing any pre-existing configuration, restore your previous `core.hooksPath` setting.

## Obsidian E2E and privacy

CI is headless and does not launch Obsidian. The opt-in desktop E2E harness uses the isolated vault/profile pattern from Linker. Run it on a disposable VM, not the maintainer's personal Obsidian vault. See [desktop E2E instructions](../tests/e2e/README.md). CI validates its separate lockfile, audits it and stages the plugin, but never launches the desktop. No native clipboard shortcuts or system file dialogs are included. Keep failure screenshots and state dumps private until inspected. External-AI exchange must not transmit optional health data without consent on each export.

No automatic GitHub release or publishing workflow is configured. Version changes and publication require separate approval.

## Development dependency maintenance

The initial local audit on 2026-12-14 (before this update) reported 14 advisories (13 moderate, 1 critical), affecting the development dependency graph, including cross-spawn, minimatch, moment and their dependent lint packages. The existing pre-update local validation, build, seven unit tests, security hook tests and the whole-history Gitleaks scan (44 commits) passed. This is not a claim about the new lockfile's audit status.

Use the same root development dependency versions and lock resolution as Linker4Obsidian, including eslint-plugin-obsidianmd 0.6.0 and the scoped @microsoft/eslint-plugin-sdl override for eslint-plugin-n ^17.21.2. The direct @codemirror/state dependency matches Linker's tested dependency set. Keep the project's own name, version and scripts. The override should be revisited when upgrading the lint tooling. Node 22.13+ is needed for the updated tools. Do not run forced npm audit downgrades.

The new lockfile requires fresh npm ci, audit, lint, typecheck, unit tests, deterministic build and a new Gitleaks scan before acceptance. An audit result is a snapshot, not a guarantee of security. Do not treat a green scaffold test as verification of the separate MVP branches.

## Vault path boundaries

Storage folders must be literal, portable, vault-relative paths. Hidden folders, traversal, control characters, platform-ambiguous segments and the active Vault.configDir (including its ancestors and descendants) are refused. Existing invalid settings are not silently migrated or overwritten; the view asks the user to correct them. Reads and mutations verify the current configured folder, exclude program history from editable programs, and refuse a stale or moved TFile before updating or trashing it. Exercise IDs are validated before constructing a filename. These are logical vault API boundaries, not an operating-system sandbox: do not rely on them to isolate symlinks or an untrusted vault filesystem.

## AI exchange export boundary

Package construction is local and uses a fixed list of Markdown filenames. Create mode excludes the current program; update mode requires and includes the selected program. The optional profile document is excluded unless selected, and the dedicated health field is included only with both profile and health consent. Standalone profile export excludes that field. The UI captures export choices at invocation, prevents overlapping exports in the same view, and consumes health consent even on failure. The archive is not encrypted. Free-text prompts, other profile fields and program content can themselves contain personal information; the plugin cannot identify or redact such content automatically. Review the archive before sharing it with an external AI. Unit tests inspect actual ZIP contents and CRCs. The added opt-in desktop case uses the harness-provided owned loopback CDP endpoint to save actual completed Chromium downloads only in a unique temporary directory; it checks ZIP content and CRCs, consent reset, then denies further downloads and removes the directory. It fails closed if download control is unavailable. Desktop E2E passed 9/9 on installed Obsidian 1.15.1 at be637c4, including actual ZIP downloads, content and CRC checks and consent reset. The expanded suite also passed 9/9 on pinned Obsidian 1.13.4 at 70c5827, with identical production code and tests to be637c4.

## AI import confirmation boundary

Import has a 1 MiB UTF-8 byte limit. Both native and exchange Markdown require a single unambiguous fitness-plan fence. Input edits, file selection and navigation invalidate any existing review immediately; stale asynchronous file/review completions cannot reinstate it. A confirmation is tied to the current review object and consumed before saving, even on failure. Review is required again after a failed save. Confirmed replacement also uses the repository's original-program check. Import performs no automatic write before explicit confirmation and does not execute content. The preview is a summary and change list, not a medical assessment of the plan.

## ZIP library transition

The local export writer now uses pinned fflate 0.8.3 (MIT; patched for GHSA-px8p-9vwx-vf98), bundled using its browser entry. This adds compressed text/binary ZIP transport without platform utilities. Generated paths are restricted to portable ASCII segments with duplicate and file/directory collision rejection; the fixed ZIP timestamp avoids exporting filesystem timestamps. Tests independently validate the ZIP directory, raw DEFLATE payloads, uncompressed sizes and CRC32 with Node zlib in the harness only. No untrusted ZIP extraction is enabled yet. The future ZIP reader must enforce archive limits, path safety and review/confirmation before any vault write; selecting a patched library is not a substitute for those checks.

## Inert AI report review

The untrusted report preview uses only fixed DOM tags and text nodes. No HTML insertion, MarkdownRenderer/postprocessors, link resolution, embeds or external resource elements. A small supported Markdown subset is formatted; unsupported syntax remains inert text. The actual saved Markdown is unchanged, and opening it uses normal Obsidian note rendering (including any enabled plugins); only the import preview has this inert-rendering guarantee.
