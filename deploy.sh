#!/usr/bin/env bash
set -euo pipefail

REMOTE_HOST="${1:-root@187.127.73.203}"
REMOTE_DIR="/opt/school-erp"
PORT_START=3050

CONTROL_PATH="/tmp/ssh-mux-school-erp-$$"
SSH_OPTS=(-o "ControlMaster=auto" -o "ControlPath=${CONTROL_PATH}" -o "ControlPersist=120")

cleanup() {
  ssh -o "ControlPath=${CONTROL_PATH}" -O exit "${REMOTE_HOST}" 2>/dev/null || true
  rm -f /tmp/school-erp-bundle.tar.gz
}
trap cleanup EXIT

echo "==> Connecting to ${REMOTE_HOST} (you will only be prompted once if using password auth)..."
ssh "${SSH_OPTS[@]}" "${REMOTE_HOST}" "echo 'Connected to ' \$(hostname)"

echo "==> Checking Node.js and finding an unused port starting at ${PORT_START}..."
FREE_PORT=$(ssh "${SSH_OPTS[@]}" "${REMOTE_HOST}" bash -s <<EOF
set -e
if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js is not installed on ${REMOTE_HOST}." >&2
  exit 1
fi
if [ -f "${REMOTE_DIR}/.port" ]; then
  cat "${REMOTE_DIR}/.port"
  exit 0
fi
port=${PORT_START}
while ss -tuln | grep -q ":\${port} "; do
  port=\$((port + 1))
done
echo "\${port}"
EOF
)

echo "==> Selected unused port: ${FREE_PORT} (existing services untouched)"

echo "==> Packaging project..."
tar -czf /tmp/school-erp-bundle.tar.gz \
  --exclude=node_modules \
  --exclude=.next \
  --exclude=prisma/dev.db \
  --exclude=prisma/dev.db-journal \
  .

echo "==> Uploading to ${REMOTE_HOST}:${REMOTE_DIR}..."
ssh "${SSH_OPTS[@]}" "${REMOTE_HOST}" "mkdir -p ${REMOTE_DIR}"
scp "${SSH_OPTS[@]}" /tmp/school-erp-bundle.tar.gz "${REMOTE_HOST}:${REMOTE_DIR}/bundle.tar.gz"

echo "==> Installing dependencies, syncing SQLite DB, building, and starting on port ${FREE_PORT}..."
ssh "${SSH_OPTS[@]}" "${REMOTE_HOST}" bash -s <<EOF
set -e
cd ${REMOTE_DIR}
tar -xzf bundle.tar.gz
rm -f bundle.tar.gz

if [ ! -f .env ]; then
  cat <<ENVEOF > .env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="\$(openssl rand -hex 32 2>/dev/null || date +%s)"
ENVEOF
fi

npm install
npx prisma db push
if [ ! -f prisma/dev.db ]; then
  npm run db:seed
else
  # Seed only if User table is empty
  USER_COUNT=\$(node -e 'const { PrismaClient } = require("@prisma/client"); const p = new PrismaClient(); p.user.count().then(c => { console.log(c); return p.\$disconnect(); }).catch(() => console.log(0));')
  if [ "\${USER_COUNT}" = "0" ]; then
    npm run db:seed
  fi
fi

npm run build

echo "${FREE_PORT}" > "${REMOTE_DIR}/.port"

if command -v pm2 >/dev/null 2>&1; then
  pm2 delete school-erp 2>/dev/null || true
  PORT=${FREE_PORT} pm2 start ./node_modules/.bin/next --name "school-erp" -- start -p ${FREE_PORT}
  pm2 save
else
  if [ -f "${REMOTE_DIR}/school-erp.pid" ]; then
    kill "\$(cat ${REMOTE_DIR}/school-erp.pid)" 2>/dev/null || true
  fi
  PORT=${FREE_PORT} nohup npx next start -p ${FREE_PORT} > "${REMOTE_DIR}/server.log" 2>&1 &
  echo \$! > "${REMOTE_DIR}/school-erp.pid"
fi
EOF

echo ""
echo "==> Deployment complete!"
echo "    App directory : ${REMOTE_DIR}"
echo "    URL           : http://187.127.73.203:${FREE_PORT}"
echo "    Demo logins   : admin@oakridge.edu / teacher@oakridge.edu / student@oakridge.edu / parent@oakridge.edu (password123)"
