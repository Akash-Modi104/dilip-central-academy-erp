#!/usr/bin/env bash
# Runs ON the VPS as root. Deploys one published commit of School ERP the way this server is set up:
# /opt/school-erp git checkout -> npm ci -> prisma db push (never destructive) -> build -> restart.
# Backs up the database first and rolls back to the previous commit if anything fails.
# Usage: bash server-deploy.sh <full-commit-sha>
set -euo pipefail
SHA="${1:-}"
APP_DIR=/opt/school-erp
SERVICE=school-erp
ENV_FILE=/etc/school-erp.env
NODE_BIN=/opt/node22/bin
BACKUP_DIR=/var/backups/school-erp/pre-deploy
export PATH="$NODE_BIN:$PATH"

[[ "$SHA" =~ ^[a-f0-9]{40}$ ]] || { echo "Usage: server-deploy.sh <full 40-char commit sha>"; exit 1; }
[[ "$EUID" == 0 ]] || { echo "Run as root."; exit 1; }
cd "$APP_DIR"
PORT="$(grep -oE -- '-p [0-9]+' /etc/systemd/system/$SERVICE.service | awk '{print $2}' | head -1)"
PORT="${PORT:-4200}"
PREV="$(git rev-parse HEAD)"
echo "==> Current $PREV  ->  target $SHA  (port $PORT)"

mkdir -p "$BACKUP_DIR"
DB="$APP_DIR/prisma/dev.db"
STAMP="$(date +%F_%H%M%S)"
[[ -s "$DB" ]] || { echo "Existing school database missing"; exit 1; }
sqlite3 "$DB" ".backup $BACKUP_DIR/dev.db.$STAMP"
[[ "$(sqlite3 -readonly "$BACKUP_DIR/dev.db.$STAMP" 'pragma quick_check;')" == ok ]] || exit 1
echo "==> Database backed up: $BACKUP_DIR/dev.db.$STAMP ($(stat -c %s "$BACKUP_DIR/dev.db.$STAMP") bytes)"
ls -1t "$BACKUP_DIR"/dev.db.* 2>/dev/null | tail -n +31 | xargs -r rm -f   # keep the last 30

DATABASE_URL="$(grep -E '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"')"
export DATABASE_URL

build_at() {
  git checkout -q -B main "$1" || return 1
  npm ci --no-audit --no-fund --loglevel=error || return 1
  npx prisma generate >/dev/null || return 1
  npm run build || return 1
  # Roll back code only. Never remove new records or columns on rollback.
  if [[ "${2:-}" != rollback ]]; then
    [[ "$DATABASE_URL" == "file:$DB" || "$DATABASE_URL" == "file:./dev.db" ]] || return 1
    if grep -q 'blockedModules' prisma/schema.prisma; then
      local present
      present="$(sqlite3 "$DB" "SELECT count(*) FROM pragma_table_info('User') WHERE name='blockedModules';")" || return 1
      if [[ "$present" == 0 ]]; then
        sqlite3 "$DB" "ALTER TABLE User ADD COLUMN blockedModules TEXT NOT NULL DEFAULT '';" || return 1
      fi
    fi
    npx prisma db push --skip-generate || return 1
    [[ "$(sqlite3 "$DB" 'PRAGMA quick_check;')" == ok ]] || return 1
  fi
}

git fetch -q origin
git cat-file -e "$SHA^{commit}" || { echo "Commit $SHA is not on GitHub (push it first)."; exit 1; }

if ! build_at "$SHA"; then
  echo "!! Build of $SHA failed. Rolling back to $PREV ..."
  build_at "$PREV" rollback && systemctl restart "$SERVICE"
  exit 1
fi

systemctl restart "$SERVICE" || { build_at "$PREV" rollback && systemctl restart "$SERVICE"; exit 1; }
for i in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/login" || true)"
  [[ "$code" == 200 ]] && break
  sleep 1
done
if [[ "$code" != 200 ]]; then
  echo "!! App did not come up (HTTP $code). Rolling back to $PREV ..."
  build_at "$PREV" rollback && systemctl restart "$SERVICE"
  exit 1
fi
echo "==> Live: $(git rev-parse --short HEAD) · HTTP $code · service $(systemctl is-active $SERVICE)"
