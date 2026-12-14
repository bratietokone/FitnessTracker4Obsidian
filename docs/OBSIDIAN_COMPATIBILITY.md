# Obsidian compatibility audit — 2026-12-14

Scope: production code at f44f893, not the private Obsidian APIs used solely by the isolated desktop test harness. The maintainer chose to retain modern declarative settings. No manifest or dependency version change has been approved as part of this audit.

## Evidence

- Current manifest: minAppVersion 1.14.4, present since the initial scaffold. The development package obsidian is separate from the runtime version; it is external to the bundled plugin.
- Official [migration guide](https://docs.obsidian.md/plugins/guides/migrate-declarative-settings) and [settings documentation](https://docs.obsidian.md/plugins/ui/settings) establish 1.13.0 as the introduction of the declarative API. The actual settings use getSettingDefinitions, update, custom render callbacks, dropdown control binding and a group; they do not use newer settings IDs.
- [1.13.0 desktop early access](https://obsidian.md/changelog/2026-05-28-desktop-v1.13.0/) preceded [1.13.4 public desktop](https://obsidian.md/changelog/2026-07-30-desktop-v1.13.4/); [1.13.7 public desktop](https://obsidian.md/changelog/2026-08-12-desktop-v1.13.7/) contains additional fixes. The first public candidate is 1.13.4, not the early-access 1.13.0.
- Vault access, configuration path, atomic process, file manager trash, YAML parsing, registered views, workspace and modals, MarkdownRenderer.render, Obsidian DOM helpers and activeDocument are part of the production compatibility inventory. Bases is an optional consumer of stored Markdown and is not called by current production code.
- The API package version is not a proof of runtime behavior. The new advisory CI step checks every production TypeScript file using the exact official historical npm declaration (1.13.1), via an explicit module-resolution override. It downloads only the type archive with scripts disabled, extracts the declaration, and removes the temporary directory. No lockfile or installed dependency is replaced. CI 49383305165 successfully compiled all production source against obsidian@1.13.1. The requested 1.13.2 package returned npm ETARGET (not published in the registry at audit time), so it was removed from the recurring check. No code change was required for 1.13.1 type compatibility. This is not a supported-version promise.

## Acceptance

- CI on f44f893 (49380961529): 29/29 unit tests, zero ESLint errors/warnings, zero known audit findings in both dependency graphs.
- Maintainer desktop E2E: 8/8 passed in 4.05 s at f44f893. Actual app version was not printed in that run; do not infer it from the manifest or npm API package.
- Before lowering minAppVersion, verify the full desktop suite in a disposable environment with an explicitly version-pinned official public application build. The opt-in OBSIDIAN_E2E_COMPAT_VERSION=1.13.4 (or 1.13.7) uses the existing harness and changes only the staged test manifest; the registration test verifies and prints the actual API version. The pinned run has not yet been executed. Include settings search and relocalization, note rendering and export, deletion/archival and session persistence; current tests do not exercise all those paths. Record the runtime version and separate mobile validation (manifest is not desktop-only).
- Candidate minimum: 1.13.4 if historical API and runtime checks support it; consider 1.13.7 if earlier public versions have relevant runtime defects. No legacy display implementation. Keep 1.14.4 until compatibility evidence and maintainer approval establish a new floor.
