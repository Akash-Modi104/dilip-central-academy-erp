const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const zlib = require("node:zlib");

let mainWindow = null;
let serverProcess = null;

function getAppRoot() {
  return path.resolve(__dirname, "..");
}

function getDataPaths() {
  const userData = app.getPath("userData");
  const docsBackup = path.join(app.getPath("documents"), "DilipCentralAcademy_Backups");
  const configPath = path.join(userData, "desktop-config.json");
  let cfg = {};
  if (fs.existsSync(configPath)) {
    try {
      cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
    } catch {
      cfg = {};
    }
  }
  return {
    userData,
    dbFile: path.join(userData, "erp.db"),
    secretFile: path.join(userData, ".auth_secret"),
    primaryBackupDir: path.join(userData, "backups"),
    docsBackup,
    configPath,
    cloudSyncDir: cfg.cloudSyncDir || null,
  };
}

function saveCloudSyncDir(dir) {
  const paths = getDataPaths();
  let cfg = {};
  if (fs.existsSync(paths.configPath)) {
    try {
      cfg = JSON.parse(fs.readFileSync(paths.configPath, "utf8"));
    } catch {
      cfg = {};
    }
  }
  cfg.cloudSyncDir = dir;
  fs.writeFileSync(paths.configPath, JSON.stringify(cfg, null, 2));
}

function ensurePersistentDb() {
  const paths = getDataPaths();
  fs.mkdirSync(paths.userData, { recursive: true });
  fs.mkdirSync(paths.primaryBackupDir, { recursive: true });
  fs.mkdirSync(paths.docsBackup, { recursive: true });

  if (!fs.existsSync(paths.secretFile)) {
    fs.writeFileSync(paths.secretFile, crypto.randomBytes(32).toString("hex"), {
      mode: 0o600,
    });
  }
  const authSecret = fs.readFileSync(paths.secretFile, "utf8").trim();

  if (!fs.existsSync(paths.dbFile)) {
    const templateDb = path.join(getAppRoot(), "prisma", "dev.db");
    if (fs.existsSync(templateDb)) {
      fs.copyFileSync(templateDb, paths.dbFile);
    }
  }

  return { ...paths, authSecret };
}

function runDesktopDualBackup(reason = "auto") {
  const paths = getDataPaths();
  if (!fs.existsSync(paths.dbFile)) return null;

  try {
    const raw = fs.readFileSync(paths.dbFile);
    if (raw.subarray(0, 15).toString("utf8") !== "SQLite format 3") {
      return null;
    }
    const gz = zlib.gzipSync(raw, { level: 9 });
    const sha = crypto.createHash("sha256").update(gz).digest("hex");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const fname = `DCA-ERP-${reason}-${stamp}.sqlite.gz`;

    const targets = [paths.docsBackup, path.join(paths.primaryBackupDir, "daily")];
    if (paths.cloudSyncDir && fs.existsSync(paths.cloudSyncDir)) {
      targets.push(paths.cloudSyncDir);
    }

    for (const dir of targets) {
      fs.mkdirSync(dir, { recursive: true });
      const out = path.join(dir, fname);
      fs.writeFileSync(out, gz);
      fs.writeFileSync(`${out}.sha256`, `${sha}  ${fname}\n`);
      // Prune to newest 30 copies per folder
      const files = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".sqlite.gz"))
        .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t);
      for (const old of files.slice(30)) {
        fs.rmSync(path.join(dir, old.f), { force: true });
        fs.rmSync(path.join(dir, `${old.f}.sha256`), { force: true });
      }
    }
    return fname;
  } catch (err) {
    console.error("Desktop backup failed:", err);
    return null;
  }
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(port, timeoutMs = 25000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get(`http://127.0.0.1:${port}/login`, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error("Local ERP server startup timed out."));
          return;
        }
        setTimeout(ping, 300);
      });
    };
    ping();
  });
}

async function startEmbeddedErp() {
  const state = ensurePersistentDb();
  runDesktopDualBackup("startup");
  const port = await findFreePort();
  const root = getAppRoot();
  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");

  serverProcess = spawn(process.execPath, [nextBin, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: `file:${state.dbFile}`,
      BACKUP_DIR: state.primaryBackupDir,
      AUTH_SECRET: state.authSecret,
    },
    stdio: "pipe",
  });

  serverProcess.stderr?.on("data", (d) => console.error("[ERP]", d.toString()));
  await waitForServer(port);
  return port;
}

function buildMenu() {
  const paths = getDataPaths();
  const menu = Menu.buildFromTemplate([
    {
      label: "Dilip Central Academy",
      submenu: [
        {
          label: "Run Dual Backup Now (Local + Cloud Folder)",
          click: async () => {
            const name = runDesktopDualBackup("manual");
            dialog.showMessageBox({
              type: name ? "info" : "error",
              title: "Dilip Central Academy Backup",
              message: name
                ? `Backup saved cleanly:\n${name}\n\nFolder: ${paths.docsBackup}${
                    paths.cloudSyncDir ? `\nCloud Sync Folder: ${paths.cloudSyncDir}` : ""
                  }`
                : "Backup failed.",
            });
          },
        },
        {
          label: "Select Cloud Sync Folder (Google Drive / OneDrive / Dropbox)...",
          click: async () => {
            const res = await dialog.showOpenDialog({
              title: "Choose Synced Cloud Folder for Off-Site Backups",
              properties: ["openDirectory", "createDirectory"],
            });
            if (!res.canceled && res.filePaths[0]) {
              saveCloudSyncDir(res.filePaths[0]);
              runDesktopDualBackup("cloud-init");
              dialog.showMessageBox({
                title: "Cloud Sync Configured",
                message: `Every automatic and manual backup will also copy to:\n${res.filePaths[0]}`,
              });
            }
          },
        },
        {
          label: "Open Documents Backup Folder",
          click: () => shell.openPath(paths.docsBackup),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        {
          label: "Print Active Page",
          accelerator: "CmdOrCtrl+P",
          click: () => mainWindow?.webContents.print(),
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(async () => {
  buildMenu();
  const port = await startEmbeddedErp();
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    title: "Dilip Central Academy — Mandu, Ramgarh (Offline ERP)",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  await mainWindow.loadURL(`http://127.0.0.1:${port}/login`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
});

app.on("before-quit", () => {
  runDesktopDualBackup("shutdown");
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
  }
});

app.on("window-all-closed", () => {
  app.quit();
});
