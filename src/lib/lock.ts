/**
 * One-at-a-time lock for money writes. The app runs as a single Node process,
 * so this serialises every fee/payment/accounts change: no duplicate numbers,
 * no double-spend from double clicks, no SQLite lock timeouts.
 */
const g = globalThis as unknown as { __erpLock?: Promise<unknown> };

export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = g.__erpLock ?? Promise.resolve();
  const run = prev.then(fn, fn);
  g.__erpLock = run.catch(() => undefined);
  return run;
}
