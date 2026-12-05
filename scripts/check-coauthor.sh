#!/usr/bin/env bash
# Fails when a commit in BASE..HEAD carries an AI co-author trailer.
#   scripts/check-coauthor.sh <base-sha> <head-sha>
# Needs both commits in the checkout (CI checks out with fetch-depth: 0). A missing commit is
# an error, so a shallow checkout can never pass by seeing nothing.
set -euo pipefail

base=${1:?base sha} head=${2:?head sha}
for c in "$base" "$head"; do
  git cat-file -e "$c^{commit}" 2>/dev/null || {
    echo "commit $c is not in this checkout"
    exit 1
  }
done
if git rev-parse --is-shallow-repository | grep -q true; then
  echo "shallow checkout: fetch full history first"
  exit 1
fi

n=$(git rev-list --count "$base..$head")
echo "checking $n commit(s) in $base..$head"
if git log --format=%B "$base..$head" | grep -iE '^co-authored-by:.*(claude|anthropic|copilot|gpt|openai)'; then
  echo "AI co-author trailer found"
  exit 1
fi
