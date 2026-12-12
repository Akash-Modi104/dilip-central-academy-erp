#!/usr/bin/env bash
set -euo pipefail
umask 077

source "$(dirname "$0")/sqlite-backup.sh"
fail() { echo "School ERP restore: $*" >&2; exit 1; }

[[ $# == 1 || ( $# == 2 && "$2" == "--replace" ) ]] ||
  fail "Usage: scripts/restore-db.sh ARCHIVE.sqlite.gz [--replace]"
archive="$1"
[[ -f "$archive" && -f "$archive.sha256" ]] || fail "The archive and its SHA-256 sidecar are required."
for command in sqlite3 gzip sha256sum; do
  command -v "$command" >/dev/null || fail "Install $command before restoring."
done
expected="$(awk 'NR == 1 {print $1}' "$archive.sha256")"
actual="$(sha256sum -- "$archive")"
[[ "$expected" =~ ^[a-fA-F0-9]{64}$ && "$expected" == "${actual%% *}" ]] ||
  fail "The archive checksum does not match."

scratch="$(mktemp -d)"
candidate=""
service_paused=0
cleanup() {
  if [[ "$service_paused" == 1 && -n "$candidate" && -f "$candidate" ]]; then
    # If replacement did not occur, restore moved sidecars and restart the old DB.
    for suffix in -wal -shm -journal; do
      if [[ -e "$safety_dir/${db_file##*/}$suffix" ]]; then
        mv -- "$safety_dir/${db_file##*/}$suffix" "$db_file$suffix"
      fi
    done
    systemctl start school-erp.service ||
      echo "School ERP restore: the original service could not be restarted." >&2
  fi
  if [[ -n "$candidate" ]]; then rm -f -- "$candidate"; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

gzip -d -c -- "$archive" > "$scratch/restored.sqlite"
sqlite3 -batch -bail "$scratch/restored.sqlite" "PRAGMA journal_mode=DELETE;" >/dev/null
[[ "$(sqlite3 -batch -bail -readonly "$scratch/restored.sqlite" "PRAGMA integrity_check;")" == ok &&
   "$(sqlite3 -batch -bail -readonly "$scratch/restored.sqlite" 'SELECT count(*) FROM "User";')" =~ ^[0-9]+$ ]] ||
  fail "The archive did not produce an intact school database."

echo "School ERP restore: archive checksum, SQLite integrity, and user table verified."
if [[ $# == 1 ]]; then exit 0; fi

[[ "$EUID" == 0 ]] || fail "An authorized VPS operator must run the database replacement."
[[ "${DATABASE_URL:-}" =~ ^file:/[a-zA-Z0-9/._-]+$ ]] ||
  fail "Set DATABASE_URL to the absolute file: URL of the running database before replacing it."
db_file="${DATABASE_URL#file:}"
backup_dir="${BACKUP_DIR:-/var/backups/school-erp}"
[[ -f "$db_file" && ! -L "$db_file" ]] || fail "The configured database must be an existing non-symlink file."
[[ "$backup_dir" =~ ^/[a-zA-Z0-9/._-]+$ && -d "$backup_dir" && ! -L "$backup_dir" ]] ||
  fail "Set BACKUP_DIR to the existing private backup directory."
db_mode="$(stat -c '%a' "$db_file")"
backup_mode="$(stat -c '%a' "$backup_dir")"
(( (8#$db_mode & 007) == 0 && (8#$backup_mode & 007) == 0 )) ||
  fail "Remove public permissions from the configured database and backup directory."
for command in flock systemctl; do
  command -v "$command" >/dev/null || fail "Install $command before restoring."
done

exec 9>/run/lock/school-erp-operations.lock
flock -n 9 || fail "An ERP deployment or restore is already running."
systemctl is-active --quiet school-erp.service || fail "The ERP service must be active before the restore."

# The replacement is prepared on the database filesystem, before stopping the app.
candidate="$(mktemp "$(dirname "$db_file")/.erp-restore.XXXXXXXX")"
cp -- "$scratch/restored.sqlite" "$candidate"
migration="$(dirname "$0")/../prisma/updates/20261212_session_revocations.sql"
[[ -f "$migration" ]] || fail "Run the restore with the current release so the SQLite migration is available."
sqlite3 -batch -bail "$candidate" ".read '$(realpath -- "$migration")'"
chown --reference="$db_file" "$candidate"
chmod --reference="$db_file" "$candidate"

mkdir -p -- "$backup_dir/pre-restore"
safety_dir="$(mktemp -d "$backup_dir/pre-restore/restore.XXXXXXXX")"
service_paused=1
systemctl stop school-erp.service
if ! sqlite_backup "$db_file" "$safety_dir/database.sqlite"; then
  fail "The current database could not be backed up. No replacement was made."
fi
# Prisma must be stopped. Do not reuse the previous file's SQLite sidecars.
for suffix in -wal -shm -journal; do
  if [[ -e "$db_file$suffix" ]]; then
    mv -- "$db_file$suffix" "$safety_dir/"
  fi
done
mv -fT -- "$candidate" "$db_file"
candidate=""
if ! systemctl start school-erp.service || ! systemctl is-active --quiet school-erp.service; then
  fail "The app did not restart. The pre-restore database is at $safety_dir/database.sqlite."
fi
service_paused=0
echo "School ERP restored. The pre-restore snapshot is at $safety_dir/database.sqlite."
