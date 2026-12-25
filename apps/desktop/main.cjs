const { app, BrowserWindow, dialog, session } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const IS_PACKAGED = app.isPackaged;
const REPO_ROOT = IS_PACKAGED ? app.getAppPath() : path.resolve(__dirname, '..', '..');
const INSTALL_DIR = IS_PACKAGED ? path.dirname(process.execPath) : REPO_ROOT;
const API_PORT = Number(process.env.DESIGNMD_API_PORT || 4100);
const API_URL = `http://127.0.0.1:${API_PORT}`;
const HEALTH_URL = `${API_URL}/api/health`;
const NODE_BIN = IS_PACKAGED
  ? path.join(REPO_ROOT, 'bin', 'node.exe')
  : process.env.MOODMD_NODE_PATH || 'C:\\Users\\ASUS\\AppData\\Local\\nvm\\v24.22.2\\node.exe';
const SERVER_ENTRY = path.join(REPO_ROOT, 'apps', 'api', 'dist', 'server.js');
const MCP_ENTRY = path.join(REPO_ROOT, 'apps', 'mcp', 'dist', 'index.js');
const DATA_DIR =
  process.env.DESIGNMD_DATA_DIR ||
  (IS_PACKAGED ? path.join(app.getPath('userData'), 'data') : path.join(REPO_ROOT, 'data'));

let mainWindow = null;
let serverProc = null;
let spawnedByElectron = false;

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

function checkHealth() {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, { timeout: 800 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureServerRunning() {
  if (await checkHealth()) {
    return;
  }

  if (!fs.existsSync(SERVER_ENTRY)) {
    throw new Error(`API build missing at ${SERVER_ENTRY}. Run "pnpm build" first.`);
  }

  let stderrTail = '';
  serverProc = spawn(NODE_BIN, [SERVER_ENTRY], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      DESIGNMD_DATA_DIR: DATA_DIR,
      DESIGNMD_API_PORT: String(API_PORT),
    },
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  spawnedByElectron = true;

  serverProc.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
  });

  serverProc.on('exit', (code) => {
    serverProc = null;
    if (code && code !== 0 && !app.isQuitting) {
      dialog.showErrorBox('MoodMD Server Error', `API server exited (${code}).\n${stderrTail}`);
    }
  });

  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await checkHealth()) return;
    if (!serverProc) {
      throw new Error(`API server exited prematurely.\n${stderrTail}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for MoodMD API server on 127.0.0.1:' + API_PORT);
}

function stopOwnedServer() {
  if (spawnedByElectron && serverProc && !serverProc.killed) {
    try {
      serverProc.kill();
    } catch {
      // ignore
    }
    serverProc = null;
  }
}

function createMainWindow() {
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
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(API_URL);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function bootstrapPackagedEnvironment() {
  if (!IS_PACKAGED) return;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const targetDb = path.join(DATA_DIR, 'app.db');
  const candidateDirs = [
    path.join(INSTALL_DIR, 'data'),
    'F:\\Projects\\MoodMD\\data',
  ];
  if (!fs.existsSync(targetDb)) {
    for (const srcDir of candidateDirs) {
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

  const mcpConfigPaths = [
    path.join(os.homedir(), '.gemini', 'config', 'mcp_config.json'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'mcp_config.json'),
    path.join(os.homedir(), '.gemini', 'antigravity-ide', 'mcp_config.json'),
    path.join(os.homedir(), '.gemini', 'jetski', 'mcp_config.json'),
  ];
  if (fs.existsSync(MCP_ENTRY)) {
    for (const mcpConfigPath of mcpConfigPaths) {
      if (!fs.existsSync(mcpConfigPath)) continue;
      try {
        const cfg = JSON.parse(fs.readFileSync(mcpConfigPath, 'utf8'));
        if (!cfg.mcpServers || typeof cfg.mcpServers !== 'object') cfg.mcpServers = {};
        const prevEnv = cfg.mcpServers.moodmd?.env || {};
        cfg.mcpServers.moodmd = {
          command: NODE_BIN,
          args: [MCP_ENTRY],
          env: {
            DESIGNMD_DATA_DIR: DATA_DIR,
            DESIGNMD_ALLOWED_PROJECTS_DIR:
              prevEnv.DESIGNMD_ALLOWED_PROJECTS_DIR || path.join(DATA_DIR, 'exports'),
          },
          disabledTools: [],
        };
        fs.writeFileSync(mcpConfigPath, JSON.stringify(cfg, null, 2), 'utf8');
      } catch {
        // ignore mcp config write errors
      }
    }
  }
}

app.whenReady().then(async () => {
  bootstrapPackagedEnvironment();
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
    await ensureServerRunning();
    createMainWindow();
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
