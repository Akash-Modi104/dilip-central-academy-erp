// Run only against the isolated ERP fixture. AUTH_SECRET must match that test server.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";

const base = new URL(process.env.BASE || "http://127.0.0.1:3999");
assert.equal(base.protocol, "http:");
assert.equal(base.hostname, "127.0.0.1");
assert.equal(base.username + base.password + base.pathname, "/");
assert.equal(base.search + base.hash, "");
const secret = process.env.AUTH_SECRET;
const fixturePassword = process.env.ERP_TEST_PASSWORD;
assert(secret && fixturePassword, "Set the isolated server's AUTH_SECRET and fixture login password.");

async function request(path, { cookie, body } = {}) {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const response = await fetch(new URL(path, base), {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
  });
  return {
    status: response.status,
    currentCookie: response.headers.get("set-cookie")?.split(";")[0],
    data: await response.json(),
  };
}

async function signIn(email, password = fixturePassword) {
  const result = await request("/api/auth/login", { body: { email, password, rememberMe: true } });
  assert.equal(result.status, 200);
  assert(result.currentCookie?.startsWith("erp_session="), "Login should issue the session cookie.");
  return result.currentCookie;
}

function sessionNearExpiry(cookie, { legacy = false } = {}) {
  const data = cookie.slice("erp_session=".length).split(".")[0];
  const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  payload.exp = Math.floor(Date.now() / 1000) + 60;
  if (legacy) delete payload.jti;
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return "erp_session=" + encoded + "." + signature;
}

const teacher = "teacher@school.edu.in";
const firstCookie = await signIn(teacher);
const otherDevice = await signIn(teacher);
const nearExpiry = sessionNearExpiry(firstCookie);
const renewal = await request("/api/auth/me", { cookie: nearExpiry });
assert.equal(renewal.status, 200);
assert.equal(renewal.data.renewed, true);
assert(renewal.currentCookie, "Renewal should return a cookie.");

const revoked = await request("/api/auth/logout", { cookie: renewal.currentCookie, body: {} });
assert.equal(revoked.status, 200);
for (const cookie of [firstCookie, nearExpiry, renewal.currentCookie]) {
  assert.equal((await request("/api/auth/me", { cookie })).status, 401);
}
assert.equal((await request("/api/auth/me", { cookie: otherDevice })).status, 200);
console.log("PASS ordinary logout revokes original and renewed cookies and preserves other devices");

const legacy = sessionNearExpiry(await signIn(teacher), { legacy: true });
const upgraded = await request("/api/auth/me", { cookie: legacy });
assert.equal(upgraded.status, 200);
assert.equal(upgraded.data.renewed, true);
assert(upgraded.currentCookie, "A valid legacy cookie should renew.");
assert.equal((await request("/api/auth/logout", { cookie: upgraded.currentCookie, body: {} })).status, 200);
assert.equal((await request("/api/auth/me", { cookie: legacy })).status, 401);
console.log("PASS legacy cookies remain supported and are revoked after renewal");

const thirdDevice = await signIn(teacher);
assert.equal((await request("/api/auth/logout", { cookie: otherDevice, body: { allDevices: true } })).status, 200);
assert.equal((await request("/api/auth/me", { cookie: thirdDevice })).status, 401);
console.log("PASS all-devices sign-out still revokes the other login");

const admin = await signIn("admin@school.edu.in");
const email = "session-test-" + randomUUID() + "@example.invalid";
const { status, data } = await request("/api/settings", {
  cookie: admin,
  body: { action: "create_staff_user", name: "Disposable Session Test", email, role: "ACCOUNTANT" },
});
assert.equal(status, 201);
const reset = await request("/api/auth/admin-reset", {
  cookie: admin,
  body: { userId: data.user.id, sendEmail: false },
});
assert.equal(reset.status, 200);
const link = new URL(reset.data.link);
assert.equal(link.origin, base.origin);
const token = link.searchParams.get("token");
assert(token, "The admin reset route should issue a local link.");
const passwords = Array.from({ length: 8 }, () => "Session9-" + randomUUID());
const attempts = await Promise.all(passwords.map((newPassword) => request("/api/auth/reset-password", {
  body: { token, newPassword },
})));
assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400, 400, 400, 400, 400, 400, 400]);
const winningPassword = passwords[attempts.findIndex((r) => r.status === 200)];
assert(await signIn(email, winningPassword), "Only the winning request should set the password.");
assert.equal((await request("/api/auth/reset-password?token=" + encodeURIComponent(token))).status, 400);
console.log("PASS eight parallel resets yield one successful password change and invalidate the link");
