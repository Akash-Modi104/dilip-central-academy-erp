#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
echo "1. Ensuring database schema & 700-student seed..."
npx prisma db push --accept-data-loss
npm run db:seed

echo "2. Building production Next.js app..."
npm run build

echo "3. Installing desktop Electron dependencies..."
cd desktop
npm install

TARGET="${1:-mac}"
if [ "$TARGET" = "win" ]; then
  echo "4. Building Windows installer (.exe + portable)..."
  npm run pack:win
else
  echo "4. Building macOS desktop bundle..."
  npm run pack:mac
fi

echo "Done! Output files are in desktop/dist/"
