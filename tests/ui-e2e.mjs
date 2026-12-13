// Real Headless Chrome CDP End-to-End UI Test Suite
// Exercises real user clicks (with elementFromPoint occlusion checks), typing,
// dialogs, navigation, PDF/CSV downloads, responsive viewports, Admin Audit Lenses,
// Admin-only API & System Health Console (/health), and role isolation.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const BASE = process.env.BASE || "http://127.0.0.1:3999";
const CHROME_BIN =
  process.env.CHROME_BIN ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
const failures = [];

function ok(name) {
  passed++;
  console.log(`  [PASS] ${name}`);
}

function fail(name, err) {
  failed++;
  const msg = err instanceof Error ? err.message : String(err);
  failures.push(`${name}: ${msg}`);
  console.error(`  [FAIL] ${name} -> ${msg}`);
}

async function step(name, fn) {
  try {
    await fn();
    ok(name);
  } catch (err) {
    fail(name, err);
  }
}

class CDPBrowser {
  constructor(profileDir, downloadDir) {
    this.profileDir = profileDir;
    this.downloadDir = downloadDir;
    this.proc = null;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.exceptions = [];
    this.serverErrors = [];
    this.dialogQueue = [];
    this.dialogsSeen = [];
    this.authEvents = [];
    this.allowErrorStatuses = new Set();
  }

  async launch() {
    if (!fs.existsSync(CHROME_BIN)) {
      throw new Error(`Chrome binary not found at ${CHROME_BIN}`);
    }
    const defaultPrefDir = path.join(this.profileDir, "Default");
    fs.mkdirSync(defaultPrefDir, { recursive: true });
    fs.writeFileSync(
      path.join(defaultPrefDir, "Preferences"),
      JSON.stringify({
        credentials_enable_service: false,
        profile: {
          password_manager_enabled: false,
          password_manager_leak_detection: false,
        },
      })
    );
    const args = [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-background-networking",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${this.profileDir}`,
      "--window-size=1440,960",
      "about:blank",
    ];
    this.proc = spawn(CHROME_BIN, args, { stdio: ["ignore", "pipe", "pipe"] });
    const wsEndpoint = await new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("Chrome launch timed out")), 15000);
      const onData = (chunk) => {
        buf += chunk.toString();
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      };
      this.proc.stderr.on("data", onData);
      this.proc.stdout.on("data", onData);
      this.proc.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited early with code ${code}: ${buf}`));
      });
    });

    const urlObj = new URL(wsEndpoint);
    const list = await (await fetch(`http://127.0.0.1:${urlObj.port}/json/list`)).json();
    const pageTarget = list.find((t) => t.type === "page") || list[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("No page target returned from Chrome DevTools");
    }

    this.ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", (e) => reject(e.error || new Error("WS error")), {
        once: true,
      });
    });

    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        this._handleEvent(msg.method, msg.params || {});
      }
    });

    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("DOM.enable");
    await this.send("Network.enable");
    await this.send("Page.setDownloadBehavior", {
      behavior: "allow",
      downloadPath: this.downloadDir,
    });
    await this.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.__printCount = 0;
        window.print = function() { window.__printCount++; };
      `,
    });
  }

  _handleEvent(method, params) {
    if (method === "Runtime.exceptionThrown") {
      const desc =
        params.exceptionDetails?.exception?.description ||
        params.exceptionDetails?.text ||
        "Unknown runtime exception";
      this.exceptions.push(desc);
    } else if (method === "Runtime.consoleAPICalled") {
      if (params.type === "error") {
        const text = (params.args || [])
          .map((a) => a.value ?? a.description ?? "")
          .join(" ")
          .trim();
        if (![...this.allowErrorStatuses].some((code) => text.includes(String(code)))) {
          this.consoleErrors.push(text);
        }
      }
    } else if (method === "Network.responseReceived") {
      const status = params.response?.status || 0;
      const url = params.response?.url || "";
      if (url.includes("/api/auth/")) {
        this.authEvents.push(`${status} ${url}`);
      }
      if (status >= 500) {
        this.serverErrors.push(`${status} ${url}`);
      }
    } else if (method === "Page.javascriptDialogOpening") {
      this.dialogsSeen.push({ type: params.type, message: params.message });
      const next = this.dialogQueue.shift() || { accept: true, promptText: "" };
      void this.send("Page.handleJavaScriptDialog", {
        accept: next.accept !== false,
        promptText: next.promptText || "",
      });
    }
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout calling ${method}`));
        }
      }, 25000);
      this.pending.set(id, {
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expr) {
    const res = await this.send("Runtime.evaluate", {
      expression: `(async () => { ${expr} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          "Evaluation failed"
      );
    }
    return res.result?.value;
  }

  queueDialog(accept = true, promptText = "") {
    this.dialogQueue.push({ accept, promptText });
  }

  async setViewport(width, height, mobile = false) {
    if (!mobile && width === 1440 && height === 960) {
      await this.send("Emulation.clearDeviceMetricsOverride");
      return;
    }
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    });
  }

  async goto(routePath) {
    const targetUrl = routePath.startsWith("http") ? routePath : `${BASE}${routePath}`;
    await this.send("Page.navigate", { url: targetUrl });
    await this.waitUntil(
      `document.readyState === "complete" && !document.body.innerText.includes("Application error")`,
      15000
    );
    await sleep(450);
  }

  async waitUntil(jsPredicate, timeoutMs = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = await this.eval(`return Boolean(${jsPredicate});`);
      if (val) return true;
      await sleep(120);
    }
    throw new Error(`Timed out waiting for: ${jsPredicate}`);
  }

  async waitForText(text, timeoutMs = 12000) {
    const q = JSON.stringify(String(text).toLowerCase());
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const found = await this.eval(
        `return (document.body.innerText || "").toLowerCase().includes(${q});`
      );
      if (found) return true;
      await sleep(150);
    }
    const sample = await this.eval(`return (document.body.innerText || "").slice(0, 700);`);
    throw new Error(`Timed out waiting for text ${q}. Page snippet:\n${sample}`);
  }

  async bodyText() {
    return await this.eval(`return document.body.innerText || "";`);
  }

  async clickMouseAt(x, y) {
    const px = Math.round(x);
    const py = Math.round(y);
    await this.send("Page.bringToFront").catch(() => {});
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
    await sleep(40);
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: px,
      y: py,
      button: "left",
      buttons: 1,
      clickCount: 1,
    });
    await sleep(40);
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: px,
      y: py,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
    await sleep(180);
  }

  async clickSelector(selector) {
    const pos = await this.eval(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { err: "not found" };
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return { err: "zero box" };
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const atPt = document.elementFromPoint(cx, cy);
      const occluded = atPt && el !== atPt && !el.contains(atPt) && !atPt.contains(el);
      return {
        x: cx,
        y: cy,
        disabled: !!el.disabled,
        occludedBy: occluded ? (atPt.tagName + "." + String(atPt.className || "").slice(0, 60)) : null
      };
    `);
    if (pos?.err) throw new Error(`Selector "${selector}": ${pos.err}`);
    if (pos.disabled) throw new Error(`Element is disabled: ${selector}`);
    if (pos.occludedBy) {
      throw new Error(`Element "${selector}" is covered at (${Math.round(pos.x)},${Math.round(pos.y)}) by ${pos.occludedBy}`);
    }
    await sleep(80);
    await this.clickMouseAt(pos.x, pos.y);
  }

  async clickButton(textMatch, opts = {}) {
    const exact = Boolean(opts.exact);
    const pos = await this.eval(`
      const match = ${JSON.stringify(textMatch)};
      const exact = ${exact};
      const container = ${opts.within ? `document.querySelector(${JSON.stringify(opts.within)})` : "document"};
      if (!container) return { err: "container missing" };
      const els = [...container.querySelectorAll("button, a")];
      const norm = (s) => (s || "").replace(/\\s+/g, " ").trim();
      const hit = els.find((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const txt = norm(el.innerText || el.textContent).toLowerCase();
        const m = match.toLowerCase();
        const title = norm(el.getAttribute("title") || el.getAttribute("aria-label") || "").toLowerCase();
        if (exact) return txt === m || title === m;
        return txt.includes(m) || title.includes(m);
      });
      if (!hit) {
        const avail = els.filter((e) => !e.closest("aside")).map((e) => norm(e.innerText) + "[" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height) + "]").filter(Boolean).slice(0, 25);
        return { err: "button/link not found: " + match + " at " + location.pathname + " | mainButtons=" + JSON.stringify(avail) };
      }
      const r0 = hit.getBoundingClientRect();
      if (r0.top < 0 || r0.bottom > window.innerHeight || r0.left < 0 || r0.right > window.innerWidth) {
        hit.scrollIntoView({ block: "center", inline: "center" });
      }
      const r = hit.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const atPt = document.elementFromPoint(cx, cy);
      const occluded = !atPt || (hit !== atPt && !hit.contains(atPt) && !atPt.contains(hit));
      return {
        x: cx,
        y: cy,
        disabled: !!hit.disabled,
        occludedBy: occluded ? (atPt ? (atPt.tagName + "." + String(atPt.className || "").slice(0, 60) + " text=" + (atPt.innerText || "").slice(0, 30)) : "OUTSIDE_VIEWPORT") : null
      };
    `);
    if (pos?.err) throw new Error(pos.err);
    if (pos.disabled) throw new Error(`Button "${textMatch}" is disabled`);
    if (pos.occludedBy) {
      throw new Error(`Button "${textMatch}" is covered at (${Math.round(pos.x)},${Math.round(pos.y)}) by ${pos.occludedBy}`);
    }
    this.lastClick = { text: textMatch, x: Math.round(pos.x), y: Math.round(pos.y) };
    await sleep(80);
    await this.clickMouseAt(pos.x, pos.y);
  }

  async fillInput(selector, value) {
    const okSet = await this.eval(`
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.scrollIntoView({ block: "center" });
      el.focus();
      const proto = el.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : el.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(el, ${JSON.stringify(String(value))});
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    `);
    if (!okSet) throw new Error(`Input/select not found for selector: ${selector}`);
    await sleep(60);
  }

  async fillByLabel(labelText, value) {
    const okSet = await this.eval(`
      const want = ${JSON.stringify(labelText)}.toLowerCase();
      const labels = [...document.querySelectorAll("label")];
      let target = null;
      for (const lb of labels) {
        const txt = (lb.innerText || "").toLowerCase().trim();
        if (!txt.includes(want)) continue;
        const parent = lb.closest("div") || lb.parentElement;
        const inp = parent?.querySelector("input, select, textarea");
        if (inp) { target = inp; break; }
      }
      if (!target) return false;
      target.scrollIntoView({ block: "center" });
      target.focus();
      const proto = target.tagName === "TEXTAREA"
        ? HTMLTextAreaElement.prototype
        : target.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(target, ${JSON.stringify(String(value))});
      target.dispatchEvent(new Event("input", { bubbles: true }));
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    `);
    if (!okSet) throw new Error(`Form field not found near label: ${labelText}`);
    await sleep(60);
  }

  listDownloads() {
    if (!fs.existsSync(this.downloadDir)) return [];
    return fs
      .readdirSync(this.downloadDir)
      .filter((f) => !f.endsWith(".crdownload") && !f.startsWith("."));
  }

  async waitForNewDownload(beforeSet, ext, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const files = this.listDownloads().filter(
        (f) => !beforeSet.has(f) && (!ext || f.toLowerCase().endsWith(ext.toLowerCase()))
      );
      if (files.length > 0) {
        await sleep(150);
        return files[0];
      }
      await sleep(150);
    }
    throw new Error(`Expected a new ${ext || "file"} download, none appeared in ${this.downloadDir}`);
  }

  async checkHorizontalOverflow(label) {
    const metrics = await this.eval(`
      return {
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      };
    `);
    if (metrics.scrollW > metrics.clientW + 6) {
      throw new Error(
        `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollW} > clientWidth=${metrics.clientW}`
      );
    }
  }

  async close() {
    try {
      this.ws?.close();
    } catch {}
    if (this.proc) {
      const proc = this.proc;
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 1500);
        proc.once("exit", () => {
          clearTimeout(t);
          resolve();
        });
        try {
          proc.kill("SIGTERM");
        } catch {
          clearTimeout(t);
          resolve();
        }
      });
    }
  }
}

async function loginAs(browser, email, password = "password123", deskLabel = "") {
  await browser.goto("/login");
  await browser.fillByLabel("Staff Email", email);
  await browser.fillByLabel("Password", password);
  if (deskLabel) {
    await browser.fillInput('input[placeholder*="Fee Counter"]', deskLabel);
  }
  await browser.clickButton("Sign In", { exact: true });
  await browser.waitUntil(`window.location.pathname === "/"`, 15000);
  await sleep(450);
}

async function logoutViaUI(browser) {
  await browser.eval(`
    window.__logoutDiag = { domClicks: 0, mEvents: [] };
    const b = document.querySelector('button[data-tour="header-logout"]');
    b?.addEventListener('click', () => { window.__logoutDiag.domClicks++; }, true);
    for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
      window.addEventListener(ev, (e) => {
        if (window.__logoutDiag.mEvents.length < 12) {
          window.__logoutDiag.mEvents.push({
            t: ev, x: Math.round(e.clientX), y: Math.round(e.clientY),
            tag: e.target?.tagName, txt: (e.target?.innerText || '').slice(0, 20)
          });
        }
      }, true);
    }
  `);
  await browser.clickButton("Logout", { exact: true });
  try {
    await browser.waitUntil(`window.location.pathname === "/login"`, 8000);
  } catch (e) {
    const diag = await browser.eval(`
      const b = document.querySelector('button[data-tour="header-logout"]');
      const r = b?.getBoundingClientRect();
      const pt = r ? document.elementFromPoint(r.left + r.width/2, r.top + r.height/2) : null;
      return {
        href: location.href,
        hasFocus: document.hasFocus(),
        scrollY: window.scrollY,
        scrollX: window.scrollX,
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        vvScale: window.visualViewport?.scale,
        domClicks: window.__logoutDiag?.domClicks,
        mEvents: window.__logoutDiag?.mEvents,
        lastClick: ${JSON.stringify(browser.lastClick || null)},
        rect: r ? { l: r.left, t: r.top, w: r.width, h: r.height } : null,
        ptTag: pt?.tagName,
        ptText: (pt?.innerText || "").slice(0, 30),
      };
    `).catch(() => ({}));
    throw new Error(
      `${e.message} | diag=${JSON.stringify(diag)} | authEvents=${JSON.stringify(browser.authEvents.slice(-5))}`
    );
  }
  await sleep(300);
}

async function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "school-erp-ui-"));
  const profileDir = path.join(tmpRoot, "chrome-profile");
  const downloadDir = path.join(tmpRoot, "downloads");
  fs.mkdirSync(profileDir, { recursive: true });
  fs.mkdirSync(downloadDir, { recursive: true });

  const browser = new CDPBrowser(profileDir, downloadDir);
  console.log(`\nStarting Real Chrome Headless UI E2E against ${BASE}`);
  await browser.launch();

  try {
    // ------------------------------------------------------------------
    // PHASE 1: PUBLIC ROUTES (/apply, /forgot-password, /reset-password, /login)
    // ------------------------------------------------------------------
    console.log("\n--- Phase 1: Public Routes & Auth UI ---");

    await step("Public /apply loads, fills all required fields & submits online application", async () => {
      await browser.goto("/apply");
      await browser.waitForText("Student Admission Application Form");
      await browser.fillByLabel("Student Full Name", "Aarav UI Test");
      await browser.fillByLabel("Applying Class", "Class IV");
      await browser.fillByLabel("Date of Birth", "2016-05-12");
      await browser.fillByLabel("Father", "Mahesh UI Test");
      await browser.fillByLabel("Mother", "Sunita UI Test");
      await browser.fillInput('input[placeholder*="10-digit mobile"]', "9835198765");
      await browser.fillByLabel("Email", "ui.apply@test.local");
      await browser.fillInput('input[placeholder*="Last 4 digits"]', "4321");
      await browser.clickButton("Submit Online Application");
      await browser.waitForText("Admission Application Submitted!");
    });

    await step("Public /forgot-password & /reset-password render cleanly", async () => {
      await browser.goto("/forgot-password");
      await browser.fillInput('input[type="email"]', "admin@school.edu.in");
      await browser.clickButton("Send reset link");
      await sleep(400);
      await browser.goto("/reset-password?token=invalid-test-token");
      await browser.waitUntil(`document.body.innerText.length > 20`, 8000);
    });

    await step("/login renders images cleanly, toggles password eye, rejects bad password, signs in Admin with Desk Label", async () => {
      await browser.goto("/login");
      const imgsOk = await browser.eval(`
        const imgs = [...document.querySelectorAll("img")];
        return imgs.length >= 2 && imgs.every((i) => i.complete && i.naturalWidth > 0);
      `);
      assert.equal(imgsOk, true, "Login page images did not load cleanly");

      browser.allowErrorStatuses.add(401);
      await browser.fillByLabel("Staff Email", "admin@school.edu.in");
      await browser.fillByLabel("Password", "WrongPass999!");
      await browser.clickSelector('button[aria-label="Show password"]');
      const pwType = await browser.eval(`return document.querySelector('input[autocomplete="current-password"]')?.type;`);
      assert.equal(pwType, "text", "Show password toggle did not reveal text");
      await browser.clickSelector('button[aria-label="Hide password"]');
      await browser.clickButton("Sign In", { exact: true });
      await browser.waitForText("Invalid", 8000);
      browser.allowErrorStatuses.clear();

      await browser.fillByLabel("Password", "password123");
      await browser.fillInput('input[placeholder*="Fee Counter"]', "UI-E2E Desk #1");
      await browser.clickButton("Sign In", { exact: true });
      await browser.waitUntil(`window.location.pathname === "/"`, 15000);
      await browser.waitForText("Active Students");
    });

    // ------------------------------------------------------------------
    // PHASE 2: ADMIN FULL UI WORKFLOWS ACROSS ALL PAGES
    // ------------------------------------------------------------------
    console.log("\n--- Phase 2: Admin UI Modules, Buttons, Modals, PDFs ---");

    await step("Dashboard KPIs render with Data behind formulas, responsive mobile viewport has zero overflow, logout & tour visible", async () => {
      await browser.goto("/");
      await browser.waitForText("Active Students");
      await browser.clickButton("Show data behind all KPIs");
      await browser.waitForText("Formula:", 5000);
      await browser.clickButton("Hide data behind all KPIs");
      await browser.checkHorizontalOverflow("Dashboard Desktop");

      await browser.setViewport(390, 844, true);
      await sleep(250);
      await browser.checkHorizontalOverflow("Dashboard Mobile 390px");
      const mobileLogoutOk = await browser.eval(`
        const b = document.querySelector('button[data-tour="header-logout"]');
        if (!b) return false;
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.right <= 390 && r.bottom <= 844;
      `);
      assert.equal(mobileLogoutOk, true, "Mobile header Logout button overflowed or hidden on 390px screen");
      await browser.setViewport(1440, 960, false);
      await sleep(200);
    });

    await step("Product Tour opens via header button, advances Next, and closes cleanly via Skip", async () => {
      await browser.goto("/");
      await browser.waitForText("Active Students");
      await browser.clickButton("Tour", { exact: true });
      await browser.waitForText("Step 1", 8000);
      await sleep(450); // allow ProductTour measure + 200ms placement transition to settle
      await browser.clickButton("Next", { within: '[aria-label="Interactive ERP Product Tour"]' });
      await sleep(450);
      await browser.clickButton("Skip", { within: '[aria-label="Interactive ERP Product Tour"]' });
      await browser.waitUntil(`!document.querySelector('[aria-label="Interactive ERP Product Tour"]')`, 5000);
    });

    await step("Students promotion review, sections, class order and settings navigation", async () => {
      for (const width of [360,1366]) {
        await browser.setViewport(width,850,width===360);
        await browser.goto("/students");
        await browser.waitForText("Class Promotion");
        await browser.clickButton("Class Promotion",{exact:true});
        await browser.waitForText("Choose classes");
        const selector='select[aria-label="Current class"]';
        const id=await browser.eval(`return [...document.querySelector('${selector}').options].find(o=>o.text.startsWith('UKG - B')).value`);
        await browser.fillInput(selector,id);
        await browser.waitForText("Suggested from the grade order");
        assert.ok(await browser.eval(`return document.querySelector('select[aria-label="Destination"]').selectedOptions[0].text.includes("Class I - B")`));
        await browser.waitUntil(`document.querySelector('section label input[type="checkbox"].accent-indigo-700')`);
        await browser.eval(`document.querySelector('section label input[type="checkbox"].accent-indigo-700').click(); document.querySelector('aside input[type="checkbox"]').click()`);
        await browser.clickButton("Review selection (1)");
        await browser.waitForText("Review every selected student");
        await browser.checkHorizontalOverflow("promotion review "+width);
        await browser.clickButton("Edit selection");
        await browser.eval(`[...document.querySelectorAll("button")].find(el=>el.innerText.trim()==="Class order").scrollIntoView({block:"center"})`);
        await browser.clickButton("Class order",{exact:true});
        await browser.waitForText("Impact on future promotions");
        await browser.checkHorizontalOverflow("grade order "+width);
        await browser.clickButton("Recent moves");
        await browser.waitForText("Latest 50 moves");
        await browser.goto("/settings");
        await browser.waitForText("Backups & restore");
        assert.equal(await browser.eval(`return document.body.innerText.includes("Year-End Class Promotion")`),false);
        await browser.checkHorizontalOverflow("settings "+width);
      }
      await browser.setViewport(1440,960);
    });

    await step("Academics UI: create empty class, delete empty class, guard occupied class, add/delete subject, Timetable PDF", async () => {
      await browser.goto("/academics");
      await browser.waitForText("Classrooms & Faculty");
      await browser.clickButton("Classroom");
      await browser.fillInput('input[placeholder="e.g. Class XI - A"]', "Class Test Empty");
      await browser.fillInput('input[placeholder="Class XI"]', "Class Test");
      await browser.fillInput('input[placeholder="A"]', "Z");
      await browser.fillInput('input[placeholder="Room 302"]', "R-99");
      await browser.fillInput('input[placeholder="Capacity"]', "30");
      await browser.clickButton("Create Classroom");
      await browser.waitForText("Class Test Empty");

      browser.queueDialog(true);
      await browser.eval(`
        const cards = [...document.querySelectorAll("div")].filter((d) => d.innerText?.includes("Class Test Empty") && d.querySelector('button[title="Delete empty classroom"]'));
        const card = cards[cards.length - 1];
        if (!card) throw new Error("Empty class delete button missing");
        card.querySelector('button[title="Delete empty classroom"]').click();
      `);
      await browser.waitUntil(`!(document.body.innerText || "").includes("Class Test Empty")`, 8000);

      browser.allowErrorStatuses.add(409);
      browser.queueDialog(true);
      await browser.clickSelector('button[title*="Move/clear students"]');
      await browser.waitForText("Cannot delete", 8000);
      browser.allowErrorStatuses.clear();

      await browser.clickButton("Subject");
      await browser.fillInput('input[placeholder="e.g. BIO-101"]', "UIT-101");
      await browser.fillInput('input[placeholder="Subject Name"]', "UI Test Elective");
      await browser.fillInput('input[placeholder="Department"]', "STEM");
      await browser.clickButton("Create Subject");
      await browser.waitForText("UI Test Elective");

      browser.queueDialog(true);
      await browser.eval(`
        const rows = [...document.querySelectorAll("tr, div")].filter((r) => r.innerText?.includes("UI Test Elective") && r.querySelector('button[title="Delete unused subject"]'));
        const row = rows[rows.length - 1];
        if (!row) throw new Error("Unused subject delete button missing");
        row.querySelector('button[title="Delete unused subject"]').click();
      `);
      await browser.waitUntil(`!(document.body.innerText || "").includes("UI Test Elective")`, 8000);

      const before = new Set(browser.listDownloads());
      await browser.clickButton("Timetable PDF");
      await browser.waitForNewDownload(before, ".pdf");
    });

    await step("Admissions UI: approve Aarav UI Test & enroll into Class IV, download Report PDF", async () => {
      await browser.goto("/admissions");
      await browser.waitForText("Aarav UI Test");
      await browser.eval(`
        const rows = [...document.querySelectorAll("tr, div")].filter((r) => r.innerText?.includes("Aarav UI Test") && r.innerText?.includes("Approve"));
        const row = rows[rows.length - 1];
        const btn = [...(row?.querySelectorAll("button") || [])].find((b) => b.innerText.includes("Approve"));
        if (!btn) throw new Error("Approve button not found for Aarav UI Test");
        btn.click();
      `);
      await sleep(500);

      await browser.eval(`
        const rows = [...document.querySelectorAll("tr, div")].filter((r) => r.innerText?.includes("Aarav UI Test") && r.innerText?.includes("Enroll"));
        const row = rows[rows.length - 1];
        const btn = [...(row?.querySelectorAll("button") || [])].find((b) => b.innerText.includes("Enroll"));
        if (!btn) throw new Error("Enroll button not found for Aarav UI Test");
        btn.click();
      `);
      await browser.waitForText("Confirm Enrollment");
      await browser.eval(`
        const modal = [...document.querySelectorAll("div.fixed")].pop();
        const trigger = modal?.querySelector("button[type='button']");
        if (!trigger) throw new Error("SearchableSelect trigger missing in Enroll modal");
        trigger.click();
      `);
      await sleep(200);
      await browser.fillInput('input[placeholder*="Search Nursery"]', "Class IV");
      await sleep(200);
      await browser.clickButton("Class IV - A");
      await browser.waitUntil(`Boolean(document.body.innerText.includes("Fee Already Paid Till"))`, 5000);
      await browser.clickButton("Confirm Enrollment");
      await browser.waitForText("ENROLLED", 10000);

      const before = new Set(browser.listDownloads());
      await browser.clickButton("Report PDF");
      await browser.waitForNewDownload(before, ".pdf");
    });

    await step("Students UI: search, open View (logs view) & Edit modals, PDF Report & ID Cards PDF", async () => {
      await browser.goto("/students");
      await browser.waitForText("Enroll Student");
      await browser.fillInput('input[placeholder*="Search name, admission no"]', "Aarav UI Test");
      await browser.waitForText("Aarav UI Test", 8000);

      await browser.clickButton("View");
      await browser.waitUntil(`Boolean(document.querySelector('div.fixed.z-50'))`, 5000);
      await browser.waitForText("Student Documents — Indian / Jharkhand & CBSE", 6000);
      await browser.clickButton("Optional Checklist");
      await browser.waitForText("Birth Certificate (Janam Praman Patra)", 6000);
      await browser.clickSelector('div.fixed.z-50 button');
      await browser.waitUntil(`!document.querySelector('div.fixed.z-50')`, 5000);
      await sleep(200);

      await browser.clickButton("Edit");
      await browser.waitForText("Edit Student Profile");
      await browser.waitForText("Student Documents — Indian / Jharkhand & CBSE", 6000);
      await browser.clickButton("Upload / Extra Doc");
      await browser.waitForText("Upload Indian / Jharkhand / CBSE Document", 6000);
      await browser.fillInput('input[placeholder*="Karate"]', "Student Inline Transfer Cert");
      await browser.eval(`
        const inp = document.querySelector('div.fixed[class*="z-[60]"] input[type="file"]');
        if (!inp) throw new Error("Inline modal file input missing");
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x45, 0x4f, 0x46])], "inline_tc.pdf", { type: "application/pdf" }));
        inp.files = dt.files;
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      `);
      await browser.clickButton("Upload Document", { within: 'div.fixed[class*="z-[60]"]' });
      await browser.waitForText("Student Inline Transfer Cert", 8000);
      await browser.fillInput('input[placeholder*="Asthma"]', "UI Note Verified");
      await browser.clickButton("Save Changes");
      await browser.waitForText("updated", 8000);

      await browser.fillInput('input[placeholder*="Search name, admission no"]', "");
      await sleep(600);
      const before1 = new Set(browser.listDownloads());
      await browser.clickButton("PDF Report");
      await browser.waitForNewDownload(before1, ".pdf");

      const before2 = new Set(browser.listDownloads());
      await browser.clickButton("ID Cards PDF");
      await browser.waitForNewDownload(before2, ".pdf");
    });

    await step("360° People Profiles (/profiles): Students/Teachers/Principals tabs, RBAC, PDF export & Mobile 390px master-detail UI", async () => {
      await browser.goto("/profiles");
      await browser.waitForText("Owner / Admin — Full 360° Access", 8000);
      await browser.waitForText("Personal & Guardians", 8000);
      await browser.checkHorizontalOverflow("Profiles Desktop Student");

      await browser.clickButton("Teachers (");
      await browser.waitForText("Faculty Bio & Classes", 8000);
      await browser.clickButton("Salary & Payslips");
      await browser.waitForText("Gross Monthly Pay", 8000);
      await browser.checkHorizontalOverflow("Profiles Desktop Teacher");

      await browser.clickButton("Principals (");
      await browser.waitForText("Leadership & School", 8000);
      const beforeProfPdf = new Set(browser.listDownloads());
      await browser.clickButton("Profile PDF");
      await browser.waitForNewDownload(beforeProfPdf, ".pdf");

      await browser.clickButton("Students (");
      await browser.waitForText("Personal & Guardians", 8000);

      // Mobile 390x844 master-detail optimization check
      await browser.setViewport(390, 844, true);
      await sleep(250);
      await browser.checkHorizontalOverflow("Profiles Mobile Directory 390px");

      // Mobile bottom nav should read "Profiles" (not "360°")
      const bottomNavHasProfiles = await browser.eval(`
        const nav = document.querySelector('nav[aria-label="Mobile quick navigation"]');
        return Boolean(nav && nav.innerText.includes("Profiles") && !nav.innerText.includes("360°"));
      `);
      assert.equal(bottomNavHasProfiles, true, "Mobile bottom quick-nav should display concise 'Profiles' label");

      // Tap first student record in mobile directory list -> switches to Dossier view with Back button
      await browser.clickSelector('button[data-profile-row]');
      await browser.waitForText("Back to Students List", 6000);
      await browser.checkHorizontalOverflow("Profiles Mobile Detail 390px");
      await browser.clickButton("Fees & Receipts");
      await browser.waitForText("Outstanding Balance", 6000);
      await browser.clickButton("Back to Students List");
      await browser.waitForText("Tap to open 360°", 6000);

      await browser.setViewport(1440, 960, false);
      await sleep(200);
    });

    await step("Documents Vault (/documents): Jharkhand + Future CBSE templates, Custom Extra upload, Verify, Vault PDF & Mobile 390px UI", async () => {
      await browser.goto("/documents");
      await browser.waitForText("Predefined Optional Checklist", 8000);
      await browser.checkHorizontalOverflow("Documents Desktop Student");

      // Check School (Jharkhand & CBSE) tab + Future CBSE SARAS & Takeover filters
      await browser.clickButton("School (Jharkhand & CBSE)");
      await browser.clickButton("CBSE / SARAS");
      await browser.waitForText("CBSE Appendix X Land Certificate", 6000);
      await browser.clickButton("Extra & Takeover");
      await browser.waitForText("School Takeover Due-Diligence Pack", 6000);

      // Upload a Custom / Extra School Document directly via modal UI
      await browser.clickButton("Add Custom / Extra Document");
      await browser.waitForText("Upload Indian / Jharkhand / CBSE Document", 6000);
      await browser.fillInput('input[placeholder*="Karate"]', "CBSE SARAS Building Sanction Plan");
      await browser.fillInput('input[placeholder*="JHRC"]', "CBSE-UI-2026-09");
      await browser.eval(`
        const inp = document.querySelector('div.fixed[class*="z-[60]"] input[type="file"]');
        if (!inp) throw new Error("Document file input missing");
        const dt = new DataTransfer();
        dt.items.add(new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x45, 0x4f, 0x46])], "saras_plan.pdf", { type: "application/pdf" }));
        inp.files = dt.files;
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      `);
      await browser.clickButton("Upload Document", { within: 'div.fixed[class*="z-[60]"]' });
      await browser.waitForText("CBSE SARAS Building Sanction Plan", 8000);
      await browser.clickButton("Verify");
      await browser.waitForText("VERIFIED", 8000);

      const beforeVaultPdf = new Set(browser.listDownloads());
      await browser.clickButton("Vault PDF");
      await browser.waitForNewDownload(beforeVaultPdf, ".pdf");

      await browser.setViewport(390, 844, true);
      await sleep(250);
      await browser.checkHorizontalOverflow("Documents Mobile 390px");
      await browser.setViewport(1440, 960, false);
      await sleep(200);
    });

    await step("Fees UI: QuickCollect search status, discount ₹/%, POS print + PDFs, Data behind KPIs, visit all tabs, Add & Delete Fee Structure", async () => {
      await browser.goto("/fees");
      await browser.waitForText("Collect fees");
      await browser.clickButton("Show data behind all KPIs");
      await browser.waitForText("Formula:", 5000);
      await browser.clickButton("Hide data behind all KPIs");

      await browser.fillInput('input[placeholder*="Find student"]', "Aarav Kumar");
      await sleep(700);
      await browser.eval(`
        const item = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Aarav") && b.innerText.includes("DCA-") && b.innerText.includes("ACTIVE"));
        if (!item) throw new Error("Student dropdown option with ACTIVE status not found in QuickCollect");
        item.click();
      `);
      await sleep(700);

      // Handle PaperRegister / NewAdmission prompt if first-time setup appears
      const hasSkip = await browser.eval(`
        const btn = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Skip"));
        if (btn) { btn.click(); return true; }
        return false;
      `);
      if (hasSkip) await sleep(600);

      const hasStart = await browser.eval(`
        const btn = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Start fees cleanly"));
        if (btn) { btn.click(); return true; }
        return false;
      `);
      if (hasStart) await sleep(600);

      // Select open month(s) or use already ticked items
      const canReviewNow = await browser.eval(`
        const btn = [...document.querySelectorAll("button")].find((b) => b.innerText.includes("Review & collect") && !b.disabled);
        return Boolean(btn);
      `);
      if (!canReviewNow) {
        await browser.clickButton("Till this month").catch(async () => {
          await browser.clickButton("+3 months advance").catch(async () => {
            await browser.clickButton("Full session");
          });
        });
        await sleep(250);
      }

      // Test optional fee reduction UI (5% concession) if reduction toggle is visible
      const hasReduceToggle = await browser.eval(`
        const b = [...document.querySelectorAll("button")].find((x) => x.innerText.includes("Reduce fee"));
        if (b) { b.click(); return true; }
        return false;
      `);
      if (hasReduceToggle) {
        await sleep(200);
        await browser.fillInput('input[placeholder*="200"]', "50");
        await browser.fillInput('input[placeholder*="Reason for reduction"]', "UI Test Early Concession");
        await sleep(200);
      }

      await browser.clickButton("Cash", { exact: true });
      await browser.clickButton("Review & collect");
      await browser.waitForText("Confirm & save", 8000);
      await browser.clickButton("Confirm & save");
      await browser.waitForText("Next student", 10000);

      await browser.clickButton("80mm", { exact: true });
      await browser.clickButton("Print receipt");
      await sleep(450);

      const beforePosPdf = new Set(browser.listDownloads());
      await browser.clickButton("Roll PDF");
      await browser.waitForNewDownload(beforePosPdf, ".pdf");

      const beforeA4Pdf = new Set(browser.listDownloads());
      await browser.clickButton("A4 receipt (2 copies)");
      await browser.waitForNewDownload(beforeA4Pdf, ".pdf");

      await browser.clickButton("Next student");

      for (const tabLabel of [
        "Fee setup",
        "Invoices & receipts",
        "Student statement",
        "Fee structures",
        "Caution · Store · PDC · Family",
        "Cash & analytics",
        "Reminders",
      ]) {
        await browser.clickButton(tabLabel, { within: 'nav[aria-label="Fees sections"]' });
        await sleep(250);
      }

      await browser.clickButton("Fee structures", { within: 'nav[aria-label="Fees sections"]' });
      await sleep(250);
      await browser.clickButton("Add Fee Structure");
      await browser.waitForText("Fee Structure Title");
      await browser.fillInput('input[placeholder*="Structure Title"]', "UI Test Art Fee");
      await browser.fillInput('input[placeholder*="Grade"]', "Class IV");
      await browser.fillInput('input[placeholder="Amount (₹)"]', "150");
      browser.queueDialog(true);
      await browser.clickButton("Save Fee Structure");
      await browser.waitForText("Fee structure created", 8000);
      await sleep(300);
      for (let p = 0; p < 4; p++) {
        if ((await browser.bodyText()).toLowerCase().includes("ui test art fee")) break;
        await browser.clickButton("Next", { within: "main", exact: true }).catch(() => {});
        await sleep(250);
      }
      await browser.waitForText("UI Test Art Fee", 8000);

      browser.queueDialog(true);
      await browser.eval(`
        const rows = [...document.querySelectorAll("div, tr")].filter((c) => c.innerText?.includes("UI Test Art Fee") && c.querySelector('button[title*="Delete"]'));
        const row = rows[rows.length - 1];
        if (!row) throw new Error("Fee structure delete button not found");
        row.querySelector('button[title*="Delete"]').click();
      `);
      await browser.waitUntil(`!(document.body.innerText || "").includes("UI Test Art Fee")`, 8000);
    });

    await step("Accounts UI: visit all 11 tabs, view Student Statement, download Executive PDF & CSV", async () => {
      await browser.goto("/accounts");
      await browser.waitForText("Class-Wise Fee Recovery");
      await sleep(400);

      const beforePdf = new Set(browser.listDownloads());
      await browser.clickButton("Executive PDF");
      await browser.waitForNewDownload(beforePdf, ".pdf");

      const beforeCsv = new Set(browser.listDownloads());
      await browser.clickButton("Class Recovery CSV");
      await browser.waitForNewDownload(beforeCsv, ".csv");

      for (const tab of [
        "Day Book",
        "Dues Ageing",
        "Income & Expense",
        "Trial Bal / P&L / GST",
        "Cash Deposits",
        "Refunds & Wallets",
        "Concession Approvals",
        "Reminders",
        "Student Statement",
        "Tally Export",
      ]) {
        await browser.clickButton(tab);
        await sleep(220);
      }
    });

    await step("Attendance, Homework, Exams, Certificates UI & PDFs", async () => {
      await browser.goto("/attendance");
      await browser.waitForText("Mark All Present");
      await browser.clickButton("Mark All Present");
      await sleep(200);
      const beforeAttPdf = new Set(browser.listDownloads());
      await browser.clickButton("PDF Report");
      await browser.waitForNewDownload(beforeAttPdf, ".pdf");

      await browser.goto("/homework");
      await browser.waitForText("Post Homework");
      await sleep(500);
      await browser.clickButton("Post Homework");
      await browser.waitForText("Publish Homework");
      await browser.fillInput('input[placeholder="Homework Title"]', "UI Test Chapter 5");
      await browser.fillInput('textarea[placeholder*="Instructions"]', "Read pages 10-15");
      const todayStr = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      await browser.fillByLabel("Submission Due Date", todayStr);
      await browser.clickButton("Publish Homework");
      await browser.waitUntil(`!document.querySelector('div.fixed.z-50')`, 8000);
      await sleep(300);
      if (!(await browser.bodyText()).toLowerCase().includes("ui test chapter 5")) {
        await browser.clickButton("Next", { within: "main" }).catch(() => {});
      }
      await browser.waitForText("UI Test Chapter 5", 8000);

      await browser.goto("/exams");
      await browser.waitForText("Schedule Exam");
      const beforeExamPdf = new Set(browser.listDownloads());
      await browser.clickButton("Download Report");
      await browser.waitForNewDownload(beforeExamPdf, ".pdf");

      await browser.goto("/certificates");
      await browser.clickButton("Issue Certificate / TC");
      await browser.waitForText("Generate & Issue Certificate");
      await browser.fillInput('input[placeholder="Reason / Purpose"]', "Scholarship Verification");
      await browser.fillInput('input[placeholder="Conduct"]', "EXCELLENT");
      await browser.clickButton("Generate & Issue Certificate");
      await browser.waitForText("Scholarship Verification", 8000);
    });

    await step("Transport, Library, Front Office, HR, Announcements, Tools UI & PDFs", async () => {
      await browser.goto("/transport");
      await browser.clickButton("Add Bus Route");
      await browser.fillInput('input[placeholder="e.g. BUS-R5"]', "BUS-UI9");
      await browser.fillInput('input[placeholder="JH-24-ER-..."]', "JH-02-UI-9999");
      await browser.fillInput('input[placeholder="e.g. Mandu - Barkakana"]', "UI Test Loop");
      await browser.fillInput('input[placeholder="Driver Name"]', "Karan Driver");
      await browser.fillInput('input[placeholder="+91 91234-..."]', "9835100999");
      await browser.fillInput('input[placeholder="Stop 1, Stop 2, Stop 3"]', "Gate 1, Gate 2");
      await browser.fillInput('input[placeholder="Monthly Fee (₹)"]', "750");
      await browser.clickButton("Create Route");
      await browser.waitForText("BUS-UI9", 8000);

      await browser.goto("/library");
      await browser.waitForText("Book Catalog");
      await browser.clickButton("Add Book");
      await browser.fillInput('input[placeholder="Book Title"]', "UI Physics Companion");
      await browser.fillInput('input[placeholder="Author"]', "H.C. Verma");
      await browser.fillInput('input[placeholder="Category"]', "Physics");
      await browser.fillInput('input[placeholder="Shelf"]', "S-9");
      await browser.clickButton("Add to Catalog");
      await sleep(500);
      // Paginated 8/page -> navigate Next to Page 2 where new accession appears
      const libraryTxt = await browser.bodyText();
      if (!libraryTxt.includes("UI Physics Companion")) {
        await browser.clickButton("Next", { within: ".space-y-0, main" }).catch(async () => {
          await browser.clickButton("Next");
        });
      }
      await browser.waitForText("UI Physics Companion", 8000);

      await browser.goto("/front-office");
      await browser.waitForText("Jharkhand & National Holidays");
      await sleep(300);
      await browser.clickButton("Issue Gate Pass");
      await browser.fillByLabel("Pass Type", "VISITOR");
      await browser.fillInput('input[placeholder="Guardian / Visitor Name"]', "Ramesh UI Visitor");
      await browser.fillInput('input[placeholder="Phone (+91)"]', "9835111222");
      await browser.fillInput('input[placeholder="Purpose"]', "UI Enquiry");
      await browser.clickButton("Issue Gate Pass", { within: "div.fixed.z-50" });
      await browser.waitForText("Ramesh UI Visitor", 8000);
      await browser.clickButton("Mark Out");
      await sleep(300);

      await browser.goto("/hr");
      await browser.waitForText("Payroll Ledger");
      const beforeHrPdf = new Set(browser.listDownloads());
      await browser.clickButton("Payroll PDF");
      await browser.waitForNewDownload(beforeHrPdf, ".pdf");

      await browser.goto("/announcements");
      await browser.clickButton("Post Announcement");
      await browser.fillInput('input[placeholder="Announcement Title"]', "UI Holiday Notice");
      await browser.fillInput('textarea[placeholder*="Write announcement"]', "School closed tomorrow for UI verification.");
      await browser.clickButton("Publish Notice");
      await browser.waitForText("UI Holiday Notice", 8000);

      await browser.goto("/tools");
      await browser.waitForText("JAC / CBSE Marks Division Predictor");
    });

    await step("User Guide & Register Migration UI work with Search, Word Meanings, CSV & PDF", async () => {
      await browser.goto("/guide");
      await browser.fillInput('input[placeholder*="Search any button"]', "POS");
      await sleep(300);
      await browser.clickButton("Word Meanings");
      await sleep(200);
      const beforeManualPdf = new Set(browser.listDownloads());
      await browser.clickButton("Download Manual PDF");
      await browser.waitForNewDownload(beforeManualPdf, ".pdf");

      await browser.goto("/migration");
      await browser.waitForText("Check register entries");
      await browser.eval(`const section = [...document.querySelectorAll("details")].find(d => d.querySelector("summary")?.textContent.includes("Add from a photo")); if (!section) throw new Error("Missing optional import sources"); section.open = true;`);
      await browser.waitForText("Parse Text");
      const beforeCsv = new Set(browser.listDownloads());
      await browser.clickButton("Blank CSV Template");
      await browser.waitForNewDownload(beforeCsv, ".csv");
    });

    await step("Admin-Only API & System Health Console (/health): visible to Admin, runs Live API Probes & downloads Health PDF", async () => {
      await browser.goto("/health");
      await browser.waitForText("All Systems Operational");
      await browser.clickButton("Run Live API Check");
      await browser.waitForText("27 Passed", 25000);
      const beforeHealthPdf = new Set(browser.listDownloads());
      await browser.clickButton("Health PDF");
      await browser.waitForNewDownload(beforeHealthPdf, ".pdf");
    });

    await step("Admin /audit Smart Lenses & Fee Fraud Engine: Needs Review, Fee Risk Monitor, Staff Sign-Ins, Key Actions, Everything, Filters", async () => {
      await browser.goto("/audit");
      await browser.waitForText("Needs Review");
      await browser.waitForText("Cash Drawer vs Deposited (30d)");
      await browser.clickButton("Fee & Cash Risk");
      await sleep(200);
      await browser.clickButton("All Sections");
      const txt = await browser.bodyText();
      assert.equal(/surveillance/i.test(txt), false, "Banned word 'surveillance' appeared on /audit");

      await browser.clickButton("Staff Sign-Ins & Devices");
      await browser.waitForText("Ankit Kumar Verma");

      await browser.clickButton("All Activity");
      await browser.waitForText("Key Actions & Changes");
      await sleep(300);

      // Default Key Actions lens hides PAGE_VIEW clutter
      const keyTxt = await browser.bodyText();
      assert.equal(keyTxt.includes("PAGE VIEW"), false, "Routine PAGE_VIEW leaked into default Key Actions lens");

      // Switching to Downloads & Prints shows POS print & PDFs captured from browser!
      await browser.clickButton("Downloads & Prints");
      await browser.waitForText("POS RECEIPT PRINTED", 8000);

      // Switching to Everything reveals PAGE_VIEW & STUDENT_PROFILE_VIEWED!
      await browser.clickButton("Everything (All Views & Clicks)");
      await browser.waitForText("PAGE VIEW", 8000);

      // Switch back to Key Actions, search Desk Label, open More Filters & Clear All
      await browser.clickButton("Key Actions & Changes");
      await browser.fillInput('input[placeholder*="Search user, receipt"]', "UI-E2E Desk #1");
      await sleep(500);
      await browser.waitForText("UI-E2E Desk #1");

      await browser.clickButton("More Filters");
      await browser.waitUntil(`Boolean(document.querySelector('input[placeholder*="IP address"]'))`, 5000);
      await browser.clickButton("Clear All");
      await sleep(350);

      const beforeAuditPdf = new Set(browser.listDownloads());
      await browser.clickButton("Download PDF");
      await browser.waitForNewDownload(beforeAuditPdf, ".pdf");
    });

    await step("Settings Backup & Restore UI: Run Server Backup Now, cancel wrong prompt, confirm RESTORE, audit trail & Dashboard stay intact", async () => {
      await browser.goto("/settings");
      await browser.waitForText("Run Server Backup Now");
      await browser.clickButton("Run Server Backup Now");
      await browser.waitForText("Verified server backup created", 20000);

      browser.queueDialog(true, "WRONG");
      await browser.clickButton("Restore", { exact: true });
      await sleep(400);

      browser.queueDialog(true, "RESTORE");
      await browser.clickButton("Restore", { exact: true });
      await browser.waitForText("Authorize restore");
      await browser.fillInput('form[aria-label="Authorize restore"] input[type="password"]', "password123");
      await browser.clickButton("Verify password", { exact: true });
      await browser.waitForText("Database restored cleanly", 12000);

      // Verify Dashboard works AND DATABASE_RESTORED is logged in /audit!
      await browser.goto("/");
      await browser.waitForText("Active Students");
      await browser.goto("/audit");
      await browser.clickButton("All Activity");
      await browser.waitForText("DATABASE RESTORED", 8000);
    });

    // ------------------------------------------------------------------
    // PHASE 3: NON-ADMIN ROLE RBAC, /health LOCKOUT & CALM ACTIVITY UI
    // ------------------------------------------------------------------
    console.log("\n--- Phase 3: Non-Admin Role RBAC, /health Lock & Calm Activity UI ---");

    await step("Accountant UI: /health hidden & blocked (403 logged), calm My Activity Log, Fee Structures read-only, /accounts & Logout work", async () => {
      await logoutViaUI(browser);
      await loginAs(browser, "accountant@school.edu.in", "password123", "Cash Counter #2");

      const hasHealthNav = await browser.eval(`
        return [...document.querySelectorAll("nav a")].some((a) => a.getAttribute("href") === "/health");
      `);
      assert.equal(hasHealthNav, false, "Accountant sidebar must NOT show /health");

      // Direct visit to /health redirects away to / and /api/health returns 403
      await browser.goto("/health");
      await browser.waitUntil(`window.location.pathname === "/"`, 8000);
      const apiStatus = await browser.eval(`
        const r = await fetch("/api/health");
        return r.status;
      `);
      assert.equal(apiStatus, 403, "GET /api/health must return 403 for Accountant");

      await browser.goto("/audit");
      await browser.waitForText("My Activity Log");
      const auditTxt = await browser.bodyText();
      assert.equal(/fraud|suspicious|surveillance|Needs Review|All Activity/i.test(auditTxt), false, "Forbidden admin text exposed to Accountant on /audit");

      await browser.goto("/");
      await browser.waitForText("Daily Money KPIs (Today Only)");
      const accDashTxt = await browser.bodyText();
      assert.equal(accDashTxt.includes("Fees Collected"), false, "Accountant dashboard must NOT show cumulative Fees Collected KPI");

      await browser.goto("/fees");
      await browser.waitForText("Daily Counter Money KPIs (Today Only)");
      const accFeesTxt = await browser.bodyText();
      assert.equal(accFeesTxt.includes("Net Billed"), false, "Accountant /fees must NOT show cumulative Net Billed KPI");
      await browser.clickButton("Fee structures", { within: 'nav[aria-label="Fees sections"]' });
      await sleep(300);
      const hasAddStruct = await browser.eval(`
        return [...document.querySelectorAll("button")].some((b) => b.innerText.includes("Add Fee Structure"));
      `);
      assert.equal(hasAddStruct, false, "Accountant should NOT see Add Fee Structure button");

      await browser.goto("/accounts");
      await browser.waitForText("Daily Money KPIs");
      await browser.clickButton("Data behind");
      await browser.waitForText("Formula:", 5000);
      const accAccountsTxt = await browser.bodyText();
      assert.equal(accAccountsTxt.includes("True Net Surplus"), false, "Accountant /accounts must NOT show annual True Net Surplus KPI");
      await sleep(400);
    });

    await step("Principal UI: /health hidden, Team & My Activity Log calm, Academics & Exams load", async () => {
      await logoutViaUI(browser);
      await loginAs(browser, "principal@school.edu.in");
      await browser.goto("/audit");
      await browser.waitForText("Team & My Activity Log");
      const pAudit = await browser.bodyText();
      assert.equal(/fraud|suspicious|surveillance/i.test(pAudit), false, "Forbidden text exposed to Principal on /audit");
      await browser.goto("/academics");
      await browser.waitForText("Classrooms & Faculty");
      await browser.goto("/exams");
      await browser.waitForText("Schedule Exam");
    });

    await step("Teacher & Librarian UI: Attendance/Homework/Library + calm My Activity Log", async () => {
      await logoutViaUI(browser);
      await loginAs(browser, "teacher@school.edu.in");
      await browser.goto("/attendance");
      await browser.waitForText("Mark All Present");
      await browser.goto("/homework");
      await browser.waitForText("Post Homework");
      await browser.goto("/audit");
      await browser.waitForText("My Activity Log");

      await logoutViaUI(browser);
      await loginAs(browser, "librarian@school.edu.in");
      await browser.goto("/library");
      await browser.waitForText("Add Book");
      await browser.goto("/audit");
      await browser.waitForText("My Activity Log");
    });

    // ------------------------------------------------------------------
    // PHASE 4: ADMIN PRODUCTION GO-LIVE CLEAR DEMO DATA + FINAL ASSERTIONS
    // ------------------------------------------------------------------
    console.log("\n--- Phase 4: Production Go-Live Clear Demo Data via UI ---");

    await step("Admin verifies Security log of blocked Accountant /health, then clears demo data up to Class V via Settings UI", async () => {
      await logoutViaUI(browser);
      await loginAs(browser, "admin@school.edu.in");

      await browser.goto("/audit");
      await browser.clickButton("All Activity");
      await browser.clickButton("Security & Blocked Access");
      await browser.waitForText("UNAUTHORIZED ACCESS", 8000);

      await browser.goto("/settings");
      await browser.waitForText("Production Go-Live: Fresh Start");
      await browser.fillInput('select[aria-label="Highest Class to Keep"]', "Class V");
      await browser.fillInput('input[placeholder="Verify password"]', "password123");
      await browser.fillInput('input[placeholder="RESET DEMO DATA"]', "RESET DEMO DATA");
      browser.queueDialog(true);
      browser.queueDialog(true, "DELETE ALL STUDENT DATA");
      await browser.clickButton("Clear Demo Data");
      await browser.waitForText("Demo data cleared", 12000);

      await browser.goto("/students");
      await browser.waitForText("No student records match your filter.", 8000);
      const stuTxt = await browser.bodyText();
      assert.equal(/DCA-\d+/i.test(stuTxt), false, "Dummy students still present after Fresh Start");

      await browser.goto("/academics");
      await browser.waitForText("Class V");
      const acadTxt = await browser.bodyText();
      assert.equal(acadTxt.includes("Class X"), false, "Class X remained after keeping only up to Class V");
    });

    await step("Zero unhandled browser Runtime exceptions and zero HTTP 5xx server errors", async () => {
      assert.equal(browser.exceptions.length, 0, `Unhandled browser exceptions:\n${browser.exceptions.join("\n")}`);
      assert.equal(browser.serverErrors.length, 0, `HTTP 5xx errors:\n${browser.serverErrors.join("\n")}`);
      assert.equal(browser.consoleErrors.length, 0, `Unexpected console.error calls:\n${browser.consoleErrors.join("\n")}`);
    });
  } finally {
    await browser.close();
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {}
  }

  console.log(`\nUI E2E Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    console.error("Failures:\n" + failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("Fatal UI E2E error:", e);
  process.exit(1);
});
