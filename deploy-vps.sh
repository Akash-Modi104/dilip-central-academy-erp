#!/usr/bin/env bash
# Deploy the latest pushed commit (or the one given) to the VPS.
#   ./deploy-vps.sh            -> deploys origin/main
#   ./deploy-vps.sh <sha>      -> deploys that commit
# Needs: the commit pushed to GitHub, and `ssh vps` working (root@187.127.73.203).
set -euo pipefail
cd "$(dirname "$0")"
git fetch -q origin main
SHA="${1:-$(git rev-parse origin/main)}"
[[ "$SHA" =~ ^[a-f0-9]{40}$ ]] || SHA="$(git rev-parse "$SHA")"
echo "Deploying $SHA to ${SSH_HOST:-vps} ..."
ssh -o BatchMode=yes "${SSH_HOST:-vps}" "bash -s -- $SHA" < scripts/server-deploy.sh
