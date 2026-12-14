#!/usr/bin/env bash
# Test the real local security hook in a disposable repository with synthetic data.
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
command -v gitleaks >/dev/null
command -v openssl >/dev/null
sh -n "$root/.githooks/pre-commit"
while IFS= read -r name; do unset "$name"; done < <(git rev-parse --local-env-vars)
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
umask 077
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cp "$root/.githooks/pre-commit" "$tmp/hook"
cd "$tmp"
git init -q
git -c user.name=Test -c user.email=test@example.com -c commit.gpgsign=false -c core.hooksPath=/dev/null commit --allow-empty -qm 'Fixture init'

expect_block() {
  local label=$1 expected=$2 output status=0
  output=$(./hook 2>&1) || status=$?
  if [[ "$status" != 1 || "$output" != *"$expected"* ]]; then
    printf 'FAIL: %s (status %s, unexpected diagnostic)\n' "$label" "$status" >&2
    exit 1
  fi
  printf 'PASS: %s\n' "$label"
}
printf 'Normal fixture content\n' > test.txt
git add test.txt
./hook
echo 'PASS: safe staged content accepted'

printf 'SyntheticFitnessPrivate98765\n' > .git/fitness-private-patterns
printf 'syntheticfitnessprivate98765\n' > test.txt
git add test.txt
expect_block 'local private literal blocks the commit' 'Commit blocked: private patterns found'
printf 'Normal content\n' > test.txt
git add test.txt
printf 'SyntheticFitnessPrivate98765\n' > test.txt
./hook
echo 'PASS: unstaged private literal does not block a safe index'

printf '\n' > .git/fitness-private-patterns
expect_block 'blank pattern rejected' 'Remove blank lines'
rm .git/fitness-private-patterns

printf 'token=ghp_%s\n' "$(openssl rand -hex 18)" > test.txt
git add test.txt
expect_block 'synthetic credential rejected by scanner' 'leaks found: 1'
echo 'All security-hook tests passed.'
