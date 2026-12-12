import fs from "node:fs";
import path from "node:path";

/** Resolve active SQLite database file path from DATABASE_URL cleanly. */
export function resolveDbFilePath(): string {
  const raw = process.env.DATABASE_URL || "file:./prisma/dev.db";
  let cleaned = raw.startsWith("file:") ? raw.slice(5) : raw;
  cleaned = cleaned.split("?")[0];
  if (path.isAbsolute(cleaned)) return cleaned;
  const direct = path.resolve(process.cwd(), cleaned);
  if (fs.existsSync(direct)) return direct;
  return path.resolve(process.cwd(), "prisma", cleaned);
}

/** Resolve writable server backup root directory with fallback for dev/test environments. */
export function resolveBackupRoot(): string {
  const preferred = process.env.BACKUP_DIR || "/var/backups/school-erp";
  try {
    fs.mkdirSync(path.join(preferred, "daily"), { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const localFallback = path.join(process.cwd(), "backups");
    fs.mkdirSync(path.join(localFallback, "daily"), { recursive: true });
    return localFallback;
  }
}

/** Resolve writable vault directory for uploaded Indian/Jharkhand compliance documents. */
export function resolveDocumentsRoot(): string {
  const preferred = process.env.DOCUMENTS_DIR || path.join(resolveBackupRoot(), "documents");
  fs.mkdirSync(preferred, { recursive: true });
  return preferred;
}
