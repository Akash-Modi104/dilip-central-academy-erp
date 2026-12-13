import { randomBytes } from "node:crypto";
type Permit = { userId: string; scope: string; expires: number };
const state = globalThis as unknown as { destructivePermits?: Map<string, Permit> };
const permits = state.destructivePermits ??= new Map();
export function issuePermit(userId: string, scope: string) {
  for (const [key, value] of permits) if (value.expires <= Date.now()) permits.delete(key);
  const token = randomBytes(32).toString("hex");
  permits.set(token, { userId, scope, expires: Date.now() + 120000 });
  return token;
}
export function consumePermit(token: unknown, userId: string, scope: string) {
  if (typeof token !== "string") return false;
  const permit = permits.get(token);
  if (!permit || permit.userId !== userId || permit.scope !== scope || permit.expires <= Date.now()) return false;
  permits.delete(token);
  return true;
}
