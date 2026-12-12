#!/bin/bash
# fresh DB -> start server -> run tests -> stop
cd $HOME/work/app
export DATABASE_URL="file:$HOME/work/app/prisma/test.db"
if [ "$1" != "nobuild" ]; then
  npx prisma db push --skip-generate --force-reset >/dev/null 2>&1 && npx tsx prisma/seed.ts >/dev/null 2>&1 && cp prisma/test.db prisma/pristine.db
else
  cp prisma/pristine.db prisma/test.db
fi
(AUTH_SECRET=0123456789abcdef0123456789abcdef CRON_SECRET=cron-secret-1234567890abcd DEMO_MODE=1 COOKIE_INSECURE=1 NODE_ENV=production npx next start -H 127.0.0.1 -p 3999 > server.log 2>&1 &)
for i in $(seq 1 30); do curl -s -o /dev/null http://127.0.0.1:3999/login && break; sleep 1; done
node $HOME/work/tests/e2e.mjs
grep -iE "error" server.log | grep -v "StaleInvoice\|SyntaxError" | sort | uniq -c | head -8
pkill -f "next start"
