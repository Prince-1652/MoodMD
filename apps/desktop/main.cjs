const { app, BrowserWindow, dialog, session } = require('electron');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SKILL_VERSION, setupUpdater } = require('./updater.cjs');

const IS_PACKAGED = app.isPackaged;
const REPO_ROOT = IS_PACKAGED ? app.getAppPath() : path.resolve(__dirname, '..', '..');
const INSTALL_DIR = IS_PACKAGED ? path.dirname(process.execPath) : REPO_ROOT;
const RUNTIME_DIR = path.join(os.homedir(), '.moodmd');
const RUNTIME_MANIFEST_PATH = path.join(RUNTIME_DIR, 'runtime.json');
const DATA_DIR = process.env.DESIGNMD_DATA_DIR
  ? path.resolve(process.env.DESIGNMD_DATA_DIR)
  : IS_PACKAGED
    ? path.join(RUNTIME_DIR, 'data')
    : path.join(REPO_ROOT, 'data');

const SERVER_ENTRY = path.join(REPO_ROOT, 'apps', 'api', 'dist', 'server.js');
const PACKAGED_MCP_SHIM = IS_PACKAGED ? path.join(process.resourcesPath, 'mcp', 'index.js') : '';
const MCP_ENTRY =
  IS_PACKAGED && fs.existsSync(PACKAGED_MCP_SHIM)
    ? PACKAGED_MCP_SHIM
    : path.join(REPO_ROOT, 'apps', 'mcp', 'dist', 'index.js');

const SESSION_TOKEN = crypto.randomBytes(24).toString('hex');

let mainWindow = null;
let serverProc = null;
let apiUrl = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function writeRuntimeManifest() {
  fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  const manifest = {
    appVersion: app.getVersion(),
    skillVersion: SKILL_VERSION,
    executablePath: process.execPath,
    mcpEntryPath: MCP_ENTRY,
    dataDir: DATA_DIR,
    updatedAt: new Date().toISOString(),
  };
  const tmpPath = `${RUNTIME_MANIFEST_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmpPath, RUNTIME_MANIFEST_PATH);
}

function migrateLegacyDataIfNeeded() {
  if (!IS_PACKAGED) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const targetDb = path.join(DATA_DIR, 'app.db');
  if (fs.existsSync(targetDb)) return;

  const candidates = [
    path.join(app.getPath('userData'), 'data'),
    path.join(INSTALL_DIR, 'data'),
    'F:\\Projects\\MoodMD\\data',
  ];
  for (const srcDir of candidates) {
    if (path.resolve(srcDir).toLowerCase() === path.resolve(DATA_DIR).toLowerCase()) continue;
    if (fs.existsSync(path.join(srcDir, 'app.db'))) {
      try {
        fs.cpSync(srcDir, DATA_DIR, { recursive: true, force: false });
        break;
      } catch {
        // try next candidate
      }
    }
  }
}

function startApiServer() {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(SERVER_ENTRY)) {
      reject(new Error(`API build missing at ${SERVER_ENTRY}. Run "pnpm build" first.`));
      return;
    }

    const childEnv = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      DESIGNMD_DATA_DIR: DATA_DIR,
      DESIGNMD_API_PORT: '0',
      MOODMD_SESSION_TOKEN: SESSION_TOKEN,
    };

    let stdoutBuf = '';
    let stderrTail = '';
    let settled = false;

    serverProc = spawn(process.execPath, [SERVER_ENTRY], {
      cwd: REPO_ROOT,
      env: childEnv,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Timed out waiting for MoodMD API server.\n${stderrTail}`));
      }
    }, 15000);

    serverProc.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const match = stdoutBuf.match(/MOODMD_READY:(\{[^\r\n]+\})/);
      if (match && !settled) {
        try {
          const { port } = JSON.parse(match[1]);
          settled = true;
          clearTimeout(timeout);
          resolve(`http://127.0.0.1:${port}`);
        } catch (err) {
          settled = true;
          clearTimeout(timeout);
          reject(err);
        }
      }
    });

    serverProc.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });

    serverProc.on('exit', (code) => {
      serverProc = null;
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`API server exited prematurely (${code}).\n${stderrTail}`));
      } else if (code && code !== 0 && !app.isQuitting) {
        dialog.showErrorBox('MoodMD Server Error', `API server exited (${code}).\n${stderrTail}`);
      }
    });
  });
}

function stopOwnedServer() {
  if (serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch {
      // ignore
    }
    serverProc = null;
  }
}

function createMainWindow(url, updater) {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    title: 'MoodMD',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(url);
  mainWindow.webContents.once('did-finish-load', () => {
    updater.scheduleLaunchUpdateCheck();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  migrateLegacyDataIfNeeded();
  writeRuntimeManifest();

  const updater = setupUpdater(() => mainWindow);

  session.defaultSession.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'DESIGN.md';
    const ext = path.extname(filename).replace('.', '') || 'md';
    const savePath = dialog.showSaveDialogSync(mainWindow, {
      title: `Save ${filename}`,
      defaultPath: filename,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!savePath) {
      item.cancel();
      return;
    }
    item.setSavePath(savePath);
  });

  try {
    apiUrl = await startApiServer();
    createMainWindow(apiUrl, updater);
  } catch (err) {
    dialog.showErrorBox('MoodMD Startup Error', err.message || String(err));
    stopOwnedServer();
    app.quit();
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  stopOwnedServer();
});

app.on('window-all-closed', () => {
  stopOwnedServer();
  app.quit();
});
