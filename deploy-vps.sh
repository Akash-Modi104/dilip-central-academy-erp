#!/usr/bin/env bash
# Deploy School ERP to `ssh vps` (187.127.73.203, Ubuntu 24.04)
#   ./deploy-vps.sh              -> deploy code, keep existing data
#   RESEED=1 ./deploy-vps.sh     -> deploy and reset the database to fresh demo data (old DB is backed up first)
set -euo pipefail

APP="school-erp"
SSH_HOST="${SSH_HOST:-vps}"
RESEED="${RESEED:-0}"
DEMO_MODE="${DEMO_MODE:-1}"   # 1 = show one-click demo accounts on the login page (sales demo). Use 0 for a real school.
EMAIL="developer.akash104@gmail.com"

cd "$(dirname "$0")"
BUNDLE="/tmp/${APP}-bundle.tgz"

echo "==> Packaging project (without node_modules, build output, local DBs, backups)..."
COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -czf "$BUNDLE" \
  --exclude=node_modules --exclude=.next --exclude=desktop \
  --exclude='prisma/*.db' --exclude='prisma/*.db-journal' \
  --exclude='_backup_*' --exclude=.env --exclude=tsconfig.tsbuildinfo \
  --exclude=deploy.sh .

echo "==> Uploading to ${SSH_HOST}..."
scp -q "$BUNDLE" "${SSH_HOST}:/tmp/${APP}-bundle.tgz"
rm -f "$BUNDLE"

ssh "$SSH_HOST" "APP='$APP' RESEED='$RESEED' EMAIL='$EMAIL' DEMO_MODE='$DEMO_MODE' bash -s" <<'REMOTE'
set -euo pipefail
DIR="/opt/$APP"
ENVF="/etc/$APP.env"
UNIT="/etc/systemd/system/$APP.service"
DOMAIN="$APP.187-127-73-203.sslip.io"
VHOST="/etc/nginx/sites-available/$APP"

echo "==> 1. Ports currently in use:"
ss -tulpn | awk 'NR>1 {print $5, $7}' | sort -u

# Node 22 from /opt/node22 (system /usr/bin/node v20 is left untouched)
NODE_BIN="/opt/node22/bin"
[ -x "$NODE_BIN/node" ] || { echo "ERROR: $NODE_BIN/node not found" >&2; exit 1; }
export PATH="$NODE_BIN:$PATH"
echo "    Using node $(node -v) from $NODE_BIN"

# Keep the port this app already uses (so the existing vhost/cert keep working); otherwise pick a free one
PORT=""
[ -f "$UNIT" ] && PORT="$(grep -oP -- '-p \K[0-9]+' "$UNIT" | head -1 || true)"
[ -z "$PORT" ] && [ -f "$DIR/.port" ] && PORT="$(cat "$DIR/.port")"

echo "==> Stopping only the old $APP process (other services untouched)..."
systemctl stop "$APP" 2>/dev/null || true
if command -v pm2 >/dev/null 2>&1 && pm2 describe "$APP" >/dev/null 2>&1; then
  pm2 delete "$APP" && pm2 save || true
fi
if [ -f "$DIR/$APP.pid" ]; then kill "$(cat "$DIR/$APP.pid")" 2>/dev/null || true; rm -f "$DIR/$APP.pid"; fi
sleep 2

port_used() { ss -tuln | awk 'NR>1 {print $5}' | grep -qE "[:.]$1\$"; }
RESERVED=" 4173 5001 6081 8001 8010 8080 8090 8501 11434 "
if [ -z "$PORT" ] || port_used "$PORT" || [[ "$RESERVED" == *" $PORT "* ]]; then
  PORT=3050
  while port_used "$PORT" || [[ "$RESERVED" == *" $PORT "* ]]; do PORT=$((PORT + 1)); done
fi
echo "    App port: 127.0.0.1:$PORT"

echo "==> 2. Installing files into $DIR (database is kept)..."
mkdir -p "$DIR" "/var/backups/$APP/pre-deploy"
if [ -f "$DIR/prisma/dev.db" ]; then
  cp "$DIR/prisma/dev.db" "/var/backups/$APP/pre-deploy/dev.db.$(date +%F_%H%M%S)"
  echo "    Database backed up to /var/backups/$APP/pre-deploy/"
fi
tar --warning=no-unknown-keyword -xzf "/tmp/$APP-bundle.tgz" -C "$DIR"
rm -f "/tmp/$APP-bundle.tgz"
echo "$PORT" > "$DIR/.port"
chmod +x "$DIR"/scripts/*.sh 2>/dev/null || true

echo "==> 3. Writing $ENVF (chmod 600)..."
SECRET=""
[ -f "$ENVF" ] && SECRET="$(grep -oP '^AUTH_SECRET="?\K[^"]+' "$ENVF" || true)"
[ -z "$SECRET" ] && [ -f "$DIR/.env" ] && SECRET="$(grep -oP '^AUTH_SECRET="?\K[^"]+' "$DIR/.env" || true)"
[ -z "$SECRET" ] && SECRET="$(openssl rand -hex 32)"
CRON_SECRET=""
[ -f "$ENVF" ] && CRON_SECRET="$(grep -oP '^CRON_SECRET="?\K[^"]+' "$ENVF" || true)"
[ -z "$CRON_SECRET" ] && CRON_SECRET="$(openssl rand -hex 24)"
# Keep any SMTP_* settings already added by hand (for password-reset emails)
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
# Password-reset emails: add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM below, then restart the service
ENV
[ -n "$SMTP_LINES" ] && echo "$SMTP_LINES" >> "$ENVF"
chmod 600 "$ENVF"
# Prisma CLI reads .env in the project dir; keep it identical and private
cp "$ENVF" "$DIR/.env" && chmod 600 "$DIR/.env"

cd "$DIR"
echo "==> Installing dependencies & building..."
NODE_ENV=development npm ci --no-audit --no-fund
npx prisma generate
if [ "$RESEED" = "1" ]; then
  # Fresh demo data requested: old DB is already backed up above, so rebuild the schema from scratch
  npx prisma db push --skip-generate --force-reset
else
  npx prisma db push --skip-generate
fi
USERS="$(node -e 'const{PrismaClient}=require("@prisma/client");const p=new PrismaClient();p.user.count().then(c=>{console.log(c);return p.$disconnect()}).catch(()=>console.log(0))')"
if [ "$RESEED" = "1" ] || [ "$USERS" = "0" ]; then
  echo "    Seeding fresh demo data..."
  npx tsx prisma/seed.ts
fi
NODE_ENV=production npm run build

echo "==> Writing systemd unit $UNIT..."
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

echo "    Waiting for the app to answer on 127.0.0.1:$PORT..."
for i in $(seq 1 30); do
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/login" || true)"
  [ "$code" = "200" ] && break
  sleep 2
done
echo "    Local check: HTTP $code"
[ "$code" = "200" ] || { journalctl -u "$APP" -n 40 --no-pager; exit 1; }

echo "==> Nightly fee scheduler (does nothing unless a job is switched ON in Settings)..."
cat > "/etc/systemd/system/$APP-cron.service" <<CRONSVC
[Unit]
Description=School ERP nightly fee jobs

[Service]
Type=oneshot
EnvironmentFile=$ENVF
ExecStart=/bin/sh -c 'curl -fsS -X POST -H "x-cron-secret: \$\$CRON_SECRET" http://127.0.0.1:$PORT/api/cron/fees'
CRONSVC
cat > "/etc/systemd/system/$APP-cron.timer" <<CRONTMR
[Unit]
Description=Run School ERP fee jobs every night at 00:30 IST

[Timer]
OnCalendar=*-*-* 00:30:00 Asia/Kolkata
Persistent=true

[Install]
WantedBy=timers.target
CRONTMR
systemctl daemon-reload
systemctl enable --now "$APP-cron.timer" >/dev/null 2>&1
systemctl start "$APP-cron.service" && echo "    Scheduler test run: OK" || echo "    Scheduler test run failed (check: journalctl -u $APP-cron)"

echo "==> 4. Nginx vhost..."
EXISTING="$(grep -lsE "server_name[^;]*\b$DOMAIN\b" /etc/nginx/sites-available/* /etc/nginx/conf.d/*.conf 2>/dev/null | head -1 || true)"
if [ -n "$EXISTING" ]; then
  echo "    Updating existing vhost $EXISTING to proxy to 127.0.0.1:$PORT"
  cp "$EXISTING" "/var/backups/$APP/pre-deploy/nginx-$(basename "$EXISTING").$(date +%F_%H%M%S)"
  sed -i -E "s#proxy_pass http://(127\.0\.0\.1|localhost|0\.0\.0\.0|187\.127\.73\.203):[0-9]+#proxy_pass http://127.0.0.1:$PORT#g" "$EXISTING"
else
  cat > "$VHOST" <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
NGINX
  ln -sf "$VHOST" "/etc/nginx/sites-enabled/$APP"
fi
nginx -t
systemctl reload nginx

echo "==> 5. HTTPS via Let's Encrypt..."
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect --keep-until-expiring -m "$EMAIL"
systemctl reload nginx

echo "==> Verifying live responses..."
sleep 2
echo "    http  -> $(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "http://$DOMAIN/login")"
echo "    https -> $(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAIN/login")"
echo "    https /api/public/apply -> $(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAIN/api/public/apply")"
systemctl --no-pager --lines=0 status "$APP" | head -5
echo ""
echo "==> Done: https://$DOMAIN  (app on 127.0.0.1:$PORT, env $ENVF, unit $UNIT)"
REMOTE
