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

CI is headless and does not launch Obsidian. Later GUI/E2E scenarios should run with the isolated vault/profile pattern used by Linker on a disposable VM, not the maintainer's personal Obsidian vault. Keep failure screenshots and state dumps private until inspected. External-AI exchange must not transmit optional health data without consent on each export.

No automatic GitHub release or publishing workflow is configured. Version changes and publication require separate approval.
