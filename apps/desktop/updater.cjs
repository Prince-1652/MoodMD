const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SKILL_VERSION = '1.0.0';

function createLogger() {
  try {
    const log = require('electron-log');
    if (app.isPackaged && log.transports?.console) {
      // Prevent uncaught EPIPE crashes during Windows relaunch.
      log.transports.console.level = false;
    }
    return log;
  } catch {
    return { info() {}, warn() {}, error() {} };
  }
}

const log = createLogger();

function compareSemver(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
  }
  return 0;
}

function checkSkillDrift() {
  const home = os.homedir();
  const skillDirs = [
    path.join(home, '.gemini', 'config', 'skills', 'moodmd'),
    path.join(home, '.cursor', 'skills', 'moodmd'),
    path.join(home, '.claude', 'skills', 'moodmd'),
    path.join(home, '.copilot', 'skills', 'moodmd'),
    path.join(home, '.codeium', 'windsurf', 'skills', 'moodmd'),
    path.join(home, '.gemini', 'skills', 'moodmd'),
    path.join(home, '.codex', 'skills', 'moodmd'),
  ];
  for (const dir of skillDirs) {
    const verFile = path.join(dir, '.moodmd-version');
    if (!fs.existsSync(verFile)) continue;
    try {
      const installed = fs.readFileSync(verFile, 'utf8').trim();
      if (installed && compareSemver(installed, SKILL_VERSION) < 0) {
        return true;
      }
    } catch {
      // ignore unreadable version marker
    }
  }
  return false;
}

function setupUpdater(getMainWindow) {
  let autoUpdater = null;
  if (app.isPackaged) {
    try {
      ({ autoUpdater } = require('electron-updater'));
      autoUpdater.logger = log;
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = true;
    } catch (err) {
      log.warn('electron-updater unavailable', err?.message);
    }
  }

  let latestStatus = { state: 'idle' };
  const emit = (status) => {
    latestStatus = status;
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('moodmd:updater-status', status);
    }
  };

  if (autoUpdater) {
    autoUpdater.on('checking-for-update', () => emit({ state: 'checking' }));
    autoUpdater.on('update-available', (info) =>
      emit({
        state: 'available',
        version: info?.version,
        releaseNotes: info?.releaseNotes ?? null,
      }),
    );
    autoUpdater.on('update-not-available', () => emit({ state: 'not-available' }));
    autoUpdater.on('download-progress', (p) =>
      emit({ state: 'downloading', progress: p?.percent ?? 0 }),
    );
    autoUpdater.on('update-downloaded', (info) =>
      emit({ state: 'downloaded', version: info?.version }),
    );
    autoUpdater.on('error', (err) => {
      const msg = String(err?.message || '');
      log.warn('Auto-updater error', msg);
      if (msg.includes('404') || msg.toLowerCase().includes('no published versions')) {
        emit({ state: 'error', message: 'No releases published yet' });
        return;
      }
      emit({ state: 'error', message: "Offline — couldn't reach GitHub" });
    });
  }

  ipcMain.handle('moodmd:get-app-info', () => ({
    version: app.getVersion(),
    skillVersion: SKILL_VERSION,
    skillDrift: checkSkillDrift(),
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle('moodmd:check-for-updates', async () => {
    if (!autoUpdater) {
      const status = { state: 'not-available' };
      emit(status);
      return status;
    }
    try {
      emit({ state: 'checking' });
      const res = await autoUpdater.checkForUpdates();
      if (!res?.updateInfo) {
        if (latestStatus.state !== 'not-available') {
          emit({ state: 'not-available' });
        }
        return latestStatus;
      }
      return latestStatus;
    } catch (err) {
      const msg = String(err?.message || '');
      log.warn('Manual update check failed', msg);
      const errStatus =
        msg.includes('404') || msg.toLowerCase().includes('no published versions')
          ? { state: 'error', message: 'No releases published yet' }
          : { state: 'error', message: "Offline — couldn't reach GitHub" };
      if (latestStatus.state !== 'error') {
        emit(errStatus);
      }
      return latestStatus;
    }
  });

  ipcMain.handle('moodmd:download-update', async () => {
    if (!autoUpdater) return;
    await autoUpdater.downloadUpdate();
  });

  ipcMain.handle('moodmd:quit-and-install', () => {
    if (!autoUpdater) return;
    app.isQuitting = true;
    autoUpdater.quitAndInstall();
  });

  return {
    SKILL_VERSION,
    scheduleLaunchUpdateCheck() {
      if (!autoUpdater) return;
      setTimeout(() => {
        autoUpdater.checkForUpdates().catch((err) => {
          log.info('Silent launch update check skipped:', err?.message);
        });
      }, 3000);
    },
  };
}

module.exports = { SKILL_VERSION, setupUpdater };
