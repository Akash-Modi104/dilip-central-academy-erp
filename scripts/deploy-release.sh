#!/usr/bin/env bash
# Runs via deploy-vps.sh on the existing Ubuntu host.
set -euo pipefail
umask 077

fail() { echo "School ERP deployment: $*" >&2; exit 1; }
[[ $# == 2 && "$1" =~ ^[a-f0-9]{40}$ && "$2" =~ ^[a-zA-Z0-9][a-zA-Z0-9._/-]*$ ]] ||
  fail "A full commit SHA and published branch are required."
revision="$1"
branch="$2"
[[ "$EUID" == 0 ]] || fail "Run through an authorized VPS operator account with systemd access."
git check-ref-format --branch "$branch" >/dev/null || fail "Invalid branch."

checkout=/opt/school-erp
release_root=/opt/school-erp-releases
env_file=/etc/school-erp.env
service=school-erp.service
service_user=school-erp
build_user=school-erp-build
node_bin=/opt/node22/bin
drop_in_dir=/etc/systemd/system/school-erp.service.d
drop_in="$drop_in_dir/90-erp-release.conf"

for command in git curl sqlite3 runuser systemctl tar flock; do
  command -v "$command" >/dev/null || fail "Install $command first."
done
[[ -x "$node_bin/node" && -x "$node_bin/npm" ]] || fail "The existing Node 22 toolchain is required at $node_bin."
[[ -d "$checkout/.git" ]] || fail "The existing VPS Git checkout is required at $checkout."
[[ "$(id -u "$service_user" 2>/dev/null)" =~ ^[1-9][0-9]*$ ]] || fail "Provision the non-root $service_user runtime account."
[[ "$(id -u "$build_user" 2>/dev/null)" =~ ^[1-9][0-9]*$ ]] || fail "Provision the separate non-root $build_user build account."
[[ "$(id -u "$service_user")" != "$(id -u "$build_user")" ]] || fail "Build and runtime accounts must be distinct."
[[ -f "$env_file" && ! -L "$env_file" && "$(stat -c '%u' "$env_file")" == 0 ]] ||
  fail "$env_file must be a regular, root-owned configuration file."
env_mode="$(stat -c '%a' "$env_file")"
(( (8#$env_mode & 077) == 0 )) || fail "$env_file must be accessible only to root."

# Parse the simple values used by the stock systemd environment file. Never source
# the file as shell code or pass its secrets to dependency install/build commands.
setting() {
  local value
  value="$(sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*(.*)$/\1/p" "$env_file" | tail -n 1)"
  value="${value%$'\r'}"
  case "$value" in
    \"*\") value="${value:1:${#value}-2}" ;;
    \'*\') value="${value:1:${#value}-2}" ;;
  esac
  printf '%s' "$value"
}

for flag in DEMO_MODE NEXT_PUBLIC_DEMO_MODE COOKIE_INSECURE; do
  value="$(setting "$flag")"
  [[ -z "$value" || "$value" == 0 ]] || fail "Disable $flag in $env_file before deploying."
done
secret="$(setting AUTH_SECRET)"
[[ ${#secret} -ge 32 && "$secret" != school-erp-dev-secret-* ]] || fail "Configure an AUTH_SECRET of at least 32 characters."
unset secret

database_url="$(setting DATABASE_URL)"
[[ "$database_url" =~ ^file:/[a-zA-Z0-9/._-]+$ ]] ||
  fail "Set DATABASE_URL in $env_file to the absolute file: URL of the existing SQLite database."
db_file="${database_url#file:}"
[[ -f "$db_file" && ! -L "$db_file" ]] || fail "The configured database must be an existing regular file."
db_dir="$(realpath -- "$(dirname "$db_file")")"
db_file="$db_dir/${db_file##*/}"
db_mode="$(stat -c '%a' "$db_file")"
(( (8#$db_mode & 007) == 0 )) || fail "Remove public permissions from the SQLite database before deploying."
runuser -u "$service_user" -- test -r "$db_file" &&
  runuser -u "$service_user" -- test -w "$db_file" &&
  runuser -u "$service_user" -- test -w "$db_dir" ||
  fail "Grant only the ERP runtime account the SQLite file and directory permissions it needs."
if runuser -u "$build_user" -- test -r "$db_file" || runuser -u "$build_user" -- test -w "$db_dir"; then
  fail "The build account must not have access to school data."
fi

backup_dir="$(setting BACKUP_DIR)"
backup_dir="${backup_dir:-/var/backups/school-erp}"
[[ "$backup_dir" =~ ^/[a-zA-Z0-9/._-]+$ && -d "$backup_dir" && ! -L "$backup_dir" ]] ||
  fail "Provision BACKUP_DIR as a private absolute directory before deploying."
backup_dir="$(realpath -- "$backup_dir")"
backup_mode="$(stat -c '%a' "$backup_dir")"
(( (8#$backup_mode & 007) == 0 )) || fail "Remove public permissions from BACKUP_DIR."
runuser -u "$service_user" -- test -w "$backup_dir" ||
  fail "Give the runtime account access to write its configured backup directory."
if runuser -u "$build_user" -- test -x "$backup_dir"; then
  fail "The build account must not have access to the backup directory."
fi
port="$(setting PORT)"
[[ "$port" =~ ^[1-9][0-9]{3,4}$ ]] && (( port >= 1024 && port <= 65535 )) || fail "Set PORT to the existing Nginx upstream port."
app_url="$(setting APP_URL)"
app_url="${app_url%/}"
[[ "$app_url" =~ ^https://[a-zA-Z0-9.-]+(:[1-9][0-9]*)?$ ]] ||
  fail "Set APP_URL to the existing HTTPS origin."

systemctl is-active --quiet "$service" || fail "The existing $service must be active before deploying."
[[ "$(systemctl show --property=EnvironmentFiles --value "$service")" == "$env_file (ignore_errors=no)" &&
   -z "$(systemctl show --property=Environment --value "$service")" ]] ||
  fail "Review the existing service environment. Only the stock $env_file setup is handled automatically."
curl --silent --fail --max-time 8 --output /dev/null "http://127.0.0.1:$port/login" ||
  fail "The configured port does not serve a healthy ERP."
curl --silent --fail --max-time 10 --output /dev/null "$app_url/login" ||
  fail "The configured public HTTPS login was not healthy before deployment."

exec 9>/run/lock/school-erp-operations.lock
flock -n 9 || fail "Another ERP deployment or restore is running."

git -C "$checkout" fetch --no-tags origin "$branch"
[[ "$(git -C "$checkout" rev-parse 'FETCH_HEAD^{commit}')" == "$revision" ]] ||
  fail "The published branch does not point to the approved commit."
install -d -m 0755 -- "$release_root"
[[ ! -L "$release_root" && "$(stat -c '%u:%a' "$release_root")" == 0:755 ]] ||
  fail "The release directory must be owned by root with mode 0755."
release="$(mktemp -d "$release_root/${revision:0:12}.XXXXXXXX")"
staging="$(mktemp -d)"
release_referenced=0
activation_pending=0
cleanup() {
  if [[ "$activation_pending" == 1 ]] && ! rollback; then
    echo "School ERP deployment: automatic rollback could not restart the service. Inspect systemd on the VPS." >&2
  fi
  rm -rf -- "$staging"
  if [[ "$release_referenced" == 0 ]]; then rm -rf -- "$release"; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

git -C "$checkout" archive "$revision" | tar -x -C "$release"
chmod 0755 -- "$release"
runuser -u "$service_user" -- "$node_bin/node" "$release/scripts/check-deploy-accounts.mjs" "$db_file" "$release/prisma/seed.ts"
chown -hR -- "$build_user" "$release"
runuser -u "$build_user" -- env -i \
  PATH="$node_bin:/usr/bin:/bin" RELEASE_DIR="$release" \
  NPM_CONFIG_CACHE="$release/.npm-cache" NPM_CONFIG_USERCONFIG=/dev/null \
  DATABASE_URL="file:$release/.build.sqlite" NEXT_TELEMETRY_DISABLED=1 \
  DEMO_MODE=0 NEXT_PUBLIC_DEMO_MODE=0 COOKIE_INSECURE=0 bash -eu <<'BUILD'
umask 022
cd "$RELEASE_DIR"
NODE_ENV=development npm ci --no-audit --no-fund
./node_modules/.bin/prisma generate
[[ "$DATABASE_URL" == "file:$RELEASE_DIR/.build.sqlite" ]]
./node_modules/.bin/prisma db push --skip-generate
NODE_ENV=production npm run build
BUILD
rm -rf -- "$release/.npm-cache" "$release/.build.sqlite" "$release/.build.sqlite-journal" \
  "$release/.build.sqlite-wal" "$release/.build.sqlite-shm"
chown -hR -- root:root "$release"
find "$release" ! -type l -exec chmod go-w {} +
printf '%s\n' "$revision" > "$release/.release-sha"

# The additive migration is applied only after verifying a consistent snapshot.
migration="$release/prisma/updates/20261212_session_revocations.sql"
[[ -f "$migration" ]] || fail "The reviewed SQLite migration is missing from the release."
runuser -u "$service_user" -- mkdir -p -- "$backup_dir/pre-deploy"
snapshot_dir="$(runuser -u "$service_user" -- mktemp -d "$backup_dir/pre-deploy/${revision:0:12}.XXXXXXXX")"
runuser -u "$service_user" -- bash -eu -c 'umask 077; source "$1"; sqlite_backup "$2" "$3"' \
  bash "$release/scripts/sqlite-backup.sh" "$db_file" "$snapshot_dir/database.sqlite"
runuser -u "$service_user" -- sqlite3 -batch -bail "$db_file" ".timeout 15000" ".read '$migration'"
runuser -u "$service_user" -- "$node_bin/node" "$release/scripts/apply-db-updates.mjs" "$db_file"

cat > "$staging/service.conf" <<UNIT
[Service]
User=$service_user
Group=$(id -g "$service_user")
WorkingDirectory=$release
ExecStart=
ExecStart=$node_bin/node $release/node_modules/next/dist/bin/next start -H 127.0.0.1 -p $port
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=$db_dir $backup_dir
CapabilityBoundingSet=
UMask=0077
UNIT

install -d -m 0755 -- "$drop_in_dir"
if [[ -e "$drop_in" ]]; then cp -p -- "$drop_in" "$staging/previous.conf"; fi
rollback() {
  echo "School ERP deployment: activation failed. Restoring previous service configuration." >&2
  if [[ -f "$staging/previous.conf" ]]; then
    install -m 0644 -- "$staging/previous.conf" "$drop_in" || return 1
  else
    rm -f -- "$drop_in" || return 1
  fi
  systemctl daemon-reload && systemctl restart "$service"
}
activation_pending=1
release_referenced=1
install -m 0644 -- "$staging/service.conf" "$drop_in"

if ! systemctl daemon-reload ||
   [[ "$(systemctl show --property=User --value "$service")" != "$service_user" ||
      "$(systemctl show --property=WorkingDirectory --value "$service")" != "$release" ||
      "$(systemctl show --property=ExecStart --value "$service")" != *" $release/node_modules/next/dist/bin/next "* ]] ||
   ! systemctl restart "$service"; then
  fail "Release could not start. The original database was not replaced."
fi

healthy=0
for attempt in {1..25}; do
  if curl --silent --fail --max-time 3 --output /dev/null "http://127.0.0.1:$port/login"; then
    healthy=1
    break
  fi
  sleep 2
done
if [[ "$healthy" != 1 ]] || ! systemctl is-active --quiet "$service" ||
   ! curl --silent --fail --max-time 10 --output /dev/null "$app_url/login" ||
   ! curl --silent --fail --max-time 10 "http://127.0.0.1:$port/api/public/apply" |
     "$node_bin/node" -e 'const data = JSON.parse(require("node:fs").readFileSync(0, "utf8")); if (data.demoMode !== false) process.exit(1);'; then
  fail "Health check failed. The original database was not replaced."
fi

activation_pending=0
printf 'School ERP deployed %s successfully. The pre-deploy SQLite snapshot is in %s.\n' "$revision" "$snapshot_dir"
