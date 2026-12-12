#!/usr/bin/env bash
# Wrapper: all deployments go through Git via deploy-vps.sh
set -euo pipefail
cd "$(dirname "$0")"
exec ./deploy-vps.sh "$@"
