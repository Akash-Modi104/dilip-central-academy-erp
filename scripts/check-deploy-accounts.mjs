import { execFileSync } from "node:child_process";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

const [database, seedFile] = process.argv.slice(2);
try {
  // The seed literal is public development data. Do not print or duplicate it.
  const seed = readFileSync(seedFile, "utf8");
  const seedPassword = seed.match(/const passwordHash = hashPassword\(("(?:[^"\\]|\\.)*")\)/)?.[1];
  if (!seedPassword) throw new Error("Unable to identify the bundled seed password.");
  const password = JSON.parse(seedPassword);
  const output = execFileSync("sqlite3", [
    "-batch", "-bail", "-readonly", "-json", database,
    "SELECT role, passwordHash FROM User WHERE isActive = 1 AND role NOT IN ('STUDENT', 'PARENT');",
  ], { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
  const staff = JSON.parse(output || "[]");
  let enabledAdmins = 0;
  for (const user of staff) {
    const [salt, digest] = user.passwordHash.split(":");
    if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(digest)) {
      throw new Error("An enabled staff account has an unsupported password hash.");
    }
    if (timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(digest, "hex"))) {
      throw new Error("Reset or disable all enabled staff accounts using the bundled seed password before deploying.");
    }
    if (user.role === "ADMIN") enabledAdmins += 1;
  }
  if (!enabledAdmins) throw new Error("An enabled administrator with a rotated credential is required.");
} catch (error) {
  if (error.status !== undefined || error.code || error instanceof SyntaxError) {
    console.error("Unable to verify staff account readiness in the existing SQLite database.");
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
}
