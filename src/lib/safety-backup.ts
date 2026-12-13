import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { prisma } from "@/lib/prisma";
import { resolveBackupRoot } from "@/lib/system-paths";

export async function safetyBackup(reason: string) {
  const dir = path.join(resolveBackupRoot(), "daily");
  fs.mkdirSync(dir, { recursive: true });
  const base = "pre-" + reason + "-" + Date.now() + "-" + crypto.randomUUID();
  const temp = path.join(dir, base + ".sqlite");
  try {
    await prisma.$executeRawUnsafe("VACUUM INTO '" + temp.replace(/'/g, "''") + "'");
    const raw = fs.readFileSync(temp);
    if (!raw.subarray(0,16).equals(Buffer.from("SQLite format 3\0"))) throw new Error("Invalid safety snapshot");
    const zipped = zlib.gzipSync(raw);
    const file = path.join(dir, base + ".sqlite.gz");
    fs.writeFileSync(file, zipped, { flag: "wx" });
    if (!zlib.gunzipSync(fs.readFileSync(file)).equals(raw)) throw new Error("Safety backup verification failed");
    fs.writeFileSync(file + ".sha256", crypto.createHash("sha256").update(zipped).digest("hex"));
    return path.basename(file);
  } finally { fs.rmSync(temp, { force: true }); }
}
