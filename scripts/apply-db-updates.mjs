#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const dbFile = process.argv[2] || (process.env.DATABASE_URL || "").replace(/^file:/, "");
if (!dbFile || !fs.existsSync(dbFile)) {
  console.error(`apply-db-updates: database file not found: ${dbFile || "(empty)"}`);
  process.exit(1);
}

function sql(query) {
  return execFileSync("sqlite3", ["-batch", "-bail", dbFile, ".timeout 15000", query], {
    encoding: "utf8",
  });
}

function getColumns(table) {
  const out = execFileSync(
    "sqlite3",
    ["-batch", "-json", dbFile, ".timeout 15000", `PRAGMA table_info("${table}");`],
    { encoding: "utf8" }
  ).trim();
  if (!out) return new Set();
  return new Set(JSON.parse(out).map((r) => r.name));
}

function ensureColumn(table, column, definitionSql) {
  const cols = getColumns(table);
  if (cols.size === 0 || cols.has(column)) return false;
  sql(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${definitionSql};`);
  console.log(`Added column ${table}.${column}`);
  return true;
}

const statements = [
  `CREATE TABLE IF NOT EXISTS "RevokedSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "expiresAt" DATETIME NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS "RevokedSession_expiresAt_idx" ON "RevokedSession"("expiresAt");`,
  `CREATE TABLE IF NOT EXISTS "CautionDeposit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptNo" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "reference" TEXT,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'HELD',
    "deductionAmount" REAL NOT NULL DEFAULT 0,
    "deductionReason" TEXT,
    "refundAmount" REAL NOT NULL DEFAULT 0,
    "refundMethod" TEXT,
    "refundRef" TEXT,
    "settledAt" DATETIME,
    "settledBy" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CautionDeposit_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "StudentProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "CautionDeposit_receiptNo_key" ON "CautionDeposit"("receiptNo");`,
  `CREATE INDEX IF NOT EXISTS "CautionDeposit_studentId_status_idx" ON "CautionDeposit"("studentId", "status");`,
  `CREATE TABLE IF NOT EXISTS "FeeCatalogItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'UNIFORM',
    "unitPrice" REAL NOT NULL,
    "gstRate" REAL NOT NULL DEFAULT 0,
    "stockQty" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "FeeCatalogItem_sku_key" ON "FeeCatalogItem"("sku");`,
  `CREATE TABLE IF NOT EXISTS "RegisterScanBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchNo" TEXT NOT NULL,
    "registerType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sourceImageDataUrl" TEXT NOT NULL DEFAULT '',
    "extractedText" TEXT NOT NULL DEFAULT '',
    "parsedCount" INTEGER NOT NULL DEFAULT 0,
    "importedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'IMPORTED',
    "notes" TEXT,
    "importedById" TEXT NOT NULL,
    "importedByName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "RegisterScanBatch_batchNo_key" ON "RegisterScanBatch"("batchNo");`,
];

for (const stmt of statements) sql(stmt);

const alterations = [
  ["SchoolConfig", "lateFineMode", `TEXT NOT NULL DEFAULT 'FLAT'`],
  [
    "SchoolConfig",
    "lateFineSlabsJson",
    `TEXT NOT NULL DEFAULT '[{"fromDay":1,"toDay":15,"type":"FIXED","amount":50},{"fromDay":16,"toDay":30,"type":"FIXED","amount":150},{"fromDay":31,"toDay":365,"type":"FIXED","amount":300}]'`,
  ],
  ["StudentProfile", "familyGroupId", `TEXT`],
  ["StudentProfile", "studentType", `TEXT NOT NULL DEFAULT 'EXISTING'`],
  ["FeeStructure", "applicableTo", `TEXT NOT NULL DEFAULT 'ALL'`],
  ["FeeStructure", "gstRate", `REAL NOT NULL DEFAULT 0`],
  ["Invoice", "payerType", `TEXT NOT NULL DEFAULT 'PARENT'`],
  ["Invoice", "sponsorName", `TEXT`],
  ["InvoiceItem", "gstRate", `REAL NOT NULL DEFAULT 0`],
  ["InvoiceItem", "gstAmount", `REAL NOT NULL DEFAULT 0`],
  ["InvoiceItem", "catalogItemId", `TEXT`],
  ["Payment", "pdcDate", `TEXT`],
  ["Payment", "bankName", `TEXT`],
  ["Payment", "familyBatchNo", `TEXT`],
  ["AuditLog", "operation", `TEXT NOT NULL DEFAULT 'OTHER'`],
  ["AuditLog", "beforeData", `TEXT`],
  ["AuditLog", "afterData", `TEXT`],
  ["AuditLog", "changesSummary", `TEXT`],
  ["AuditLog", "ipAddress", `TEXT`],
  ["AuditLog", "userAgent", `TEXT`],
  ["AuditLog", "systemName", `TEXT`],
  ["AuditLog", "riskLevel", `TEXT NOT NULL DEFAULT 'NORMAL'`],
  ["AuditLog", "path", `TEXT`],
];

for (const [table, col, def] of alterations) {
  ensureColumn(table, col, def);
}

sql(`CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");`);
sql(`CREATE INDEX IF NOT EXISTS "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");`);
sql(`CREATE INDEX IF NOT EXISTS "AuditLog_riskLevel_createdAt_idx" ON "AuditLog"("riskLevel", "createdAt");`);
sql(`CREATE INDEX IF NOT EXISTS "AuditLog_entity_createdAt_idx" ON "AuditLog"("entity", "createdAt");`);
sql(`CREATE INDEX IF NOT EXISTS "AuditLog_operation_createdAt_idx" ON "AuditLog"("operation", "createdAt");`);
sql(`CREATE TABLE IF NOT EXISTS "FraudAlertReview" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "alertKey" TEXT NOT NULL UNIQUE,
  "ruleCode" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'INVESTIGATING',
  "notes" TEXT,
  "reviewedById" TEXT NOT NULL,
  "reviewedBy" TEXT NOT NULL,
  "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);`);
sql(`CREATE INDEX IF NOT EXISTS "FraudAlertReview_status_severity_idx" ON "FraudAlertReview"("status", "severity");`);
console.log("Database schema updates verified.");
