#!/usr/bin/env bash
# Git-based Deploy of School ERP to `ssh vps` (187.127.73.203, Ubuntu 24.04)
# Every code deployment pulls directly from GitHub (`origin/main`) on the VPS.
#   ./deploy-vps.sh              -> push local commits (if any clean), pull on VPS, rebuild & restart (keeps DB)
#   RESEED=1 ./deploy-vps.sh     -> deploy from Git and reset database to fresh demo data (old DB backed up first)
set -euo pipefail

APP="school-erp"
SSH_HOST="${SSH_HOST:-vps}"
BRANCH="${BRANCH:-main}"
REPO_SSH="${REPO_SSH:-git@github-school-erp:Akash-Modi104/dilip-central-academy-erp.git}"
RESEED="${RESEED:-0}"
DEMO_MODE="${DEMO_MODE:-1}"
EMAIL="developer.akash104@gmail.com"

cd "$(dirname "$0")"

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "ERROR: You have uncommitted changes. Commit your changes before running Git deploy." >&2
  git status --short >&2
  exit 1
fi

echo "==> Pushing local '$BRANCH' to GitHub (origin)..."
git push origin "$BRANCH"
LOCAL_SHA="$(git rev-parse --short HEAD)"
echo "    Git HEAD to deploy: $LOCAL_SHA"

ssh "$SSH_HOST" "APP='$APP' BRANCH='$BRANCH' REPO_SSH='$REPO_SSH' RESEED='$RESEED' EMAIL='$EMAIL' DEMO_MODE='$DEMO_MODE' bash -s" <<'REMOTE'
set -euo pipefail
DIR="/opt/$APP"
ENVF="/etc/$APP.env"
UNIT="/etc/systemd/system/$APP.service"
DOMAIN="$APP.187-127-73-203.sslip.io"
VHOST="/etc/nginx/sites-available/$APP"

NODE_BIN="/opt/node22/bin"
[ -x "$NODE_BIN/node" ] || { echo "ERROR: $NODE_BIN/node not found" >&2; exit 1; }
export PATH="$NODE_BIN:$PATH"
echo "    Using node $(node -v) from $NODE_BIN"

PORT=""
[ -f "$UNIT" ] && PORT="$(grep -oP -- '-p \K[0-9]+' "$UNIT" | head -1 || true)"
[ -z "$PORT" ] && [ -f "$DIR/.port" ] && PORT="$(cat "$DIR/.port")"
if [ -z "$PORT" ]; then
  PORT=4200
fi

echo "==> Backing up SQLite database before Git pull..."
mkdir -p "$DIR" "/var/backups/$APP/pre-deploy"
if [ -f "$DIR/prisma/dev.db" ]; then
  cp "$DIR/prisma/dev.db" "/var/backups/$APP/pre-deploy/dev.db.$(date +%F_%H%M%S)"
  echo "    Database backed up to /var/backups/$APP/pre-deploy/"
fi

echo "==> Pulling latest '$BRANCH' from Git into $DIR..."
git config --global --add safe.directory "$DIR" 2>/dev/null || true
chown -R root:root "$DIR"
if [ ! -d "$DIR/.git" ]; then
  git init -b "$BRANCH" "$DIR"
fi
if git -C "$DIR" remote get-url origin >/dev/null 2>&1; then
  git -C "$DIR" remote set-url origin "$REPO_SSH"
else
  git -C "$DIR" remote add origin "$REPO_SSH"
fi
git -C "$DIR" fetch origin "$BRANCH"
git -C "$DIR" checkout -f -B "$BRANCH" "origin/$BRANCH"
echo "    VPS deployed commit: $(git -C "$DIR" rev-parse --short HEAD)"
echo "$PORT" > "$DIR/.port"
chmod +x "$DIR"/scripts/*.sh 2>/dev/null || true

echo "==> Ensuring $ENVF & $DIR/.env (chmod 600)..."
SECRET=""
[ -f "$ENVF" ] && SECRET="$(grep -oP '^AUTH_SECRET="?\K[^"]+' "$ENVF" || true)"
[ -z "$SECRET" ] && SECRET="$(openssl rand -hex 32)"
CRON_SECRET=""
[ -f "$ENVF" ] && CRON_SECRET="$(grep -oP '^CRON_SECRET="?\K[^"]+' "$ENVF" || true)"
[ -z "$CRON_SECRET" ] && CRON_SECRET="$(openssl rand -hex 24)"
SMTP_LINES=""
[ -f "$ENVF" ] && SMTP_LINES="$(grep -E '^SMTP_' "$ENVF" || true)"
cat > "$ENVF" <<ENV
NODE_ENV=production
DATABASE_URL="file:./dev.db"
AUTH_SECRET="$SECRET"
CRON_SECRET="$CRON_SECRET"
BACKUP_DIR=/var/backups/$APP
PORT=$PORT
HOSTNAME=127.0.0.1
NEXT_TELEMETRY_DISABLED=1
APP_URL=https://$DOMAIN
DEMO_MODE=$DEMO_MODE
NEXT_PUBLIC_DEMO_MODE=$DEMO_MODE
ENV
[ -n "$SMTP_LINES" ] && echo "$SMTP_LINES" >> "$ENVF"
chmod 600 "$ENVF"
cp "$ENVF" "$DIR/.env" && chmod 600 "$DIR/.env"

cd "$DIR"
LOCK_HASH="$(sha256sum package-lock.json | awk '{print $1}')"
PREV_LOCK_HASH="$(cat .lock.sha256 2>/dev/null || true)"
if [ "$LOCK_HASH" != "$PREV_LOCK_HASH" ] || [ ! -d node_modules ]; then
  echo "==> package-lock.json changed; running npm ci..."
  NODE_ENV=development npm ci --no-audit --no-fund
  echo "$LOCK_HASH" > .lock.sha256
else
  echo "==> Dependencies unchanged; skipping npm ci."
fi

npx prisma generate
if [ "$RESEED" = "1" ]; then
  npx prisma db push --skip-generate --force-reset
else
  npx prisma db push --skip-generate
fi
USERS="$(node -e 'const{PrismaClient}=require("@prisma/client");const p=new PrismaClient();p.user.count().then(c=>{console.log(c);return p.$disconnect()}).catch(()=>console.log(0))')"
if [ "$RESEED" = "1" ] || [ "$USERS" = "0" ]; then
  echo "    Seeding demo data..."
  npx tsx prisma/seed.ts
fi

echo "==> Building Next.js production app..."
NODE_ENV=production npm run build

echo "==> Restarting systemd unit $APP..."
cat > "$UNIT" <<UNITEOF
[Unit]
Description=School ERP (Next.js) - $DOMAIN
After=network.target

[Service]
Type=simple
WorkingDirectory=$DIR
EnvironmentFile=$ENVF
ExecStart=$NODE_BIN/node $DIR/node_modules/next/dist/bin/next start -H 127.0.0.1 -p $PORT
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNITEOF
systemctl daemon-reload
systemctl enable "$APP" >/dev/null 2>&1
systemctl restart "$APP"

for i in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/login" || true)"
  [ "$code" = "200" ] && break
  sleep 2
done
echo "    Local check: HTTP $code"
[ "$code" = "200" ] || { journalctl -u "$APP" -n 40 --no-pager; exit 1; }

if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  echo "==> Configuring Nginx & SSL..."
  ln -sf "$VHOST" "/etc/nginx/sites-enabled/$APP"
  nginx -t && systemctl reload nginx
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect --keep-until-expiring -m "$EMAIL"
fi

echo "==> Live HTTPS check: $(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAIN/login")"
systemctl is-active "$APP"
REMOTE
