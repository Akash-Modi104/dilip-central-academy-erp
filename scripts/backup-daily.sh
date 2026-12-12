#!/usr/bin/env bash
set -euo pipefail

# Dilip Central Academy — Automated Nightly Online Backup
APP_DIR="/opt/school-erp"
DB_FILE="/opt/school-erp/prisma/dev.db"
BACKUP_ROOT="/var/backups/school-erp"
DAILY_DIR="$BACKUP_ROOT/daily"
WEEKLY_DIR="$BACKUP_ROOT/weekly"
MONTHLY_DIR="$BACKUP_ROOT/monthly"

mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$MONTHLY_DIR"
chmod 700 "$BACKUP_ROOT" "$DAILY_DIR" "$WEEKLY_DIR" "$MONTHLY_DIR"

STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
TMP_DB="$BACKUP_ROOT/tmp-${STAMP}.sqlite"
OUT_DB="$DAILY_DIR/school-erp-${STAMP}.sqlite"
OUT_GZ="${OUT_DB}.gz"

cleanup() {
  rm -f "$TMP_DB" "$OUT_DB"
}
trap cleanup EXIT

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_FILE" ".backup '$TMP_DB'"
  CHECK="$(sqlite3 "$TMP_DB" "PRAGMA integrity_check;")"
  if [ "$CHECK" != "ok" ]; then
    echo "ERROR: SQLite integrity_check failed: $CHECK" >&2
    exit 1
  fi
else
  cp "$DB_FILE" "$TMP_DB"
fi

gzip -9 -c "$TMP_DB" > "$OUT_GZ"
chmod 600 "$OUT_GZ"
sha256sum "$OUT_GZ" > "${OUT_GZ}.sha256"
chmod 600 "${OUT_GZ}.sha256"

# Generate companion CSV+JSON ZIP via local app helper (uses node22 directly on Prisma)
if [ -x /opt/node22/bin/node ]; then
  (
    cd "$APP_DIR"
    set -a && . /etc/school-erp.env && set +a
    /opt/node22/bin/node -e '
      const fs = require("fs");
      const zlib = require("zlib");
      const crypto = require("crypto");
      const { PrismaClient } = require("@prisma/client");
      const prisma = new PrismaClient();
      (async () => {
        const tables = await Promise.all([
          prisma.schoolConfig.findUnique({ where: { id: "default" } }),
          prisma.studentProfile.findMany({ include: { user: { select: { name: true, email: true } }, classroom: true, transportRoute: true } }),
          prisma.invoice.findMany({ include: { items: true } }),
          prisma.payment.findMany(),
          prisma.expenseRecord.findMany(),
          prisma.attendance.findMany(),
          prisma.grade.findMany(),
          prisma.teacherProfile.findMany({ include: { user: { select: { name: true, email: true } } } }),
          prisma.payrollRecord.findMany(),
          prisma.auditLog.findMany({ orderBy: { createdAt: "desc" } }),
        ]);
        const payload = JSON.stringify({
          exportedAt: new Date().toISOString(),
          schoolConfig: tables[0],
          students: tables[1],
          invoices: tables[2],
          payments: tables[3],
          expenses: tables[4],
          attendance: tables[5],
          grades: tables[6],
          teachers: tables[7],
          payroll: tables[8],
          auditLogs: tables[9],
        });
        const outJsonGz = "'"$DAILY_DIR"'/school-erp-snapshot-'"$STAMP"'.json.gz";
        const gz = zlib.gzipSync(Buffer.from(payload, "utf8"), { level: 9 });
        fs.writeFileSync(outJsonGz, gz, { mode: 0o600 });
        const sum = crypto.createHash("sha256").update(gz).digest("hex");
        fs.writeFileSync(outJsonGz + ".sha256", sum + "  school-erp-snapshot-'"$STAMP"'.json.gz\n", { mode: 0o600 });
        await prisma.$disconnect();
      })();
    '
  ) || true
fi

# Weekly copy on Sunday (day 7) & Monthly on 1st
if [ "$(date -u +%u)" = "7" ]; then
  cp "$OUT_GZ" "$WEEKLY_DIR/"
  cp "${OUT_GZ}.sha256" "$WEEKLY_DIR/"
fi
if [ "$(date -u +%d)" = "01" ]; then
  cp "$OUT_GZ" "$MONTHLY_DIR/"
  cp "${OUT_GZ}.sha256" "$MONTHLY_DIR/"
fi

# Retention pruning: 14 days daily backups, 8 weekly, 12 monthly
find "$DAILY_DIR" -type f -mtime +14 -delete || true
ls -1t "$WEEKLY_DIR"/*.sqlite.gz 2>/dev/null | tail -n +9 | xargs -r rm -f || true
ls -1t "$MONTHLY_DIR"/*.sqlite.gz 2>/dev/null | tail -n +13 | xargs -r rm -f || true

# Optional Off-Site Cloud Sync (e.g. BACKUP_RCLONE_REMOTE="gdrive:DilipCentralAcademy_Backups")
if [ -n "${BACKUP_RCLONE_REMOTE:-}" ] && command -v rclone >/dev/null 2>&1; then
  rclone copy "$BACKUP_ROOT" "$BACKUP_RCLONE_REMOTE" --transfers 2 --quiet || true
fi

echo "Backup succeeded: $OUT_GZ ($(du -h "$OUT_GZ" | cut -f1))"
