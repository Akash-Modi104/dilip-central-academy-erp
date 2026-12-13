#!/bin/bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd -- "$project_root"

build=true
if [[ ${1:-} == nobuild ]]; then
  build=false
  shift
fi
if (( $# > 1 )); then
  printf 'Usage: %s [nobuild] [e2e|fees|enterprise|break1cr|scenarios|modules|workflows|fee-card|pdfs|suite10k|suite20k|fresh20k|ui]\n' "$0" >&2
  exit 2
fi
if [[ "${1:-}" == pdfs ]]; then
  exec npx tsx tests/pdf-scenarios.ts
fi
case "${1:-e2e}" in
  e2e) suite=tests/e2e.mjs ;;
  fees) suite=tests/fees-attack.mjs ;;
  enterprise) suite=tests/enterprise-audit-migration.mjs ;;
  break1cr) suite=tests/break-1crore.mjs ;;
  scenarios) suite=tests/fee-scenarios.mjs ;;
  workflows) suite=tests/workflows.mjs ;;
  modules) suite=tests/all-module-scenarios.mjs ;;
  fee-card) suite=tests/fee-card.mjs ;;
  suite10k|suite20k) suite=tests/suite-10k.mjs ;;
  fresh20k) suite=tests/suite-fresh-20k.mjs ;;
  ui) suite=tests/ui-e2e.mjs ;;
  *) printf 'Usage: %s [nobuild] [e2e|fees|enterprise|break1cr|scenarios|modules|workflows|fee-card|pdfs|suite10k|suite20k|fresh20k|ui]\n' "$0" >&2; exit 2 ;;
esac
if [[ $build == false && ! -f .next/BUILD_ID ]]; then
  printf 'No production build found. Run %s without nobuild first.\n' "$0" >&2
  exit 2
fi

listen="$(node - "${BASE:-http://127.0.0.1:3999}" <<'NODE'
const url = new URL(process.argv[2]);
if (url.hostname === "localhost") url.hostname = "127.0.0.1";
if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash || url.port === "0") {
  throw new Error("BASE must be a loopback HTTP origin.");
}
console.log(url.hostname.replace(/^\[|\]$/g, ""), url.port || "80", url.origin);
NODE
)"
read -r listen_host listen_port BASE <<< "$listen"
export BASE

test_dir="$(mktemp -d "${TMPDIR:-/tmp}/school-erp-tests.XXXXXX")"
test_dir="$(cd -- "$test_dir" && pwd -P)"
server_pid=
cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n $server_pid ]]; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
  rm -rf -- "$test_dir"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

test_secrets="$(node -e 'const { randomBytes } = require("node:crypto"); console.log(randomBytes(32).toString("hex"), randomBytes(32).toString("hex"));')"
read -r AUTH_SECRET CRON_SECRET <<< "$test_secrets"
export AUTH_SECRET CRON_SECRET
export DATABASE_URL="file:$test_dir/erp.sqlite" BACKUP_DIR="$test_dir/backups" APP_URL="$BASE"
export DEMO_MODE=1 COOKIE_INSECURE=1 NEXT_PUBLIC_DEMO_MODE=0 NEXT_TELEMETRY_DISABLED=1
export SMTP_HOST="" SMTP_USER="" SMTP_PASS="" SMTP_FROM="" BACKUP_RCLONE_REMOTE=""
export NO_PROXY="127.0.0.1,localhost,::1" no_proxy="127.0.0.1,localhost,::1"

touch "$test_dir/erp.sqlite"
# Parallel suites reusing the build must not rewrite the shared Prisma client.
if [[ $build == true ]]; then
  node node_modules/prisma/build/index.js db push
else
  node node_modules/prisma/build/index.js db push --skip-generate
fi
NODE_ENV=development node --import tsx prisma/seed.ts
if [[ $build == true ]]; then
  NODE_ENV=production npm run build
fi

node - "$listen_host" "$listen_port" <<'NODE'
const net = require("node:net");
const server = net.createServer();
server.once("error", (error) => {
  console.error("Cannot bind the test server:", error.message);
  process.exitCode = 1;
});
server.listen(Number(process.argv[3]), process.argv[2], () => server.close());
NODE

server_log="$test_dir/server.log"
NODE_ENV=production node node_modules/next/dist/bin/next start -H "$listen_host" -p "$listen_port" >"$server_log" 2>&1 &
server_pid=$!
ready=false
for (( attempt=0; attempt<30; attempt++ )); do
  if ! kill -0 "$server_pid" 2>/dev/null; then break; fi
  if grep -Fq "Ready in" "$server_log" &&
     curl --noproxy '*' --max-time 2 --silent --fail --output /dev/null "$BASE/login"; then
    ready=true
    break
  fi
  sleep 1
done
if [[ $ready != true ]]; then
  printf 'The test server did not become ready.\n' >&2
  tail -n 30 "$server_log" >&2
  exit 1
fi

node "$suite"
