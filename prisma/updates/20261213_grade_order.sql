-- For existing SQLite installations that do not use prisma db push.
ALTER TABLE "SchoolConfig" ADD COLUMN "gradeOrderJson" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "ClassMovement" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'LEGACY';
