BEGIN;
CREATE TABLE IF NOT EXISTS "RevokedSession" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "expiresAt" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "RevokedSession_expiresAt_idx" ON "RevokedSession"("expiresAt");
COMMIT;
