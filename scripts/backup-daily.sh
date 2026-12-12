#!/usr/bin/env bash
set -euo pipefail
umask 077

script_dir="$(cd "$(dirname "$0")" && pwd -P)"
source "$script_dir/sqlite-backup.sh"

fail() { echo "School ERP backup: $*" >&2; exit 1; }

# Prisma resolves the legacy ./dev.db URL inside the stock checkout's prisma directory.
case "${DATABASE_URL:-}" in
  file:/*) db_file="${DATABASE_URL#file:}" ;;
  file:./dev.db) db_file="/opt/school-erp/prisma/dev.db" ;;
  *) fail "Set DATABASE_URL to the service's SQLite file URL in the backup job environment." ;;
esac
db_file="${db_file%%\?*}"
backup_root="${BACKUP_DIR:-/var/backups/school-erp}"
[[ "$backup_root" =~ ^/[a-zA-Z0-9/._-]+$ ]] || fail "Set BACKUP_DIR to an absolute directory path."
[[ -f "$db_file" ]] || fail "The configured SQLite database does not exist."
for command in sqlite3 gzip sha256sum flock; do
  command -v "$command" >/dev/null || fail "Install $command before running the backup."
done

mkdir -p -- "$backup_root"/{daily,weekly,monthly}
exec 9>"$backup_root/.nightly.lock"
flock -n 9 || fail "A nightly backup is already running."

staging="$(mktemp -d "$backup_root/.snapshot.XXXXXXXX")"
trap 'rm -rf -- "$staging"' EXIT
stamp="$(date -u +%Y-%m-%d_%H%M%S)"
archive="school-erp-nightly-$stamp-${staging##*.}.sqlite.gz"
sqlite_backup "$db_file" "$staging/snapshot.sqlite" || fail "Unable to create a verified SQLite snapshot."
gzip -9 -c "$staging/snapshot.sqlite" > "$staging/$archive"
(cd "$staging" && sha256sum "$archive" > "$archive.sha256")

# Publish completed files and leave earlier archives intact.
mv -- "$staging/$archive.sha256" "$staging/$archive" "$backup_root/daily/"
tiers=(daily)
if [[ "$(date -u +%u)" == 7 ]]; then tiers+=(weekly); fi
if [[ "$(date -u +%d)" == 01 ]]; then tiers+=(monthly); fi
for tier in "${tiers[@]:1}"; do
  cp -- "$backup_root/daily/$archive" "$backup_root/daily/$archive.sha256" "$backup_root/$tier/"
done

echo "School ERP backup: verified local SQLite snapshot saved."

# Keep the prior nightly structured export wherever its Node toolchain is available.
# Both artifacts now describe the same verified database point in time.
node_bin="${BACKUP_NODE_BIN:-/opt/node22/bin/node}"
if [[ -x "$node_bin" ]]; then
  export_archive="school-erp-snapshot-nightly-${archive#school-erp-nightly-}"
  export_archive="${export_archive%.sqlite.gz}.json.gz"
  if ! "$node_bin" "$script_dir/export-backup-data.mjs" "$staging/snapshot.sqlite" "$staging/$export_archive"; then
    fail "Local SQLite snapshot retained. The nightly structured export failed."
  fi
  (cd "$staging" && sha256sum "$export_archive" > "$export_archive.sha256")
  mv -- "$staging/$export_archive.sha256" "$staging/$export_archive" "$backup_root/daily/"
fi
rm -- "$staging/snapshot.sqlite"
if [[ -n "${BACKUP_RCLONE_REMOTE:-}" ]]; then
  command -v age >/dev/null || fail "Local snapshot retained. Install age before enabling off-site uploads."
  command -v rclone >/dev/null || fail "Local snapshot retained. Install rclone before enabling off-site uploads."
  [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]] || fail "Local snapshot retained. Configure the public age recipient for off-site uploads."

  [[ "$BACKUP_RCLONE_REMOTE" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*: ]] ||
    fail "Local snapshot retained. Set BACKUP_RCLONE_REMOTE to a named rclone remote."
  target_id="$(printf '%s\0%s' "$BACKUP_RCLONE_REMOTE" "$BACKUP_AGE_RECIPIENT" | sha256sum | cut -c1-16)"

  # Keep the same ciphertext for retries, including after a partial transfer.
  # Names distinguish different encryption recipients and destinations.
  for tier in daily weekly monthly; do
    mkdir -p -- "$staging/upload/$tier"
    for local_archive in "$backup_root/$tier"/school-erp-nightly-*.sqlite.gz \
                         "$backup_root/$tier"/school-erp-snapshot-nightly-*.json.gz; do
      [[ -f "$local_archive" ]] || continue
      [[ ! -f "$local_archive.$target_id.offsite-ok" ]] || continue
      pending="$local_archive.$target_id.age.pending"
      if [[ ! -f "$pending" ]]; then
        (cd "$backup_root/$tier" && sha256sum --status -c "${local_archive##*/}.sha256") ||
          fail "Local snapshot retained. An archive failed checksum verification before upload."
        age --recipient "$BACKUP_AGE_RECIPIENT" --output "$staging/new.age" "$local_archive" ||
          fail "Local snapshot retained. Off-site encryption failed."
        mv -- "$staging/new.age" "$pending"
      fi
      ln -- "$pending" "$staging/upload/$tier/${local_archive##*/}.$target_id.age"
    done
  done

  if ! rclone copy "$staging/upload" "$BACKUP_RCLONE_REMOTE" --immutable --retries 3 --transfers 2; then
    fail "Local snapshot retained. Encrypted off-site upload failed and will be retried."
  fi
  for tier in daily weekly monthly; do
    for encrypted in "$staging/upload/$tier"/*.age; do
      [[ -f "$encrypted" ]] || continue
      archive_name="${encrypted##*/}"
      touch -- "$backup_root/$tier/${archive_name%.age}.offsite-ok"
      rm -- "$backup_root/$tier/$archive_name.pending"
    done
  done
  echo "School ERP backup: encrypted off-site copy complete."
fi

# Apply retention only to archives produced by this job. Legacy and manual archives
# are retained for the operator, and a failed off-site run exits before pruning.
retain_archives() {
  local directory="$1" keep="$2" prefix="$3" suffix="$4" index path
  local archives=("$directory/$prefix"*."$suffix")
  for ((index=0; index < ${#archives[@]} - keep; index++)); do
    path="${archives[$index]}"
    rm -f -- "$path" "$path.sha256" "$path".*.offsite-ok "$path".*.age.pending
  done
}
retain_archives "$backup_root/daily" 14 school-erp-nightly- sqlite.gz
retain_archives "$backup_root/daily" 14 school-erp-snapshot-nightly- json.gz
retain_archives "$backup_root/weekly" 8 school-erp-nightly- sqlite.gz
retain_archives "$backup_root/monthly" 12 school-erp-nightly- sqlite.gz
