#!/usr/bin/env bash
set -euo pipefail

# Dilip Central Academy — Verified Restore Script
if [ $# -lt 1 ]; then
  echo "Usage: $0 /var/backups/school-erp/daily/school-erp-YYYY-MM-DD_HHMMSS.sqlite.gz" >&2
  exit 1
fi

ARCHIVE="$1"
DB_FILE="/opt/school-erp/prisma/dev.db"

if [ ! -f "$ARCHIVE" ]; then
  echo "ERROR: Backup archive not found: $ARCHIVE" >&2
  exit 1
fi

if [ -f "${ARCHIVE}.sha256" ]; then
  (cd "$(dirname "$ARCHIVE")" && sha256sum -c "$(basename "${ARCHIVE}.sha256")")
fi

TMP_RESTORE="/tmp/restore-verify-$$.sqlite"
trap 'rm -f "$TMP_RESTORE"' EXIT

gzip -d -c "$ARCHIVE" > "$TMP_RESTORE"

if command -v sqlite3 >/dev/null 2>&1; then
  CHECK="$(sqlite3 "$TMP_RESTORE" "PRAGMA integrity_check;")"
  if [ "$CHECK" != "ok" ]; then
    echo "ERROR: Restored archive failed SQLite integrity_check: $CHECK" >&2
    exit 1
  fi
fi

echo "Stopping school-erp.service..."
systemctl stop school-erp

if [ -f "$DB_FILE" ]; then
  cp "$DB_FILE" "${DB_FILE}.pre-restore.$(date -u +%Y%m%d%H%M%S)"
fi

cp "$TMP_RESTORE" "$DB_FILE"
chmod 644 "$DB_FILE"

echo "Starting school-erp.service..."
systemctl start school-erp
sleep 2
systemctl is-active school-erp
echo "Restore completed successfully from $ARCHIVE"
