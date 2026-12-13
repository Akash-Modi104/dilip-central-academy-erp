import assert from "node:assert/strict";
import { issuePermit, consumePermit } from "../src/lib/destructive-confirmation";
const token = issuePermit("owner", "reset:ALL");
assert.equal(consumePermit(token, "other", "reset:ALL"), false);
assert.equal(consumePermit(token, "owner", "reset:Class V"), false);
assert.equal(consumePermit(token, "owner", "restore:ALL"), false);
assert.equal(consumePermit(token, "owner", "reset:ALL"), true);
assert.equal(consumePermit(token, "owner", "reset:ALL"), false);
const expired = issuePermit("owner", "reset:ALL");
const now = Date.now;
try {
  const future = now() + 120001;
  Date.now = () => future;
  assert.equal(consumePermit(expired, "owner", "reset:ALL"), false);
} finally { Date.now = now; }
assert.equal(consumePermit(undefined, "owner", "reset:ALL"), false);
console.log("7 confirmation scope, owner, replay and expiry checks passed");
