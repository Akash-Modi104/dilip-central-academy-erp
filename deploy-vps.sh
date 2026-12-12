#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
release_sha="${1:-}"
branch="${BRANCH:-main}"
ssh_host="${SSH_HOST:-vps}"

if [[ $# != 1 || ! "$release_sha" =~ ^[a-f0-9]{40}$ ]]; then
  echo "Usage: ./deploy.sh FULL_PUBLISHED_COMMIT_SHA" >&2
  exit 1
fi
if [[ ! "$branch" =~ ^[a-zA-Z0-9][a-zA-Z0-9._/-]*$ ]] ||
   ! git check-ref-format --branch "$branch" >/dev/null; then
  echo "Set BRANCH to the published branch that points to the approved commit." >&2
  exit 1
fi
if [[ "${RESEED:-0}" != "0" ]]; then
  echo "Deployment cannot reset or seed the school database." >&2
  exit 1
fi

# Use the deploy helper from the exact release. Publishing the commit is separate.
git cat-file -e "$release_sha:scripts/deploy-release.sh"
git show "$release_sha:scripts/deploy-release.sh" |
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -- "$ssh_host" "bash -s -- $release_sha $branch"
