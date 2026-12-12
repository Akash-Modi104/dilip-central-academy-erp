import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// SQLite: let writers wait for each other instead of failing with "database is locked" (no WAL: backups copy the db file).
const gp = globalThis as unknown as { __erpPragmas?: boolean };
if (!gp.__erpPragmas) {
  gp.__erpPragmas = true;
  prisma.$queryRawUnsafe("PRAGMA busy_timeout=15000;").catch(() => undefined);
}
